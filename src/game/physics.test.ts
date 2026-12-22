import { describe, expect, test } from 'bun:test'
import { barrierResponse, impactLoss } from './barrier'
import { carBodies } from './car-bodies'
import { footprints, outline, railFaces } from './collision'
import { resolveInput } from './controls'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { SimulationClock } from './simulation-clock'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, type Vehicle, vehicles, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

class OpposingBends extends World {
  override road(s: number) {
    const angle = ((s - 180) * 2 * Math.PI) / 65
    const dx = ((7 * 2 * Math.PI) / 65) * Math.sin(angle)
    return { x: 7 * (1 - Math.cos(angle)), y: 0, dx, dy: 0, yaw: Math.atan2(-dx, 1), bank: 0 }
  }
}

class GradeWorld extends World {
  constructor(
    settings: Settings,
    public grade: number,
  ) {
    super(settings)
  }
  override road(s: number) {
    return { x: 0, y: s * this.grade, dx: 0, dy: this.grade, yaw: 0, bank: 0 }
  }
  override surface(_x: number, s: number) {
    return { height: s * this.grade, onRoad: true, sand: false, slopeX: 0, slopeS: this.grade }
  }
  override guardrail(_s: number, _side: number) {
    return false
  }
}

class GuardrailWorld extends World {
  constructor(
    settings: Settings,
    public gradient = 0,
    public rails = true,
  ) {
    super(settings)
  }
  override road(s: number) {
    return {
      x: this.gradient * s,
      y: 0,
      dx: this.gradient,
      dy: 0,
      yaw: Math.atan2(-this.gradient, 1),
      bank: 0,
    }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return this.rails
  }
}

const coast: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}
function simulate(
  car: CarPhysics,
  duration: number,
  input: Input = coast,
  dt = 1 / 120,
  settings: Settings = defaults,
) {
  for (let t = 0; t < duration; t += dt) car.update(dt, input, settings)
}

describe('boosted driving', () => {
  for (const vehicle of vehicles) {
    test(`${vehicle} gains forward acceleration and releases boost without cutting throttle`, () => {
      const settings = { ...defaults, vehicle }
      const normal = new CarPhysics(new GradeWorld(settings, 0))
      const boosted = new CarPhysics(new GradeWorld(settings, 0))
      normal.speed = boosted.speed = vehicle === 'bus' ? 4 : 15
      simulate(normal, 6, { ...coast, throttle: 1 }, 1 / 120, settings)
      simulate(boosted, 6, { ...coast, throttle: 1, boost: true }, 1 / 120, settings)
      expect(boosted.speed).toBeGreaterThan(normal.speed + 0.5)
      expect(boosted.telemetry().boost).toBe(true)
      const speed = boosted.speed
      boosted.update(1 / 120, { ...coast, throttle: 1 }, settings)
      expect(boosted.telemetry().boost).toBe(false)
      expect(boosted.speed).toBeGreaterThan(speed)
      boosted.reset()
      expect(boosted.telemetry().boost).toBe(false)
      expect(boosted.speed).toBe(0)
    })

    test(`${vehicle} boost alone stays still and leaves powered reverse unchanged`, () => {
      const settings = { ...defaults, vehicle }
      const normal = new CarPhysics(new GradeWorld(settings, 0))
      const boosted = new CarPhysics(new GradeWorld(settings, 0))
      simulate(boosted, 2, { ...coast, boost: true }, 1 / 120, settings)
      expect(boosted.speed).toBe(0)
      expect(boosted.distance).toBe(0)
      expect(boosted.telemetry().boost).toBe(false)
      for (let step = 0; step < 3 * 120; step++) {
        normal.update(1 / 120, { ...coast, brake: 1 }, settings)
        boosted.update(1 / 120, { ...coast, brake: 1, boost: true }, settings)
        expect(boosted.speed).toBeCloseTo(normal.speed, 8)
        expect(boosted.telemetry().boost).toBe(false)
      }
      expect(boosted.speed).toBeLessThan(-1)
    })

    test.each([
      { name: 'service braking', throttle: 0, brake: 1, regenBrake: 0 },
      { name: 'simultaneous pedals', throttle: 1, brake: 1, regenBrake: 0 },
      { name: 'regenerative braking', throttle: 0, brake: 0, regenBrake: 0.15 },
    ])(`${vehicle} boost cannot override $name`, ({ throttle, brake, regenBrake }) => {
      const settings = { ...defaults, vehicle }
      const released = new CarPhysics(new GradeWorld(settings, 0))
      const held = new CarPhysics(new GradeWorld(settings, 0))
      for (const body of [released, held])
        simulate(body, 4, { ...coast, throttle: 1, boost: true }, 1 / 120, settings)
      for (let step = 0; step < 30; step++) {
        const previous = held.speed
        released.update(1 / 120, { ...coast, throttle, brake, regenBrake }, settings)
        held.update(1 / 120, { ...coast, throttle, brake, regenBrake, boost: true }, settings)
        expect(held.speed).toBeLessThan(previous)
        expect(held.speed).toBeCloseTo(released.speed, 8)
        expect(held.telemetry().boost).toBe(false)
      }
    })
  }
})

