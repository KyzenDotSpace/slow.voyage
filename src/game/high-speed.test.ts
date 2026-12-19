import { describe, expect, test } from 'bun:test'
import { automaticTarget, neutralInput, resolveInput } from './controls'
import { fitCar } from './engines'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates, roadLayout } from './road'
import { SimulationClock } from './simulation-clock'
import { vehicleMetrics } from './vehicles'
import {
  type AssistanceMode,
  defaults,
  type Settings,
  type Vehicle,
  vehicles,
  World,
} from './world'

const routes = [
  { landscape: 'highlands', seed: 42 },
  { landscape: 'alpine', seed: 43 },
  { landscape: 'desert', seed: 99 },
] as const

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

class RailedWorld extends FlatWorld {
  override guardrail() {
    return true
  }
}

interface Drive {
  vehicle: Vehicle
  route: (typeof routes)[number]
  mode: AssistanceMode
  manual: (time: number) => Input
  seconds: number
  speed?: number
  offset?: number
  yawError?: number
  frame?: (index: number) => number
}

function drive({
  vehicle,
  route,
  mode,
  manual,
  seconds,
  speed = 0,
  offset = 0,
  yawError = 0,
  frame,
}: Drive) {
  const settings: Settings = { ...defaults, vehicle, ...route, cruiseSpeed: 45 }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.reset(300)
  car.x += offset
  car.yaw = world.road(300).yaw + yawError
  car.speed = speed
  car.suspension.reset(car)
  const clock = new SimulationClock()
  const result = { maxOffset: 0, leftRoad: false, impact: 0, maxSlipOnRoad: 0, finite: true, car }
  let time = 0
  for (let index = 0; time < seconds; index++) {
    const elapsed = frame?.(index) ?? 1 / 60
    time += elapsed
    clock.advance(elapsed, (dt) => {
      const automatic = car.autoInput(automaticTarget(mode, settings.cruiseSpeed, vehicle))
      car.update(dt, resolveInput(manual(time), automatic, mode, false), settings)
      result.maxOffset = Math.max(
        result.maxOffset,
        Math.abs(roadCoordinates(world, car.x, car.s).distance),
      )
      result.leftRoad ||= car.offroad
      result.impact = Math.max(result.impact, car.impact)
      result.finite &&= Number.isFinite(car.x + car.s + car.y + car.speed + car.yawRate)
      if (!result.leftRoad && Math.abs(car.speed) > 5)
        result.maxSlipOnRoad = Math.max(
          result.maxSlipOnRoad,
          Math.abs(Math.atan2(car.lateralSpeed, Math.abs(car.speed))),
        )
    })
  }
  return result
}

const floored = () => ({ ...neutralInput, throttle: 1, boost: true })

describe('high-speed assistance', () => {
  test.each(vehicles)(
    '%s autosteer keeps the lane with the throttle and boost held down',
    (vehicle) => {
      for (const route of routes) {
        const run = drive({ vehicle, route, mode: 'steer', manual: floored, seconds: 75 })
        expect({ route, leftRoad: run.leftRoad, finite: run.finite }).toEqual({
          route,
          leftRoad: false,
          finite: true,
        })
        expect(run.impact).toBeLessThan(0.5)
        expect(run.car.distance).toBeGreaterThan(1500)
      }
    },
    180000,
  )

  test.each(vehicles)(
    '%s autodrive holds maximum cruise through long frame stalls',
    (vehicle) => {
      for (const route of routes) {
        const run = drive({
          vehicle,
          route,
          mode: 'full',
          manual: () => neutralInput,
          seconds: 60,
          frame: (index) => (index % 37 === 0 ? 0.2 : 1 / 60),
        })
        expect({ route, leftRoad: run.leftRoad }).toEqual({ route, leftRoad: false })
        expect(run.maxOffset).toBeLessThan(1.5)
      }
    },
    180000,
  )

  test.each(vehicles)(
    '%s assistance engaged at speed beside the lane before a tight bend recovers without spinning',
    (vehicle) => {
      for (const mode of ['full', 'steer'] as const)
        for (const route of routes) {
          const run = drive({
            vehicle,
            route,
            mode,
            manual: mode === 'steer' ? floored : () => neutralInput,
            seconds: 30,
            speed: 42,
            offset: 1.5,
            yawError: 0.05,
          })
          const margin = vehicle === 'motorcycle' ? roadLayout.shoulder + 0.25 : 0
          expect(run.maxOffset).toBeLessThan(run.car.world.roadway.halfWidth + margin)
          expect(run.impact).toBeLessThan(0.5)
          expect(Math.abs(run.car.yawRate)).toBeLessThan(0.5)
        }
    },
    180000,
  )
})

