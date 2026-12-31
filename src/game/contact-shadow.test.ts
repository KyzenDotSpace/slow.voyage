import { expect, test } from 'bun:test'
import {
  BoxGeometry,
  type DataTexture,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from 'three'
import { footprints } from './collision'
import {
  contactPatch,
  contactShade,
  contactShadow,
  layShade,
  restingShade,
  shapeUnderside,
  tyrePatch,
  undersideGrid,
} from './contact-shadow'
import { neutralInput } from './controls'
import { crossingsIn } from './crossings'
import { CarPhysics } from './physics'
import { standingLevel } from './suspension'
import { defaults, type Settings, World } from './world'

const vertices = (contactShade.columns + 1) * (contactShade.rows + 1)

test('the contact shadow drapes over rough ground instead of tilting with the body', () => {
  for (const landscape of ['highlands', 'alpine', 'canyon'] as const) {
    const settings: Settings = { ...defaults, vehicle: 'pickup', landscape }
    const world = new World(settings)
    const car = new CarPhysics(world)
    car.reset(8000)
    car.x = world.road(8000).x + 15
    car.y = world.height(car.x, 8000)
    car.speed = 10.5
    car.suspension.reset(car)
    const positions = new Float32Array(vertices * 3)
    const footprint = footprints.pickup
    let flatWorst = 0
    for (let step = 0; step < 1200; step++) {
      car.update(1 / 120, { ...neutralInput, throttle: car.speed < 10.5 ? 0.6 : 0 }, settings)
      if (step % 20) continue
      contactPatch(world, car, footprint, positions)
      for (let vertex = 0; vertex < vertices; vertex++) {
        const x = positions[vertex * 3] ?? 0
        const y = positions[vertex * 3 + 1] ?? 0
        const s = car.s - (positions[vertex * 3 + 2] ?? 0)
        expect(Math.abs(y - contactShade.lift - world.surface(x, s).height)).toBeLessThan(0.02)
      }
      const reach = footprint.front * contactShade.margin
      const noseX = car.x - reach * Math.sin(car.yaw)
      const noseS = car.s + reach * Math.cos(car.yaw)
      const flat = car.y + contactShade.lift + reach * Math.sin(car.pitch)
      flatWorst = Math.max(flatWorst, Math.abs(flat - world.surface(noseX, noseS).height))
    }
    if (landscape !== 'highlands') expect(flatWorst).toBeGreaterThan(0.15)
  }
})

test('the patch spans the footprint with its margin, centred between the overhangs', () => {
  const flat = { footing: () => ({ height: 2 }) }
  const positions = new Float32Array(vertices * 3)
  const footprint = footprints.pickup
  const patch = contactPatch(flat, { x: 10, s: 100, y: 2, yaw: 0 }, footprint, positions)
  const xs: number[] = []
  const ss: number[] = []
  for (let vertex = 0; vertex < vertices; vertex++) {
    xs.push(positions[vertex * 3] ?? 0)
    ss.push(100 - (positions[vertex * 3 + 2] ?? 0))
    expect(positions[vertex * 3 + 1]).toBeCloseTo(2 + contactShade.lift, 5)
  }
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(
    footprint.halfWidth * 2 * contactShade.margin,
    4,
  )
  expect(Math.max(...ss) - Math.min(...ss)).toBeCloseTo(
    (footprint.front + footprint.rear) * contactShade.margin,
    4,
  )
  expect((Math.max(...ss) + Math.min(...ss)) / 2).toBeCloseTo(
    100 + (footprint.front - footprint.rear) / 2,
    4,
  )
  expect(patch.strength).toBe(1)
  const turned = new Float32Array(vertices * 3)
  contactPatch(flat, { x: 10, s: 100, y: 2, yaw: Math.PI / 2 }, footprint, turned)
  const turnedX: number[] = []
  for (let vertex = 0; vertex < vertices; vertex++) turnedX.push(turned[vertex * 3] ?? 0)
  expect(Math.max(...turnedX) - Math.min(...turnedX)).toBeCloseTo(
    (footprint.front + footprint.rear) * contactShade.margin,
    4,
  )
})

test('the shadow stays on the ground and fades as the car leaves it', () => {
  const flat = { footing: () => ({ height: 0 }) }
  const positions = new Float32Array(vertices * 3)
  const pose = { x: 0, s: 0, y: 0, yaw: 0 }
  const planted = contactPatch(flat, pose, footprints.touring, positions)
  const hopping = contactPatch(flat, { ...pose, y: 0.5 }, footprints.touring, positions)
  const flying = contactPatch(flat, { ...pose, y: 5 }, footprints.touring, positions)
  expect(positions[1]).toBeCloseTo(contactShade.lift, 5)
  expect(planted.strength).toBe(1)
  expect(hopping.strength).toBeLessThan(planted.strength)
  expect(hopping.strength).toBeGreaterThan(flying.strength)
  expect(flying.strength).toBe(contactShade.faintest)
})

test('the shade under a walker or animal lies along the slope it stands on', () => {
  const spot = { x: 14, y: 31, s: 220, yaw: 0.7, slopeX: 0.22, slopeS: -0.31 }
  const matrix = layShade(new Matrix4(), spot, 2.3, 4.3, 0)
  const at = (across: number, along: number) => new Vector3(across, 0, along).applyMatrix4(matrix)
  let tallest = 0
  for (const [across, along] of [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ] as const) {
    const corner = at(across, along)
    const ground = spot.y + spot.slopeX * (corner.x - spot.x) + spot.slopeS * (-corner.z - spot.s)
    expect(corner.y - ground).toBeCloseTo(restingShade.lift, 6)
    tallest = Math.max(tallest, Math.abs(corner.y - spot.y))
  }
  expect(tallest).toBeGreaterThan(0.3)
  expect(at(0.5, 0).distanceTo(at(-0.5, 0))).toBeCloseTo(2.3, 6)
  expect(at(0, 0.5).distanceTo(at(0, -0.5))).toBeCloseTo(4.3, 6)
  expect(
    at(0.5, 0)
      .sub(at(-0.5, 0))
      .dot(at(0, 0.5).sub(at(0, -0.5))),
  ).toBeCloseTo(0, 9)
})

test('on level ground the shade sits exactly where the flat one did', () => {
  const spot = { x: -6, y: 12, s: 90, yaw: -1.9, slopeX: 0, slopeS: 0 }
  const flat = new Object3D()
  flat.rotation.order = 'YXZ'
  flat.position.set(spot.x, spot.y + restingShade.lift, -spot.s)
  flat.rotation.set(0, spot.yaw, 0)
  flat.scale.set(1.4, 1, 2.7)
  flat.updateMatrix()
  const laid = layShade(new Matrix4(), spot, 1.4, 2.7, 0)
  for (const [index, value] of flat.matrix.elements.entries())
    expect(laid.elements[index]).toBeCloseTo(value, 9)
})

test('shades and contact patches are stored relative to an anchor near them', () => {
  const far = 600_000.25
  const spot = { x: 3, y: 2, s: far + 4, yaw: 0.4, slopeX: 0, slopeS: 0 }
  const laid = layShade(new Matrix4(), spot, 1, 1, Math.round(far))
  expect(laid.elements[14]).toBeCloseTo(Math.round(far) - spot.s, 9)
  const flat = { footing: () => ({ height: 1 }) }
  const positions = new Float32Array(vertices * 3)
  contactPatch(flat, { x: 1, s: far, y: 1, yaw: 0.3 }, footprints.touring, positions)
  for (let vertex = 0; vertex < vertices; vertex++)
    expect(Math.abs(positions[vertex * 3 + 2] ?? Number.NaN)).toBeLessThan(5)
})

function bodyOnWheels() {
  const footprint = footprints.touring
  const group = new Group()
  group.position.set(40, 3, -900)
  group.rotation.set(0.1, 1.3, -0.05)
  const exterior = new Group()
  group.add(exterior)
  const length = footprint.front + footprint.rear
  const body = new Mesh(new BoxGeometry(1.6, 0.9, length * 0.92), new MeshBasicMaterial())
  body.position.set(0, 0.6, -(footprint.front - footprint.rear) / 2)
  exterior.add(body)
  const wheel = new Mesh(new BoxGeometry(0.3, 0.64, 0.64), new MeshBasicMaterial())
  wheel.position.set(1.4, 0.32, -1)
  const pivot = new Group()
  pivot.add(wheel)
  exterior.add(pivot)
  const hidden = new Mesh(new BoxGeometry(4, 0.05, 1), new MeshBasicMaterial())
  hidden.visible = false
  hidden.position.y = 0.05
  exterior.add(hidden)
  return { footprint, group, exterior, pivot }
}

function alphaAt(texture: DataTexture, across: number, along: number) {
  const { width, height } = undersideGrid(footprints.touring)
  const column = Math.min(width - 1, Math.floor(across * width))
  const row = Math.min(height - 1, Math.floor(along * height))
  return (texture.image.data as Uint8Array)[(row * width + column) * 4 + 3] ?? 0
}

test('the shadow under the car follows the body it was shaped from, not a fixed blob', () => {
  const { footprint, group, exterior, pivot } = bodyOnWheels()
  const map = contactShadow().material.map as DataTexture
  const blob = alphaAt(map, 0.5, 0.5)
  expect(shapeUnderside(map, group, exterior, new Set([pivot]), footprint)).toBe(true)
  const centre = alphaAt(map, 0.5, 0.5)
  const sill = alphaAt(map, 0.12, 0.5)
  const nose = alphaAt(map, 0.5, 0.98)
  const tail = alphaAt(map, 0.5, 0.02)
  const wide = alphaAt(map, 0.02, 0.5)
  expect(centre).toBeGreaterThan(200)
  expect(centre).not.toBe(blob)
  expect(sill).toBeLessThan(centre)
  expect(sill).toBeGreaterThan(40)
  expect(nose).toBeLessThan(30)
  expect(tail).toBeLessThan(30)
  expect(wide).toBeLessThan(10)
})

test('a body riding high casts a fainter underside shade, and nothing falls back to the blob', () => {
  const low = bodyOnWheels()
  const high = bodyOnWheels()
  for (const part of high.exterior.children) part.position.y += 0.35
  const lowMap = contactShadow().material.map as DataTexture
  const highMap = contactShadow().material.map as DataTexture
  shapeUnderside(lowMap, low.group, low.exterior, new Set([low.pivot]), low.footprint)
  shapeUnderside(highMap, high.group, high.exterior, new Set([high.pivot]), high.footprint)
  expect(alphaAt(highMap, 0.5, 0.5)).toBeLessThan(alphaAt(lowMap, 0.5, 0.5) * 0.7)
  const empty = contactShadow().material.map as DataTexture
  const before = Array.from(empty.image.data as Uint8Array)
  expect(shapeUnderside(empty, new Group(), new Group(), new Set(), low.footprint)).toBe(false)
  expect(Array.from(empty.image.data as Uint8Array)).toEqual(before)
})

test('tyre contact patches are dark at the core and fall to nothing at the edge', () => {
  expect(tyrePatch(0, 0)).toBeGreaterThan(0.95)
  expect(tyrePatch(0.4, 0)).toBeGreaterThan(0.75)
  expect(tyrePatch(1, 0)).toBe(0)
  expect(tyrePatch(0, 1.3)).toBe(0)
})

test('under a bridge the shadow and the marks lie on the ground the car stands on', () => {
  for (const landscape of ['alpine', 'forest', 'canyon', 'fjord'] as const) {
    const settings: Settings = { ...defaults, landscape }
    const world = new World(settings)
    const site = crossingsIn(world, 0, 60000).find(({ kind }) => kind === 'bridge')
    if (!site) throw new Error(`no bridge in ${landscape}`)
    const road = world.road(site.s)
    const car = new CarPhysics(world)
    car.trunks = () => []
    car.reset(site.s)
    const positions = new Float32Array(vertices * 3)
    const lay = (level: number) => {
      const patch = contactPatch(world, car, footprints.touring, positions, level)
      expect(patch.strength).toBeGreaterThan(0.7)
      return Math.max(...positions.filter((_, index) => index % 3 === 1))
    }
    expect(Math.abs(lay(standingLevel(world, car)) - road.y)).toBeLessThan(0.6)
    car.y = world.height(car.x, car.s)
    car.suspension.reset(car)
    car.update(1 / 120, neutralInput, settings)
    expect(car.y).toBeLessThan(road.y - 5)
    for (const level of [car.suspension.footing(car), standingLevel(world, car)]) {
      expect(Math.abs(lay(level) - car.y)).toBeLessThan(2)
      for (const wheel of car.suspension.wheels) {
        const ground = world.footing(wheel.x, wheel.s, level)
        expect(ground.onRoad).toBe(false)
        expect(Math.abs(ground.height - wheel.ground)).toBeLessThan(0.3)
      }
    }
    for (const under of [1.5, 2.5]) {
      const level = standingLevel(world, { x: road.x, s: site.s, y: road.y - under })
      expect(world.footing(road.x, site.s, level).onRoad).toBe(false)
    }
  }
})
