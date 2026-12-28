import { expect, test } from 'bun:test'
import { climbLost, resolveBarrierImpulse } from './barrier'
import { plantSolids, plantTrunks } from './boulders'
import {
  boxCircles,
  footprints,
  type Obstacle,
  railFaces,
  railObstacles,
  separate,
} from './collision'
import { neutralInput } from './controls'
import { type Landmark, landmarkFeet, landmarkSolids } from './landmarks'
import { CarPhysics } from './physics'
import { guardrailAt, roadPoint } from './road'
import { solidForms } from './solid-forms'
import { vehicleMetrics } from './vehicles'
import { defaults, World } from './world'

const metrics = vehicleMetrics.touring
const ahead = [{ localX: 0, localS: 2.1, normalX: 0, normalS: 1 }]
const climbing = (speed: number, verticalSpeed: number) => ({
  yaw: 0,
  speed,
  lateralSpeed: 0,
  yawRate: 0,
  verticalSpeed,
})

test('a car that is stopped while it climbs loses its upward speed too', () => {
  const pose = climbing(30, 9)
  resolveBarrierImpulse(pose, ahead, metrics)
  expect(pose.speed).toBeLessThan(0)
  expect(pose.verticalSpeed).toBeLessThan(0.6)
  expect(pose.verticalSpeed).toBeGreaterThanOrEqual(0)
})

test('a light touch and a fall keep the vertical speed', () => {
  const touch = climbing(climbLost * 0.9, 0.5)
  resolveBarrierImpulse(touch, ahead, metrics)
  expect(touch.verticalSpeed).toBe(0.5)
  const fall = climbing(30, -4)
  resolveBarrierImpulse(fall, ahead, metrics)
  expect(fall.verticalSpeed).toBe(-4)
})

test('overlapping circles push the car out once, while two sides both push', () => {
  const push = (normalX: number, normalS: number, penetration: number): Obstacle => ({
    material: 'rock',
    contacts: [],
    penetration,
    normalX,
    normalS,
    glances: false,
  })
  const wall = { x: 0, s: 0 }
  separate(wall, [push(0, 1, 0.2), push(0, 1, 0.25), push(0, 1, 0.1)])
  expect(wall.s).toBeCloseTo(-0.251, 5)
  const corner = { x: 0, s: 0 }
  separate(corner, [push(0, 1, 0.2), push(1, 0, 0.3)])
  expect(corner.s).toBeCloseTo(-0.201, 5)
  expect(corner.x).toBeCloseTo(-0.301, 5)
})

test('a car that meets a guard rail end on is held back along the rail', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const { inner, outer } = railFaces(world.roadway)
  let met = 0
  for (let s = 200; s < 6000 && met < 6; s += 5)
    for (const side of [-1, 1]) {
      if (guardrailAt(world, s, side) || !guardrailAt(world, s + 5, side)) continue
      const start = s + 5
      const road = world.road(start + 0.5)
      const { front } = footprints.touring
      const nose = roadPoint(road, start + 0.5, (side * (inner + outer)) / 2)
      const { yaw } = road
      const pose = {
        x: nose.x + Math.sin(yaw) * front,
        s: nose.s - Math.cos(yaw) * front,
        yaw,
        y: road.y - 0.2,
      }
      const hit = railObstacles(world, pose, footprints.touring).find(({ glances }) => !glances)
      if (!hit) continue
      met++
      const into = -Math.sin(pose.yaw) * hit.normalX + Math.cos(pose.yaw) * hit.normalS
      expect(into).toBeCloseTo(1, 5)
      expect(hit.penetration).toBeGreaterThan(0)
    }
  expect(met).toBeGreaterThan(0)
})

test.each([
  [5.4, 4.4],
  [8.2, 6.2],
  [18, 7],
  [1, 0.6],
])('circles of a %d by %d m box follow its walls', (width, depth) => {
  const circles = boxCircles(width, depth)
  const gap = (x: number, z: number) =>
    Math.min(...circles.map((c) => Math.hypot(x - c.x, z - c.z) - c.radius))
  for (const { x, z, radius } of circles) {
    expect(Math.abs(x) + radius).toBeLessThan(width / 2 + 1e-6)
    expect(Math.abs(z) + radius).toBeLessThan(depth / 2 + 1e-6)
  }
  for (let step = 0; step <= 40; step++) {
    const share = step / 40 - 0.5
    expect(gap(share * width, depth / 2)).toBeLessThan(0.16)
    expect(gap(width / 2, share * depth)).toBeLessThan(0.16)
  }
})

