import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { CastBones } from './cast'
import { CastSight } from './cast-sight'
import { random } from './world'

function scene(rng: () => number) {
  const camera = new THREE.PerspectiveCamera(30 + rng() * 60, 1.8, 0.1, 5000)
  camera.position.set(rng() * 40 - 20, 2 + rng() * 6, -900 + rng() * 40)
  camera.rotation.set(rng() - 0.5, rng() * 6.3, 0, 'YXZ')
  camera.updateMatrixWorld()
  const sun = new THREE.DirectionalLight()
  sun.target.position.set(camera.position.x, 0, camera.position.z - 15)
  sun.position.copy(sun.target.position).add(new THREE.Vector3(-60, 20 + rng() * 70, -40))
  const lens = sun.shadow.camera
  lens.left = lens.bottom = -75
  lens.right = lens.top = 75
  lens.far = 500
  lens.updateProjectionMatrix()
  sun.shadow.updateMatrices(sun)
  sun.updateMatrixWorld()
  sun.target.updateMatrixWorld()
  sun.shadow.updateMatrices(sun)
  return { camera, sun }
}

test('nobody who touches the picture or the shadow map is left out', () => {
  const rng = random(5)
  const sight = new CastSight()
  const view = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  const ball = new THREE.Sphere()
  const { WebGLCoordinateSystem } = THREE
  let kept = 0
  let spared = 0
  for (let round = 0; round < 40; round++) {
    const { camera, sun } = scene(rng)
    sight.aim(camera, sun)
    view.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      WebGLCoordinateSystem,
    )
    for (let look = 0; look < 200; look++) {
      ball.center.copy(camera.position)
      ball.center.x += rng() * 400 - 200
      ball.center.y += rng() * 8 - 4
      ball.center.z += rng() * 400 - 200
      ball.radius = 1 + rng() * 5
      const seen = sight.sees(ball.center, ball.radius)
      if (view.intersectsSphere(ball)) expect(seen).toBe(true)
      if (sun.shadow.getFrustum().intersectsSphere(ball))
        expect(sight.shades(ball.center, ball.radius)).toBe(true)
      if (seen) kept++
      else spared++
    }
  }
  expect(kept).toBeGreaterThan(100)
  expect(spared).toBeGreaterThan(kept)
})

test('bones match the plain skeleton and rest until they move', () => {
  const rng = random(9)
  const bones = Array.from({ length: 6 }, () => new THREE.Bone())
  const pose = () => {
    for (const bone of bones) {
      bone.position.set(rng(), rng(), rng())
      bone.rotation.set(rng() * 3, rng() * 3, rng() * 3)
      bone.scale.setScalar(0.5 + rng())
      bone.updateMatrixWorld()
    }
  }
  pose()
  const plain = new THREE.Skeleton(bones)
  const quick = new THREE.Skeleton(bones)
  const held = new CastBones(quick)
  pose()
  plain.update()
  quick.update()
  expect(quick.boneMatrices).toEqual(plain.boneMatrices)
  const before = [...(quick.boneMatrices ?? [])]
  pose()
  quick.update()
  expect([...(quick.boneMatrices ?? [])]).toEqual(before)
  held.stale = true
  quick.update()
  plain.update()
  expect(quick.boneMatrices).toEqual(plain.boneMatrices)
})