test.each(vehicles)('%s cruise holds forward, reverse and stopped targets on grades', (vehicle) => {
  const settings = { ...defaults, vehicle }
  for (const grade of [-0.1, 0, 0.1]) {
    for (const target of [-3, 0, 20]) {
      const car = new CarPhysics(new GradeWorld(settings, grade))
      car.speed = target === 0 ? -4 : 0
      for (let step = 0; step < 40 * 120; step++) {
        const automatic = car.autoInput(target)
        car.update(1 / 120, resolveInput(coast, automatic, 'full', false), settings)
        expect(Number.isFinite(car.speed + car.s)).toBe(true)
      }
      expect(Math.abs(car.speed - target)).toBeLessThan(target === 0 ? 0.001 : 0.08)
    }
  }
})

test.each(vehicles)(
  '%s cruise brakes through direction changes and holds a stop without creep',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    car.speed = 15
    for (const target of [-3, 10, 0]) {
      for (let step = 0; step < 20 * 120; step++)
        car.update(1 / 120, resolveInput(coast, car.autoInput(target), 'speed', false), settings)
      expect(Math.abs(car.speed - target)).toBeLessThan(target === 0 ? 0.001 : 0.08)
    }
    const stoppedAt = car.s
    for (let step = 0; step < 5 * 120; step++)
      car.update(1 / 120, resolveInput(coast, car.autoInput(0), 'speed', false), settings)
    expect(Math.abs(car.s - stoppedAt)).toBeLessThan(0.001)
  },
)

test.each(vehicles)(
  '%s reverse autodrive follows generated bends through the origin',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new World(settings))
    const start = car.s
    for (let step = 0; step < 180 * 120; step++) {
      car.update(1 / 120, resolveInput(coast, car.autoInput(-5), 'full', false), settings)
      expect(car.offroad).toBe(false)
      expect(car.impact).toBe(0)
      expect(car.speed).toBeGreaterThanOrEqual(-5.01)
    }
    expect(car.s).toBeLessThan(start - 700)
    expect(car.s).toBeLessThan(0)
  },
)

test.each(vehicles)(
  '%s cruise stops and stays stopped on a wet low-grip downhill in either direction',
  (vehicle) => {
    const settings = { ...defaults, vehicle, grip: 0.2, weather: 'rain' as const }
    for (const direction of [-1, 1]) {
      const car = new CarPhysics(new GradeWorld(settings, -direction * 0.1))
      car.speed = direction * 20
      for (let step = 0; step < 90 * 120; step++)
        car.update(1 / 120, resolveInput(coast, car.autoInput(0), 'speed', false), settings)
      expect(Math.abs(car.speed)).toBeLessThan(0.001)
      const stoppedAt = car.s
      for (let step = 0; step < 5 * 120; step++)
        car.update(1 / 120, resolveInput(coast, car.autoInput(0), 'speed', false), settings)
      expect(Math.abs(car.s - stoppedAt)).toBeLessThan(0.001)
    }
  },
)

test.each(vehicles)(
  '%s resets on the centerline and autosteer recovers from either side',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    for (const offset of [-1.2, 1.2]) {
      const car = new CarPhysics(new FlatWorld(settings))
      expect(car.x).toBe(car.world.road(car.s).x)
      car.x += offset
      car.speed = 15
      car.suspension.reset(car)
      for (let step = 0; step < 30 * 120; step++) {
        car.update(1 / 120, car.autoInput(15), settings)
        expect(Math.abs(car.x)).toBeLessThan(1.21)
        expect(car.offroad).toBe(false)
      }
      expect(Math.abs(car.x)).toBeLessThan(0.02)
    }
  },
)

test.each(vehicles)('%s autosteer recovers after taking over a moving digital rack', (vehicle) => {
  const settings = { ...defaults, vehicle }
  const car = new CarPhysics(new World(settings))
  car.speed = 18
  for (let step = 0; step < 120; step++) car.update(1 / 120, car.autoInput(18), settings)
  for (let step = 0; step < 24; step++) {
    const manual: Input = { ...coast, steer: 0.3, steeringSource: 'digital' }
    car.update(1 / 120, resolveInput(manual, car.autoInput(18), 'speed', false), settings)
  }
  expect(car.steeringControl.source).toBe('digital')
  expect(Math.abs(car.steeringControl.rate)).toBeGreaterThan(0.01)
  for (let step = 0; step < 60 * 120; step++) {
    car.update(1 / 120, car.autoInput(18), settings)
    expect(car.offroad).toBe(false)
    expect(car.impact).toBeLessThan(0.99)
  }
  expect(car.steeringControl.source).toBe('automatic')
  expect(car.distance).toBeGreaterThan(900)
})

test('reset clears a moving mouse rack and its filtered command', () => {
  const settings = { ...defaults }
  const car = new CarPhysics(new FlatWorld(settings))
  simulate(car, 0.1, { ...coast, steer: 1, steeringSource: 'mouse' })
  expect(car.steering).toBeGreaterThan(0.1)
  car.reset()
  simulate(car, 1, coast)
  expect(car.steering).toBe(0)
  expect(car.steeringControl.rate).toBe(0)
  expect(car.steeringControl.mouseCommand).toBe(0)
})

