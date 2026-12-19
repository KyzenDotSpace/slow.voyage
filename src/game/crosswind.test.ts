import { beforeAll, describe, expect, test } from 'bun:test'
import { crossingLayout, crossingOn } from './crossings'
import { Crosswind, crosswind, gustEnvelope, windExposure } from './crosswind'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates } from './road'
import { windLevel } from './sound-design'
import { SoundFrame } from './sound-frame'
import { paramIndex } from './sound-synth'
import { freshAmbience } from './soundscape'
import { clearRoad, drive, loadModels, ownOffset, prepare } from './traffic-trials'
import { stilled } from './wind-trials'
import { woodlandCoverage } from './woodland'
import { defaults, type Settings, type Vehicle, World } from './world'

beforeAll(loadModels)

const storm: Settings = { ...defaults, landscape: 'fjord', weather: 'storm' }

function site(world: World, kind: 'bridge' | 'tunnel') {
  for (let stretch = 0; stretch * crossingLayout.stretch < 80000; stretch++) {
    const found = crossingOn(world, stretch)
    if (found?.kind === kind) return found
  }
  throw new Error(`no ${kind}`)
}

function middle(world: World, kind: 'bridge' | 'tunnel') {
  const found = site(world, kind)
  return (found.start + found.end) / 2
}

const sedan = { length: 4.3, mass: 1300 }

function peakForce(
  world: World,
  s: number,
  vehicle: Vehicle,
  body = sedan,
  speed = 25,
  shelter = 0,
) {
  const wind = new Crosswind()
  wind.reset(7)
  let peak = 0
  for (let time = 0; time < 30; time += 1 / 30) {
    wind.update(world, world.road(s).x, s, world.road(s).yaw, speed, shelter, body, vehicle, 1 / 30)
    peak = Math.max(peak, Math.abs(wind.push * body.mass))
  }
  return peak
}

describe('crosswind exposure', () => {
  test('a bridge deck is fully open, a tunnel bore is still air, and dense forest breaks it', () => {
    const world = new World(storm)
    const bridge = middle(world, 'bridge')
    const tunnel = middle(world, 'tunnel')
    expect(windExposure(world, world.road(bridge).x, bridge)).toBe(1)
    expect(windExposure(world, world.road(tunnel).x, tunnel)).toBe(0)
    const forest = new World({ ...storm, landscape: 'forest' })
    const { seed, landscape } = forest.settings
    const dense: number[] = []
    for (let s = 0; s < 30000; s += 50) {
      const x = forest.road(s).x
      const cover =
        (woodlandCoverage(x - 32, s, seed, landscape) +
          woodlandCoverage(x + 32, s, seed, landscape)) /
        2
      if (cover > 0.8 && !crossingOn(forest, Math.floor(s / crossingLayout.stretch)))
        dense.push(windExposure(forest, x, s))
    }
    dense.sort((a, b) => a - b)
    expect(dense.length).toBeGreaterThan(50)
    expect(dense[Math.floor(dense.length / 2)]).toBeLessThan(0.15)
  })

  test('a storm shoves twice as hard as a grey day, clear and foggy air is still, and shelter takes it away', () => {
    const world = new World(storm)
    const bridge = middle(world, 'bridge')
    const grey = new World({ ...storm, weather: 'overcast' })
    const stormy = peakForce(world, bridge, 'hatchback')
    expect(stormy).toBeGreaterThan(peakForce(grey, bridge, 'hatchback') * 2)
    expect(peakForce(new World({ ...storm, weather: 'clear' }), bridge, 'hatchback')).toBe(0)
    expect(peakForce(new World({ ...storm, weather: 'fog' }), bridge, 'hatchback')).toBe(0)
    expect(peakForce(world, bridge, 'hatchback', sedan, 25, 1)).toBe(0)
  })

  test('the shove grows with the side the body shows the wind', () => {
    const world = new World(storm)
    const bridge = middle(world, 'bridge')
    const hatch = peakForce(world, bridge, 'hatchback')
    const van = peakForce(world, bridge, 'pickup')
    const bus = peakForce(world, bridge, 'bus', { length: 12, mass: 12000 })
    const bike = peakForce(world, bridge, 'motorcycle', { length: 2.1, mass: 280 })
    expect(van / hatch).toBeCloseTo(crosswind.profile.pickup / crosswind.profile.hatchback, 2)
    expect(bus).toBeGreaterThan(hatch * 5)
    expect(bike).toBeLessThan(hatch * 0.3)
  })

  test('a parked car is held by its tyres', () => {
    const world = new World(storm)
    expect(peakForce(world, middle(world, 'bridge'), 'hatchback', sedan, 0)).toBe(0)
  })

  test('gusts rise quickly, hold, then die away', () => {
    expect(gustEnvelope(-1)).toBe(0)
    expect(gustEnvelope(crosswind.gust.rise + 0.1)).toBe(1)
    expect(
      gustEnvelope(crosswind.gust.rise + crosswind.gust.hold + crosswind.gust.fall * 3),
    ).toBeLessThan(0.06)
  })

  test('what you hear rises and falls with the shove', () => {
    const world = new World(storm)
    const bridge = middle(world, 'bridge')
    const wind = new Crosswind()
    wind.reset(3)
    const across = wind.heading + Math.PI / 2
    const samples: { push: number; gust: number }[] = []
    for (let time = 0; time < 40; time += 1 / 30) {
      wind.update(world, world.road(bridge).x, bridge, across, 25, 0, sedan, 'hatchback', 1 / 30)
      samples.push({ push: Math.abs(wind.push), gust: wind.gust })
    }
    const mp = samples.reduce((sum, sample) => sum + sample.push, 0) / samples.length
    const mg = samples.reduce((sum, sample) => sum + sample.gust, 0) / samples.length
    let shared = 0
    let spreadP = 0
    let spreadG = 0
    for (const { push, gust } of samples) {
      shared += (push - mp) * (gust - mg)
      spreadP += (push - mp) ** 2
      spreadG += (gust - mg) ** 2
    }
    expect(shared / Math.sqrt(spreadP * spreadG)).toBeGreaterThan(0.8)
    expect(Math.max(...samples.map((sample) => sample.gust))).toBeGreaterThan(0.3)
  })
})

