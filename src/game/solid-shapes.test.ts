import { expect, test } from 'bun:test'
import { climbLost, resolveBarrierImpulse } from './barrier'
import { plantSolids, plantTrunks } from './boulders'
import {
  boxCircles,
  type FenceSpan,
  fenceObstacle,
  footprints,
  type Obstacle,
  railFaces,
  railObstacles,
  railTerminal,
  separate,
  slideOff,
  type Trunk,
  terrainBounds,
  trunkObstacle,
  wayOut,
} from './collision'
import { neutralInput } from './controls'
import { type Landmark, landmarkFeet, landmarkSolids } from './landmarks'
import { CarPhysics } from './physics'
import { guardrailAt, roadLayout, roadPoint } from './road'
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
  const push = (
    normalX: number,
    normalS: number,
    penetration: number,
    glances = false,
  ): Obstacle => ({
    material: 'rock',
    contacts: [],
    penetration,
    normalX,
    normalS,
    glances,
  })
  const wall = { x: 0, s: 0 }
  separate(wall, [push(0, 1, 0.2), push(0, 1, 0.25), push(0, 1, 0.1)])
  expect(wall.s).toBeCloseTo(-0.251, 5)
  const bays = { x: 0, s: 0 }
  separate(bays, [push(0, 1, 0.2, true), push(0, 1, 0.2, true)])
  expect(bays.s).toBeCloseTo(-0.201, 5)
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

test('a car that meets a rock from the side is pushed out whole, one that comes from above slides off', () => {
  const rock: Trunk = { x: 0, s: 3.2, radius: 1.5, top: 2, material: 'rock' }
  const footprint = footprints.touring
  const before = { x: 0, s: -0.7, yaw: 0 }
  const side = trunkObstacle({ x: 0, s: -0.4, yaw: 0, before }, footprint, rock)
  expect(side?.penetration).toBeCloseTo(0.02, 5)
  const above = trunkObstacle(
    { x: 0, s: 1, yaw: 0, before: { x: 0, s: 0.9, yaw: 0 } },
    footprint,
    rock,
  )
  expect(above?.penetration).toBeCloseTo(0.1 + slideOff, 5)
})

test('a car that drops onto a rock comes down beside it without a jump to the side', () => {
  const world = new World({ ...defaults, landscape: 'desert' })
  const flat = { height: 0, slopeX: 0, slopeS: 0, onRoad: false, sand: false }
  world.surface = () => flat
  world.guardrail = () => false
  const rocks: Trunk[] = [
    { x: 61, s: 21, radius: 1.7, top: 1.9, rise: 1.9, material: 'rock' },
    { x: 61.5, s: 22.5, radius: 1.4, top: 1.9, rise: 1.9, material: 'rock' },
  ]
  for (const roll of [0, 1.4]) {
    const car = new CarPhysics(world)
    car.trunks = () => rocks
    car.fences = () => {}
    car.reset(20)
    Object.assign(car, { x: 60, s: 20, y: 3.5, yaw: 0.4, roll, speed: 2 })
    let farthest = 0
    for (let time = 0; time < 4; time += 1 / 120) {
      const { x, s } = car
      car.update(1 / 120, neutralInput, world.settings)
      farthest = Math.max(farthest, Math.hypot(car.x - x, car.s - s))
      expect(car.verticalSpeed).toBeLessThan(3)
    }
    expect(farthest).toBeLessThan(0.2)
    expect(car.y).toBeLessThan(roll ? 1.8 : 0.2)
    for (const rock of rocks)
      expect(
        trunkObstacle({ x: car.x, s: car.s, yaw: car.yaw }, footprints.touring, rock)
          ?.penetration ?? 0,
      ).toBeLessThan(0.05)
  }
})