describe('brake priority after powered acceleration', () => {
  for (const vehicle of vehicles)
    test.each([
      { name: 'service brake', throttle: 0, brake: 1, regenBrake: 0 },
      { name: 'one-pedal brake', throttle: 0, brake: 0, regenBrake: 0.15 },
      { name: 'simultaneous pedals', throttle: 1, brake: 1, regenBrake: 0 },
    ])(`${vehicle} slows immediately with $name`, ({ throttle, brake, regenBrake }) => {
      const settings = { ...defaults, vehicle }
      const car = new CarPhysics(new FlatWorld(settings))
      simulate(car, 4, { ...coast, throttle: 1 }, 1 / 120, settings)
      expect(car.speed).toBeGreaterThan(5)
      expect(car.driveForce).toBeGreaterThan(0)
      for (let step = 0; step < 30; step++) {
        const previous = car.speed
        car.update(1 / 120, { ...coast, throttle, brake, regenBrake }, settings)
        expect(car.speed).toBeLessThanOrEqual(previous)
        if (step === 0) expect(car.driveForce).toBeGreaterThan(0)
      }
    })
})

describe('service brake response', () => {
  test.each(vehicles)(
    '%s responds within a tenth of a second and releases without residual braking',
    (vehicle) => {
      const settings = { ...defaults, vehicle }
      const car = new CarPhysics(new FlatWorld(settings))
      car.speed = 20
      for (let step = 0; step < 12; step++) car.update(1 / 120, { ...coast, brake: 1 }, settings)
      const fullBrake = car.brakeForce
      expect(fullBrake).toBeGreaterThan(0)
      for (let step = 0; step < 12; step++) car.update(1 / 120, { ...coast, brake: 1 }, settings)
      expect(car.brakeForce).toBeCloseTo(fullBrake, 8)
      car.update(1 / 120, { ...coast, brake: 0.25 }, settings)
      expect(car.brakeForce).toBeCloseTo(fullBrake * 0.25, 8)
      car.update(1 / 120, coast, settings)
      expect(car.brakeForce).toBe(0)
    },
  )
  test('stops promptly from 72 km/h while retaining longer wet-road stopping distances', () => {
    const distances = { clear: 0, rain: 0 }
    for (const weather of ['clear', 'rain'] as const) {
      const settings = { ...defaults, weather }
      const stops = []
      for (const fps of [30, 60, 120, 240]) {
        const car = new CarPhysics(new FlatWorld(settings))
        const clock = new SimulationClock()
        car.speed = 20
        const start = car.s
        for (let frame = 0; frame < 5 * fps && car.speed > 0.05; frame++)
          clock.advance(1 / fps, (dt) => {
            if (car.speed > 0.05) car.update(dt, { ...coast, brake: 1 }, settings)
          })
        expect(car.speed).toBeLessThanOrEqual(0.05)
        stops.push(car.s - start)
      }
      expect(Math.max(...stops) - Math.min(...stops)).toBeLessThan(1e-8)
      distances[weather] = Math.max(...stops)
    }
    expect(distances.clear).toBeLessThan(25)
    expect(distances.rain).toBeLessThan(28.5)
    expect(distances.rain - distances.clear).toBeGreaterThan(2.5)
  })
  const stoppingDistances: Record<Vehicle, number> = {
    touring: 37,
    roadster: 37,
    hatchback: 37,
    pickup: 41,
    motorcycle: 47,
    supercar: 35,
    bus: 56,
  }
  test.each(vehicles)('%s stops from 100 km/h within its stopping distance', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    car.speed = 100 / 3.6
    const start = car.s
    for (let step = 0; step < 120 * 8 && car.speed > 0.05; step++)
      car.update(1 / 120, { ...coast, brake: 1 }, settings)
    expect(car.speed).toBeLessThanOrEqual(0.05)
    expect(car.s - start).toBeLessThan(stoppingDistances[vehicle])
  })
  test.each([
    ['road cars', ['Ford Fiesta EcoBoost', 'Škoda Octavia RS', 'BMW M3', 'Porsche 911 Speedster']],
    ['fast cars', ['Porsche 911 GT3', 'Ferrari F8 Tributo', 'Ferrari F2004']],
  ])('%s with better brakes stop shorter from 100 km/h', (_group, names) => {
    const distances = names.map((name) => {
      const body = carBodies.find((car) => car.name === name)
      if (!body) throw new Error(name)
      const settings = { ...defaults, vehicle: body.chassis, engineCar: name }
      const car = new CarPhysics(new FlatWorld(settings))
      car.speed = 100 / 3.6
      const start = car.s
      for (let step = 0; step < 120 * 8 && car.speed > 0.05; step++)
        car.update(1 / 120, { ...coast, brake: 1 }, settings)
      return car.s - start
    })
    for (let index = 1; index < distances.length; index++)
      expect(distances[index] ?? 0).toBeLessThan((distances[index - 1] ?? 0) - 0.8)
  })
  test.each(vehicles)('%s holds its line when braking hard through bends', (vehicle) => {
    const settings = { ...defaults, vehicle }
    for (const start of [400, 1400, 2600]) {
      const world = new World(settings)
      const car = new CarPhysics(world)
      car.reset(start)
      for (let step = 0; step < 120 * 25 && car.speed < 40; step++)
        car.update(
          1 / 120,
          { ...car.autoInput(60), throttle: 1, brake: 0, regenBrake: 0 },
          settings,
        )
      const offset = roadCoordinates(world, car.x, car.s).distance
      let drift = 0
      for (let step = 0; step < 120 * 8 && car.speed > 0.3; step++) {
        car.update(
          1 / 120,
          {
            ...car.autoInput(60),
            throttle: 0,
            brake: 1,
            regenBrake: 0,
            steeringSource: 'digital',
          },
          settings,
        )
        drift = Math.max(drift, Math.abs(roadCoordinates(world, car.x, car.s).distance - offset))
      }
      expect(car.speed).toBeLessThanOrEqual(0.3)
      expect(drift).toBeLessThan(world.roadway.halfWidth + 0.5)
    }
  })
})

