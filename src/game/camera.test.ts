import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { cameraSlope, cameraSwing, chaseFraming, DrivingCamera, judder } from './camera'
import { bodyFootprint } from './car-bodies'
import { Director } from './director'
import { doorEye, driverEye, hoodEye } from './driver-eye'
import { hillGrade, swellGrade } from './field'
import { renderedGround } from './ground-fixture'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { createVehicleModel } from './model'
import { antilock } from './tires'
import { vehicleMetrics } from './vehicles'
import { defaults, vehicles, World } from './world'

function fixture(aspect = 16 / 9) {
  const world = new World({ ...defaults })
  const road = world.road(0)
  const camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const subject = { x: road.x, y: road.y, s: 0, yaw: road.yaw, speed: 0 }
  view.update(subject, world, 'chase', 1 / 60)
  return { world, camera, view, subject }
}

test('controller look holds bonnet angles while active and recenters when released', () => {
  const { view, subject, world } = fixture()
  view.update(subject, world, 'bonnet', 1 / 60)
  for (let i = 0; i < 60; i++) {
    view.controllerLook({ x: 1, y: 1, zoom: 0 }, 'bonnet', 1 / 60)
    view.update(subject, world, 'bonnet', 1 / 60)
  }
  expect(view.yaw).toBe(1.55)
  expect(view.pitch).toBe(0.65)
  for (let i = 0; i < 120; i++) {
    view.controllerLook({ x: 0, y: 0, zoom: 0 }, 'bonnet', 1 / 60)
    view.update(subject, world, 'bonnet', 1 / 60)
  }
  expect(Math.abs(view.yaw)).toBeLessThan(0.001)
  expect(Math.abs(view.pitch)).toBeLessThan(0.001)
})

test('controller orbit respects pointer ownership, zoom bounds and elapsed time', () => {
  for (const fps of [30, 60, 120]) {
    const { view } = fixture()
    for (let i = 0; i < fps; i++) view.controllerLook({ x: 0.5, y: 0, zoom: 1 }, 'chase', 1 / fps)
    expect(view.yaw).toBeCloseTo(0.85, 8)
    expect(view.zoom).toBe(0.72)
    view.beginDrag(1, 0, 0, 'chase')
    view.controllerLook({ x: 1, y: 1, zoom: -1 }, 'chase', 0.05)
    expect(view.yaw).toBeCloseTo(0.85, 8)
    expect(view.zoom).toBe(0.72)
  }
})

test('camera gestures keep pointer ownership and bound look and zoom', () => {
  const { view } = fixture()
  expect(view.beginDrag(1, 400, 300, 'chase')).toBe(true)
  expect(view.beginDrag(2, 400, 300, 'chase')).toBe(false)
  expect(view.moveDrag(2, 600, 500, 800, 600)).toBe(false)
  expect(view.moveDrag(1, 600, 200, 800, 600)).toBe(true)
  expect(view.yaw).toBeCloseTo(-Math.PI / 2)
  expect(view.pitch).toBeCloseTo(Math.PI / 6)
  expect(view.endDrag(2)).toBe(false)
  expect(view.endDrag(1)).toBe(true)
  view.scroll(-1e6, 'chase')
  view.scroll(-1e6, 'chase')
  expect(view.zoom).toBe(0.72)
  for (let i = 0; i < 5; i++) view.scroll(1e6, 'chase')
  expect(view.zoom).toBe(2.6)
  expect(view.scroll(100, 'bonnet')).toBe(false)
  view.center()
  expect([view.yaw, view.pitch, view.zoom]).toEqual([0, 0, 1])
})

test('bonnet look recenters after release without changing vehicle heading', () => {
  const { view, world, subject } = fixture()
  view.update(subject, world, 'bonnet', 1 / 60)
  view.beginDrag(7, 400, 300, 'bonnet')
  view.moveDrag(7, -1000, -1000, 800, 600)
  expect(view.yaw).toBe(1.55)
  view.update(subject, world, 'bonnet', 1 / 60)
  expect(view.yaw).toBe(1.55)
  view.endDrag(7)
  const yaw = subject.yaw
  for (let i = 0; i < 180; i++) view.update(subject, world, 'bonnet', 1 / 60)
  expect(Math.abs(view.yaw) + Math.abs(view.pitch)).toBeLessThan(1e-6)
  expect(subject.yaw).toBe(yaw)
})

