import { describe, expect, test } from 'bun:test'
import { bodyFootprint } from './car-bodies'
import type { Trunk } from './collision'
import { Crash } from './crash'
import type { RoadUser } from './following'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { roadPoint } from './road'
import { leaderAmong } from './traffic'
import { defaults, type Settings, World } from './world'

const step = 1 / 120
const climb = 3860
const { lane } = new World(defaults).roadway

type Waiting = RoadUser & { lane: number }

interface Scene {
  laneCruise: boolean
  ruined?: boolean
  start?: number
  vehicle?: Settings['vehicle']
  users?: Waiting[]
  solids?: Trunk[]
}

function drive({
  laneCruise,
  ruined = true,
  start = climb,
  vehicle = 'touring',
  users = [],
  solids = [],
}: Scene) {
  const settings: Settings = {
    ...defaults,
    landscape: 'jungle',
    vehicle,
    laneCruise,
    traffic: 'off',
    seed: 42,
  }
  const world = new World(settings)
  const car = new CarPhysics(world, start)
  const crash = new Crash()
  const pilot = new Pilot(12345)
  const footprint = bodyFootprint(settings)
  crash.fit(settings)
  car.traffic = () => users
  car.leader = () => leaderAmong(world, users, car, footprint)
  car.trunks = () => solids
  if (ruined) {
    const { frontRight, rearRight } = crash.damage.tyres
    Object.assign(frontRight, { pressure: 0, shred: 1 })
    Object.assign(rearRight, { pressure: 0, burst: true, shred: 1 })
    crash.apply(car)
  }
  const run = (seconds: number) => {
    let repairs = 0
    for (let turn = 0; turn < seconds / step; turn++) {
      const before = pilot.repairs
      car.update(step, pilot.drive(car, step), settings)
      crash.sense(car, step, true)
      if (pilot.repairs !== before) {
        repairs++
        crash.repair()
        crash.apply(car)
      }
    }
    return repairs
  }
  return { car, crash, run }
}

const standing = (ahead: number): Waiting[] =>
  [lane, -lane].map((offset) => ({
    s: climb + ahead,
    offset,
    lane: 0,
    direction: 1,
    speed: 0,
    halfLength: 2.3,
    halfWidth: 0.95,
  }))

function barrier(ahead: number): Trunk[] {
  const world = new World({ ...defaults, landscape: 'jungle', seed: 42 })
  const road = world.road(climb + ahead)
  return Array.from({ length: 13 }, (_, index) => {
    const { x, s } = roadPoint(road, climb + ahead, index - 6)
    return { x, s, radius: 0.5, top: 60 + road.y, material: 'tree' }
  })
}

for (const laneCruise of [false, true])
  describe(laneCruise ? 'lane cruise' : 'autodrive', () => {
    test('repairs two bare rims after three seconds and drives on up the climb', () => {
      const { car, crash, run } = drive({ laneCruise })
      expect(run(2.9)).toBe(0)
      expect(run(0.3)).toBe(1)
      expect(crash.damaged).toBe(false)
      expect(car.fault.drag).toBe(0)
      expect(run(7)).toBe(0)
      expect(car.speed).toBeGreaterThan(10)
    })

    test('does not crawl on along a level road on its rims', () => {
      const { car, run } = drive({ laneCruise, start: 2380, vehicle: 'bus' })
      expect(run(10)).toBe(1)
      expect(car.speed).toBeGreaterThan(5)
    })

    test('needs no repair with whole tyres behind waiting cars', () => {
      const { car, crash, run } = drive({
        laneCruise,
        ruined: false,
        users: standing(16),
        vehicle: 'bus',
      })
      expect(run(60)).toBe(0)
      expect(crash.damaged).toBe(false)
      expect(car.s).toBeLessThan(climb + 16)
    })

    test('repairs behind waiting cars only once the road is free', () => {
      const users = standing(16)
      const { run } = drive({ laneCruise, users, vehicle: 'hatchback' })
      expect(run(60)).toBe(0)
      users.length = 0
      expect(run(10)).toBe(1)
    })

    test('repairs behind a barrier only once the road is free', () => {
      const solids = barrier(14)
      const { run } = drive({ laneCruise, solids })
      expect(run(60)).toBe(0)
      solids.length = 0
      expect(run(10)).toBe(1)
    })

    test('backs up as before once the tyres are repaired by hand', () => {
      const { car, crash, run } = drive({ laneCruise })
      expect(run(2)).toBe(0)
      crash.repair()
      crash.apply(car)
      expect(run(20)).toBe(0)
      expect(car.speed).toBeGreaterThan(10)
    })
  })
