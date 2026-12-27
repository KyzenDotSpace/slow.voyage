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
    expect(source).toContain('for (int left = count; left > 0; left -= 2) {')
    expect(source).toContain('vec2 stride = smear / float(count);')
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
    expect(source).toContain('float overhead = aside < 2.0 ? local.y + 0.11 : 1000.0;')
    const tests = source.split('probe >= gate && probe * fall + ').length - 1
    expect(tests).toBe(3)
    expect(source.indexOf('ahead = probe >= gate')).toBeLessThan(source.indexOf('gathered += '))
    for (const part of source.split('gathered += ').slice(0, -1))
      expect(part.trimEnd().endsWith('if (keep) {')).toBe(true)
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

test('the straight line test for a tap agrees with the real depth and height it stands for', () => {
  const source = expose('source', 'sight', 'depthValue')
  for (const line of [
    'float brink = slope.x + slope.y;',
    'vec2 edge = vec2(-brink, 1.0) * (0.5 / slope.x);',
    'float gate = reach > 0.0 ? edge.y / reach + edge.x : -1.0;',
    'vec2 across = 2.0 * rise.xy * vec2(unprojection[0].x, unprojection[1].y);',
    'float level = dot(rise.xy, unprojection[3].xy) - rise.z - 0.5 * (across.x + across.y);',
    'float under = subjectFrame[3].y - overhead;',
    'float fall = under * (2.0 * slope.x);',
    'float lift = dot(across, spot) + (level + under * brink);',
    'probe = texture2D(depth, spot).x - 1.0;',
    'probe = texture2D(depth, middle).x - 1.0;',
    'float climb = dot(across, stride);',
    'float between = lift + climb;',
    'float hop = climb * 2.0;',
  ])
    expect(source).toContain(line)
  const camera = new THREE.PerspectiveCamera(58, 1.7, 0.1, 2600)
  camera.setViewOffset(1000, 600, 13, -7, 1000, 600)
  camera.position.set(3, 4, 9)
  camera.lookAt(0, 1, -20)
  camera.updateMatrixWorld()
  const subject = new THREE.Matrix4().makeRotationY(0.3).setPosition(1, 0.4, -2).invert()
  const frame = new THREE.Matrix4().multiplyMatrices(subject, camera.matrixWorld)
  const u = camera.projectionMatrixInverse.elements as number[]
  const f = frame.elements as number[]
  const at = (list: number[], index: number) => list[index] as number
  const slope = [at(u, 11), at(u, 15)] as const
  const brink = slope[0] + slope[1]
  const edge = [(-brink * 0.5) / slope[0], 0.5 / slope[0]] as const
  const rise = [at(f, 1), at(f, 5), at(f, 9)] as const
  const across = [2 * rise[0] * at(u, 0), 2 * rise[1] * at(u, 5)] as const
  const level = rise[0] * at(u, 12) + rise[1] * at(u, 13) - rise[2] - 0.5 * (across[0] + across[1])
  let near = 0
  let high = 0
  for (let index = 0; index < 4000; index++) {
    const spot = [(index * 0.6180339) % 1, (index * 0.7548777) % 1] as const
    const metres = 0.4 + 900 * ((index * 0.5698403) % 1) ** 4
    const probe =
      new THREE.Vector3(0, 0, -metres).applyMatrix4(camera.projectionMatrix).z * 0.5 - 0.5
    const seen = new THREE.Vector3(spot[0] * 2 - 1, spot[1] * 2 - 1, probe * 2 + 1).applyMatrix4(
      camera.projectionMatrixInverse,
    )
    const height = seen.clone().applyMatrix4(frame).y
    for (const reach of [0.5, 3, 40]) {
      if (Math.abs(metres - reach) < 0.01) continue
      const gate = edge[1] / reach + edge[0]
      expect(probe >= gate).toBe(metres >= reach)
      if (metres >= reach) near++
    }
    for (const overhead of [0.11, 1.4, shutterLook.ceiling]) {
      if (Math.abs(height - overhead) < 0.02) continue
      const under = at(f, 13) - overhead
      const lift = across[0] * spot[0] + across[1] * spot[1] + level + under * brink
      expect(probe * under * 2 * slope[0] + lift <= 0).toBe(height <= overhead)
      if (height <= overhead) high++
    }
  }
  expect(near).toBeGreaterThan(1000)
  expect(high).toBeGreaterThan(1000)
})