describe('high-speed manual handling', () => {
  const step = (time: number): Input => ({
    ...neutralInput,
    throttle: 1,
    steer: time > 2 && time < 3.5 ? 1 : 0,
    steeringSource: 'digital',
  })
  const slalom = (time: number): Input => ({
    ...neutralInput,
    throttle: 1,
    boost: true,
    steer: Math.sin(Math.PI * time),
    steeringSource: 'digital',
  })
  test.each(vehicles)(
    '%s full-lock inputs at 40 m/s never spin the vehicle on pavement',
    (vehicle) => {
      for (const manual of [step, slalom])
        for (const route of routes) {
          const run = drive({ vehicle, route, mode: 'off', manual, seconds: 8, speed: 40 })
          expect(run.finite).toBe(true)
          expect(run.maxSlipOnRoad).toBeLessThan(0.35)
        }
    },
  )

  test.each(vehicles)(
    '%s tires never ask for far more grip than exists while parking keeps full lock',
    (vehicle) => {
      const settings: Settings = { ...defaults, vehicle, roadWidth: 'narrow' }
      const metrics = vehicleMetrics[vehicle]
      for (const speed of [3, 33]) {
        const car = new CarPhysics(new FlatWorld(settings))
        car.speed = speed
        for (let step = 0; step < 90; step++)
          car.update(1 / 120, { ...neutralInput, steer: 1, steeringSource: 'digital' }, settings)
        const lateral =
          (car.speed * car.speed * Math.tan(Math.abs(car.steering))) / metrics.wheelbase
        if (speed === 3) expect(car.steering).toBeCloseTo(car.steeringControl.angle, 8)
        else {
          expect(car.steeringControl.angle).toBeGreaterThanOrEqual(car.steering)
          expect(lateral).toBeLessThan(9.81 * 1.6)
        }
      }
    },
  )

  test.each(vehicles)(
    '%s keyboard taps at highway speed nudge the car without leaving the lane',
    (vehicle) => {
      for (const route of routes)
        for (const direction of [-1, 1]) {
          const settings: Settings = { ...defaults, vehicle, ...route, cruiseSpeed: 33 }
          const world = new World(settings)
          const car = new CarPhysics(world)
          car.reset(900)
          car.speed = 33
          car.suspension.reset(car)
          for (let step = 0; step < 240; step++) car.update(1 / 120, car.autoInput(33), settings)
          let maxOffset = 0
          for (let step = 0; step < 6 * 120; step++) {
            const time = step / 120
            const manual: Input =
              time < 0.12
                ? { ...neutralInput, steer: direction, steeringSource: 'digital' }
                : neutralInput
            car.update(
              1 / 120,
              resolveInput(manual, car.autoInput(33), time < 0.4 ? 'speed' : 'full', false),
              settings,
            )
            maxOffset = Math.max(maxOffset, Math.abs(roadCoordinates(world, car.x, car.s).distance))
          }
          expect(maxOffset).toBeLessThan(2.2)
          expect(car.offroad).toBe(false)
        }
    },
  )

  test.each(vehicles)(
    '%s held keyboard steering builds to cornering grip without sliding at speed',
    (vehicle) => {
      const settings: Settings = {
        ...defaults,
        vehicle,
        steeringAssist: 'light',
        roadWidth: 'narrow',
      }
      const car = new CarPhysics(new FlatWorld(settings))
      let reached = Number.POSITIVE_INFINITY
      let hardest = 0
      const speed = Math.min(33, fitCar(settings).metrics.maxSpeed * 0.95)
      for (let step = 0; step < 240 && !car.offroad; step++) {
        car.speed = speed
        car.update(1 / 120, { ...neutralInput, steer: 1, steeringSource: 'digital' }, settings)
        const cornering = Math.abs(car.yawRate * car.speed) / 9.81
        hardest = Math.max(hardest, cornering)
        if (cornering > 0.5 && reached === Number.POSITIVE_INFINITY) reached = step / 120
      }
      expect(reached).toBeLessThan(1.6)
      expect(hardest).toBeLessThan(1.5)
    },
  )

  test.each(vehicles)(
    '%s quarter-second keyboard taps at top speed barely turn the nose with light assist',
    (vehicle) => {
      const settings: Settings = { ...defaults, vehicle, steeringAssist: 'light' }
      const car = new CarPhysics(new FlatWorld(settings))
      car.reset(300)
      car.speed = vehicleMetrics[vehicle].maxSpeed * 0.95
      car.suspension.reset(car)
      let slid = 0
      for (let step = 0; step < 90; step++) {
        car.update(
          1 / 120,
          { ...neutralInput, throttle: 0.6, steer: step < 30 ? 1 : 0, steeringSource: 'digital' },
          settings,
        )
        slid = Math.max(slid, Math.abs(car.lateralSpeed))
      }
      expect(Math.abs(car.yaw)).toBeGreaterThan(0.002)
      expect(Math.abs(car.yaw)).toBeLessThan(0.035)
      expect(Math.abs(car.x)).toBeLessThan(0.8)
      expect(slid).toBeLessThan(0.5)
    },
  )

  test.each(vehicles)('%s keeps steering authority at full throttle and boost', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const response = () => {
      const car = new CarPhysics(new FlatWorld(settings))
      car.speed = 29
      for (let step = 0; step < 60; step++)
        car.update(
          1 / 120,
          { ...neutralInput, throttle: 1, boost: true, steer: 0.11, steeringSource: 'automatic' },
          settings,
        )
      return (
        Math.abs(car.yawRate) /
        Math.abs((car.speed * Math.tan(car.steering)) / vehicleMetrics[vehicle].wheelbase)
      )
    }
    expect(response()).toBeGreaterThan(0.4)
  })
})