describe('a crosswind on the open road', () => {
  test('each gust you feel is heard in the rush, the buffet and the breeze', () => {
    const world = new World(storm)
    const bridge = site(world, 'bridge')
    const car = new CarPhysics(world)
    car.reset(bridge.start - 40)
    car.speed = 22
    const frame = new SoundFrame()
    const ambience = { ...freshAmbience(), breeze: 0.5 }
    const cruise: Input = {
      throttle: 0.4,
      boost: false,
      brake: 0,
      steer: 0,
      steeringSource: null,
      handbrake: false,
      regenBrake: 0,
    }
    const heard: { gust: number; rush: number; buffet: number; breeze: number }[] = []
    for (let step = 0; step < 5 * 60; step++) {
      car.update(1 / 60, cruise, storm)
      const values = frame.update(car, cruise, storm, ambience, 1 / 60)
      if (car.s < bridge.start || car.s > bridge.end) continue
      heard.push({
        gust: car.crosswind.gust,
        rush: (values[paramIndex.rush] ?? 0) / windLevel(car.speed),
        buffet: values[paramIndex.buffet] ?? 0,
        breeze: values[paramIndex.breeze] ?? 0,
      })
    }
    heard.sort((a, b) => a.gust - b.gust)
    const [lull] = heard
    const gust = heard.at(-1)
    if (!lull || !gust) throw new Error('never on the bridge')
    expect(gust.gust - lull.gust).toBeGreaterThan(0.2)
    expect(gust.breeze).toBeGreaterThan(lull.breeze * 1.25)
    expect(gust.buffet).toBeGreaterThan(lull.buffet + 0.005)
    expect(gust.rush).toBeGreaterThan(lull.rush * 1.08)
  })

  test('a hands-off car is nudged across its lane by the gusts on a storm bridge', () => {
    const world = new World(storm)
    const bridge = site(world, 'bridge')
    const hold: Input = {
      throttle: 0.45,
      boost: false,
      brake: 0,
      steer: 0,
      steeringSource: null,
      handbrake: false,
      regenBrake: 0,
    }
    const path = (still: boolean) =>
      stilled(still, () => {
        const car = new CarPhysics(new World(storm))
        car.reset(bridge.start - 60)
        car.speed = 25
        const across: number[] = []
        for (let frame = 0; frame < 6 * 60; frame++) {
          car.update(1 / 60, hold, storm)
          across.push(roadCoordinates(car.world, car.x, car.s).distance)
        }
        return across
      })
    const calm = path(true)
    const blown = path(false)
    const moved = Math.max(
      ...blown.map((offset, frame) => Math.abs(offset - (calm[frame] ?? offset))),
    )
    expect(moved).toBeGreaterThan(0.15)
    expect(moved).toBeLessThan(1.2)
  })

  test.each(['hatchback', 'bus'] as const)(
    'autodrive holds its lane as calmly across a storm bridge in a %s as on a still day',
    async (vehicle) => {
      const world = new World(storm)
      const bridge = site(world, 'bridge')
      const cross = async (still: boolean) => {
        const run = await prepare(
          { ...storm, vehicle },
          { start: bridge.start - 250, speed: 20, quiet: true },
        )
        clearRoad(run)
        const lane = Math.abs(run.car.lane)
        let wander = 0
        let shove = 0
        let yaw = 0
        const log = stilled(still, () =>
          drive(run, 30, undefined, () => {
            if (run.car.s < bridge.start || run.car.s > bridge.end) return
            wander = Math.max(wander, Math.abs(ownOffset(run) - lane))
            shove = Math.max(shove, Math.abs(run.car.crosswind.push))
            yaw = Math.max(yaw, Math.abs(run.car.yawRate))
          }),
        )
        expect(run.car.s).toBeGreaterThan(bridge.end)
        expect(log.contacts).toBe(0)
        expect(log.wrongLane).toBe(0)
        expect(log.offRoad).toBe(0)
        return { wander, shove, yaw }
      }
      const calm = await cross(true)
      const blown = await cross(false)
      expect(blown.shove).toBeGreaterThan(0.3)
      expect(blown.wander).toBeLessThan(calm.wander + 0.2)
      expect(blown.yaw).toBeLessThan(calm.yaw + 0.03)
    },
  )
})
