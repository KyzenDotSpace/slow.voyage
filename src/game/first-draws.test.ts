import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Crowd, crowdDepth } from './crowd'
import {
  drawAlone,
  drawables,
  drawInto,
  FirstDraws,
  Introductions,
  introduction,
  introductions,
  unveiled,
} from './first-draws'
import { filterPace } from './mirror-filter'
import { probeDetail, ReflectionProbe } from './reflection-probe'
import { shadowTwins } from './shadow-twins'

const box = new THREE.BoxGeometry()

function stage(render: (scene: THREE.Scene, camera: THREE.Camera) => void = () => {}) {
  const programs = new Map<unknown, { currentProgram: { id: number } }>()
  let target: THREE.WebGLRenderTarget | null = null
  return {
    render,
    autoClear: true,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    toneMapping: THREE.ACESFilmicToneMapping as THREE.ToneMapping,
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    properties: {
      get: (material: unknown) => {
        const held = programs.get(material) ?? { currentProgram: { id: programs.size } }
        programs.set(material, held)
        return held
      },
    },
    initRenderTarget: () => {},
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
  }
}

test('every kind of drawing is new once, a few at a time', () => {
  const scene = new THREE.Scene()
  const same = new THREE.MeshBasicMaterial()
  scene.add(new THREE.Mesh(box, same), new THREE.Mesh(box, same))
  for (let index = 0; index < 4; index++)
    scene.add(new THREE.Mesh(box, new THREE.MeshBasicMaterial()))
  const unseen = new THREE.Mesh(box, new THREE.MeshBasicMaterial())
  unseen.visible = false
  scene.add(unseen, new THREE.InstancedMesh(box, same, 0))
  const meeting = new FirstDraws()
  const camera = new THREE.PerspectiveCamera()
  const found: number[] = []
  for (let round = 0; round < 5; round++)
    found.push(meeting.fresh(stage() as never, scene, camera).length)
  expect(introduction.parts).toBe(2)
  expect(found.reduce((sum, count) => sum + count)).toBeLessThanOrEqual(6)
  expect(Math.max(...found)).toBe(2)
  expect(found.at(-1)).toBe(0)
})

test('a part drawn alone leaves everything as it was', () => {
  const scene = new THREE.Scene()
  const light = new THREE.DirectionalLight()
  const empty = new THREE.InstancedMesh(box.clone(), new THREE.MeshBasicMaterial(), 3)
  empty.count = 0
  empty.geometry.setDrawRange(0, 0)
  const other = new THREE.Mesh(box, new THREE.MeshBasicMaterial())
  scene.add(light, empty, other)
  const camera = new THREE.PerspectiveCamera()
  camera.layers.enable(3)
  const { mask } = camera.layers
  const renderer = stage((_, seen) => {
    expect(empty.layers.test(seen.layers)).toBe(true)
    expect(light.layers.test(seen.layers)).toBe(true)
    expect(other.layers.test(seen.layers)).toBe(false)
    expect(empty.count).toBe(1)
    expect(empty.geometry.drawRange.count).toBe(1)
    expect(renderer.autoClear).toBe(false)
    expect(renderer.shadowMap.autoUpdate).toBe(false)
  })
  drawAlone(renderer as never, scene, camera, [empty])
  expect.assertions(7 + 8)
  expect(empty.count).toBe(0)
  expect(empty.geometry.drawRange.count).toBe(0)
  expect(empty.frustumCulled).toBe(true)
  expect(empty.layers.mask).toBe(1)
  expect(light.layers.mask).toBe(1)
  expect(camera.layers.mask).toBe(mask)
  expect(renderer.autoClear).toBe(true)
  expect(renderer.shadowMap.autoUpdate).toBe(true)
})

