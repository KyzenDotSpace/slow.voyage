import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  type LinkingProgram,
  MirrorWarmup,
  mirrorsLive,
  reflectiveParts,
  sendInSlices,
  type WarmthStage,
  warmthPace,
} from './mirror-warmup'

const beat = 1 / 60

function bench(parts: number, cost = 0) {
  let clock = 0
  let seconds = 0
  let idles = 0
  let linked = false
  let filled = false
  const compiled: number[] = []
  const slices: number[] = []
  const introspected: number[] = []
  const program = (index: number): LinkingProgram => ({
    isReady: () => linked,
    getUniforms: () => introspected.push(index),
  })
  const warmth = new MirrorWarmup(
    {
      prepare: () => {},
      parts: () =>
        Array.from({ length: parts }, (_, index) => () => {
          compiled.push(index)
          slices.push(idles)
          clock += cost
          return [program(index)]
        }),
    },
    {
      idle: async () => {
        idles++
        await Bun.sleep(0)
      },
      now: () => clock,
    },
  )
  return {
    warmth,
    compiled,
    slices,
    introspected,
    fill: () => {
      filled = true
    },
    link: () => {
      linked = true
    },
    frame: () => {
      seconds += beat
      warmth.frame(seconds, filled)
    },
    until: async (stage: WarmthStage) => {
      for (let tries = 0; tries < 2000 && warmth.stage !== stage; tries++) {
        seconds += beat
        warmth.frame(seconds, filled)
        await Bun.sleep(0)
      }
      expect(warmth.stage).toBe(stage)
    },
  }
}

test('the fallback stays whole until the probe is filled and every live shader has linked', async () => {
  const run = bench(5)
  await run.until('filling')
  for (let frame = 0; frame < 30; frame++) run.frame()
  expect(run.compiled).toEqual([])
  run.fill()
  await run.until('linking')
  expect(run.compiled).toEqual([0, 1, 2, 3, 4])
  for (let frame = 0; frame < 60; frame++) {
    run.frame()
    await Bun.sleep(0)
  }
  expect(run.warmth.stage).toBe('linking')
  expect(run.warmth.showing).toBe(false)
  expect(run.warmth.share).toBe(0)
  expect(run.warmth.fallback).toBe(1)
  expect(run.introspected).toEqual([])
  run.link()
  await run.until('live')
  expect(run.introspected).toEqual([0, 1, 2, 3, 4])
  expect(run.warmth.share).toBe(1)
  expect(run.warmth.busy).toBe(false)
  await run.warmth.settled
})

test('slow shaders are built one to an idle slice and quick ones share it', async () => {
  const slow = bench(6, warmthPace.slice + 1)
  slow.fill()
  await slow.until('linking')
  expect(new Set(slow.slices).size).toBe(6)
  const quick = bench(6, warmthPace.slice / 4)
  quick.fill()
  await quick.until('linking')
  expect(new Set(quick.slices).size).toBe(2)
})

test('the picture turns over in small steps, even across a stalled frame', async () => {
  const run = bench(1)
  run.fill()
  run.link()
  await run.until('dimming')
  const most = (1.5 * warmthPace.step) / warmthPace.dim
  let { share, fallback } = run.warmth
  let seconds = 1000
  const stages = new Set<WarmthStage>()
  for (let frame = 0; run.warmth.stage !== 'live' && frame < 1000; frame++) {
    seconds += frame % 7 ? beat : 3
    run.warmth.frame(seconds, true)
    stages.add(run.warmth.stage)
    expect(run.warmth.share).toBeGreaterThanOrEqual(share)
    expect(run.warmth.share - share).toBeLessThanOrEqual(most)
    expect(run.warmth.fallback).toBeLessThanOrEqual(fallback)
    expect(fallback - run.warmth.fallback).toBeLessThanOrEqual(most)
    if (run.warmth.showing && share === 0) expect(run.warmth.share).toBeLessThan(0.01)
    share = run.warmth.share
    fallback = run.warmth.fallback
  }
  expect([...stages]).toEqual(['dimming', 'rising', 'live'])
})