describe('powered direction handoff', () => {
  for (const vehicle of vehicles) {
    test(`${vehicle} slows accelerating reverse before driving forward`, () => {
      const settings = { ...defaults, vehicle }
      const car = new CarPhysics(new FlatWorld(settings))
      simulate(car, 1, { ...coast, brake: 1 }, 1 / 120, settings)
      expect(car.speed).toBeLessThan(-0.5)
      expect(car.driveForce).toBeLessThan(0)
      const reverseSpeed = car.speed
      for (let step = 0; step < 300; step++) {
        const previous = car.speed
        car.update(1 / 120, { ...coast, throttle: 1 }, settings)
        expect(car.speed).toBeGreaterThanOrEqual(reverseSpeed)
        if (previous < -0.05) expect(car.speed).toBeGreaterThanOrEqual(previous - 1e-10)
      }
      expect(car.speed).toBeGreaterThan(0)
    })
    test(`${vehicle} cannot receive a forward kick when reverse is selected near rest`, () => {
      const settings = { ...defaults, vehicle }
      const car = new CarPhysics(new FlatWorld(settings))
      for (let step = 0; step < 120 && car.speed < 0.2; step++)
        car.update(1 / 120, { ...coast, throttle: 1 }, settings)
      expect(car.speed).toBeGreaterThanOrEqual(0.2)
      expect(car.driveForce).toBeGreaterThan(0)
      const forwardSpeed = car.speed
      for (let step = 0; step < 120; step++) {
        const previous = car.speed
        car.update(1 / 120, { ...coast, brake: 1 }, settings)
        expect(car.speed).toBeLessThanOrEqual(forwardSpeed)
        if (previous > 0.05) expect(car.speed).toBeLessThanOrEqual(previous + 1e-10)
      }
      expect(car.speed).toBeLessThan(0)
    })
    test.each([0.05, 0.1, 0.2, -0.1])(
      `${vehicle} completes a reverse-to-forward change on grade %f`,
      (grade) => {
        const settings = { ...defaults, vehicle }
        const car = new CarPhysics(new GradeWorld(settings, grade))
        simulate(car, 1, { ...coast, brake: 1 }, 1 / 120, settings)
        let forward = false
        for (let step = 0; step < 2400; step++) {
          car.update(1 / 120, { ...coast, throttle: 1 }, settings)
          if (forward) expect(car.speed).toBeGreaterThan(-0.01)
          forward ||= car.speed > 0.1
        }
        expect(forward).toBe(true)
      },
    )
    test(`${vehicle} completes the handoff on the generated curved road`, () => {
      const settings = { ...defaults, vehicle }
      const car = new CarPhysics(new World(settings))
      simulate(car, 1, { ...coast, brake: 1 }, 1 / 120, settings)
      simulate(car, 3, { ...coast, throttle: 1 }, 1 / 120, settings)
      expect(car.speed).toBeGreaterThan(0.1)
    })
  }
})

function railContact(
  side: number,
  yaw: number,
  gradient: number,
  normalSpeed: number,
  tangentSpeed: number,
  rails = true,
  vehicle: Settings['vehicle'] = 'touring',
) {
  const settings = { ...defaults, vehicle }
  const car = new CarPhysics(new GuardrailWorld(settings, gradient, rails))
  const road = car.world.road(car.s)
  const extent = Math.max(
    ...outline(footprints[vehicle]).map(
      (point) => side * (point.localX * Math.cos(yaw) - point.localS * Math.sin(yaw)),
    ),
  )
  const point = roadPoint(
    road,
    car.s,
    side * (railFaces(car.world.roadway).inner - extent - 0.0009),
  )
  car.x = point.x
  car.s = point.s
  car.yaw = road.yaw + yaw
  car.suspension.reset(car)
  const length = Math.hypot(1, gradient)
  const velocityX = (side * normalSpeed + gradient * tangentSpeed) / length
  const velocityS = (-side * gradient * normalSpeed + tangentSpeed) / length
  car.speed = -Math.sin(car.yaw) * velocityX + Math.cos(car.yaw) * velocityS
  car.lateralSpeed = Math.cos(car.yaw) * velocityX + Math.sin(car.yaw) * velocityS
  car.update(1 / 120, coast, settings)
  const worldX = -Math.sin(car.yaw) * car.speed + Math.cos(car.yaw) * car.lateralSpeed
  const worldS = Math.cos(car.yaw) * car.speed + Math.sin(car.yaw) * car.lateralSpeed
  return {
    car,
    normal: (side * (worldX - gradient * worldS)) / length,
    tangent: (gradient * worldX + worldS) / length,
    energy: car.speed * car.speed + car.lateralSpeed * car.lateralSpeed,
  }
}

