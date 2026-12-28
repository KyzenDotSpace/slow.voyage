import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { DrivingCamera } from './camera'
import { cinemaLook } from './cinema'
import {
  bodySmear,
  expose,
  Shutter,
  shutterLook,
  shutterTaps,
  smearGain,
  speedSmear,
} from './shutter'
import { Suspension } from './suspension'
import { defaults, World } from './world'

const kmh = (value: number) => value / 3.6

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
    const tests = source.split('probe >= gate && probe <= brim && probe * fall + ').length - 1
    expect(tests).toBe(3)
    expect(source.indexOf('ahead = probe >= gate')).toBeLessThan(source.indexOf('gathered += '))
    for (const part of source.split('gathered += ').slice(0, -1))
      expect(part.trimEnd().endsWith('if (keep) {')).toBe(true)
  }
})

test('a pole keeps the sea and sky far behind it out of its blur, while the ground and rails still streak', () => {
  const { nearer, farther, slack } = shutterLook
  const kept = (pixel: number, point: number) =>
    point >= pixel * nearer - slack && point <= pixel * farther + slack
  for (const pole of [4, 12, 30]) {
    for (const behind of [pole * 2 + 1, 120, 900, 3600]) {
      expect(kept(pole, behind)).toBe(false)
      expect(kept(behind, pole)).toBe(false)
    }
  }
  const passed = ((kmh(200) / 60) * shutterLook.angle * smearGain(1, 1)) / 2
  for (let distance = 1.5; distance < 200; distance *= 1.2) {
    expect(kept(distance, distance + passed)).toBe(true)
    expect(kept(distance, distance - passed)).toBe(true)
  }
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('float brim = edge.y / (0.50 - point.z * 1.75) + edge.x;')
    expect(source.split('probe >= gate && probe <= brim')).toHaveLength(4)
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
      expect(probe <= gate).toBe(metres <= reach)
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

function exposed(speed: number, offroad: boolean) {
  const world = new World({ ...defaults })
  world.road = () => ({ x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 })
  world.surface = () => ({ height: 0, slopeX: 0, slopeS: 0, onRoad: !offroad, sand: false })
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const shutter = new Shutter()
  const suspension = new Suspension(world)
  const car = new THREE.Group()
  const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: kmh(speed), offroad }
  const edge = speedSmear(subject.speed, shutterLook.angle)
  const flow = (matrix: THREE.Matrix4, spot: THREE.Vector3) => {
    const seen = spot.clone().applyMatrix4(camera.matrixWorldInverse)
    const now = spot.clone().project(camera)
    const last = seen.applyMatrix4(matrix)
    return (Math.hypot(last.x - now.x, last.y - now.y) / 2) * shutterLook.angle
  }
  let body = 0
  let ground = Number.POSITIVE_INFINITY
  for (let step = 0; step < 240; step++) {
    subject.s += subject.speed / 60
    view.update(subject, world, 'chase', 1 / 60)
    camera.updateMatrixWorld()
    car.position.set(0, 0, -subject.s)
    car.updateMatrixWorld()
    shutter.track(car, 0, 0.95, 2.3, 2.2, 2, suspension)
    shutter.sample(camera, shutterLook.angle)
    if (step < 120) continue
    for (const x of [-0.9, 0.9])
      for (const y of [0.4, 1.3])
        for (const z of [-2, 2]) {
          const smear =
            flow(shutter.subjectClip, new THREE.Vector3(x, y, z - subject.s)) * bodySmear(edge)
          body = Math.max(
            body,
            smear > 0.0004 ? Math.min(smear, cinemaLook.rushReach * shutterLook.bodyReach) : 0,
          )
        }
    ground = Math.min(
      ground,
      flow(shutter.previousClip, new THREE.Vector3(5, 0, -4 - subject.s)) * smearGain(1, edge),
    )
  }
  return { body: body * 1920, ground: Math.min(ground, 0.1) * 1920 }
}

test.each([60, 130, 200])(
  'at %i km/h the car stays sharp on tarmac and dirt while the roadside streaks',
  (speed) => {
    for (const offroad of [false, true]) {
      const { body, ground } = exposed(speed, offroad)
      expect(body).toBeLessThan(1)
      expect(ground).toBeGreaterThan(speed * 0.14)
    }
  },
)

test('the roadside streak grows with speed and the blur of the car itself is gone by highway speed', () => {
  expect(exposed(130, false).ground).toBeGreaterThan(exposed(60, false).ground * 1.5)
  expect(exposed(200, false).ground).toBeGreaterThan(exposed(130, false).ground)
  expect(bodySmear(0)).toBe(1)
  expect(bodySmear(speedSmear(kmh(130), 0.5))).toBe(0)
  expect(bodySmear(speedSmear(kmh(200), 0.5))).toBe(0)
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('float loose = clamp(1.0 - rushEdge / 0.30, 0.0, 1.0);')
    expect(source).toContain('if (!spun && loose > 0.0 && drift.w > 0.0)')
  }
})
