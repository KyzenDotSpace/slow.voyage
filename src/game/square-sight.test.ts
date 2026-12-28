import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { farGround } from './far-ground'
import { SquareSight, watchSquares } from './square-sight'
import { StaticGroup } from './static-group'
import { boundSteps, finished } from './steps'

function square(x: number, z: number, size: number, height = 10) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, height, size),
    new THREE.MeshBasicMaterial(),
  )
  mesh.position.set(x, 0, z)
  return mesh
}

function eye(yaw = 0) {
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3600)
  camera.position.set(0, 2, 0)
  camera.rotation.y = yaw
  camera.updateMatrixWorld()
  return camera
}

function seen(camera: THREE.Camera, mesh: THREE.Mesh) {
  const corner = new THREE.Vector3()
  const { array } = mesh.geometry.getAttribute('position')
  for (let at = 0; at < array.length; at += 3) {
    corner.fromArray(array, at).applyMatrix4(mesh.matrixWorld).project(camera)
    if (Math.abs(corner.x) <= 1 && Math.abs(corner.y) <= 1 && Math.abs(corner.z) <= 1) return true
  }
  return false
}

test('squares wholly outside the picture are left out, and none that shows is', () => {
  const group = new StaticGroup()
  for (let row = -4; row <= 12; row++)
    for (let column = -8; column <= 8; column++) group.add(square(column * 124, -row * 124, 124))
  group.updateMatrixWorld()
  const squares = new SquareSight([group])
  const meshes = group.children as THREE.Mesh[]
  const ball = new THREE.Frustum()
  let spared = 0
  for (let turn = 0; turn < 16; turn++) {
    const camera = eye((turn * Math.PI) / 8)
    ball.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    squares.aim(camera)
    for (const mesh of meshes) {
      if (seen(camera, mesh)) expect(mesh.visible).toBe(true)
      if (!mesh.visible && ball.intersectsObject(mesh)) spared++
    }
    squares.restore()
    expect(meshes.every((mesh) => mesh.visible)).toBe(true)
  }
  expect(spared).toBeGreaterThan(8)
})

test('a square that casts a shadow, is always drawn or is hidden already keeps its state', () => {
  const group = new THREE.Group()
  const [caster, always, hidden, plain] = [0, 1, 2, 3].map((at) => square(at * 50, 900, 40))
  if (!caster || !always || !hidden || !plain) throw new Error('No squares.')
  caster.castShadow = true
  always.frustumCulled = false
  hidden.visible = false
  const grove = new THREE.Group()
  grove.add(caster, always, hidden, plain)
  group.add(grove)
  group.updateMatrixWorld(true)
  const squares = new SquareSight([group])
  squares.aim(eye())
  expect([caster, always, hidden, plain].map((mesh) => mesh.visible)).toEqual([
    true,
    true,
    false,
    false,
  ])
  squares.restore()
  expect([caster, always, hidden, plain].map((mesh) => mesh.visible)).toEqual([
    true,
    true,
    false,
    true,
  ])
})

test('ground that the far view lowers still counts as seen where it ends up', () => {
  const group = new THREE.Group()
  const peak = square(0, -2000, 200)
  peak.position.y = 4000
  group.add(peak)
  group.updateMatrixWorld(true)
  const held = farGround.value.clone()
  const squares = new SquareSight([group])
  farGround.value.z = 5000
  squares.aim(eye())
  expect(peak.visible).toBe(false)
  farGround.value.z = 0
  squares.aim(eye())
  expect(peak.visible).toBe(true)
  squares.restore()
  farGround.value.copy(held)
})

test('the box of a grove holds every tree in it, turned any way', () => {
  const geometry = new THREE.BoxGeometry(4, 9, 2)
  const trees = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 300)
  const pose = new THREE.Object3D()
  for (let index = 0; index < 300; index++) {
    pose.position.set((index * 37) % 124, index % 7, (index * 53) % 124)
    pose.rotation.y = index
    pose.scale.setScalar(1 + (index % 5) / 4)
    pose.updateMatrix()
    trees.setMatrixAt(index, pose.matrix)
  }
  finished(boundSteps(trees))
  const { boundingBox } = trees
  if (!boundingBox) throw new Error('No box.')
  const corner = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  const { array } = geometry.getAttribute('position')
  for (let index = 0; index < 300; index++) {
    trees.getMatrixAt(index, matrix)
    for (let at = 0; at < array.length; at += 3)
      expect(boundingBox.containsPoint(corner.fromArray(array, at).applyMatrix4(matrix))).toBe(true)
  }
  expect(boundingBox.max.x - boundingBox.min.x).toBeLessThan(124 + 24)
})

test('the scene leaves squares out for each camera and puts them back after it', () => {
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  const ahead = square(0, -300, 100)
  const behind = square(0, 300, 100)
  group.add(ahead, behind)
  scene.add(group)
  scene.updateMatrixWorld(true)
  watchSquares(scene, [group])
  const look = (camera: THREE.Camera) => {
    Reflect.apply(scene.onBeforeRender, scene, [null, scene, camera])
    const shown = [ahead.visible, behind.visible]
    Reflect.apply(scene.onAfterRender, scene, [null, scene, camera])
    return shown
  }
  expect(look(eye())).toEqual([true, false])
  expect(look(eye(Math.PI))).toEqual([false, true])
  const alone = eye()
  alone.layers.set(5)
  expect(look(alone)).toEqual([true, true])
  expect([ahead.visible, behind.visible]).toEqual([true, true])
})