describe('guardrail response', () => {
  test.each(vehicles)(
    '%s keeps its whole body outline inside the visible rail on either side',
    (vehicle) => {
      for (const side of [-1, 1])
        for (const yaw of vehicle === 'bus' ? [0, 0.2, -0.2] : [0, 0.2, -0.2, Math.PI / 2]) {
          const { car } = railContact(side, yaw, 0.4, 2, 0, true, vehicle)
          expect(car.impact).toBeGreaterThan(0)
          for (const point of outline(footprints[vehicle])) {
            const x = car.x + point.localX * Math.cos(car.yaw) - point.localS * Math.sin(car.yaw)
            const s = car.s + point.localX * Math.sin(car.yaw) + point.localS * Math.cos(car.yaw)
            expect(Math.abs(roadCoordinates(car.world, x, s).distance)).toBeLessThan(
              railFaces(car.world.roadway).inner + 0.0001,
            )
          }
        }
    },
  )

  test.each([-1, 1])('a gentle contact on side %i cannot inject kinetic energy', (side) => {
    const free = railContact(side, 0, 0, 0.2, 0, false)
    const contact = railContact(side, 0, 0, 0.2, 0)
    expect(contact.car.impact).toBeGreaterThan(0)
    expect(contact.car.impact).toBeLessThan(0.05)
    expect(contact.energy).toBeLessThan(free.energy)
    expect(contact.normal).toBeLessThan(0)
    expect(Math.abs(contact.normal)).toBeLessThan(free.normal)
  })
  test('a glancing impact scrapes off tangential speed within the friction bound and dissipates normal motion', () => {
    for (const side of [-1, 1])
      for (const gradient of [-0.4, 0.4])
        for (const yaw of [0, Math.PI, -Math.PI / 2, Math.PI / 2]) {
          const free = railContact(side, yaw, gradient, 2, 3, false)
          const contact = railContact(side, yaw, gradient, 2, 3)
          const scrape = barrierResponse.friction * (1 + barrierResponse.restitution) * free.normal
          expect(contact.car.impact).toBeGreaterThan(0)
          expect(contact.tangent).toBeLessThan(free.tangent)
          const share = 1 - (impactLoss * free.normal) / Math.hypot(free.normal, free.tangent)
          expect(contact.tangent).toBeGreaterThan((free.tangent - scrape) * share - 0.05)
          expect(contact.normal).toBeLessThan(0)
          expect(contact.normal).toBeGreaterThan(-free.normal * 0.5)
          expect(contact.car.yaw).toBeCloseTo(free.car.yaw, 8)
          expect(contact.energy).toBeLessThanOrEqual(free.energy)
        }
  })
  test('impact feedback scales with approach speed rather than glancing speed', () => {
    const gentle = railContact(1, 0, 0, 0.2, 0)
    const faster = railContact(1, 0, 0, 2, 0)
    const glancing = railContact(1, 0, 0, 2, 30)
    expect(faster.car.impact).toBeGreaterThan(gentle.car.impact * 5)
    expect(glancing.car.impact).toBeCloseTo(faster.car.impact, 3)
    expect(glancing.tangent).toBeGreaterThan(27)
  })
  test('a firm rail strike raises one rail collision event scaled by approach speed', () => {
    const firm = railContact(1, 0, 0, 3, 0)
    const hard = railContact(1, 0, 0, 9, 0)
    expect(firm.car.hits).toBe(1)
    expect(firm.car.hitMaterial).toBe('rail')
    expect(hard.car.hitStrength).toBeGreaterThan(firm.car.hitStrength * 2)
    expect(hard.car.hitStrength).toBeLessThanOrEqual(1)
  })
  test('a gentle brush scrapes the rail without a collision event', () => {
    const brush = railContact(1, 0, 0, 0.2, 12)
    expect(brush.car.hits).toBe(0)
    expect(brush.car.scrape).toBeGreaterThan(10)
    expect(brush.car.scrapeMaterial).toBe('rail')
  })
  test('scraping stops once the car is clear of every obstacle', () => {
    const car = new CarPhysics(new World(defaults))
    car.scrape = 5
    car.update(1 / 120, coast, defaults)
    expect(car.scrape).toBe(0)
  })
})

describe('powertrain telemetry', () => {
  test.each(vehicles)('%s reports gears from its own gearbox while accelerating', (vehicle) => {
    const settings: Settings = { ...defaults, vehicle, roadMode: 'straight' }
    const car = new CarPhysics(new World(settings))
    const seen = new Set<string>()
    for (let i = 0; i < 60 * 25; i++) {
      car.update(1 / 60, { ...coast, throttle: 1 }, settings)
      seen.add(car.telemetry().gear)
    }
    expect(seen.size).toBeGreaterThan(2)
    expect(car.gearbox.profile.redline).toBeGreaterThan(car.gearbox.rpm)
    expect(car.gearbox.rpm).toBeGreaterThan(car.gearbox.profile.idle)
  })
  test('switching vehicles swaps the engine profile', () => {
    const car = new CarPhysics(new World(defaults))
    car.update(1 / 60, coast, defaults)
    const bus = { ...defaults, vehicle: 'bus' as const }
    car.update(1 / 60, coast, bus)
    expect(car.gearbox.profile.redline).toBeLessThan(3000)
  })
})

