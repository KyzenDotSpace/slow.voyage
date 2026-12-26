import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { cinemaLook } from './cinema'
import { expose, Shutter, shutterLook, shutterTaps } from './shutter'
import { Suspension } from './suspension'
import { defaults, World } from './world'

test('the shutter never stays open longer than half a frame, like a 180 degree film shutter', () => {
  const shutter = new Shutter()
  const camera = new THREE.PerspectiveCamera()
  camera.updateMatrixWorld()
  shutter.sample(camera, 0.7)
  expect(shutter.sample(camera, 0.7)).toBe(shutterLook.angle)
  expect(shutterLook.angle).toBe(0.5)
  expect(shutter.sample(camera, 0.3)).toBe(0.3)
  expect(shutter.sample(camera, 0)).toBe(0)
})

test('a smear is never longer than a small share of the screen', () => {
  expect(cinemaLook.rushReach).toBeLessThanOrEqual(0.1)
})

test('taps sit no further apart than the spacing until the cap, so a smear never splits into copies', () => {
  for (let pixels = 0; pixels <= shutterLook.spacing * shutterLook.most; pixels += 0.5) {
    const taps = shutterTaps(pixels)
    expect(taps).toBeGreaterThanOrEqual(shutterLook.fewest)
    expect(pixels / taps).toBeLessThanOrEqual(shutterLook.spacing + 1e-9)
  }
  expect(shutterTaps(10000)).toBe(shutterLook.most)
  const longest = cinemaLook.rushReach * 3840
  expect(longest / shutterTaps(longest)).toBeLessThan(12)
})

test('the smear spreads its taps by its length in pixels, jitters them per pixel and has no cutoff', () => {
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('textureSize(')
    expect(source).toContain('if (i >= count) break;')
    expect(source).toContain('grain(gl_FragCoord.xy)')
    expect(source).toContain('if (travel > 0.00055) {')
    expect(source).not.toContain('travel < 0.60')
    expect(source).toContain('vec3 gathered = vec3(0.0);')
  }
})

test('beside the car, road blur ignores anything standing higher than the road itself', () => {
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('float overhead = beside ? local.y + 0.11 : 1000.0;')
    const rejected = source.indexOf('step(dot(rise, seen) / dot(away, seen), overhead)')
    expect(rejected).toBeGreaterThan(-1)
    expect(rejected).toBeLessThan(source.indexOf('gathered += '))
  }
})

test('the height read for a blur sample is its real height above the road under the car', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500)
  camera.position.set(3, 9, 4)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const subject = new THREE.Matrix4().makeRotationY(0.4).setPosition(1, 0.5, -2).invert()
  const frame = new THREE.Matrix4().multiplyMatrices(subject, camera.matrixWorld)
  const rows = camera.projectionMatrixInverse.clone().transpose()
  const rise = new THREE.Vector4()
    .fromArray(frame.clone().transpose().elements, 4)
    .applyMatrix4(rows)
  const away = new THREE.Vector4().fromArray(rows.elements, 12)
  for (const point of [new THREE.Vector3(0.4, 1.2, -0.6), new THREE.Vector3(-1.5, 0.5, 1)]) {
    const clip = point.clone().project(camera)
    const seen = new THREE.Vector4(clip.x, clip.y, clip.z, 1)
    expect(rise.dot(seen) / away.dot(seen)).toBeCloseTo(point.clone().applyMatrix4(subject).y, 4)
  }
})

test('the still box holds mirrors that reach past the listed body width', () => {
  const shutter = new Shutter()
  const suspension = new Suspension(new World({ ...defaults }))
  const width = 0.95
  shutter.track(new THREE.Group(), 0, width, 2.3, 2.2, 2, suspension)
  expect(shutter.bounds.x).toBeGreaterThanOrEqual(width + 0.3)
  expect(shutter.bounds.z).toBeGreaterThanOrEqual(2.3 + 0.4)
})

test('the blur runs on through a step of the origin as if the origin had stayed', () => {
  const suspension = new Suspension(new World({ ...defaults }))
  const drive = (shift: number) => {
    const shutter = new Shutter()
    const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500)
    const car = new THREE.Group()
    const frame = (z: number, offset: number) => {
      car.position.set(0.3, 0.4, z)
      camera.position.set(0.8, 2.4, z + offset + 6)
      camera.lookAt(0.3, 1, z + offset - 10)
      camera.updateMatrixWorld()
      shutter.track(car, offset, 0.95, 2.3, 2.2, 1.6, suspension)
      return shutter.sample(camera, 0.4)
    }
    frame(-1023.4, 0)
    if (shift) shutter.rebase(shift)
    return { open: frame(-1024.3, shift), shutter }
  }
  const still = drive(0)
  const stepped = drive(1024)
  expect(still.open).toBe(0.4)
  expect(stepped.open).toBe(0.4)
  const point = new THREE.Vector3(0.6, -0.4, -7)
  for (const name of ['previousClip', 'subjectClip'] as const) {
    const before = point.clone().applyMatrix4(still.shutter[name])
    const after = point.clone().applyMatrix4(stepped.shutter[name])
    expect(after.distanceTo(before)).toBeLessThan(1e-6)
  }
})
