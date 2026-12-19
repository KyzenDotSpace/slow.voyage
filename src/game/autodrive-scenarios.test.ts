import { beforeAll, describe, expect, test } from 'bun:test'
import type { Trunk } from './collision'
import { type RoadWidth, roadCoordinates } from './road'
import {
  clearRoad,
  drive,
  Flat,
  loadModels,
  ownOffset,
  place,
  prepare,
  type Run,
  report,
  step,
  trafficScenario,
} from './traffic-trials'
import type { Landscape, RoadMode, Settings, Vehicle } from './world'

beforeAll(loadModels)

const headOn = 1.5

function safe(outcome: ReturnType<typeof report>) {
  return {
    contacts: outcome.contacts,
    hits: outcome.hits,
    closeCall: outcome.nearest !== null && outcome.nearest < headOn,
    wrongLane: outcome.wrongLane,
    offRoad: outcome.offRoad,
    stalled: outcome.longestStall > 20,
    rescues: outcome.rescues,
  }
}

const clean = {
  contacts: 0,
  hits: 0,
  closeCall: false,
  wrongLane: 0,
  offRoad: 0,
  stalled: false,
  rescues: 0,
}

function until(run: Run, seconds: number, done: () => boolean) {
  for (let elapsed = 0; elapsed < seconds; elapsed += step) {
    drive(run, step)
    if (done()) return elapsed
  }
  return Number.POSITIVE_INFINITY
}

describe('autodrive in awkward spots', () => {
  test.each([false, true])(
    'handed the wheel in the oncoming lane at walking pace, it is home before the oncoming car arrives, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare(
        { rightHandDrive, seed: 5 },
        { start: 500, speed: 1, make: Flat, quiet: true, across: 0 },
      )
      clearRoad(run)
      const road = run.world.road(500)
      run.car.x = road.x - run.car.lane
      const oncoming = place(run, 70, -1, 15)
      const half = run.footprint.halfWidth
      const home = until(run, 20, () => ownOffset(run) > half + 0.25)
      const log = drive(run, 15)
      expect(home).toBeLessThan(5)
      expect(log.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(oncoming.s).toBeLessThan(run.car.s)
    },
  )

  test.each([false, true])(
    'waits behind a broken down car while traffic comes the other way, then goes round it, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare(
        { rightHandDrive, seed: 5 },
        { start: 400, speed: 18, make: Flat, quiet: true },
      )
      clearRoad(run)
      const broken = place(run, 150, 1, 0)
      broken.cruise = 0
      const stream = [place(run, 260, -1, 20), place(run, 330, -1, 20), place(run, 420, -1, 20)]
      const log = drive(run, 60)
      const outcome = report(run, log)
      expect(outcome.contacts).toBe(0)
      expect(outcome.hits).toBe(0)
      expect(outcome.nearest === null || outcome.nearest > headOn).toBe(true)
      expect(run.car.s - broken.s).toBeGreaterThan(200)
      expect(stream.every((other) => other.speed > 5 || !run.traffic.cars.includes(other))).toBe(
        true,
      )
    },
  )

  test.each([false, true])(
    'moves over for a van parked half on the road and squeezes past an oncoming car slowly, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare(
        { rightHandDrive, seed: 5, roadWidth: 'narrow', vehicle: 'bus' },
        { start: 400, speed: 18, make: Flat, quiet: true },
      )
      clearRoad(run)
      const kerb = Math.sign(run.car.lane) * (run.world.roadway.halfWidth + 0.8)
      const van: Trunk[] = [-2, 0, 2].map((along) => ({
        x: kerb,
        s: 560 + along,
        radius: 1.1,
        top: 2,
        material: 'car',
      }))
      run.car.trunks = () => van
      const oncoming = place(run, 210, -1, 14)
      let slowest = Number.POSITIVE_INFINITY
      let widest = Number.NEGATIVE_INFINITY
      const log = drive(run, 40, undefined, () => {
        const frame = roadCoordinates(run.world, run.car.x, run.car.s)
        if (Math.abs(frame.s - 560) < 6) {
          slowest = Math.min(slowest, run.car.speed)
          widest = Math.max(widest, Math.abs(frame.distance - kerb))
        }
      })
      expect(run.car.hits).toBe(0)
      expect(log.contacts).toBe(0)
      expect(widest).toBeGreaterThan(1.1 + run.footprint.halfWidth + 0.25)
      expect(run.car.s).toBeGreaterThan(700)
      expect(oncoming.s).toBeLessThan(560)
      expect(slowest).toBeLessThan(18)
    },
  )
})

