import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import { originAlong, originLayout, originSteps, worldZ } from './origin'
import { Particles } from './particles'
import { Precipitation } from './precipitation'
import { closureLayout, closureVeil, RoadClosure } from './road-closure'
import { SkidMarks } from './tyre-trail'
import { defaults, World } from './world'

const far = 600_123.5

afterEach(() => {
  originSteps.value = 0
  Reflect.deleteProperty(globalThis, 'document')
})

test('particles live in the world frame and keep their place when the origin steps', () => {
  const particles = new Particles({ value: null })
  particles.setLevel('ultra')
  expect(particles.mesh.matrixWorldAutoUpdate).toBe(false)
  originSteps.value = Math.round(far / originLayout.step)
  const z = worldZ(far)
  expect(Math.abs(z)).toBeLessThan(originLayout.step)
  particles.emit(0, 1, 2, z, 0, 0, 0, 2, 1, 1, 0, new THREE.Color(), 1, 0)
  const data = (particles as unknown as { data: Float32Array }).data
  const before = data[2] ?? Number.NaN
  originSteps.value += 1
  particles.rebase(originLayout.step)
  expect((data[2] ?? Number.NaN) - before).toBeCloseTo(originLayout.step, 3)
  expect(originAlong() - (data[2] ?? Number.NaN)).toBeCloseTo(far, 2)
})

test('skid marks shift with the origin and carry on from where the tyre was', () => {
  const marks = new SkidMarks()
  expect(marks.mesh.matrixWorldAutoUpdate).toBe(false)
  originSteps.value = Math.round(far / originLayout.step)
  marks.trace(0, true, 1, 0, worldZ(far))
  marks.trace(0, true, 1, 0, worldZ(far + 1))
  expect(marks.written).toBe(1)
  const position = marks.mesh.geometry.getAttribute('position')
  const before = position.getZ(2)
  originSteps.value += 1
  marks.rebase(originLayout.step)
  expect(position.getZ(2) - before).toBeCloseTo(originLayout.step, 3)
  marks.trace(0, true, 1, 0, worldZ(far + 2))
  expect(marks.written).toBe(2)
  expect(position.getZ(4)).toBeCloseTo(position.getZ(2), 3)
})

test('rain and snow wrap around the camera in the world frame', () => {
  const scene = new THREE.Scene()
  const weather = new Precipitation(scene)
  expect(weather.rain.matrixWorldAutoUpdate).toBe(false)
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(4, 3, -far)
  originSteps.value = Math.round(far / originLayout.step)
  weather.update(camera, 720, 0, new THREE.Vector3())
  expect(weather.origin.value.z).toBeCloseTo(originAlong() - far, 6)
  expect(Math.abs(weather.origin.value.z)).toBeLessThan(originLayout.step)
  expect(originLayout.step % 64).toBe(0)
})

test('the closure is stored next to the wall and its veil reads the rebased wall', () => {
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ getContext: () => null, width: 0, height: 0 }),
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const world = new World({ ...defaults })
  const closure = new RoadClosure(world)
  originSteps.value = Math.round(far / originLayout.step)
  const wall = far - 100
  closure.update(wall, { x: world.road(far).x, s: far }, 0)
  expect(closureVeil.value[0]).toBeCloseTo(wall - originAlong(), 6)
  closure.group.updateMatrixWorld(true)
  const meshes: THREE.InstancedMesh[] = []
  closure.group.traverse((part) => {
    if (part instanceof THREE.InstancedMesh && part.count) meshes.push(part)
  })
  expect(meshes.length).toBeGreaterThan(0)
  const matrix = new THREE.Matrix4()
  for (const mesh of meshes)
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix)
      expect(Math.abs(matrix.elements[14])).toBeLessThan(2)
      matrix.premultiply(mesh.matrixWorld)
      expect(-matrix.elements[14]).toBeCloseTo(wall, 0)
    }
})

test('the fog behind the car starts just ahead of the rebased wall and stands in for the sheets while it draws', () => {
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ getContext: () => null, width: 0, height: 0 }),
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const world = new World({ ...defaults })
  const closure = new RoadClosure(world)
  originSteps.value = Math.round(far / originLayout.step)
  const wall = far - 100
  closure.update(wall, { x: world.road(far).x, s: far }, 0)
  const plane = closure.mistPlane(new THREE.Vector4())
  expect(plane.x).toBeCloseTo(-wall - closureLayout.veil.ahead, 3)
  expect(plane.y).toBeCloseTo(world.road(wall).y, 6)
  expect(plane.z).toBe(1)
  closure.veil(false)
  expect(closureVeil.value[3]).toBe(0)
  expect(closure.mistPlane(new THREE.Vector4()).z).toBe(0)
  closure.veil(true)
  expect(closureVeil.value[3]).toBe(1)
})