class GrassWorld extends FlatWorld {
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: false, sand: false, slopeX: 0, slopeS: 0 }
  }
}

class OpenRoad extends FlatWorld {
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const hyper: Settings = {
  ...defaults,
  landscape: 'desert',
  roadMode: 'straight',
  vehicle: 'supercar',
  engineCar: 'Bugatti Chiron Super Sport 300+',
  power: 2,
}

function cruiseAt(world: World, kmh: number) {
  const car = new CarPhysics(world)
  car.reset(2000)
  car.speed = kmh / 3.6
  car.suspension.reset(car)
  for (let step = 0; step < 240; step++) {
    car.speed = kmh / 3.6
    car.update(1 / 120, { ...neutralInput, throttle: 1 }, world.settings)
  }
  return car
}

function keys(presses: [from: number, to: number, side: number][]) {
  return (time: number): Input => {
    const pressed = presses.find(([from, to]) => time >= from && time < to)
    return pressed
      ? { ...neutralInput, throttle: 1, steer: pressed[2], steeringSource: 'digital' }
      : { ...neutralInput, throttle: 1 }
  }
}

describe('keyboard driving at 450 and 600 km/h', () => {
  test.each([450, 600])(
    'at %i km/h a quick press changes lane and leaves the car parallel to the road',
    (kmh) => {
      for (const side of [-1, 1])
        for (const hold of [0.1, 0.25, 0.5]) {
          const world = new World(hyper)
          const car = cruiseAt(world, kmh)
          const input = keys([[0, hold, side]])
          let widest = 0
          let offroad = false
          for (let step = 0; step < 6 * 120; step++) {
            car.update(1 / 120, input(step / 120), hyper)
            widest = Math.max(widest, Math.abs(roadCoordinates(world, car.x, car.s).distance))
            offroad ||= car.offroad
          }
          const settled = roadCoordinates(world, car.x, car.s)
          expect({ kmh, side, hold, offroad }).toEqual({ kmh, side, hold, offroad: false })
          expect(widest).toBeLessThan(world.roadway.halfWidth - 1)
          expect(Math.abs(car.yaw - settled.road.yaw)).toBeLessThan(0.001)
          for (let step = 0; step < 2 * 120; step++) car.update(1 / 120, input(99), hyper)
          const later = roadCoordinates(world, car.x, car.s)
          expect(Math.abs(later.distance - settled.distance)).toBeLessThan(0.05)
        }
    },
  )

  test.each([450, 600])(
    'at %i km/h a tap out and a tap back, as the tester pressed them, stays on the road',
    (kmh) => {
      const world = new World(hyper)
      const car = cruiseAt(world, kmh)
      const input = keys([
        [0, 0.25, 1],
        [0.7, 0.95, -1],
        [4.5, 4.75, -1],
        [5.2, 5.45, 1],
      ])
      let widest = 0
      for (let step = 0; step < 9 * 120; step++) {
        car.update(1 / 120, input(step / 120), hyper)
        widest = Math.max(widest, Math.abs(roadCoordinates(world, car.x, car.s).distance))
        expect(car.offroad).toBe(false)
      }
      expect(widest).toBeLessThan(world.roadway.halfWidth - 1)
      expect(Math.abs(car.yaw - world.road(car.s).yaw)).toBeLessThan(0.001)
    },
  )

  test.each([450, 600])('at %i km/h a held key sweeps into a steady turn', (kmh) => {
    const car = new CarPhysics(new OpenRoad(hyper))
    car.reset(300)
    car.speed = kmh / 3.6
    car.suspension.reset(car)
    const trace: number[] = []
    let slip = 0
    for (let step = 0; step < 1.5 * 120; step++) {
      car.update(
        1 / 120,
        { ...neutralInput, throttle: 1, steer: 1, steeringSource: 'digital' },
        hyper,
      )
      trace.push((car.yawRate * car.speed) / 9.81)
      slip = Math.max(slip, Math.abs(car.lateralSpeed / car.speed))
    }
    expect(trace[29]).toBeGreaterThan(0.2)
    expect(trace[29]).toBeLessThan(0.6)
    for (let index = 1; index < trace.length; index++)
      expect(trace[index] ?? 0).toBeGreaterThanOrEqual((trace[index - 1] ?? 0) - 0.001)
    expect(Math.max(...trace)).toBeGreaterThan(1)
    expect(Math.max(...trace)).toBeLessThan(1.5)
    expect(slip).toBeLessThan(0.01)
  })

  test('below highway speed a key still turns as freely as before', () => {
    const settings: Settings = { ...hyper, landscape: 'highlands' }
    const car = new CarPhysics(new FlatWorld(settings))
    car.reset(300)
    car.speed = 40
    car.suspension.reset(car)
    for (let step = 0; step < 30; step++)
      car.update(1 / 120, { ...neutralInput, steer: 1, steeringSource: 'digital' }, settings)
    expect(Math.abs(car.yawRate * car.speed) / 9.81).toBeGreaterThan(1)
  })

  test('the speed reading does not climb while the car spins in the air with the throttle down', () => {
    const car = new CarPhysics(new FlatWorld(hyper))
    car.reset(300)
    car.y += 30
    car.speed = 40
    car.lateralSpeed = 20
    car.yawRate = 2
    car.suspension.updateOffsets(car)
    let reading = car.telemetry().speed
    for (let step = 0; step < 120; step++) {
      car.update(1 / 120, { ...neutralInput, throttle: 1, boost: true }, hyper)
      expect(car.suspension.wheels.some((wheel) => wheel.contact)).toBe(false)
      expect(car.telemetry().speed).toBeLessThanOrEqual(reading + 1e-9)
      reading = car.telemetry().speed
    }
    expect(reading).toBeGreaterThan(40)
  })
})

class VergeWorld extends FlatWorld {
  constructor(
    settings: Settings,
    public loose: boolean,
  ) {
    super(settings)
  }
  override surface(x: number, _s: number) {
    const onRoad = Math.abs(x) < this.roadway.halfWidth + roadLayout.shoulder
    return { height: 0, onRoad, sand: this.loose && !onRoad, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

describe('rough ground and flight', () => {
  test.each([450, 600])(
    'running onto the verge at %i km/h scrubs speed without tipping the car over',
    (kmh) => {
      for (const sandy of [false, true]) {
        const car = new CarPhysics(new VergeWorld(hyper, sandy))
        car.reset(300)
        car.x = 3
        car.yaw = -0.03
        car.speed = kmh / 3.6
        car.suspension.reset(car)
        let tipped = 0
        let airborne = 0
        let offroad = false
        for (let step = 0; step < 4 * 120; step++) {
          car.update(1 / 120, { ...neutralInput, throttle: 1 }, hyper)
          tipped = Math.max(tipped, Math.abs(car.pitch), Math.abs(car.roll))
          if (!car.suspension.wheels.some((wheel) => wheel.contact)) airborne++
          offroad ||= car.offroad
        }
        expect(offroad).toBe(true)
        expect(tipped).toBeLessThan(0.1)
        expect(airborne).toBe(0)
        expect(Math.abs(car.yaw)).toBeLessThan(0.1)
        expect(car.telemetry().speed).toBeLessThan((kmh / 3.6) * 0.97)
        expect(car.telemetry().speed).toBeGreaterThan((kmh / 3.6) * 0.5)
      }
    },
  )

  test.each(vehicles)('%s full throttle on rough ground settles at a calm speed', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new GrassWorld(settings))
    car.speed = 40
    for (let step = 0; step < 20 * 120; step++)
      car.update(1 / 120, { ...neutralInput, throttle: 1 }, settings)
    expect(car.offroad).toBe(true)
    expect(car.speed).toBeGreaterThan(10)
    expect(car.speed).toBeLessThan(27)
  })

  const fall = (vehicle: (typeof vehicles)[number], roll: number, rollRate: number) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    car.y += 12
    car.speed = 25
    car.pitch = 0.5
    car.pitchRate = 1.5
    if (vehicleMetrics[vehicle].trackWidth) {
      car.roll = roll
      car.rollRate = rollRate
    }
    car.suspension.updateOffsets(car)
    let landed = false
    for (let step = 0; step < 4 * 120 && !landed; step++) {
      car.update(1 / 120, neutralInput, settings)
      landed =
        car.suspension.wheels.some((wheel) => wheel.load > 0) || car.suspension.struck !== null
    }
    return { car, landed }
  }

  test.each(vehicles)('%s settles a small wobble in the air before landing', (vehicle) => {
    const { car, landed } = fall(vehicle, -0.3, -0.4)
    expect(landed).toBe(true)
    expect(Math.abs(car.pitch)).toBeLessThan(0.12)
    expect(Math.abs(car.roll)).toBeLessThan(0.12)
  })

  test.each(vehicles.filter((vehicle) => vehicleMetrics[vehicle].trackWidth))(
    '%s keeps tumbling through the air instead of righting itself',
    (vehicle) => {
      const { car, landed } = fall(vehicle, -0.4, -2)
      expect(landed).toBe(true)
      expect(Math.abs(car.roll)).toBeGreaterThan(1)
    },
  )
})

test.each(['touring', 'roadster', 'motorcycle'] as const)(
  '%s held keyboard steering bites within half a second at 90 km/h',
  (vehicle) => {
    const settings: Settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    car.reset(300)
    car.speed = 25
    car.suspension.reset(car)
    const trace: number[] = []
    while (trace.length < 60 && !car.offroad) {
      car.update(
        1 / 120,
        { ...neutralInput, throttle: 0.5, steer: 1, steeringSource: 'digital' },
        settings,
      )
      trace.push(Math.abs(car.yawRate * car.speed) / 9.81)
    }
    expect(trace.length).toBe(60)
    expect(trace[23]).toBeGreaterThan(0.09)
    expect(trace[59]).toBeGreaterThan(0.3)
  },
)

describe('guardrail glances at speed', () => {
  test.each(vehicles.filter((vehicle) => vehicle !== 'motorcycle'))(
    '%s glances off a rail and leaves it instead of riding along it',
    (vehicle) => {
      for (const speed of [25, 45]) {
        const kept: Record<number, number> = {}
        for (const angle of [0.03, 0.1, 0.25]) {
          const settings: Settings = { ...defaults, vehicle }
          const car = new CarPhysics(new RailedWorld(settings))
          car.reset(300)
          car.x = 1.2
          car.yaw = -angle
          car.speed = speed
          car.suspension.reset(car)
          let touching = 0
          let touched = false
          let before = speed
          let after = 0
          for (let step = 0, linger = -1; step < 480 && linger !== 0; step++) {
            const moving = Math.hypot(car.speed, car.lateralSpeed)
            car.update(1 / 120, { ...neutralInput, throttle: 0.5 }, settings)
            if (car.scrape > 0) {
              if (!touched) before = moving
              touched = true
              touching += 1 / 120
            } else if (touched && linger < 0) linger = 12
            if (linger > 0) linger--
            after = Math.hypot(car.speed, car.lateralSpeed)
          }
          const awayX = -Math.sin(car.yaw) * car.speed + Math.cos(car.yaw) * car.lateralSpeed
          expect(touched).toBe(true)
          expect(touching).toBeLessThan(0.15)
          expect(awayX).toBeLessThan(0)
          kept[angle] = after / before
        }
        expect(kept[0.03]).toBeGreaterThan(0.85)
        expect(kept[0.25]).toBeGreaterThan(0.5)
        expect(kept[0.25]).toBeLessThan((kept[0.03] ?? 0) - 0.08)
      }
    },
  )
})
