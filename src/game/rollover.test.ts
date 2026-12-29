import { describe, expect, test } from 'bun:test'
import { footprints, type Trunk } from './collision'
import { neutralInput } from './controls'
import { CarDamage, damageLayout, severityOf } from './damage'
import { CarPhysics } from './physics'
import { tumble } from './rollover'
import { vehicleMetrics } from './vehicles'
import { clamp, defaults, type Settings, type Vehicle, World } from './world'

const step = 1 / 120

class Proving extends World {
  tilt = 0
  ramp = 0
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(x: number, s: number) {
    const kick = this.ramp && x < 0 && s > 20 && s < 26 ? ((s - 20) / 6) * this.ramp : 0
    return {
      height: x * Math.tan(this.tilt) + kick,
      onRoad: true,
      sand: false,
      slopeX: Math.tan(this.tilt),
      slopeS: kick ? this.ramp / 6 : 0,
    }
  }
  override guardrail() {
    return false
  }
}

interface Run {
  tilt?: number
  ramp?: number
  speed?: number
  slide?: number
  steer?: number
  seconds?: number
  stones?: Trunk[]
}

function drive(vehicle: Vehicle, run: Run) {
  const settings: Settings = { ...defaults, vehicle }
  const world = new Proving(settings)
  world.tilt = run.tilt ?? 0
  world.ramp = run.ramp ?? 0
  const car = new CarPhysics(world)
  car.trunks = () => run.stones ?? []
  car.reset(0)
  car.speed = run.speed ?? 0
  car.lateralSpeed = run.slide ?? 0
  let leaned = 0
  let over = 0
  let landing = 0
  for (let index = 0; index < (run.seconds ?? 6) / step; index++) {
    const before = car.hits
    car.update(
      step,
      { ...neutralInput, steer: run.steer ?? 0, brake: run.speed || run.slide ? 0 : 1 },
      settings,
    )
    leaned = Math.max(leaned, Math.abs(car.roll))
    if (car.hits > before && car.hitOver > 0) {
      over = Math.max(over, car.hitOver)
      landing = Math.max(landing, severityOf(car.hitSpeed, car.hitMaterial))
    }
  }
  return { car, leaned, over, landing }
}

function tumbled(
  vehicle: Vehicle,
  start: Partial<CarPhysics>,
  seconds: number,
  slope: number,
  seen: (car: CarPhysics, time: number) => void = () => {},
) {
  const settings: Settings = { ...defaults, vehicle }
  const world = new Proving(settings)
  world.tilt = Math.atan(slope)
  const car = new CarPhysics(world)
  car.trunks = () => []
  car.reset(0)
  Object.assign(car, start)
  for (let time = step; time <= seconds; time += step) {
    car.update(step, neutralInput, settings)
    seen(car, time)
  }
  return car
}

const degrees = (value: number) => (value * Math.PI) / 180
const tipAngle = (vehicle: Vehicle) => {
  for (let angle = 20; angle <= 60; angle += 2)
    if (drive(vehicle, { tilt: degrees(angle) }).leaned > tumble.tipped) return angle
  return Number.POSITIVE_INFINITY
}
const rampSpeed = (vehicle: Vehicle) => {
  const ramp = vehicleMetrics[vehicle].trackWidth * 0.55
  for (let speed = 6; speed <= 30; speed += 2)
    if (drive(vehicle, { ramp, speed }).leaned > tumble.tipped) return speed
  return Number.POSITIVE_INFINITY
}
const resting = (roll: number) => {
  const turned = Math.abs(Math.atan2(Math.sin(roll), Math.cos(roll)))
  return Math.min(Math.abs(turned - Math.PI / 2), Math.abs(turned - Math.PI))
}

