import { describe, expect, it } from 'bun:test'
import { highBeam, lowBeam } from './lamps'
import { CarPhysics } from './physics'
import { roadCoordinates } from './road'
import { autoSignal, CrashHazards, relay, Signals } from './signals'
import { angleDifference, defaults, World } from './world'

const step = 1 / 60
const cruising = { yawRate: 0, speed: 20, drift: 0, bend: 0 }

const offsets = new WeakMap<Signals, number>()

function run(
  signals: Signals,
  seconds: number,
  radius = 0,
  sideways = 0,
  assisted: -1 | 0 | 1 | null = null,
) {
  const edges: string[] = []
  for (let time = 0; time < seconds; time += step) {
    const offset = (offsets.get(signals) ?? 0) + sideways * step
    offsets.set(signals, offset)
    const yawRate = radius ? cruising.speed / radius : 0
    const edge = signals.update({ ...cruising, yawRate }, offset, assisted, step)
    if (edge) edges.push(edge)
  }
  return edges
}

describe('turn signals', () => {
  it('blinks one side with a tick on and a tock off at the relay rate', () => {
    const signals = new Signals()
    signals.signal(1)
    const edges = run(signals, relay.period * 3 - 0.05)
    expect(edges.filter((edge) => edge === 'on').length).toBe(3)
    expect(edges.filter((edge) => edge === 'off').length).toBe(3)
    signals.clock = 0.1
    expect(signals.blinkers).toEqual([1, 0])
    signals.signal(-1)
    signals.clock = 0.1
    expect(signals.blinkers).toEqual([0, 1])
  })

  it('cancels as the wheel straightens after a turn, not during a gentle lane change', () => {
    const signals = new Signals()
    signals.signal(1)
    run(signals, 1, 200)
    expect(signals.stalk).toBe(1)
    run(signals, 2, 40)
    expect(signals.stalk).toBe(1)
    run(signals, 1.5, 1000)
    expect(signals.stalk).toBe(0)
  })

  it('signals by itself through a lane change and back, then stops', () => {
    const signals = new Signals()
    run(signals, 0.6, 0, 1.5)
    expect(signals.side).toBe(0)
    run(signals, 1.2, 0, 1.5)
    expect(signals.side).toBe(1)
    run(signals, autoSignal.rebound + 1, 0, 0)
    run(signals, 2, 0, -1.5)
    expect(signals.side).toBe(-1)
    run(signals, autoSignal.linger + autoSignal.smoothing, 0, 0)
    expect(signals.side).toBe(0)
  })

  it('stays dark while cutting the inside of S-bends but still signals a lane change in one', () => {
    const swing = (lane: number) => {
      const signals = new Signals()
      const lit = new Set<number>()
      for (let time = 0; time < 24; time += step) {
        const bend = Math.sin((time / 8) * Math.PI * 2) / 150
        const moved = Math.min(1, Math.max(0, (time - 12) / 3)) * lane
        signals.update(
          { ...cruising, yawRate: bend * cruising.speed, bend },
          bend * 195 + moved,
          null,
          step,
        )
        if (signals.side) lit.add(signals.side)
      }
      return [...lit]
    }
    expect(swing(0)).toEqual([])
    expect(swing(3.4)).toEqual([1])
    expect(swing(-3.4)).toEqual([-1])
  })

  it('does not flash the other side while settling after a lane change', () => {
    const signals = new Signals()
    const shown: number[] = []
    const watch = (seconds: number, sideways: number) => {
      for (let time = 0; time < seconds; time += step) {
        run(signals, step, 0, sideways)
        shown.push(signals.side)
      }
    }
    watch(2.2, 1.6)
    watch(1.2, -1.6)
    watch(1, 0)
    expect(shown).toContain(1)
    expect(shown).not.toContain(-1)
    watch(4, 0)
    watch(2.2, -1.6)
    expect(signals.side).toBe(-1)
  })

  it('stays dark through bends of any radius, a slow wander and while drifting', () => {
    const signals = new Signals()
    for (const radius of [300, -120, 60, -25]) run(signals, 3, radius)
    for (let wander = 0; wander < 6; wander++) run(signals, 1, 0, wander % 2 ? -0.5 : 0.5)
    for (let weave = 0; weave < 8; weave++)
      for (let time = 0; time < 0.8; time += step)
        signals.update({ ...cruising, yawRate: weave % 2 ? -0.8 : 0.8 }, 0, null, step)
    expect(signals.active).toBe(false)
    for (let time = 0; time < 2; time += step)
      signals.update({ yawRate: -1, speed: 15, drift: 0.5, bend: 0 }, 0, null, step)
    expect(signals.active).toBe(false)
  })

  it('never lights an indicator on a winding road driven in lane', () => {
    for (const landscape of ['highlands', 'forest', 'desert'] as const) {
      const settings = { ...defaults, landscape, seed: 4242, roadMode: 'winding' as const }
      const world = new World(settings)
      const car = new CarPhysics(world)
      car.reset(900, car.drivingOffset)
      const signals = new Signals()
      let lit = 0
      for (let time = 0; time < 60; time += step) {
        const look = 6 + Math.abs(car.speed) * 0.3
        const ahead = world.road(car.s + look)
        const aim = Math.atan2(-(ahead.x + car.drivingOffset - car.x), look)
        car.update(
          step,
          {
            throttle: car.speed < 22 ? 0.5 : 0,
            brake: car.speed > 25 ? 0.3 : 0,
            boost: false,
            steer: Math.max(-1, Math.min(1, angleDifference(aim, car.yaw) * 6)),
            steeringSource: 'analog',
            handbrake: false,
            regenBrake: 0,
          },
          settings,
        )
        signals.update(
          {
            yawRate: car.yawRate,
            speed: car.speed,
            drift: 0,
            bend: -(world.road(car.s + 5).dx - world.road(car.s - 5).dx) / 10,
          },
          -roadCoordinates(world, car.x, car.s).distance,
          null,
          step,
        )
        if (signals.side) lit += step
      }
      expect({ landscape, lit }).toEqual({ landscape, lit: 0 })
    }
  })

  it('leaves the indicators to autodrive while it drives, racing line or not', () => {
    const signals = new Signals()
    run(signals, step, 0, 0, -1)
    expect(signals.side).toBe(-1)
    run(signals, 3, 20, 2, 0)
    expect(signals.side).toBe(0)
  })
})