test.each([
  [
    'motorcycle',
    'two stones',
    [
      [0.15, 0.39, 0.41],
      [-0.78, -0.52, 0.44],
    ],
    null,
  ],
  [
    'touring',
    'three stumps',
    [
      [1.56, 1.82, 0.75],
      [1.23, 2.63, 0.66],
      [-0.65, 0.25, 0.51],
    ],
    null,
  ],
  [
    'touring',
    'a boulder and a wall',
    [
      [-0.82, 0.28, 0.53],
      [-0.65, -0.23, 0.53],
      [1.32, -0.22, 0.51],
    ],
    null,
  ],
  ['touring', 'a fence and a tree', [[1.36, -0.99, 0.53]], [-3.17, 0.12, -0.3, -1.29]],
] as const)(
  'a %s that stands wedged between %s comes free by itself',
  (vehicle, _, spots, line) => {
    const world = new World({ ...defaults, landscape: 'desert', vehicle })
    const flat = { height: 0, slopeX: 0, slopeS: 0, onRoad: false, sand: false }
    world.surface = () => flat
    world.guardrail = () => false
    const posts = spots.map(
      ([x, s, radius]): Trunk => ({
        x: 60 + x,
        s: 20 + s,
        radius,
        top: 2,
        material: 'rock',
      }),
    )
    const spans: FenceSpan[] = line
      ? [
          {
            key: 1,
            side: 1,
            bay: 0,
            ax: 60 + line[0],
            as: 20 + line[1],
            bx: 60 + line[2],
            bs: 20 + line[3],
            length: Math.hypot(line[2] - line[0], line[3] - line[1]),
            top: 1,
            ground: 0,
            material: 'fence',
            gate: false,
            timber: true,
          },
        ]
      : []
    const car = new CarPhysics(world)
    car.trunks = () => posts
    car.fences = (_s, out) => out.push(...spans)
    car.reset(20)
    Object.assign(car, { x: 60, s: 20, yaw: 0, speed: 0 })
    car.suspension.reset(car)
    for (let time = 0; time < 1; time += 1 / 120) {
      const { x, s } = car
      car.update(1 / 120, neutralInput, world.settings)
      expect(Math.hypot(car.x - x, car.s - s)).toBeLessThan(slideOff * 1.5)
    }
    for (const post of posts)
      expect(
        trunkObstacle({ x: car.x, s: car.s, yaw: car.yaw }, footprints[vehicle], post)
          ?.penetration ?? 0,
      ).toBeLessThan(slideOff)
    for (const span of spans)
      expect(fenceObstacle(car, footprints[vehicle], span)?.penetration ?? 0).toBeLessThan(slideOff)
  },
)

test.each(['motorcycle', 'touring'] as const)(
  'a %s that comes free uphill from between two rocks stays on the ground',
  (vehicle) => {
    const world = new World({ ...defaults, landscape: 'desert', vehicle })
    const steepness = 0.5
    world.surface = (_x, s) => ({
      height: (s - 20) * steepness,
      slopeX: 0,
      slopeS: steepness,
      onRoad: false,
      sand: false,
    })
    world.guardrail = () => false
    const { rear, halfWidth } = footprints[vehicle]
    const parked = { ...neutralInput, handbrake: true }
    const car = new CarPhysics(world)
    car.reset(20)
    Object.assign(car, { x: 60, s: 20, y: 0, yaw: 0, speed: 0 })
    car.suspension.reset(car)
    for (let time = 0; time < 2; time += 1 / 120) car.update(1 / 120, parked, world.settings)
    const start = car.s
    const rocks = [-1, 1].map(
      (side): Trunk => ({
        x: car.x + side * (halfWidth + 0.7),
        s: car.s - rear + 0.6,
        radius: 0.8,
        top: 3,
        material: 'rock',
      }),
    )
    car.trunks = () => rocks
    let highest = 0
    for (let time = 0; time < 2; time += 1 / 120) {
      car.update(1 / 120, parked, world.settings)
      highest = Math.max(highest, car.y - world.surface(car.x, car.s, car.y).height)
    }
    expect(car.s).toBeGreaterThan(start + 0.5)
    expect(highest).toBeLessThan(0.2)
  },
)

test('a car that has picked its way out keeps it when it grazes something new', () => {
  const pose = { x: 0, s: 0, yaw: 0 }
  const rock: Trunk = { x: -0.5, s: 0, radius: 0.5, top: 2, material: 'rock' }
  const steep: Obstacle = {
    material: 'rock',
    contacts: [],
    penetration: terrainBounds.slide,
    normalX: 1,
    normalS: 0,
    glances: true,
  }
  expect(wayOut(pose, footprints.touring, [], [rock], null)?.x).toBe(1)
  expect(wayOut(pose, footprints.touring, [steep], [rock], null)?.x).toBe(-1)
  const kept = wayOut(pose, footprints.touring, [], [rock], null)
  expect(wayOut(pose, footprints.touring, [steep], [rock], kept)?.x).toBe(1)
  const grazed: Trunk = { x: 1.5, s: 2.9, radius: 0.8, top: 2, material: 'rock' }
  expect(wayOut(pose, footprints.touring, [], [rock, grazed], null)?.x).toBe(-1)
  expect(wayOut(pose, footprints.touring, [], [rock, grazed], kept)?.x).toBe(1)
})