test.each(vehicles)(
  '%s stays outside the camera near plane at closest zoom and fits portrait framing',
  (vehicle) => {
    for (const aspect of [16 / 9, 9 / 16]) {
      const { view, world, subject, camera } = fixture(aspect)
      world.settings.vehicle = vehicle
      view.snap()
      view.update(subject, world, 'chase', 1 / 60)
      const model = createVehicleModel(world.settings)
      model.group.position.set(subject.x, subject.y, -subject.s)
      model.group.rotation.y = subject.yaw
      const box = new THREE.Box3().setFromObject(model.group)
      camera.updateMatrixWorld()
      const projected = new THREE.Box3()
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z])
            projected.expandByPoint(new THREE.Vector3(x, y, z).project(camera))
      expect(projected.min.x).toBeGreaterThan(-1)
      expect(projected.max.x).toBeLessThan(1)
      view.scroll(-1000, 'chase')
      view.snap()
      view.update(subject, world, 'chase', 1 / 60)
      expect(box.distanceToPoint(camera.position)).toBeGreaterThan(camera.near + 0.2)
      model.dispose()
    }
  },
)

test('speed field of view is smooth, bounded, and symmetric in reverse', () => {
  const result = (speed: number, rate: number) => {
    const { view, world, subject, camera } = fixture()
    subject.speed = speed
    for (let i = 0; i < rate * 3; i++) view.update(subject, world, 'chase', 1 / rate)
    return camera.fov
  }
  const widest = chaseFraming.fov + chaseFraming.widening
  const top = vehicleMetrics[defaults.vehicle].maxSpeed
  expect(result(0, 60)).toBeCloseTo(chaseFraming.fov, 3)
  expect(result(top, 60)).toBeCloseTo(widest, 3)
  expect(result(-top, 60)).toBeCloseTo(result(top, 60), 6)
  expect(result(1000, 60)).toBeLessThanOrEqual(widest + 1e-4)
  expect(result(25, 30)).toBeCloseTo(result(25, 144), 6)
})

test('the orbit boom stays clear of an intervening hillside', () => {
  const { view, world, subject, camera } = fixture()
  const ground = subject.y
  world.surface = (x, s) => ({
    height: ground + (x < subject.x - 1 && s < subject.s + 1 ? 2.5 : 0),
    slopeX: 0,
    slopeS: 0,
    onRoad: false,
    sand: false,
  })
  view.beginDrag(1, 400, 300, 'chase')
  view.moveDrag(1, 600, 300, 800, 600)
  view.endDrag(1)
  view.snap()
  view.update(subject, world, 'chase', 1 / 60)
  const direction = new THREE.Vector3()
  camera.getWorldDirection(direction)
  const t = (subject.x - camera.position.x) / direction.x
  const pivot = camera.position.clone().addScaledVector(direction, t)
  for (let i = 1; i <= 12; i++) {
    const point = pivot.clone().lerp(camera.position, i / 12)
    expect(point.y).toBeGreaterThanOrEqual(world.surface(point.x, -point.z).height + 0.349)
  }
})

test.each([
  { mode: 'chase', s: 900, offset: 650 },
  { mode: 'cinematic', s: 240, offset: -650 },
] as const)('$mode stays above rendered far off-road terrain', ({ mode, s, offset }) => {
  const world = new World({ ...defaults, landscape: 'alpine', vehicle: 'bus', seed: 43 })
  const road = world.road(s)
  const x = road.x + offset
  const subject = { x, y: world.surface(x, s).height, s, yaw: road.yaw, speed: 20 }
  const camera = new THREE.PerspectiveCamera(68, 0.55, 0.1, 3600)
  const view = new DrivingCamera(camera)
  view.update(subject, world, mode, 1 / 60)
  if (mode === 'chase') {
    view.yaw = Math.PI / 2
    view.pitch = 0.1
    view.zoom = 2.6
  }
  view.snap()
  view.update(subject, world, mode, 1 / 60)
  const geometry = renderedGround(world, camera.position.x, -camera.position.z)
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  try {
    const mesh = new THREE.Mesh(geometry, material)
    const ray = new THREE.Raycaster(
      camera.position.clone().add(new THREE.Vector3(0, 100, 0)),
      new THREE.Vector3(0, -1, 0),
    )
    const hit = ray.intersectObject(mesh)[0]
    if (!hit) throw new Error('Rendered ground missing under off-road camera')
    expect(camera.position.y - hit.point.y).toBeGreaterThanOrEqual(0.34999)
  } finally {
    geometry.dispose()
    material.dispose()
  }
})

