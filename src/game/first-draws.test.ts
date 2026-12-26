import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  drawAlone,
  drawables,
  drawInto,
  FirstDraws,
  fewAFrame,
  introduction,
  unveiled,
} from './first-draws'
import { ReflectionProbe } from './reflection-probe'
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
  const probe = new ReflectionProbe()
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
  const next = async () => {
    frame++
  }
  const jobs = Array.from({ length: 5 }, () => () => done.push(frame))
  expect(await fewAFrame(jobs, () => true, next)).toBe(true)
  expect(done).toEqual([1, 1, 2, 2, 3])
  expect(introduction.parts).toBe(2)
  done.length = 0
  expect(await fewAFrame(jobs, () => done.length < 2, next)).toBe(false)
  expect(done).toHaveLength(2)
})