test.each(['touring', 'bus', 'motorcycle'] as const)(
  'a %s that comes down on a guard rail slides off it instead of being thrown aside',
  (vehicle) => {
    const world = new World({ ...defaults, landscape: 'highlands', vehicle })
    world.guardrail = (_, side) => side === 1
    const road = world.road(1500)
    const rail = roadPoint(road, 1500, world.roadway.railOffset)
    for (const turn of [0, Math.PI / 4, Math.PI / 2]) {
      const car = new CarPhysics(world)
      car.trunks = () => []
      car.fences = () => {}
      car.reset(1500)
      Object.assign(car, { x: rail.x, s: rail.s, yaw: road.yaw - turn })
      car.suspension.reset(car)
      car.y += 1.5
      let farthest = 0
      for (let time = 0; time < 3; time += 1 / 120) {
        const { x, s } = car
        car.update(1 / 120, neutralInput, world.settings)
        farthest = Math.max(farthest, Math.hypot(car.x - x, car.s - s))
      }
      expect(farthest).toBeGreaterThan(0.01)
      expect(farthest).toBeLessThan(0.1)
      expect(railObstacles(world, car, footprints[vehicle])).toEqual([])
    }
  },
)

test('a car that drives onto the end of a guard rail at speed is off it again at once', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const start = Math.ceil(1500 / roadLayout.railSegmentLength) * roadLayout.railSegmentLength
  world.guardrail = (s, side) => side === 1 && s > start
  const { inner, outer } = railFaces(world.roadway)
  const from = start - railTerminal.reach - footprints.touring.front - 1
  for (const across of [inner - 0.3, inner - 0.1, inner, outer, outer + 0.3]) {
    const road = world.road(from)
    const car = new CarPhysics(world)
    car.trunks = () => []
    car.fences = () => {}
    car.reset(from)
    Object.assign(car, roadPoint(road, from, across), { yaw: road.yaw, speed: 33 })
    car.suspension.reset(car)
    let touched = 0
    for (let time = 0; time < 1; time += 1 / 120) {
      car.update(1 / 120, neutralInput, world.settings)
      const { x, s, yaw, y, pitch, roll } = car
      const [left] = railObstacles(world, { x, s, yaw, y, pitch, roll }, footprints.touring)
      if (left && left.penetration > 0.1) touched++
    }
    expect(touched).toBeLessThan(6)
  }
})

test.each(['fence', 'wire', 'gate'] as const)(
  'a car that comes down on a %s slides off it instead of being thrown aside',
  (material) => {
    const world = new World({ ...defaults })
    const flat = { height: 0, slopeX: 0, slopeS: 0, onRoad: false, sand: false }
    world.surface = () => flat
    world.guardrail = () => false
    const spans = [-2, -1, 0, 1].map((bay) => ({
      key: bay,
      side: 1,
      bay,
      ax: bay * 3,
      as: 60,
      bx: bay * 3 + 3,
      bs: 60,
      length: 3,
      top: 1.2,
      ground: 0,
      material,
      gate: material === 'gate',
      timber: material !== 'wire',
    }))
    for (const turn of [0, Math.PI / 4]) {
      const car = new CarPhysics(world)
      car.trunks = () => []
      car.fences = (_, out) => {
        out.push(...spans)
      }
      car.reset(60)
      Object.assign(car, { x: 0.4, s: 60.3, y: 1.55, yaw: turn })
      let farthest = 0
      for (let time = 0; time < 3; time += 1 / 120) {
        const { x, s } = car
        car.update(1 / 120, neutralInput, world.settings)
        farthest = Math.max(farthest, Math.hypot(car.x - x, car.s - s))
      }
      expect(farthest).toBeGreaterThan(0.01)
      expect(farthest).toBeLessThan(0.1)
      for (const span of spans) expect(fenceObstacle(car, footprints.touring, span)).toBeNull()
    }
  },
)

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