test.each([0, 20])(
  'portrait bus orbit stays above the rendered alpine cut face at %i m/s',
  (speed) => {
    const world = new World({ ...defaults, landscape: 'alpine', vehicle: 'bus', seed: 43 })
    const s = -1080
    const road = world.road(s)
    const subject = { x: road.x + 2, y: road.y, s, yaw: road.yaw, speed }
    const camera = new THREE.PerspectiveCamera(68, 0.55, 0.1, 3600)
    const view = new DrivingCamera(camera)
    view.update(subject, world, 'chase', 1 / 60)
    view.yaw = (Math.PI * 5) / 3
    view.pitch = 0.4
    view.zoom = 2.6
    view.snap()
    view.update(subject, world, 'chase', 1 / 60)
    const ground = renderedGround(world, camera.position.x, -camera.position.z)
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(ground, material)
    mesh.updateMatrixWorld()
    const ray = new THREE.Raycaster(
      camera.position.clone().add(new THREE.Vector3(0, 100, 0)),
      new THREE.Vector3(0, -1, 0),
    )
    const hit = ray.intersectObject(mesh)[0]
    if (!hit) throw new Error('Rendered ground missing under camera')
    expect(camera.position.y - hit.point.y).toBeGreaterThan(0.2)
    const direction = new THREE.Vector3()
    camera.getWorldDirection(direction)
    const targetDistance =
      Math.hypot(camera.position.x - subject.x, camera.position.z + subject.s) /
      Math.hypot(direction.x, direction.z)
    const sightline = new THREE.Raycaster(
      camera.position,
      direction,
      camera.near,
      targetDistance - 0.1,
    )
    expect(sightline.intersectObject(mesh)).toHaveLength(0)
    ground.dispose()
    material.dispose()
  },
)

test.each(vehicles)(
  '%s stays framed and steady while driving across hills and down to the coast',
  (vehicle) => {
    for (const direction of [1, -1]) {
      const world = new World({ ...defaults, vehicle })
      const s = 900
      const road = world.road(s)
      const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3600)
      const view = new DrivingCamera(camera)
      const yaw = direction > 0 ? -Math.PI / 2 : Math.PI / 2
      const subject = { x: road.x + 12 * direction, y: 0, s, yaw, speed: 20 }
      const look = new THREE.Vector3()
      const previous = new THREE.Vector3()
      const point = new THREE.Vector3()
      for (let frame = 0; frame < 60 * 15; frame++) {
        subject.x += direction * (20 / 60)
        subject.y = world.surface(subject.x, subject.s).height
        view.update(subject, world, 'chase', 1 / 60)
        camera.updateMatrixWorld()
        point.set(subject.x, subject.y + 0.8, -subject.s).project(camera)
        expect(Math.abs(point.x)).toBeLessThan(0.6)
        expect(Math.abs(point.y)).toBeLessThan(0.75)
        camera.getWorldDirection(look)
        if (frame > 0) expect(look.angleTo(previous)).toBeLessThan(0.03)
        previous.copy(look)
      }
    }
  },
)

test('a paused camera holds perfectly still after a crash at speed', () => {
  const { view, subject, world, camera } = fixture()
  subject.speed = 40
  view.impact = 1
  const turns: number[] = []
  for (let i = 0; i < 30; i++) {
    subject.s += subject.speed / 60
    view.update(subject, world, 'chase', 1 / 60)
  }
  for (let i = 0; i < 6; i++) {
    view.update(subject, world, 'chase', 1 / 60)
    turns.push(camera.quaternion.x)
  }
  expect(Math.max(...turns) - Math.min(...turns)).toBeGreaterThan(0.0001)
  view.frozen = true
  for (let i = 0; i < 180; i++) view.update(subject, world, 'chase', 1 / 60)
  const held = camera.quaternion.clone()
  for (let i = 0; i < 60; i++) {
    view.update(subject, world, 'chase', 1 / 60)
    expect(camera.quaternion.angleTo(held)).toBeLessThan(1e-6)
  }
})