test('landmarks stand on their drawn feet and leave the room between them open', () => {
  const at = (kind: Landmark['kind']): Landmark => ({
    id: 1,
    kind,
    x: 10,
    s: 20,
    height: 0,
    drop: 0,
    yaw: 0.7,
  })
  const inside = (kind: Landmark['kind'], x: number, z: number) => {
    const site = at(kind)
    const px = site.x + Math.cos(site.yaw) * x + Math.sin(site.yaw) * z
    const ps = site.s + Math.sin(site.yaw) * x - Math.cos(site.yaw) * z
    return landmarkSolids(site).some((c) => Math.hypot(c.x - px, c.s - ps) < c.radius)
  }
  for (const kind of ['tower', 'lookout'] as const) {
    const leg = kind === 'tower' ? 1.5 : 1.4
    expect(inside(kind, leg, -leg)).toBe(true)
    expect(inside(kind, 0.8, 0)).toBe(false)
  }
  expect(inside('mast', 3, 1.1)).toBe(true)
  expect(inside('mast', 1, 0)).toBe(false)
  for (const [x, z] of landmarkFeet.cabin) expect(inside('cabin', x * 0.93, z * 0.93)).toBe(true)
})

test('a high rock is met on its shape and a low one stays a single circle', () => {
  const rock = { kind: 'crag', x: 5, s: 9, yaw: 0.4, size: 5, radius: 2, rise: 3.9 }
  const high = plantSolids('alpine', rock)
  expect(high.length).toBeGreaterThan(1)
  for (const solid of high)
    expect(Math.hypot(solid.x - 5, solid.s - 9) + solid.radius).toBeLessThan(5 * 0.62)
  const low = { ...rock, kind: 'block', size: 0.6, radius: 0.25, rise: 0.27 }
  expect(plantSolids('alpine', low)).toEqual([{ x: 5, s: 9, radius: 0.25 }])
  for (const forms of Object.values(solidForms))
    for (const { low: one, high: many } of Object.values(forms))
      for (const [x, z, radius] of [one, ...many])
        expect(Math.hypot(x, z) + radius).toBeLessThan(0.66)
})

test('a low branch stops a car and one above it does not', () => {
  const world = new World({ ...defaults, landscape: 'desert' })
  world.surface = () => ({ height: 0, slopeX: 0, slopeS: 0, onRoad: false, sand: false })
  world.guardrail = () => false
  const reached = (under: number) => {
    const car = new CarPhysics(world)
    car.trunks = () => [{ x: 60, s: 28, radius: 0.2, top: 4, rise: 4, under, material: 'tree' }]
    car.fences = () => {}
    car.reset(20)
    Object.assign(car, { x: 60, s: 20, y: 0, yaw: 0, speed: 10 })
    for (let time = 0; time < 1.5; time += 1 / 120)
      car.update(1 / 120, neutralInput, world.settings)
    return car.s
  }
  expect(reached(0.8)).toBeLessThan(26.2)
  expect(reached(1.6)).toBeGreaterThan(29)
})

test('a pachira and a snag are solid along their low branches as well as at the stem', () => {
  for (const [landscape, kind, size] of [
    ['jungle', 'pachira', 1.2],
    ['desert', 'snag', 3.2],
  ] as const) {
    const plant = { kind, x: 5, s: 9, yaw: 0.4, size, radius: size * 0.06, rise: size }
    const trunks = plantTrunks(landscape, plant, plantSolids(landscape, plant), 2)
    const [stem, ...branches] = trunks
    expect(stem?.under).toBeUndefined()
    expect(branches.length).toBeGreaterThan(2)
    for (const branch of branches) {
      expect(branch.under).toBeGreaterThan(2.4)
      expect(branch.under).toBeLessThan(2 + 1.3)
    }
  }
})