describe('vehicle dynamics', () => {
  test.each(vehicles)('%s coasts downhill equally while facing forward or backward', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const backward = new CarPhysics(new GradeWorld(settings, 0.1))
    const forward = new CarPhysics(new GradeWorld(settings, 0.1))
    forward.yaw = Math.PI
    forward.suspension.reset(forward)
    const drive = new CarPhysics(new GradeWorld(settings, 0.1))
    drive.yaw = Math.PI
    drive.suspension.reset(drive)
    backward.speed = -1
    forward.speed = drive.speed = 1
    simulate(backward, 20, { ...coast, neutral: true }, 1 / 120, settings)
    simulate(forward, 20, { ...coast, neutral: true }, 1 / 120, settings)
    simulate(drive, 20, coast, 1 / 120, settings)
    expect(backward.speed).toBeLessThan(-5)
    expect(Math.abs(backward.speed + forward.speed)).toBeLessThan(0.001)
    expect(Math.abs(backward.s - forward.s)).toBeLessThan(0.01)
    expect(drive.speed).toBeGreaterThan(5)
    expect(drive.speed).toBeLessThan(forward.speed - (vehicle === 'motorcycle' ? 0.2 : 0.5))
  })
  test.each(vehicles)('%s governs powered reverse and responds to forward throttle', (vehicle) => {
    const settings = { ...defaults, vehicle }
    for (const dt of [1 / 60, 1 / 120]) {
      const car = new CarPhysics(new FlatWorld(settings))
      let reversePeak = 0
      for (let step = 0; step < 30 / dt; step++) {
        car.update(dt, { ...coast, brake: 1 }, settings)
        reversePeak = Math.min(reversePeak, car.speed)
      }
      const { reverseSpeed } = vehicleMetrics[vehicle]
      expect(car.speed).toBeLessThan(0.3 - reverseSpeed)
      expect(reversePeak).toBeGreaterThanOrEqual(-reverseSpeed)
      simulate(car, 6, { ...coast, throttle: 1 }, dt, settings)
      expect(car.speed).toBeGreaterThan(10)
      expect(car.telemetry().gear).not.toBe('R')
    }
  })
  test('the reverse governor cannot brake or clip unpowered downhill motion', () => {
    const settings = { ...defaults }
    const free = new CarPhysics(new GradeWorld(settings, 0.2))
    const governed = new CarPhysics(new GradeWorld(settings, 0.2))
    const start = -vehicleMetrics[settings.vehicle].reverseSpeed - 4
    free.speed = governed.speed = start
    simulate(free, 2)
    simulate(governed, 2, { ...coast, brake: 1 })
    expect(governed.speed).toBeLessThan(start)
    expect(governed.speed).toBeCloseTo(free.speed, 8)
    expect(governed.s).toBeCloseTo(free.s, 8)
  })
  test.each(vehicles)('%s retains full braking before transitioning into reverse', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    car.speed = 20
    let stoppingTime: number | null = null
    let stoppingDistance = 0
    for (let step = 0; step < 120 * 8; step++) {
      car.update(1 / 120, { ...coast, brake: 1 }, settings)
      if (stoppingTime === null && car.speed <= 0) {
        stoppingTime = step / 120
        stoppingDistance = car.distance
      }
    }
    expect(stoppingTime).not.toBeNull()
    expect(stoppingTime).toBeLessThan(6)
    expect(stoppingDistance).toBeLessThan(80)
    expect(car.speed).toBeLessThan(-1)
  })
  test('autodrive sees opposing bends even when their net heading change cancels', () => {
    const car = new CarPhysics(new OpposingBends({ ...defaults }))
    car.speed = 20
    expect(car.world.road(car.s).yaw).toBeCloseTo(car.world.road(car.s + 65).yaw, 8)
    expect(car.routeSpeed(45)).toBeLessThan(12)
    expect(car.autoInput(45).throttle).toBe(0)
    expect(car.autoInput(45).regenBrake).toBeGreaterThan(0)
  })
  test('autodrive plans braking before reaching a bend', () => {
    class UpcomingBend extends World {
      override road(s: number) {
        const distance = Math.max(0, s - 280)
        const dx = distance / 50
        return { x: (distance * distance) / 100, y: 0, dx, dy: 0, yaw: Math.atan2(-dx, 1), bank: 0 }
      }
    }
    const car = new CarPhysics(new UpcomingBend({ ...defaults }))
    car.reset(230)
    car.speed = 30
    expect(car.world.road(car.s + 20).dx).toBe(0)
    expect(car.routeSpeed(45)).toBeLessThan(car.speed)
    expect(car.autoInput(45).regenBrake).toBeGreaterThan(0)
  })
  test('the same corner gets a lower assisted speed with less grip or ice', () => {
    const dry = new CarPhysics(new OpposingBends({ ...defaults }))
    const slippery = new CarPhysics(new OpposingBends({ ...defaults, grip: 0.2 }))
    const icy = new CarPhysics(new OpposingBends({ ...defaults, grip: 0.2, season: 'winter' }))
    expect(slippery.routeSpeed(45)).toBeLessThan(dry.routeSpeed(45))
    expect(icy.routeSpeed(45)).toBeLessThan(slippery.routeSpeed(45))
    expect(dry.world.settings.cruiseSpeed).toBe(defaults.cruiseSpeed)
  })
  test('assisted corner planning uses the reduced traction of a wet road', () => {
    const dry = new CarPhysics(new OpposingBends({ ...defaults, grip: 0.5 }))
    const wet = new CarPhysics(new OpposingBends({ ...defaults, grip: 0.5, weather: 'rain' }))
    expect(wet.routeSpeed(45)).toBeLessThan(dry.routeSpeed(45) * 0.9)
    expect(wet.world.settings.cruiseSpeed).toBe(defaults.cruiseSpeed)
  })
  test.each(vehicles)('%s autodrive reserves steering traction in rain', (vehicle) => {
    for (const grip of [0.2, 1]) {
      const settings: Settings = { ...defaults, vehicle, grip, weather: 'rain', cruiseSpeed: 45 }
      const car = new CarPhysics(new World(settings))
      let leftRoad = false,
        collided = false
      for (let step = 0; step < 120 * 120; step++) {
        car.update(1 / 120, car.autoInput(settings.cruiseSpeed), settings)
        leftRoad ||= car.offroad
        collided ||= car.impact > 0.99
      }
      expect({ grip, leftRoad, collided }).toEqual({ grip, leftRoad: false, collided: false })
      expect(car.distance).toBeGreaterThan(grip < 1 ? 400 : 600)
    }
  })
  test.each(vehicles)(
    '%s autodrive handles maximum cruise across traction and terrain extremes',
    (vehicle) => {
      for (const grip of [0.2, 1, 2])
        for (const season of ['summer', 'winter'] as const)
          for (const landscape of ['highlands', 'alpine', 'desert'] as const)
            for (const seed of [42, 43, 99]) {
              const power = seed === 42 ? 2 : seed === 43 ? 0.5 : 1
              const settings: Settings = {
                ...defaults,
                vehicle,
                grip,
                season,
                landscape,
                seed,
                power,
                cruiseSpeed: 45,
              }
              const car = new CarPhysics(new World(settings))
              let leftRoad = false,
                collided = false,
                finite = true
              for (let step = 0; step < 120 * 180; step++) {
                car.update(1 / 120, car.autoInput(settings.cruiseSpeed), settings)
                leftRoad ||= car.offroad
                collided ||= car.impact > 0.99
                finite &&= Number.isFinite(car.x + car.y + car.s + car.speed)
              }
              const scenario = { grip, season, landscape, seed, power }
              const icyClimb = grip === 0.2 && season === 'winter'
              const twoWheelDrive = vehicleMetrics[vehicle].drivetrain !== 'all'
              expect({
                scenario,
                leftRoad,
                collided,
                finite,
                progressed: car.distance > (icyClimb && twoWheelDrive ? 200 : 1000),
              }).toEqual({
                scenario,
                leftRoad: false,
                collided: false,
                finite: true,
                progressed: true,
              })
              expect(settings.cruiseSpeed).toBe(45)
            }
    },
    600000,
  )
  test('one-pedal braking stops without selecting reverse', () => {
    const free = new CarPhysics(new FlatWorld({ ...defaults }))
    const braking = new CarPhysics(new FlatWorld({ ...defaults }))
    free.speed = braking.speed = 15
    simulate(free, 18)
    simulate(braking, 18, { ...coast, regenBrake: 0.15 })
    expect(braking.distance).toBeLessThan(free.distance)
    expect(braking.speed).toBeGreaterThanOrEqual(-0.000001)
    expect(braking.speed).toBeLessThan(0.01)
  })
  test('accelerates, coasts, and brakes with distinct stopping forces', () => {
    const car = new CarPhysics(new FlatWorld({ ...defaults }))
    simulate(car, 4, { ...coast, throttle: 1 })
    expect(car.speed).toBeGreaterThan(12)
    const speed = car.speed
    simulate(car, 1)
    expect(car.speed).toBeLessThan(speed)
    const rollingLoss = speed - car.speed
    simulate(car, 1, { ...coast, brake: 1 })
    expect(speed - rollingLoss - car.speed).toBeGreaterThan(rollingLoss * 3)
  })
  test('handles reverse without producing invalid state', () => {
    const car = new CarPhysics(new FlatWorld({ ...defaults }))
    simulate(car, 3, { ...coast, brake: 1 })
    expect(car.speed).toBeLessThan(0)
    expect(car.telemetry().gear).toBe('R')
    expect(Number.isFinite(car.x + car.y + car.s)).toBe(true)
  })
  test.each(vehicles)('%s autodrive follows several kilometers of generated curves', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new World(settings))
    for (let i = 0; i < 120 * 240; i++) car.update(1 / 120, car.autoInput(24), settings)
    expect(car.distance).toBeGreaterThan(4500)
    expect(Math.abs(car.x - car.world.road(car.s).x)).toBeLessThan(4.5)
    expect(car.offroad).toBe(false)
  })
  test('gives similar results at different simulation rates', () => {
    const a = new CarPhysics(new FlatWorld({ ...defaults }))
    const b = new CarPhysics(new FlatWorld({ ...defaults }))
    simulate(a, 3, { ...coast, throttle: 1 }, 1 / 60)
    simulate(b, 3, { ...coast, throttle: 1 }, 1 / 120)
    expect(Math.abs(a.speed - b.speed)).toBeLessThan(0.15)
    expect(Math.abs(a.distance - b.distance)).toBeLessThan(0.4)
  })
  test.each([42, 43, 99])(
    'winter bus stays on the road for ten minutes with seed %i',
    (seed) => {
      const settings: Settings = { ...defaults, seed, season: 'winter', vehicle: 'bus' }
      const car = new CarPhysics(new World(settings))
      let leftRoad = false,
        collided = false
      for (let i = 0; i < 120 * 600; i++) {
        car.update(1 / 120, car.autoInput(24), settings)
        leftRoad ||= car.offroad
        collided ||= car.impact > 0.99
      }
      expect(leftRoad).toBe(false)
      expect(collided).toBe(false)
      expect(car.distance).toBeGreaterThan(12000)
    },
    240000,
  )
})