test.each(vehicles)('%s follow views look past the car up and down steep slopes', (vehicle) => {
  const model = createVehicleModel({ ...defaults, vehicle })
  const roof = new THREE.Box3().setFromObject(model.exterior ?? model.group).max.y
  model.dispose()
  const pose = (grade: number, mode: 'chase' | 'cinematic') => {
    const world = new World({ ...defaults, vehicle })
    world.surface = (_x, s) => ({
      height: grade * s,
      slopeX: 0,
      slopeS: grade,
      onRoad: false,
      sand: false,
    })
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: 12 }
    for (let frame = 0; frame < 240; frame++) {
      subject.s += subject.speed / 60
      subject.y = grade * subject.s
      view.update(subject, world, mode, 1 / 60)
    }
    camera.updateMatrixWorld()
    const angle = Math.atan(grade)
    const along = new THREE.Vector3(0, Math.sin(angle), -Math.cos(angle))
    const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle))
    const car = new THREE.Vector3(subject.x, subject.y, -subject.s)
    const offset = camera.position.clone().sub(car)
    return {
      behind: -offset.dot(along),
      above: offset.dot(normal),
      clearance: camera.position.y - world.surface(camera.position.x, -camera.position.z).height,
      body: car
        .clone()
        .addScaledVector(normal, roof / 2)
        .project(camera),
      top: car.clone().addScaledVector(normal, roof).project(camera),
      ahead: car.clone().addScaledVector(along, 40).project(camera),
    }
  }
  for (const mode of ['chase', 'cinematic'] as const) {
    const level = pose(0, mode)
    for (const grade of [-0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6]) {
      const view = pose(grade, mode)
      expect(view.behind).toBeGreaterThan(level.behind * 0.6)
      expect(view.above).toBeGreaterThan(roof * 0.6)
      expect(view.above).toBeLessThan(level.above + 1.5)
      expect(view.clearance).toBeGreaterThanOrEqual(0.349)
      expect(Math.abs(view.body.x - level.body.x)).toBeLessThan(0.05)
      expect(Math.abs(view.body.y - level.body.y)).toBeLessThan(0.1)
      expect(view.body.y).toBeGreaterThan(-0.55)
      expect(view.body.y).toBeLessThan(0.1)
      if (mode === 'chase') expect(view.ahead.y).toBeGreaterThan(view.top.y)
      expect(Math.abs(view.ahead.y - level.ahead.y)).toBeLessThan(0.15)
    }
  }
})

test.each(vehicles)('the cinematic view keeps the whole %s in an upright picture', (vehicle) => {
  const model = createVehicleModel({ ...defaults, vehicle })
  const { min, max } = new THREE.Box3().setFromObject(model.exterior ?? model.group)
  model.dispose()
  const world = new World({ ...defaults, vehicle })
  world.surface = () => ({ height: 0, slopeX: 0, slopeS: 0, onRoad: true, sand: false })
  for (const aspect of [360 / 800, 390 / 844, 360 / 640, 0.75, 0.95]) {
    const camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 3600)
    new DrivingCamera(camera).update({ x: 0, y: 0, s: 0, yaw: 0, speed: 0 }, world, 'cinematic', 0)
    camera.updateMatrixWorld()
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const corner = new THREE.Vector3(x, y, z).project(camera)
          expect(Math.abs(corner.x)).toBeLessThan(0.98)
          expect(Math.abs(corner.y)).toBeLessThan(0.6)
        }
  }
})

test('the cinematic view is the same in every picture that is not upright', () => {
  for (const aspect of [1, 844 / 390, 16 / 9, 21 / 9]) {
    const world = new World({ ...defaults })
    world.surface = () => ({ height: 0, slopeX: 0, slopeS: 0, onRoad: true, sand: false })
    const camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 3600)
    const view = new DrivingCamera(camera)
    view.update({ x: 0, y: 0, s: 0, yaw: 0, speed: 0 }, world, 'cinematic', 0)
    expect(camera.position.distanceTo(new THREE.Vector3(-8, 5.5, 12))).toBeLessThan(1e-9)
    expect(view.target.distanceTo(new THREE.Vector3(0, 1, -15))).toBeLessThan(1e-9)
  }
})

test.each(landscapeIds)(
  'the %s road never reaches the grade that lays the view along a slope',
  (landscape) => {
    const [, swell, hills] = landscapeProfiles[landscape].road
    expect(hills * hillGrade + swell * swellGrade).toBeLessThan(cameraSlope.road * 0.85)
  },
)