describe('autodrive meeting oncoming traffic', () => {
  test.each([
    ['bus', 'narrow', true],
    ['bus', 'narrow', false],
    ['hatchback', 'normal', true],
  ] as const)(
    'a %s on a %s road holds toward the kerb only when the meeting is tight, right hand drive %p',
    async (vehicle, roadWidth, rightHandDrive) => {
      const run = await prepare(
        { rightHandDrive, seed: 5, roadWidth, vehicle },
        { start: 400, speed: 15, make: Flat, quiet: true },
      )
      clearRoad(run)
      const lane = Math.abs(run.car.lane)
      const half = run.footprint.halfWidth
      const oncoming = place(run, 160, -1, 15)
      const side = Math.sign(run.car.lane) || 1
      let passing = Number.NaN
      let clearance = Number.POSITIVE_INFINITY
      const log = drive(run, 12, undefined, () => {
        if (!run.traffic.cars.includes(oncoming)) return
        if (Math.abs(oncoming.s - run.car.s) > 3) return
        const own = ownOffset(run)
        passing = Number.isNaN(passing) ? own : Math.max(passing, own)
        clearance = Math.min(clearance, own - half - side * oncoming.offset - oncoming.halfWidth)
      })
      const settled = ownOffset(run)
      expect(log.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(oncoming.s).toBeLessThan(run.car.s)
      expect(Number.isNaN(passing)).toBe(false)
      if (vehicle === 'bus') {
        expect(passing).toBeGreaterThan(lane + 0.08)
        expect(passing + half).toBeLessThan(run.world.roadway.halfWidth)
        expect(clearance).toBeGreaterThan(0.6)
        expect(Math.abs(settled - lane)).toBeLessThan(0.15)
      } else expect(passing).toBeLessThanOrEqual(lane)
    },
  )
})

describe('autodrive among slow traffic', () => {
  test.each([23, 138])(
    'passes the first of a line of slow cars and slots in without running into the next one, scene %i',
    async (seed) => {
      const { run } = await trafficScenario(seed)
      const passed = run.pilot.overtake.passed
      const log = drive(run, 60)
      expect(log.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(run.pilot.overtake.passed - passed).toBeGreaterThan(0)
    },
  )

  test('never touches another car across a spread of generated traffic scenes', async () => {
    const touched: string[] = []
    for (const seed of [278, 299, 328, ...Array.from({ length: 20 }, (_, i) => 900 + i)]) {
      const { run, name } = await trafficScenario(seed)
      const log = drive(run, 60)
      const cars = log.hits.car ?? 0
      if (log.contacts || cars) touched.push(`#${seed} ${name}: ${log.events.join('; ')}`)
    }
    expect(touched).toEqual([])
  }, 120000)
})

const journeys: [Landscape, number, boolean, Vehicle, RoadMode, RoadWidth, Settings['weather']][] =
  [
    ['fjord', 184, true, 'hatchback', 'winding', 'normal', 'overcast'],
    ['canyon', 263, true, 'hatchback', 'calm', 'narrow', 'storm'],
    ['canyon', 225, false, 'bus', 'straight', 'narrow', 'clear'],
    ['forest', 373, true, 'bus', 'winding', 'narrow', 'storm'],
    ['jungle', 191, false, 'roadster', 'calm', 'narrow', 'rain'],
    ['alpine', 121, false, 'supercar', 'winding', 'normal', 'rain'],
    ['highlands', 145, true, 'hatchback', 'winding', 'narrow', 'clear'],
    ['desert', 228, false, 'touring', 'straight', 'wide', 'storm'],
    ['alpine', 376, true, 'touring', 'winding', 'wide', 'rain'],
    ['canyon', 256, false, 'pickup', 'winding', 'normal', 'rain'],
  ]

describe('long drives through real scenery and traffic', () => {
  test.each(journeys)(
    '%s seed %i right hand drive %p, %s on a %s %s road in %s weather',
    async (landscape, seed, rightHandDrive, vehicle, roadMode, roadWidth, weather) => {
      const run = await prepare(
        {
          landscape,
          seed,
          rightHandDrive,
          vehicle,
          roadMode,
          roadWidth,
          weather,
          traffic: 'normal',
        },
        { start: 300, speed: 20, scenery: true },
      )
      const outcome = report(run, drive(run, 200))
      expect(safe(outcome)).toEqual(clean)
      expect(outcome.distance).toBeGreaterThan(3000)
    },
    60000,
  )
})