describe('hazard lights', () => {
  it('flash both sides from the switch or from any system that asks, until all let go', () => {
    const signals = new Signals()
    signals.signal(1)
    signals.requestHazards('crash', true)
    signals.clock = 0.1
    expect(signals.blinkers).toEqual([1, 1])
    signals.toggleHazards()
    signals.requestHazards('crash', false)
    expect(signals.hazards).toBe(true)
    signals.toggleHazards()
    expect(signals.hazards).toBe(false)
    expect(signals.blinkers).toEqual([1, 0])
  })
})

describe('headlights', () => {
  it('cycles automatic, off, dipped and main beam, and flashes main beam while held', () => {
    const signals = new Signals()
    expect(signals.beam(0)).toEqual({ level: 0, high: false })
    expect(signals.beam(1)).toEqual({ level: 1, high: false })
    expect(signals.cycleHeadlights()).toBe('off')
    expect(signals.beam(1).level).toBe(0)
    expect(signals.cycleHeadlights()).toBe('low')
    expect(signals.beam(0)).toEqual({ level: 1, high: false })
    signals.flashing = true
    expect(signals.beam(0)).toEqual({ level: 1, high: true })
    signals.flashing = false
    expect(signals.cycleHeadlights()).toBe('high')
    expect(signals.beam(0).high).toBe(true)
    expect(signals.cycleHeadlights()).toBe('auto')
  })

  it('main beam lights the road far above the dipped cutoff', () => {
    const far = 0.006
    expect(lowBeam(0, far, 1)).toBeLessThan(0.05)
    expect(highBeam(0, far, 1)).toBeGreaterThan(0.8)
    for (const across of [-0.4, -0.1, 0, 0.1, 0.4])
      for (const upward of [-0.1, -0.03, -0.01, 0])
        expect(highBeam(across, upward, 1)).toBeGreaterThanOrEqual(lowBeam(across, upward, 1))
  })
})

describe('crash hazards', () => {
  const run = (
    hazards: CrashHazards,
    crashed: boolean,
    kmh: number,
    cruising: boolean,
    seconds: number,
  ) => {
    let on = false
    for (let t = 0; t < seconds; t += 1 / 60)
      on = hazards.update(crashed, kmh / 3.6, cruising, 1 / 60)
    return on
  }

  it('stay on while the car is stopped or crawling after a crash', () => {
    const hazards = new CrashHazards()
    expect(run(hazards, true, 0, false, 10)).toBe(true)
    expect(run(hazards, true, 15, false, 20)).toBe(true)
    expect(run(hazards, true, 25, true, 20)).toBe(true)
  })

  it('end once the car has been moving above 30 km/h for about five seconds', () => {
    const hazards = new CrashHazards()
    run(hazards, true, 0, false, 2)
    expect(run(hazards, true, 50, false, 4.8)).toBe(true)
    expect(run(hazards, true, 50, false, 0.4)).toBe(false)
    expect(run(hazards, true, 0, false, 5)).toBe(false)
  })

  it('restart the five seconds if the car slows below 30 km/h', () => {
    const hazards = new CrashHazards()
    run(hazards, true, 50, false, 4)
    run(hazards, true, 20, false, 1)
    expect(run(hazards, true, 50, false, 4)).toBe(true)
  })

  it('never let autodrive cruise with crash hazards on', () => {
    const hazards = new CrashHazards()
    run(hazards, true, 0, true, 3)
    expect(run(hazards, true, 35, true, 0.1)).toBe(false)
  })

  it('end on repair and light again after the next crash', () => {
    const hazards = new CrashHazards()
    expect(run(hazards, true, 0, false, 1)).toBe(true)
    expect(run(hazards, false, 0, false, 1)).toBe(false)
    expect(run(hazards, true, 0, false, 1)).toBe(true)
  })

  it('switch the blinking off on the signals once the request ends', () => {
    const signals = new Signals()
    const hazards = new CrashHazards()
    signals.requestHazards('crash', hazards.update(true, 0, false, 1 / 60))
    expect(signals.active).toBe(true)
    signals.requestHazards('crash', run(hazards, true, 92, true, 1))
    expect(signals.active).toBe(false)
  })
})
