import { describe, expect, test } from 'bun:test'
import { bodyFootprint } from './car-bodies'
import type { FenceSpan } from './collision'
import {
  cameraClear,
  Director,
  directing,
  foregroundClear,
  type ShotKind,
  sceneryField,
} from './director'
import type { RoadUser } from './following'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField, place } from './pilot-trials'
import { guardrailAt, roadCoordinates, roadPoint } from './road'
import { defaults, type Settings, World } from './world'

const step = 1 / 120

function touching(world: World, car: CarPhysics, x: number, y: number, s: number) {
  if (y < world.surface(x, s).height + 0.3) return 'ground'
  for (const trunk of car.trunks(s, x))
    if (Math.hypot(trunk.x - x, trunk.s - s) < trunk.radius + 0.3 && y < trunk.top)
      return trunk.material
  const spans: FenceSpan[] = []
  car.fences(s, spans, 2)
  for (const span of spans) {
    const dx = span.bx - span.ax
    const ds = span.bs - span.as
    const t = Math.max(
      0,
      Math.min(1, ((x - span.ax) * dx + (s - span.as) * ds) / (dx * dx + ds * ds)),
    )
    if (Math.hypot(x - span.ax - dx * t, s - span.as - ds * t) < 0.3 && y < span.top) return 'fence'
  }
  const at = roadCoordinates(world, x, s)
  if (
    Math.abs(Math.abs(at.distance) - world.roadway.railOffset) < 0.3 &&
    y < at.road.y + 1 &&
    guardrailAt(world, at.s, Math.sign(at.distance) || 1)
  )
    return 'rail'
  return null
}

function film(
  landscape: Settings['landscape'],
  seed: number,
  seconds: number,
  extra: Partial<Settings> = {},
) {
  const settings: Settings = {
    ...defaults,
    landscape,
    seed,
    vehicle: 'supercar',
    traffic: 'off',
    ...extra,
  }
  const world = new World(settings)
  const car = new CarPhysics(world)
  const field = obstacleField(world)
  car.trunks = field
  car.fences = fenceField(world)
  const start = 400
  const road = world.road(start)
  const point = roadPoint(road, start, world.roadway.halfWidth / 2)
  place(car, { x: point.x, s: point.s, yaw: road.yaw, speed: 25 })
  const pilot = new Pilot(3)
  const director = new Director(seed)
  const body = bodyFootprint(settings)
  const set = {
    trunks: (s: number, x: number) => car.trunks(s, x),
    fences: (s: number, out: FenceSpan[], reach?: number) => car.fences(s, out, reach),
    traffic: () => car.traffic(),
    scenery: sceneryField(world),
  }
  const anchors: { x: number; y: number; s: number }[] = []
  const cuts: { at: number; kind: ShotKind; moment: string | null }[] = []
  const touches: string[] = []
  for (let i = 0; i < seconds / step; i++) {
    car.update(step, pilot.drive(car, step), settings)
    if (i % 2) continue
    director.frame(car, world, set, pilot.overtake.phase, body, 16 / 9, step * 2)
    const shot = director.shot
    if (director.cut && shot) {
      cuts.push({ at: i * step, kind: shot.kind, moment: shot.moment })
      if (shot.anchor) anchors.push(shot.anchor)
    }
    const { x, y, z } = director.position
    const touch = touching(world, car, x, y, -z)
    if (touch) touches.push(`${shot?.kind} ${touch} at ${(i * step).toFixed(1)} s`)
  }
  const lengths = cuts.slice(1).map((cut, index) => cut.at - (cuts[index]?.at ?? 0))
  return { cuts, touches, lengths, anchors, world, set, travelled: car.s - start }
}