test('motorcycle ignores the handbrake while retaining service brakes', () => {
  const settings = { ...defaults, vehicle: 'motorcycle' as const }
  const free = new CarPhysics(new FlatWorld(settings))
  const handbrake = new CarPhysics(new FlatWorld(settings))
  const braking = new CarPhysics(new FlatWorld(settings))
  for (const bike of [free, handbrake, braking]) bike.speed = 15
  simulate(free, 1, coast, 1 / 120, settings)
  simulate(handbrake, 1, { ...coast, handbrake: true }, 1 / 120, settings)
  simulate(braking, 1, { ...coast, brake: 1 }, 1 / 120, settings)
  expect(handbrake.speed).toBeCloseTo(free.speed, 8)
  expect(braking.speed).toBeLessThan(free.speed - 5)
})
describe('world continuity', () => {
  test('road joins stay smooth at streaming boundaries far from the origin', () => {
    const world = new World({ ...defaults })
    for (const s of [0, 120, 240, 1200, 12000, 100000]) {
      const a = world.road(s - 0.001)
      const b = world.road(s + 0.001)
      expect(Math.abs(a.x - b.x)).toBeLessThan(0.005)
      expect(Math.abs(a.y - b.y)).toBeLessThan(0.005)
      expect(Math.abs(world.height(b.x, s + 0.001) + roadLayout.surfaceRecess - b.y)).toBeLessThan(
        0.001,
      )
    }
  })
})

