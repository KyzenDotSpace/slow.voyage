import { expect, test } from 'bun:test'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { chaseFraming } from './camera'
import { Cast, fuseParts, standing } from './cast'
import { castShapes, castStep, castSteps, leanCast } from './far-cast'

const kinds = {
  man: 1.78,
  woman: 1.68,
  cattle: 1.78,
  bull: 1.84,
  elephant: 3.1,
  horse: 1.85,
  deer: 1.6,
  sheep: 0.95,
}
const focal = 1700 / 2 / Math.tan((chaseFraming.fov * Math.PI) / 360)

async function model(name: string) {
  const data = await Bun.file(
    new URL(`../assets/models/${name}.glb`, import.meta.url),
  ).arrayBuffer()
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
  fuseParts(scene)
  const meshes: THREE.SkinnedMesh[] = []
  scene.traverse((part) => {
    if (part instanceof THREE.SkinnedMesh) meshes.push(part)
  })
  const [mesh] = meshes
  if (!mesh || meshes.length > 1) throw new Error(`${name} is not one skinned mesh`)
  return { scene, mesh }
}

function outline(
  mesh: THREE.SkinnedMesh,
  geometry: THREE.BufferGeometry,
  turn: number,
  scale: number,
) {
  const fine = 4
  const size = Math.ceil(6 * scale * fine)
  const cells = new Uint8Array(size * size)
  const point = new THREE.Vector3()
  const order = geometry.getIndex()
  const at = (corner: number) => {
    mesh.getVertexPosition(order?.getX(corner) ?? 0, point).applyMatrix4(mesh.matrixWorld)
    return [
      (point.x * Math.cos(turn) + point.z * Math.sin(turn) + 3) * scale * fine,
      (point.y + 1) * scale * fine,
    ] as const
  }
  for (let corner = 0; order && corner < order.count; corner += 3) {
    const [a, b, c] = [at(corner), at(corner + 1), at(corner + 2)]
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (Math.abs(twice) < 1e-9) continue
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++)
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const v = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y + 0.5 - a[1])) / twice
        const w = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / twice
        if (v >= 0 && w >= 0 && v + w <= 1) cells[y * size + x] = 1
      }
  }
  const wide = Math.ceil(size / fine)
  const pixels = new Float32Array(wide * wide)
  for (const [cell, value] of cells.entries()) {
    const pixel =
      Math.floor(Math.floor(cell / size) / fine) * wide + Math.floor((cell % size) / fine)
    pixels[pixel] = (pixels[pixel] ?? 0) + value / (fine * fine)
  }
  return pixels
}

test('animals and people far away keep their outline and colours with a fraction of the triangles', async () => {
  await MeshoptSimplifier.ready
  const totals = [0, 0, 0]
  const lost: number[][] = [[], []]
  for (const [name, height] of Object.entries(kinds)) {
    const { scene, mesh } = await model(name)
    scene.scale.setScalar(height / standing(scene).height)
    scene.updateMatrixWorld(true)
    const span = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3())
    const steps = leanCast(mesh.geometry, Math.max(...span.toArray()))
    expect(steps).toHaveLength(3)
    expect(castShapes(mesh.geometry)).toBe(steps)
    const part = mesh.geometry.getAttribute('castPart')
    for (const [step, geometry] of steps.entries()) {
      const corners = geometry.getIndex()?.array ?? []
      totals[step] = (totals[step] ?? 0) + corners.length / 3
      expect(geometry.attributes).toBe(mesh.geometry.attributes)
      if (part)
        for (let corner = 0; corner < corners.length; corner += 3)
          for (const other of [1, 2])
            expect(part.getX(corners[corner + other] ?? 0)).toBe(part.getX(corners[corner] ?? 0))
      if (!step) continue
      const scale = focal / (castSteps.from[step - 1] ?? 1)
      for (const turn of [0, 0.8, Math.PI / 2]) {
        const full = outline(mesh, mesh.geometry, turn, scale)
        const lean = outline(mesh, geometry, turn, scale)
        let apart = 0
        let shown = 0
        for (const [pixel, value] of full.entries()) {
          shown += value
          apart += Math.abs(value - (lean[pixel] ?? 0))
        }
        lost[step - 1]?.push(apart / shown)
      }
    }
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  for (const [step, values] of lost.entries()) {
    expect(Math.max(...values)).toBeLessThan([0.08, 0.15][step] ?? 0)
    expect(mean(values)).toBeLessThan([0.03, 0.06][step] ?? 0)
  }
  const [full = 0, near = 0, far = 0] = totals
  expect(near).toBeLessThan(full * 0.45)
  expect(far).toBeLessThan(full * 0.32)
})

test('the slip of a far body stays under a third of a pixel at the finest picture', () => {
  for (const [step, slip] of castSteps.slip.entries())
    expect((slip * focal) / (castSteps.from[step] ?? 1)).toBeLessThan(0.3)
})

test('the step follows the distance with a margin against flicker', () => {
  const [first, second] = castSteps.from
  const { hysteresis } = castSteps
  expect(castStep(5, 0)).toBe(0)
  expect(castStep(first + hysteresis / 2, 0)).toBe(0)
  expect(castStep(first + hysteresis + 1, 0)).toBe(1)
  expect(castStep(first - hysteresis / 2, 1)).toBe(1)
  expect(castStep(second + hysteresis + 1, 0)).toBe(2)
  expect(castStep(5, 2)).toBe(0)
})

test('an actor takes the lean body when the camera is far, at once and without a new material', async () => {
  await MeshoptSimplifier.ready
  const { scene, mesh } = await model('deer')
  const steps = leanCast(mesh.geometry, 1.6)
  const cast = new Cast()
  const actor = Reflect.get(cast, 'actor') as (
    template: object,
    index: number,
  ) => { root: THREE.Object3D }
  const template = {
    scene,
    clips: [],
    scale: 1,
    reach: 2,
    pace: new Map(),
    base: 0,
    share: 1,
    order: 0,
  }
  const { root } = actor.call(cast, template, 0)
  Reflect.set(cast, 'used', new Map([[template, 1]]))
  const [crowd] = cast.crowded
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  const sun = new THREE.DirectionalLight()
  const materials = new Set<unknown>()
  const look = (distance: number) => {
    root.position.set(0, 0, -distance)
    cast.cull(camera, sun)
    const shown = (crowd?.children ?? []).filter(
      (part) => part.visible && part.name === 'crowd',
    ) as THREE.Mesh[]
    expect(shown.length).toBe(1)
    materials.add(shown[0]?.material)
    return steps.findIndex((step) => step.index === shown[0]?.geometry.index)
  }
  expect([10, 62, 70, 58, 50, 200, 118, 110, 5].map(look)).toEqual([0, 0, 1, 1, 0, 2, 2, 1, 0])
  expect(materials.size).toBe(1)
})
