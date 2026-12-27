import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MirrorWarmup, warmthPace } from './mirror-warmup'
import { SectionBatch } from './section-batch'
import { drawnParts, openDrive, QuietStart, quietPlan } from './start-order'

function deferred() {
  let release = () => {}
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  return { wait, release }
}

function recorded(log: string[], gone = () => false) {
  const step = (name: string) => async () => {
    log.push(`${name} begins`)
    await Promise.resolve()
    log.push(`${name} ends`)
  }
  return {
    compile: step('compile'),
    plant: step('plant'),
    settle: step('settle'),
    gone,
    draw: () => log.push('draw'),
    open: () => log.push('open'),
  }
}

test('the drive opens after its own shaders, planting and uploads, each finished before the next', async () => {
  const log: string[] = []
  expect(await openDrive(recorded(log))).toBe(true)
  expect(log).toEqual([
    'compile begins',
    'compile ends',
    'plant begins',
    'plant ends',
    'settle begins',
    'settle ends',
    'draw',
    'open',
  ])
})

test('the mirror starts only after the drive is open and its first frames are drawn', async () => {
  const log: string[] = []
  const quiet = deferred()
  const warmth = new MirrorWarmup(
    {
      prepare: () => log.push('mirror filter'),
      parts: () => [
        () => {
          log.push('mirror compile')
          return []
        },
      ],
    },
    { idle: () => quiet.wait, now: () => 0 },
  )
  expect(await openDrive(recorded(log))).toBe(true)
  expect(log.at(-1)).toBe('open')
  expect(warmth.stage).toBe('waiting')
  for (let frame = 1; frame <= warmthPace.frames; frame++) {
    expect(warmth.drawing).toBe(false)
    log.push(`frame ${frame}`)
    warmth.frame(frame / 60, false)
  }
  await Promise.resolve()
  expect(warmth.stage).toBe('asked')
  expect(log.some((entry) => entry.startsWith('mirror'))).toBe(false)
  quiet.release()
  await Bun.sleep(0)
  expect(warmth.stage).toBe('filling')
  warmth.frame(1, true)
  await Bun.sleep(0)
  expect(log.slice(log.indexOf('open'))).toEqual([
    'open',
    ...Array.from({ length: warmthPace.frames }, (_, index) => `frame ${index + 1}`),
    'mirror filter',
    'mirror compile',
  ])
})

test('a drive closed while loading neither draws nor opens', async () => {
  const log: string[] = []
  expect(await openDrive(recorded(log, () => true))).toBe(false)
  expect(log).not.toContain('draw')
  expect(log).not.toContain('open')
})

function visited(parts: THREE.Object3D) {
  const seen: THREE.Object3D[] = []
  parts.traverse((part) => seen.push(part))
  return seen
}

test('a road section asks for the program of its batch and never for one of its own', () => {
  const scene = new THREE.Scene()
  const material = new THREE.MeshStandardMaterial()
  const section = new THREE.Group()
  const shape = new THREE.BoxGeometry()
  shape.clearGroups()
  const mesh = new THREE.Mesh(shape, material)
  section.add(mesh)
  scene.add(section)
  const sections = new SectionBatch(scene)
  sections.adopt(mesh)
  sections.update()
  const asked = visited(drawnParts(scene))
  expect(asked).not.toContain(mesh)
  for (const batch of sections.drawn) expect(asked).toContain(batch)
  expect(sections.drawn).toHaveLength(1)
  sections.dispose()
  expect(visited(drawnParts(scene))).toContain(mesh)
})

test('hidden parts are asked for ahead, the lamps are counted once', () => {
  const scene = new THREE.Scene()
  const signal = new THREE.Mesh()
  signal.visible = false
  scene.add(signal, new THREE.PointLight())
  expect(visited(drawnParts(scene))).toContain(signal)
  const lamps: THREE.Object3D[] = []
  drawnParts(scene).traverseVisible((part) => lamps.push(part))
  expect(lamps).toHaveLength(0)
})

test('the cabin nobody sees yet is left for later with all its parts', () => {
  const scene = new THREE.Scene()
  const cabin = new THREE.Group()
  const seat = new THREE.Mesh()
  const body = new THREE.Mesh()
  cabin.add(seat)
  scene.add(cabin, body)
  expect(visited(drawnParts(scene, cabin))).toEqual([scene, body])
  expect(visited(drawnParts(scene))).toContain(seat)
  expect(visited(drawnParts(cabin))).toEqual([cabin, seat])
})

function quietly(pace: () => number) {
  let clock = 0
  const start = new QuietStart(
    pace,
    () => clock,
    async (time) => {
      clock += time
    },
  )
  return { start, time: () => clock }
}

test('nothing waits on the start screen and everything waits for the first ten seconds', async () => {
  const { start, time } = quietly(() => 1 / 60)
  await start.over()
  expect(time()).toBe(0)
  start.begin()
  await Promise.all([start.over(), start.over()])
  expect(time()).toBe(quietPlan.seconds * 1000)
  start.begin()
  await start.over()
  expect(time()).toBe(quietPlan.seconds * 1000)
})

test('a drive that stays slow gets the programs of the lower quality early', async () => {
  const slow = quietly(() => 1 / 25)
  slow.start.begin()
  await slow.start.over()
  expect(slow.time()).toBe(quietPlan.poll * quietPlan.patience)
  const paces = [1 / 20, 1 / 20, 1 / 60]
  const hitch = quietly(() => paces.shift() ?? 1 / 60)
  hitch.start.begin()
  await hitch.start.over()
  expect(hitch.time()).toBe(quietPlan.seconds * 1000)
})