test('different vehicles reach distinct natural cruising limits', () => {
  const speeds: number[] = []
  for (const vehicle of ['touring', 'bus'] as const) {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new FlatWorld(settings))
    for (let i = 0; i < 120 * 90; i++) car.update(1 / 120, { ...coast, throttle: 1 }, settings)
    speeds.push(car.speed)
  }
  expect(speeds[0]).toBeGreaterThan(58)
  expect(speeds[0]).toBeLessThan(62)
  expect(speeds[1]).toBeGreaterThan(27)
  expect(speeds[1]).toBeLessThan(35)
})

describe('standstill hold', () => {
  test.each(vehicles)('%s left alone on a grade stays put and never reads reverse', (vehicle) => {
    const settings = { ...defaults, vehicle }
    for (const grade of [-0.08, -0.03, 0.015, 0.03, 0.08]) {
      const car = new CarPhysics(new GradeWorld(settings, grade))
      const parked = car.s
      for (let step = 0; step < 60 * 120; step++) {
        car.update(1 / 120, coast, settings)
        expect(car.telemetry().gear).not.toBe('R')
      }
      expect(Math.abs(car.s - parked)).toBeLessThan(0.05)
      expect(car.telemetry().speed).toBeLessThan(0.05)
    }
  })

  test('a car released after braking on the desert straight comes to rest and stays there', () => {
    const settings = { ...defaults, landscape: 'desert' as const, roadMode: 'straight' as const }
    const car = new CarPhysics(new World(settings))
    car.reset(1000)
    simulate(car, 4, { ...coast, throttle: 1 }, 1 / 60, settings)
    simulate(car, 4, { ...coast, brake: 1 }, 1 / 60, settings)
    simulate(car, 30, coast, 1 / 60, settings)
    expect(car.telemetry().speed).toBeLessThan(0.05)
    const rested = car.s
    simulate(car, 200, coast, 1 / 60, settings)
    expect(Math.abs(car.s - rested)).toBeLessThan(0.05)
    expect(car.telemetry().gear).toBe('N')
  })

  test.each(vehicles)('%s still pulls away, reverses and coasts downhill', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const climb = new CarPhysics(new GradeWorld(settings, 0.05))
    simulate(climb, 3, { ...coast, throttle: 1 }, 1 / 120, settings)
    expect(climb.speed).toBeGreaterThan(2)
    const back = new CarPhysics(new GradeWorld(settings, 0))
    simulate(back, 3, { ...coast, brake: 1 }, 1 / 120, settings)
    expect(back.speed).toBeLessThan(-0.5)
    const rolling = new CarPhysics(new GradeWorld(settings, -0.05))
    rolling.speed = 3
    simulate(rolling, 5, coast, 1 / 120, settings)
    expect(rolling.speed).toBeGreaterThan(3)
  })
})