describe('cinematic autodrive camera', () => {
  const runs: [Settings['landscape'], number][] = [
    ['alpine', 3],
    ['forest', 7],
    ['jungle', 11],
    ['canyon', 5],
    ['fjord', 2],
  ]
  test.each(runs)(
    'never puts the camera inside terrain, trees, rocks, fences or rails in %s (seed %i)',
    (landscape, seed) => {
      const { touches, travelled } = film(landscape, seed, 150)
      expect(travelled).toBeGreaterThan(1500)
      expect(touches).toEqual([])
    },
    120000,
  )

  test.each(runs)(
    'cuts every 6 to 12 seconds through at least four kinds of shot in %s (seed %i)',
    (landscape, seed) => {
      const { cuts, lengths } = film(landscape, seed, 150)
      const steady = lengths.filter(
        (length) => length >= directing.shortest - 0.05 && length <= directing.longest + 0.05,
      )
      expect(steady.length / lengths.length).toBeGreaterThanOrEqual(0.8)
      expect(Math.max(...lengths)).toBeLessThanOrEqual(directing.longest + 0.05)
      const kinds = new Set(cuts.map((cut) => cut.kind).filter((kind) => kind !== 'follow'))
      expect(kinds.size).toBeGreaterThanOrEqual(4)
    },
    120000,
  )

  test('roadside cameras stand clear of verge plants, signs and posts', () => {
    const { anchors, world, set } = film('alpine', 3, 150)
    expect(anchors.length).toBeGreaterThanOrEqual(3)
    const scenery = set.scenery
    for (const anchor of anchors) {
      const high = anchor.y - world.surface(anchor.x, anchor.s).height >= directing.roadside.over
      const tall = ['roadside plant', 'cutting', 'road sign', 'utility pole', 'woodland tree']
      const near = scenery(anchor.s).filter(
        (item) =>
          (!high || tall.includes(item.kind)) &&
          item.kind !== 'fence' &&
          item.kind !== 'delineator' &&
          item.kind !== 'far flora' &&
          Math.hypot(item.x - anchor.x, item.s - anchor.s) < item.reach + 0.5,
      )
      expect(near).toEqual([])
      const road = world.road(anchor.s)
      expect(foregroundClear(set, anchor, { x: road.x, s: anchor.s }, high)).toBe(true)
    }
  }, 120000)

  test('cuts land on bends and crests ahead on a winding road', () => {
    const { cuts } = film('alpine', 3, 150)
    const moments = cuts.filter((cut) => cut.moment === 'bend' || cut.moment === 'crest')
    expect(moments.length).toBeGreaterThanOrEqual(3)
  }, 120000)

  test('a long straight brings a slow orbit', () => {
    const { cuts } = film('desert', 4, 120, { roadMode: 'straight' })
    expect(cuts.some((cut) => cut.kind === 'orbit')).toBe(true)
  }, 120000)

  test('an overtake cuts straight to a tracking shot', () => {
    const world = new World({ ...defaults, landscape: 'desert', roadMode: 'straight' })
    const director = new Director(9)
    const subject = { x: world.road(500).x, y: world.road(500).y, s: 500, yaw: 0, speed: 30 }
    const set = { trunks: () => [], fences: () => {}, traffic: () => [] }
    const body = bodyFootprint(world.settings)
    director.frame(subject, world, set, 'cruise', body, 16 / 9, 1 / 60)
    const first = director.shot
    let overtook = null
    for (let i = 0; i < 60 * 8 && !overtook; i++) {
      subject.s += 0.5
      director.frame(subject, world, set, i < 30 ? 'cruise' : 'pass', body, 16 / 9, 1 / 60)
      if (director.cut) overtook = director.shot
    }
    expect(first).not.toBeNull()
    expect(overtook?.moment).toBe('overtake')
    expect(overtook?.kind).toBe('track')
    expect((overtook?.start ?? 0) - (first?.start ?? 0)).toBeGreaterThanOrEqual(directing.shortest)
  })

  test('a car in the way of the camera is never driven through', () => {
    const world = new World({ ...defaults, landscape: 'desert', roadMode: 'straight' })
    const road = world.road(300)
    const user: RoadUser = {
      s: 300,
      offset: 0,
      direction: 1,
      speed: 0,
      halfLength: 2.2,
      halfWidth: 0.9,
    }
    const set = { trunks: () => [], fences: () => {}, traffic: () => [user] }
    expect(cameraClear(world, set, road.x, road.y + 1, 300)).toBe(false)
    expect(cameraClear(world, set, road.x, road.y + 1, 310)).toBe(true)
  })

  test('a tall portrait screen widens every shot', () => {
    const world = new World({ ...defaults, landscape: 'desert', roadMode: 'straight' })
    const set = { trunks: () => [], fences: () => {}, traffic: () => [] }
    const body = bodyFootprint(world.settings)
    const subject = { x: world.road(500).x, y: world.road(500).y, s: 500, yaw: 0, speed: 30 }
    const wide = new Director(4)
    const tall = new Director(4)
    wide.frame(subject, world, set, 'cruise', body, 16 / 9, 0)
    tall.frame(subject, world, set, 'cruise', body, 9 / 19.5, 0)
    expect(tall.shot?.kind).toBe(wide.shot?.kind)
    expect(tall.fov).toBeGreaterThan(wide.fov * 1.3)
  })
})