test.each(vehicles)(
  '%s bonnet eye stays fixed in the cabin through turns, leans and origin shifts',
  (vehicle) => {
    const world = new World({ ...defaults, vehicle })
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    const shifted = new THREE.Group()
    shifted.position.z = 2048
    const mount = new THREE.Group()
    mount.rotation.order = 'YXZ'
    shifted.add(mount)
    view.mount = mount
    const eye = driverEye(vehicle)
    const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: 30 }
    for (let step = 0; step < 240; step++) {
      subject.yaw += 1.4 / 60
      subject.s += (subject.speed * Math.cos(subject.yaw)) / 60
      subject.x -= (subject.speed * Math.sin(subject.yaw)) / 60
      mount.position.set(subject.x, 0, -subject.s)
      mount.rotation.set(Math.sin(step / 9) * 0.06, subject.yaw, Math.sin(step / 13) * 0.5)
      shifted.updateMatrixWorld(true)
      view.update(subject, world, 'cockpit', 1 / 60)
      const seated = new THREE.Vector3(eye.x, eye.y, eye.z).applyMatrix4(mount.matrix)
      expect(camera.position.distanceTo(seated)).toBeLessThan(1e-6)
    }
  },
)

test.each(vehicles)('%s bonnet camera rides ahead of the driver on the hood', (vehicle) => {
  const world = new World({ ...defaults, vehicle })
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: 20 }
  view.update(subject, world, 'bonnet', 1 / 60)
  const hood = hoodEye(vehicle)
  expect(camera.position.distanceTo(new THREE.Vector3(hood.x, hood.y, hood.z))).toBeLessThan(1e-6)
  view.hood = { x: 0, y: 1.5, z: -1 }
  view.update(subject, world, 'bonnet', 1 / 60)
  expect(camera.position.distanceTo(new THREE.Vector3(0, 1.5, -1))).toBeLessThan(1e-6)
  view.update(subject, world, 'cockpit', 1 / 60)
  const seat = driverEye(vehicle)
  expect(camera.position.distanceTo(new THREE.Vector3(seat.x, seat.y, seat.z))).toBeLessThan(1e-6)
})

test.each(vehicles)(
  '%s door camera rides outside the body on the kerb side, ahead of the cabin',
  (vehicle) => {
    const halfWidth = 0.9
    const left = doorEye(vehicle, halfWidth)
    const right = doorEye(vehicle, halfWidth, 'bullet350', true)
    expect(left.x).toBeGreaterThan(0)
    expect(right.x).toBeCloseTo(-left.x, 9)
    if (vehicle !== 'motorcycle') expect(left.x).toBeGreaterThan(halfWidth)
    expect(left.y).toBeGreaterThan(0.3)
    expect(left.y).toBeLessThan(2.2)
    expect(Number.isFinite(left.z)).toBe(true)
  },
)

test('the chase camera swings toward the line of travel while the car slides', () => {
  const settle = (lateralSpeed: number) => {
    const { view, subject, world } = fixture()
    const sliding = { ...subject, speed: 15, lateralSpeed }
    for (let i = 0; i < 240; i++) view.update(sliding, world, 'chase', 1 / 60)
    const camera = view.camera.position
    return Math.atan2(camera.x - subject.x, camera.z + subject.s) - subject.yaw
  }
  const straight = settle(0)
  const slide = Math.atan2(6, 15)
  expect(settle(6) - straight).toBeCloseTo(-slide * cameraSwing.share, 1)
  expect(settle(-6) - straight).toBeCloseTo(slide * cameraSwing.share, 1)
})

test('the chase camera ignores sideways slip in reverse and turns more slowly', () => {
  const swept = (speed: number, lateralSpeed: number, seconds: number) => {
    const { view, subject, world } = fixture()
    const moving = { ...subject, speed, lateralSpeed }
    const angle = () => {
      const camera = view.camera.position
      return Math.atan2(camera.x - moving.x, camera.z + moving.s) - subject.yaw
    }
    for (let i = 0; i < 240; i++) view.update(moving, world, 'chase', 1 / 60)
    const settled = angle()
    moving.yaw += 0.6
    for (let i = 0; i < seconds * 60; i++) view.update(moving, world, 'chase', 1 / 60)
    return { settled, turned: Math.abs(angle() - settled) }
  }
  expect(swept(-6, 3, 0.5).settled).toBeCloseTo(swept(-6, 0, 0.5).settled, 3)
  expect(swept(-6, 0, 0.5).turned).toBeLessThan(swept(6, 0, 0.5).turned * 0.75)
  expect(swept(-6, 0, 5).turned).toBeCloseTo(0.6, 1)
})