test('a crowd nobody stands in yet is drawn once ahead, in the picture and in the shadow', () => {
  const shape = new THREE.BufferGeometry()
  const corners = (size: number) => new THREE.BufferAttribute(new Float32Array(3 * size), size)
  shape.setAttribute('position', corners(3))
  shape.setAttribute('skinIndex', corners(4))
  const weights = corners(4)
  shape.setAttribute('skinWeight', weights)
  for (let corner = 0; corner < 3; corner++) weights.setX(corner, 1)
  shape.setIndex([0, 1, 2])
  const source = new THREE.SkinnedMesh(shape, new THREE.MeshStandardMaterial())
  source.bind(new THREE.Skeleton([new THREE.Bone()]), new THREE.Matrix4())
  const crowd = new Crowd(source as never, crowdDepth())
  crowd.begin()
  crowd.end()
  const scene = new THREE.Scene()
  for (const group of [crowd.group, shadowTwins(crowd.group)]) {
    const parts = drawables(group)
    const counts = () =>
      parts.map(({ geometry }) => (geometry as THREE.InstancedBufferGeometry).instanceCount)
    expect(counts()).toEqual([0, 0])
    scene.add(group)
    let drawn: number[] = []
    const renderer = stage(() => {
      for (const part of parts as THREE.SkinnedMesh[])
        if (part.boundingSphere === null) part.computeBoundingSphere()
      drawn = counts()
    })
    unveiled(group, () => drawAlone(renderer as never, scene, new THREE.PerspectiveCamera(), parts))
    expect(drawn).toEqual([1, 1])
    expect(counts()).toEqual([0, 0])
  }
  crowd.dispose()
})

test('hidden parts are shown for one drawing only', () => {
  const group = new THREE.Group()
  const part = new THREE.Mesh(box)
  part.visible = false
  group.add(part)
  unveiled(group, () => expect(part.visible).toBe(true))
  expect(part.visible).toBe(false)
  expect(drawables(group)).toEqual([part])
})

test('a first drawing touches one pixel of its target', () => {
  const renderer = stage()
  const target = new THREE.WebGLRenderTarget(64, 64)
  drawInto(target, renderer, () => {
    expect(renderer.getRenderTarget()).toBe(target)
    expect(target.scissorTest).toBe(true)
    expect(target.scissor.toArray()).toEqual([0, 0, 1, 1])
  })
  expect(renderer.getRenderTarget()).toBeNull()
  expect(target.scissorTest).toBe(false)
  expect(target.scissor.toArray()).toEqual([0, 0, 64, 64])
})

test('the mirror meets the world a few parts a frame before it is filled', () => {
  const scene = new THREE.Scene()
  for (let index = 0; index < 5; index++)
    scene.add(new THREE.Mesh(box, new THREE.MeshBasicMaterial()))
  const layers: number[] = []
  const renderer = stage((_, camera) => layers.push(camera.layers.mask))
  const probe = new ReflectionProbe(renderer as never)
  const introduced = 1 << introduction.layer
  for (let frame = 0; frame < 4; frame++)
    probe.update(renderer as never, scene, new THREE.Vector3(), [])
  expect(layers).toEqual([introduced, introduced, introduced])
  expect(probe.ready).toBe(false)
  for (let frame = 0; frame < 200 && !probe.ready; frame++)
    probe.update(renderer as never, scene, new THREE.Vector3(), [])
  expect(probe.ready).toBe(true)
  expect(layers.slice(3).some((mask) => mask === introduced)).toBe(false)
})

test('the mirror meets the whole world behind the loading screen and then fills at once', () => {
  const scene = new THREE.Scene()
  for (let index = 0; index < 5; index++)
    scene.add(new THREE.Mesh(box, new THREE.MeshBasicMaterial()))
  const sky = new THREE.Mesh(box, new THREE.MeshBasicMaterial())
  scene.add(sky)
  const layers: number[] = []
  const renderer = stage((shown, camera) => {
    layers.push(camera.layers.mask)
    if (shown === scene) expect(sky.visible).toBe(false)
  })
  const probe = new ReflectionProbe(renderer as never)
  probe.meetAll(renderer as never, scene, [sky])
  probe.meetAll(renderer as never, scene, [sky])
  expect(layers).toEqual([1 << introduction.layer])
  expect(sky.visible).toBe(true)
  let frames = 0
  while (!probe.ready && frames < 100) {
    probe.update(renderer as never, scene, new THREE.Vector3(), [sky])
    frames++
  }
  expect(frames).toBe(6 * probeDetail.bands + filterPace.frames - 1)
  expect(layers.slice(1)).not.toContain(1 << introduction.layer)
})

test('a late part is drawn into the mirror only after the scene has let go of it', () => {
  const calls: string[] = []
  const renderer = stage(() => calls.push('drawn'))
  const probe = new ReflectionProbe(renderer as never, probeDetail.size, () => calls.push('let go'))
  const late = new THREE.Mesh(box, new THREE.MeshBasicMaterial())
  probe.introduce(renderer as never, new THREE.Scene().add(late), [late])
  expect(calls).toEqual(['let go', 'drawn'])
})