test('a car changed during the warm-up has its own shaders built before the switch', async () => {
  const run = bench(3)
  run.fill()
  await run.until('linking')
  run.warmth.carChanged()
  expect(run.warmth.stage).toBe('filling')
  run.link()
  await run.until('live')
  expect(run.compiled).toEqual([0, 1, 2, 0, 1, 2])
  run.warmth.carChanged()
  expect(run.warmth.stage).toBe('live')
})

test('a dropped mirror stops building and lets waiting work go on', async () => {
  const run = bench(4, warmthPace.slice + 1)
  run.fill()
  await run.until('compiling')
  run.warmth.drop()
  await run.warmth.settled
  const built = run.compiled.length
  for (let turn = 0; turn < 20; turn++) await Bun.sleep(0)
  expect(run.compiled.length).toBe(built)
  expect(run.warmth.showing).toBe(false)
  expect(run.warmth.busy).toBe(false)
})

test('a shader that never links stops holding other work back after the grace time', async () => {
  const run = bench(1)
  run.fill()
  await run.until('linking')
  expect(run.warmth.busy).toBe(true)
  for (let frame = 0; frame * beat < warmthPace.grace; frame++) run.frame()
  expect(run.warmth.busy).toBe(false)
  expect(run.warmth.fallback).toBe(1)
  run.warmth.drop()
})

test('only surfaces that show the mirror are compiled, each once, without their lights or children', () => {
  const paint = new THREE.MeshPhysicalMaterial()
  const chrome = new THREE.MeshStandardMaterial({ metalness: 1 })
  const window = new THREE.MeshStandardMaterial({ transparent: true })
  const lens = new THREE.MeshStandardMaterial({ name: 'lens-left' })
  const pane = new THREE.MeshStandardMaterial()
  pane.userData.sky = true
  const cloth = new THREE.MeshStandardMaterial({ metalness: 0.1 })
  expect([paint, chrome, window, lens, pane, cloth].map(mirrorsLive)).toEqual([
    true,
    true,
    true,
    true,
    true,
    false,
  ])
  const shape = new THREE.BoxGeometry()
  const car = new THREE.Group()
  const body = new THREE.Mesh(shape, [paint, chrome])
  const badge = new THREE.InstancedMesh(shape, chrome, 2)
  body.add(badge, new THREE.SpotLight())
  car.add(body, new THREE.Mesh(shape, cloth))
  const parts = reflectiveParts(car)
  expect([...parts.keys()]).toEqual([paint, chrome])
  const drawn: THREE.Object3D[] = []
  for (const group of parts.values()) group.traverse((part) => drawn.push(part))
  expect(drawn.some((part) => part instanceof THREE.Light)).toBe(false)
  const [onBody, onBadge] = (parts.get(chrome)?.children ?? []) as THREE.Mesh[]
  expect(onBody?.material).toBe(chrome)
  expect(onBody?.geometry).toBe(shape)
  expect(onBadge).toBeInstanceOf(THREE.InstancedMesh)
  expect(body.children).toHaveLength(2)
  expect(body.material).toEqual([paint, chrome])
  expect(badge.parent).toBe(body)
})

test('pictures are sent a few at a time however fast they are taken', async () => {
  let idles = 0
  const sent: number[][] = []
  const picture = (size: number) => ({ image: { width: size, height: 256 } })
  const pictures = [640, 256, 256, 256, 256, 256, 256].map(picture)
  const pacing = {
    now: () => 0,
    idle: async () => {
      idles++
      sent.push([])
    },
  }
  const send = ({ image }: { image: { width: number } }) => sent.at(-1)?.push(image.width)
  expect(await sendInSlices(pictures, send, () => true, pacing)).toBe(true)
  expect(sent).toEqual([[640], [256, 256], [256, 256], [256, 256]])
  expect(await sendInSlices(pictures, send, () => idles < 6, pacing)).toBe(false)
  expect(sent.flat()).toHaveLength(8)
  expect(
    await sendInSlices(
      [{ image: undefined }],
      () => {},
      () => true,
      pacing,
    ),
  ).toBe(true)
})