describe('rolling over', () => {
  test('a car on a side slope holds until its balance point, and taller vehicles tip first', () => {
    const bus = tipAngle('bus')
    const pickup = tipAngle('pickup')
    const touring = tipAngle('touring')
    expect(bus).toBeGreaterThan(28)
    expect(bus).toBeLessThan(pickup)
    expect(pickup).toBeLessThan(touring)
    expect(tipAngle('supercar')).toBeGreaterThan(touring)
  })

  test('a ramp under one side tips the bus and the pickup at lower speeds than the supercar', () => {
    const bus = rampSpeed('bus')
    const pickup = rampSpeed('pickup')
    expect(bus).toBeLessThan(pickup)
    expect(pickup).toBeLessThan(rampSpeed('supercar'))
  })

  test('a hard launch off one side rolls the car onto its roof, under physics alone', () => {
    const { car, leaned, over } = drive('touring', { ramp: 1.3, speed: 18, seconds: 8 })
    expect(leaned).toBeGreaterThan(Math.PI * 0.75)
    expect(Math.abs(Math.cos(car.roll) + 1)).toBeLessThan(0.05)
    expect(Math.hypot(car.speed, car.lateralSpeed)).toBeLessThan(0.5)
    expect(car.suspension.wheels.some((wheel) => wheel.contact)).toBe(false)
    expect(over).toBeGreaterThan(0.5)
  })

  test('a softer roll lays the car on its side and scuffs it as it slides', () => {
    const { car, over, landing } = drive('touring', { ramp: 1, speed: 26, seconds: 8 })
    expect(resting(car.roll)).toBeLessThan(0.1)
    expect(Math.abs(Math.sin(car.roll))).toBeGreaterThan(0.99)
    expect(over).toBeGreaterThan(0)
    expect(landing).toBeGreaterThan(0.3)
    expect(car.scrapeMaterial).toBe('masonry')
  })

  test('a vehicle that lies on a steep slope slides down without a hop', () => {
    for (const vehicle of ['bus', 'supercar', 'touring'] as const) {
      let highest = 0
      const car = tumbled(
        vehicle,
        { roll: Math.PI / 2, y: 3, yaw: Math.PI / 2 },
        8,
        0.8,
        (car, time) => {
          if (time > 3) highest = Math.max(highest, car.verticalSpeed)
        },
      )
      expect(Math.hypot(car.speed, car.lateralSpeed)).toBeGreaterThan(5)
      expect(highest).toBeLessThan(0.1)
    }
  })

  test('an overturned vehicle that meets a sheer face is not thrown by it', () => {
    for (const vehicle of ['bus', 'supercar', 'touring'] as const)
      for (const slope of [2, 6, 20]) {
        let gained = 0
        const start = { roll: 2.2, x: -4, y: 4, lateralSpeed: 6, verticalSpeed: -5 }
        tumbled(vehicle, start, 1.5, slope, (car, time) => {
          const speed = Math.hypot(car.speed, car.lateralSpeed, car.verticalSpeed)
          gained = Math.max(gained, speed - Math.hypot(6, 5 + 9.81 * time))
        })
        expect(gained).toBeLessThan(1)
      }
  })

  test('a vehicle that turns back onto its wheels on a slope is not set up into the air', () => {
    for (const vehicle of ['bus', 'pickup', 'touring'] as const)
      for (const slope of [0.4, 0.8]) {
        let height = Number.NaN
        let jump = 0
        const start = { roll: -1.8, y: 2, rollRate: 3 }
        tumbled(vehicle, start, 4, slope, (car) => {
          if (Number.isFinite(height)) jump = Math.max(jump, car.y - height)
          height = car.y
        })
        expect(jump).toBeLessThan(0.15)
      }
  })

  test('an overturned vehicle that runs into a thin wall is not pushed up through it', () => {
    for (const vehicle of ['bus', 'supercar', 'pickup'] as const)
      for (const steep of [6, 20])
        for (const roll of [2.2, -2.2]) {
          const settings: Settings = { ...defaults, vehicle }
          const world = new Proving(settings)
          world.surface = (x) => {
            const face = (x - 5) * steep
            const slopeX = face > 0 && face < 8 ? steep : 0
            return { height: clamp(face, 0, 8), onRoad: false, sand: false, slopeX, slopeS: 0 }
          }
          const car = new CarPhysics(world)
          car.trunks = () => []
          car.reset(0)
          Object.assign(car, { roll, pitch: 0.4, y: 3, lateralSpeed: 15 })
          let highest = 0
          for (let time = 0; time < 6; time += step) {
            car.update(step, neutralInput, settings)
            highest = Math.max(highest, car.y)
          }
          expect(highest).toBeLessThan(6)
        }
  })

  test('a vehicle that turns over in the air falls like any other body', () => {
    for (const vehicle of ['bus', 'supercar'] as const) {
      const start = { roll: 2, y: 40, rollRate: 5 }
      let astray = 0
      tumbled(vehicle, start, 2, 0, (car, time) => {
        const middle = car.suspension.metrics.centerOfMassHeight
        const height = car.y + middle * Math.cos(car.roll) * Math.cos(car.pitch)
        const fallen = start.y + middle * Math.cos(start.roll) - height
        astray = Math.max(astray, Math.abs(fallen - (9.81 * time ** 2) / 2))
      })
      expect(astray).toBeLessThan(0.2)
    }
  })

  test('a hard sideways slide into a low stone trips the car over it', () => {
    const stone: Trunk = { x: -1.3, s: 0, radius: 0.4, top: 0.2, material: 'rock' }
    const tripped = drive('touring', { slide: -14, stones: [stone], seconds: 4 })
    expect(tripped.leaned).toBeGreaterThan(tumble.tipped)
    const gentle = drive('touring', { slide: -6, stones: [stone], seconds: 4 })
    expect(gentle.leaned).toBeLessThan(0.5)
  })

  test('sliding sideways into a tall trunk leans the car away instead of tipping it', () => {
    const trunk: Trunk = { x: -1.3, s: 0, radius: 0.4, top: 20, material: 'tree' }
    const { leaned } = drive('touring', { slide: -14, stones: [trunk], seconds: 4 })
    expect(leaned).toBeLessThan(tumble.tipped)
  })

  test('full lock on flat ground never rolls a car, even at speed', () => {
    for (const vehicle of ['touring', 'supercar', 'pickup', 'hatchback'] as Vehicle[])
      for (const steer of [-1, 1])
        expect(drive(vehicle, { speed: 30, steer }).leaned).toBeLessThan(0.3)
  })

  test('a bus takes a firm bend at speed but tips if flung to full lock', () => {
    expect(drive('bus', { speed: 20, steer: 0.4 }).leaned).toBeLessThan(0.3)
    expect(drive('bus', { speed: 16, steer: 0.5 }).leaned).toBeLessThan(0.3)
    expect(drive('bus', { speed: 14, steer: 1 }).leaned).toBeGreaterThan(tumble.tipped)
    expect(drive('bus', { speed: 7, steer: 1 }).leaned).toBeLessThan(0.3)
  })

  test('reset puts a rolled car back on its wheels', () => {
    const { car } = drive('touring', { ramp: 1.3, speed: 20, seconds: 8 })
    car.reset(car.s)
    expect(Math.abs(car.roll)).toBeLessThan(0.05)
    for (let index = 0; index < 120; index++) car.update(step, neutralInput, car.world.settings)
    expect(car.suspension.wheels.every((wheel) => wheel.contact)).toBe(true)
    expect(Math.abs(car.roll)).toBeLessThan(0.05)
  })

  test('a roof landing crushes the roof and stars the top of the screen, a side landing breaks that side', () => {
    const damage = new CarDamage()
    damage.configure({
      footprint: footprints.touring,
      wheelbase: 2.75,
      track: 1.36,
      engineRear: false,
      wheels: 4,
    })
    damage.strike({
      x: 0.3,
      s: 1.1,
      normalX: 0,
      normalS: 0,
      speed: 11,
      material: 'masonry',
      over: 1.45,
    })
    const roof = damage.dents.find((dent) => dent.y > 1.3)
    expect(roof?.pushY).toBe(-1)
    expect(damage.screen.amount).toBeGreaterThan(0)
    expect(damage.screen.stars.map((star) => star.up)).toContain(damageLayout.roofStar)
    damage.strike({
      x: -0.85,
      s: -1,
      normalX: -1,
      normalS: 0,
      speed: 12,
      material: 'rock',
      over: 0.84,
    })
    const side = damage.dents.find((dent) => dent.y > 0.7 && dent.y < 1)
    expect(side?.pushX).toBe(1)
    expect([...damage.panes].some((pane) => pane.endsWith('Left'))).toBe(true)
  })
})