test('ABS judders the view in fine beats at the pulse rate, firmer from the seat', () => {
  const swing = (mode: 'cockpit' | 'chase', pulsing: boolean) => {
    const { view, subject, world, camera } = fixture()
    const pitches: number[] = []
    let phase = antilock.entry
    for (let i = 0; i < 120; i++) {
      const driving = {
        ...subject,
        speed: 20,
        antilockPhase: pulsing ? phase : undefined,
      }
      view.update(driving, world, mode, 1 / 120)
      pitches.push(new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x)
      phase = (phase + antilock.pulse / 120) % 1
    }
    const tail = pitches.slice(40)
    let rough = 0
    for (let i = 1; i < tail.length; i++)
      rough += Math.abs((tail[i] as number) - (tail[i - 1] as number))
    return rough
  }
  const seatStill = swing('cockpit', false)
  const seatPulse = swing('cockpit', true)
  const chasePulse = swing('chase', true) - swing('chase', false)
  expect(seatPulse - seatStill).toBeGreaterThan(0.01)
  expect(chasePulse).toBeGreaterThan(0)
  expect(chasePulse).toBeLessThan((seatPulse - seatStill) * 0.7)
  expect(Math.abs(judder(0.5, 20))).toBeLessThan(0.34)
  expect(judder(undefined, 20)).toBe(0)
  expect(judder(0, 0)).toBe(0)
})

test('a driveline shunt nods the view in a short shuffle, firmer from the seat', () => {
  const trace = (mode: 'cockpit' | 'chase', shunt: boolean) => {
    const { view, subject, world, camera } = fixture()
    const pitches: number[] = []
    for (let i = 0; i < 120; i++) {
      const age = i / 120
      const surge = shunt ? 1.6 * Math.exp(-age / 0.17) * Math.sin(2 * Math.PI * 4.2 * age) : 0
      view.update({ ...subject, speed: 10, driveline: { surge } }, world, mode, 1 / 120)
      pitches.push(new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x)
    }
    return pitches
  }
  const nod = (mode: 'cockpit' | 'chase') => {
    const still = trace(mode, false)
    const shunt = trace(mode, true)
    return Math.max(...shunt.map((pitch, i) => Math.abs(pitch - (still[i] ?? pitch))))
  }
  const seat = nod('cockpit')
  const chase = nod('chase')
  expect(seat).toBeGreaterThan(0.002)
  expect(seat).toBeLessThan(0.01)
  expect(chase).toBeGreaterThan(seat * 0.3)
  expect(chase).toBeLessThan(seat)
})

test.each(['chase', 'cockpit', 'bonnet'] as const)(
  'leaving photo mode puts the %s camera back exactly where it was',
  (mode) => {
    const { view, subject, world, camera } = fixture()
    for (let i = 0; i < 90; i++) view.update(subject, world, mode, 1 / 60)
    if (mode === 'chase') {
      view.beginDrag(1, 400, 300, mode)
      view.moveDrag(1, 460, 280, 800, 600)
      view.endDrag(1)
      view.scroll(300, mode)
    }
    for (let i = 0; i < 90; i++) view.update(subject, world, mode, 1 / 60)
    const before = camera.position.clone()
    const framing = view.framing()
    for (let i = 0; i < 60; i++) view.update(subject, world, 'chase', 1 / 60)
    view.beginDrag(2, 400, 300, 'chase')
    view.moveDrag(2, 100, 600, 800, 600)
    view.endDrag(2)
    view.scroll(-900, 'chase')
    for (let i = 0; i < 60; i++) view.update(subject, world, 'chase', 1 / 60)
    expect(camera.position.distanceTo(before)).toBeGreaterThan(1)
    view.restore(framing)
    view.update(subject, world, mode, 1 / 60)
    expect(view.framing()).toEqual(framing)
    expect(camera.position.distanceTo(before)).toBeLessThan(0.01)
  },
)

test('the cinematic autodrive camera takes the shot it is given, cuts without easing and stays above ground', () => {
  const { view, subject, world, camera } = fixture()
  const director = new Director(2)
  view.director = director
  const set = { trunks: () => [], fences: () => {}, traffic: () => [] }
  director.frame(subject, world, set, 'cruise', bodyFootprint(world.settings), 16 / 9, 0)
  view.update(subject, world, 'director', 1 / 60)
  expect(camera.position.distanceTo(director.position)).toBeLessThan(0.01)
  expect(camera.fov).toBeCloseTo(director.fov, 6)
  director.position.y = world.surface(director.position.x, -director.position.z).height - 2
  view.update(subject, world, 'director', 1 / 60)
  expect(camera.position.y).toBeGreaterThan(
    world.surface(camera.position.x, -camera.position.z).height,
  )
  view.update(subject, world, 'chase', 1 / 60)
  expect(camera.position.distanceTo(director.position)).toBeGreaterThan(1)
})