test('a batch casts its first shadow through a twin that shares its parts', () => {
  const batch = new THREE.BatchedMesh(1, 24, 36, new THREE.MeshStandardMaterial())
  batch.addInstance(batch.addGeometry(box))
  batch.castShadow = true
  const root = new THREE.Group().add(batch)
  const twin = shadowTwins(root).children[0] as THREE.BatchedMesh
  expect(twin.isBatchedMesh).toBe(true)
  expect(twin.material).toBeInstanceOf(THREE.MeshDepthMaterial)
  expect(twin.geometry).toBe(batch.geometry)
  expect(twin.instanceCount).toBe(1)
  expect(batch.material).toBeInstanceOf(THREE.MeshStandardMaterial)
  expect(batch.parent).toBe(root)
})

test('first draws after the start are spread over frames however fast they run', async () => {
  const done: number[] = []
  let frame = 0
  const line = new Introductions(async () => {
    frame++
  })
  const jobs = Array.from({ length: 5 }, () => () => done.push(frame))
  expect(await line.add(jobs, () => true)).toBe(true)
  expect(done).toEqual([1, 1, 2, 2, 3])
  expect(introduction.parts).toBe(2)
  done.length = 0
  expect(await line.add(jobs, () => done.length < 2)).toBe(false)
  expect(done).toHaveLength(2)
})

test('several groups share the two first draws of a frame and urgent ones go first', async () => {
  const done: string[] = []
  let frame = 0
  const line = new Introductions(async () => {
    frame++
  })
  const jobs = (name: string, count: number) =>
    Array.from({ length: count }, () => () => done.push(`${name}${frame}`))
  const calm = line.add(jobs('calm', 3), () => true)
  const other = line.add(jobs('other', 1), () => true)
  const urgent = line.add(jobs('urgent', 3), () => true, 'urgent')
  line.hold()
  expect(line.pressing).toBe(true)
  expect(await Promise.all([calm, other, urgent])).toEqual([true, true, true])
  expect(line.pressing).toBe(false)
  expect(done).toEqual(['urgent1', 'urgent1', 'urgent2', 'calm2', 'calm3', 'calm3', 'other4'])
})

test('every friend is on the road before any of them is drawn for the mirror', async () => {
  const done: string[] = []
  const line = new Introductions(async () => {})
  const jobs = (name: string) => Array.from({ length: 4 }, () => () => done.push(name))
  const arrive = async (name: string) => {
    await line.add(jobs(`${name} road`), () => true)
    await line.add(jobs(`${name} mirror`), () => true, 'last')
  }
  const first = arrive('one')
  while (!done.includes('one mirror')) await Promise.resolve()
  await Promise.all([first, ...['two', 'three', 'nine'].map(arrive)])
  const began = done.indexOf('two road')
  const after = done.slice(began)
  expect(done.slice(0, began).filter((name) => name === 'one mirror').length).toBeLessThan(4)
  expect(after.slice(0, 12).every((name) => name.endsWith('road'))).toBe(true)
  expect(after.slice(12).every((name) => name.endsWith('mirror'))).toBe(true)
  expect(done).toHaveLength(32)
})

test('a frame in which the mirror meets something new draws nothing else for the first time', async () => {
  const done: number[] = []
  let frame = 0
  const line = new Introductions(async () => {
    if (++frame === 2) line.hold()
  })
  const jobs = Array.from({ length: 4 }, () => () => done.push(frame))
  await line.add(jobs, () => true)
  expect(done).toEqual([1, 1, 3, 3])
})

test('the mirror waits while traffic is drawn for the first time', async () => {
  const scene = new THREE.Scene().add(new THREE.Mesh(box, new THREE.MeshBasicMaterial()))
  let drawn = 0
  const renderer = stage(() => drawn++)
  const probe = new ReflectionProbe(renderer as never)
  const meet = () => probe.update(renderer as never, scene, new THREE.Vector3(), [])
  const native = globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame = ((run: FrameRequestCallback) =>
    setTimeout(() => run(0))) as never
  try {
    const urgent = introductions.add([() => {}], () => true, 'urgent')
    meet()
    expect(drawn).toBe(0)
    await urgent
    meet()
    expect(drawn).toBe(1)
  } finally {
    globalThis.requestAnimationFrame = native
  }
})

test('a first draw that fails does not hold up the others', async () => {
  const done: string[] = []
  const line = new Introductions(async () => {})
  const failing = line.add(
    [
      () => {
        throw new Error('lost')
      },
      () => done.push('never'),
    ],
    () => true,
  )
  const next = line.add([() => done.push('next')], () => true)
  expect(await Promise.all([failing, next])).toEqual([true, true])
  expect(done).toEqual(['next'])
})
