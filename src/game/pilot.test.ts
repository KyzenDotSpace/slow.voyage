import { describe, expect, test } from 'bun:test'
import type { Trunk } from './collision'
import { fitCar, reachableSpeed } from './engines'
import { CarPhysics } from './physics'
import { judgement, Pilot, racecraft } from './pilot'
import { roadCoordinates } from './road'
import { decodeSettings } from './settings'
import { angleDifference, defaults, random, type Settings, vehicles, World } from './world'

const step = 1 / 120

function race(settings: Settings, seconds: number, pilot = new Pilot(1)) {
  const car = new CarPhysics(new World(settings))
  let offroad = 0
  let hard = 0
  let braked = 0
  let boosted = 0
  const offsets: number[] = []
  for (let i = 0; i < seconds / step; i++) {
    const input = pilot.drive(car, step)
    car.update(step, input, settings)
    if (car.offroad) offroad += step
    if (car.impact > 0.99) hard++
    braked = Math.max(braked, input.brake)
    if (input.boost) boosted += step
    if (i % 60 === 0) offsets.push(roadCoordinates(car.world, car.x, car.s).distance)
  }
  return { car, pilot, offroad, hard, braked, boosted, offsets }
}

class Straight extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

class Corner extends World {
  override road(s: number) {
    const arc = Math.max(0, Math.min(s, 360) - 300)
    const x = (0.01 * arc * arc) / 2 + (s > 360 ? 0.6 * (s - 360) : 0)
    const dx = 0.01 * arc
    return { x, y: 0, dx, dy: 0, yaw: Math.atan2(-dx, 1), bank: 0 }
  }
}

describe('pilot', () => {
  test.each(['rain', 'storm'] as const)(
    'keeps grip through a fast bend after %s clears',
    (weather) => {
      const settings: Settings = {
        ...defaults,
        landscape: 'jungle',
        seed: 19,
        vehicle: 'supercar',
        engineCar: 'Bugatti Veyron',
        engine: 'w1680',
        daylight: 'cycle',
        season: 'winter',
        weather,
        traffic: 'off',
      }
      const world = new World(settings)
      const car = new CarPhysics(world)
      const pilot = new Pilot(1)
      car.reset(7830, car.drivingOffset)
      car.speed = 44
      const wet = car.drivingGrip(true)
      settings.weather = 'clear'
      expect(car.drivingGrip(true)).toBeCloseTo(wet)
      let departed = false
      for (let tick = 0; tick < 12 / step; tick++) {
        world.film.advance(settings, step)
        car.update(step, pilot.drive(car, step), settings)
        departed ||= car.offroad
      }
      expect(car.hits).toBe(0)
      expect(departed).toBe(false)
      expect(car.s).toBeGreaterThan(8275)
      const dried = car.drivingGrip(true)
      expect(dried).toBeGreaterThan(wet)
      world.film.advance(settings, 600)
      const settled = car.drivingGrip(true)
      expect(settled).toBeGreaterThan(dried)
      world.film.advance(settings, 600)
      expect(car.drivingGrip(true)).toBeCloseTo(settled, 6)
    },
  )
  test.each([true, false])(
    'fast Autodrive clears the divider on a straight with right hand drive %s',
    (rightHandDrive) => {
      const settings: Settings = { ...defaults, rightHandDrive, roadMode: 'straight' }
      const car = new CarPhysics(new World(settings))
      const pilot = new Pilot(11)
      car.reset(200, car.drivingOffset)
      let nearest = Infinity
      let peak = 0
      for (let tick = 0; tick < 45 / step; tick++) {
        car.update(step, pilot.drive(car, step), settings)
        nearest = Math.min(nearest, car.x * (rightHandDrive ? -1 : 1))
        peak = Math.max(peak, car.speed)
      }
      expect(nearest).toBeGreaterThan(1)
      expect(peak).toBeGreaterThan(reachableSpeed(settings) * 0.98)
    },
  )
  test('saved cruise speeds do not limit full Autodrive unless lane cruise is selected', () => {
    const settings = decodeSettings({ racingLine: false, cruiseSpeed: 12, roadMode: 'straight' })
    const fast = race(settings, 25)
    const cruise = race({ ...settings, laneCruise: true }, 25)
    expect(fast.boosted).toBeGreaterThan(0)
    expect(fast.car.speed).toBeGreaterThan(settings.cruiseSpeed * 2)
    expect(cruise.boosted).toBe(0)
    expect(cruise.car.speed).toBeCloseTo(settings.cruiseSpeed, 0)
  })
  test.each([false, true])(
    'lane following respects the chosen side through bends with right hand drive %s',
    (rightHandDrive) => {
      const settings: Settings = {
        ...defaults,
        rightHandDrive,
        laneCruise: true,
        landscape: 'alpine',
        vehicle: 'bus',
        season: 'winter',
        weather: 'storm',
      }
      const car = new CarPhysics(new World(settings))
      const pilot = new Pilot(7)
      car.reset(1200, car.drivingOffset)
      let worst = 0
      for (let i = 0; i < 40 / step; i++) {
        const input = pilot.drive(car, step)
        car.update(step, input, settings)
        const offset = roadCoordinates(car.world, car.x, car.s).distance
        worst = Math.max(worst, Math.abs(offset - (rightHandDrive ? -2 : 2)))
      }
      expect(car.distance).toBeGreaterThan(400)
      expect(worst).toBeLessThan(0.6)
      expect(car.hits).toBe(0)
    },
  )
  test.each(vehicles)(
    '%s races the winding road far quicker than cruise and stays on it',
    (vehicle) => {
      const settings: Settings = { ...defaults, vehicle }
      const { car, offroad, hard } = race(settings, 90)
      const follower = new CarPhysics(new World(settings))
      for (let i = 0; i < 90 / step; i++)
        follower.update(step, follower.autoInput(settings.cruiseSpeed), settings)
      expect({ offroad: offroad > 0.5, hard }).toEqual({ offroad: false, hard: 0 })
      const quicker = fitCar(settings).metrics.limiter ? 1.2 : 1.3
      expect(car.distance).toBeGreaterThan(follower.distance * quicker)
      expect(Number.isFinite(car.x + car.s + car.speed)).toBe(true)
    },
  )

  test.each([
    ['panigalev4', 'alpine', 18, 1527, 'summer', 'fog'],
    ['streettriple765', 'forest', 20, 2191, 'autumn', 'overcast'],
  ] as const)(
    '%s keeps both wheels on the route through fast successive bends',
    (bike, landscape, seed, start, season, weather) => {
      const settings: Settings = {
        ...defaults,
        vehicle: 'motorcycle',
        bike,
        landscape,
        seed,
        season,
        weather,
      }
      const car = new CarPhysics(new World(settings))
      car.reset(start)
      const pilot = new Pilot(1)
      let peak = 0
      let departures = 0
      for (let i = 0; i < 45 / step; i++) {
        car.update(step, pilot.drive(car, step), settings)
        peak = Math.max(peak, car.speed)
        if (car.offroad) departures++
      }
      expect(car.hits).toBe(0)
      expect(departures).toBe(0)
      expect(pilot.rescues).toBe(0)
      expect(peak).toBeGreaterThan(45)
    },
  )

  test('takes a corner wide, clips the apex and runs out again', () => {
    const car = new CarPhysics(new Corner({ ...defaults, traffic: 'off' }))
    car.reset(200)
    car.speed = 30
    const pilot = new Pilot(1)
    pilot.plan(car, 200, 0, 0)
    const at = (s: number) => pilot.line.offset[Math.round((s - 200) / racecraft.spacing)] as number
    const room = car.world.roadway.halfWidth - 0.85 - racecraft.margin
    expect(at(260)).toBeLessThan(-0.8)
    expect(at(335)).toBeGreaterThan(room * 0.8)
    expect(at(430)).toBeLessThan(-1.2)
    const slowest = Math.min(...pilot.line.speed.subarray(0, pilot.line.count))
    expect(slowest).toBeLessThan(42)
    expect(slowest).toBeGreaterThan(30)
  })

  test('brakes hard for a bend it cannot take flat out', () => {
    const car = new CarPhysics(new Corner({ ...defaults }))
    car.reset(60)
    car.speed = 45
    const pilot = new Pilot(2)
    let braked = 0
    let offroad = false
    let entry = 0
    for (let i = 0; i < 12 / step; i++) {
      const input = pilot.drive(car, step)
      if (car.s < 315) braked = Math.max(braked, input.brake)
      if (car.s < 330) entry = car.speed
      car.update(step, input, car.world.settings)
      offroad ||= car.offroad
    }
    expect(braked).toBeGreaterThan(0.3)
    expect(entry).toBeLessThan(40)
    expect(offroad).toBe(false)
  })

  test('every driver picks a slightly different line, and one driver repeats it', () => {
    const settings: Settings = { ...defaults, traffic: 'off' }
    const one = race(settings, 40, new Pilot(1))
    const again = race(settings, 40, new Pilot(1))
    const other = race(settings, 40, new Pilot(77))
    expect(again.offsets).toEqual(one.offsets)
    const apart =
      one.offsets.reduce((sum, offset, i) => sum + Math.abs(offset - (other.offsets[i] ?? 0)), 0) /
      one.offsets.length
    expect(apart).toBeGreaterThan(0.2)
  })

  test('uses the width of the road through bends', () => {
    const { offsets } = race({ ...defaults, traffic: 'off' }, 60)
    const widest = Math.max(...offsets.map(Math.abs))
    expect(widest).toBeGreaterThan(defaults.roadWidth === 'normal' ? 2.3 : 1.5)
    expect(offsets.some((offset) => offset > 1.5)).toBe(true)
    expect(offsets.some((offset) => offset < -1.5)).toBe(true)
  })

  test('backs off for rain, winter and slippery tyres', () => {
    const pace = (extra: Partial<Settings>) => {
      const { car, offroad } = race({ ...defaults, seed: 9, ...extra }, 60)
      expect(offroad).toBeLessThan(0.5)
      return car.distance
    }
    const dry = pace({})
    expect(pace({ weather: 'rain' })).toBeLessThan(dry * 0.95)
    expect(pace({ season: 'winter' })).toBeLessThan(dry * 0.95)
    expect(pace({ grip: 0.2 })).toBeLessThan(dry * 0.6)
  })

  test('uses nitro on the straights', () => {
    const { boosted } = race({ ...defaults, roadMode: 'calm', vehicle: 'supercar' }, 40)
    expect(boosted).toBeGreaterThan(0.5)
  })

  test.each(vehicles)('%s fires nitro whenever the tank is ready', (vehicle) => {
    const settings: Settings = { ...defaults, vehicle, seed: 7 }
    const car = new CarPhysics(new World(settings))
    const pilot = new Pilot(3)
    let full = 0
    let boosted = 0
    let offroad = 0
    for (let i = 0; i < 120 / step; i++) {
      car.update(step, pilot.drive(car, step), settings)
      if (car.nitro.level >= 0.999) full += step
      if (car.boosting) boosted += step
      if (car.offroad) offroad += step
    }
    expect(full).toBeLessThan(120 * 0.08)
    expect(boosted).toBeGreaterThan(120 * 0.2)
    expect(offroad).toBeLessThan(0.5)
  })

  test('holds nitro for a stretch instead of flicking it on and off', () => {
    const settings: Settings = { ...defaults, vehicle: 'supercar' }
    const car = new CarPhysics(new World(settings))
    const pilot = new Pilot(7)
    let pressed = false
    let presses = 0
    let since = Number.POSITIVE_INFINITY
    let closest = Number.POSITIVE_INFINITY
    const start = car.distance
    for (let i = 0; i < 120 / step; i++) {
      const input = pilot.drive(car, step)
      car.update(step, input, settings)
      since += step
      if (input.boost && !pressed) {
        presses++
        closest = Math.min(closest, since)
      }
      if (!input.boost && pressed) since = 0
      pressed = input.boost
    }
    const kilometres = (car.distance - start) / 1000
    expect(presses).toBeGreaterThan(2)
    expect(presses / kilometres).toBeLessThan(7)
    expect(closest).toBeGreaterThan(racecraft.boost.rest)
  })

  test.each(vehicles)('%s turns around after a spin and drives on', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new World(settings))
    car.reset(600)
    car.yaw += Math.PI
    const pilot = new Pilot(3)
    for (let i = 0; i < 40 / step; i++) car.update(step, pilot.drive(car, step), settings)
    const frame = roadCoordinates(car.world, car.x, car.s)
    expect(Math.abs(angleDifference(car.yaw, frame.road.yaw))).toBeLessThan(0.3)
    expect(frame.s - 600).toBeGreaterThan(150)
  })

  test('judges every corner within a narrow sway and is shaken by a hit', () => {
    for (let cell = 0; cell < 4000; cell++) {
      const sure = judgement(5, (cell + 0.5) * racecraft.judgementCell)
      expect(Math.abs(sure - 1)).toBeLessThanOrEqual(racecraft.judgementSway)
    }
    const car = new CarPhysics(new World({ ...defaults }))
    const pilot = new Pilot(4)
    pilot.drive(car, step)
    car.hits++
    pilot.drive(car, step)
    expect(pilot.confidence).toBeLessThanOrEqual(racecraft.confidence.shaken)
    expect(pilot.scares).toBe(1)
  })

  test.each(vehicles)('%s runs up to its top speed at every power on a straight', (vehicle) => {
    for (const power of [0.5, 1, 2]) {
      const settings: Settings = { ...defaults, vehicle, roadMode: 'calm', power }
      const runner = new CarPhysics(new Straight(settings))
      const pilot = new Pilot(5)
      let peak = 0
      let offroad = 0
      for (let i = 0; i < 60 / step; i++) {
        runner.update(step, pilot.drive(runner, step), settings)
        peak = Math.max(peak, runner.speed)
        if (runner.offroad) offroad += step
      }
      expect({ power, reached: peak / reachableSpeed(settings) > 0.99, offroad }).toEqual({
        power,
        reached: true,
        offroad: 0,
      })
    }
  })

  test.each(vehicles)('%s races the winding road at double power and stays on it', (vehicle) => {
    const settings: Settings = { ...defaults, vehicle, power: 2 }
    const { offroad, hard, pilot } = race(settings, 90)
    expect({ offroad: offroad > 0.5, hard, rescues: pilot.rescues }).toEqual({
      offroad: false,
      hard: 0,
      rescues: 0,
    })
  })
})

describe('solid things beside the road', () => {
  const roadside = (landscape: Settings['landscape']) => {
    const settings: Settings = { ...defaults, landscape, traffic: 'off' }
    const world = new World(settings)
    const rng = random(77)
    const materials = ['tree', 'rock', 'car', 'animal'] as const
    const tiles = new Map<number, Trunk[]>()
    const tile = (id: number) => {
      let trunks = tiles.get(id)
      if (!trunks) {
        trunks = Array.from({ length: 400 }, () => {
          const s = (id + rng()) * 120
          const near = rng() < 0.03
          const across = (near ? 3.6 + rng() * 3 : 8 + rng() * 60) * (rng() < 0.5 ? -1 : 1)
          const road = world.road(s)
          return {
            x: road.x + across,
            s,
            radius: 0.2 + rng() * 0.5,
            top: road.y + (rng() < 0.2 ? 0.1 : 2),
            material: materials[Math.floor(rng() * 4)] as Trunk['material'],
          }
        })
        tiles.set(id, trunks)
      }
      return trunks
    }
    const roaming = (s: number): Trunk[] =>
      Math.floor(s / 24) % 3 === 0
        ? [{ x: world.road(s).x + 4.5, s, radius: 0.5, top: 900, material: 'animal' }]
        : []
    const around = (s: number) => {
      const id = Math.floor(s / 120)
      return [tile(id - 1), tile(id), tile(id + 1)]
    }
    return { settings, world, roaming, around }
  }

  test.each(['alpine', 'jungle'] as const)(
    'are found the same from lists as one by one, and drive the same way, in %s',
    (landscape) => {
      const { settings, world, roaming, around } = roadside(landscape)
      const drive = (listed: boolean) => {
        const car = new CarPhysics(world)
        const pilot = new Pilot(3)
        let walked = 0
        car.trunks = function* (s) {
          for (const trunks of [...around(s), roaming(s)])
            for (const trunk of trunks) {
              walked++
              yield trunk
            }
        }
        if (listed)
          pilot.lists = (s, _x, rows, loose) => {
            rows.push(...around(s))
            loose.push(...roaming(s))
          }
        car.reset(500, car.lane)
        car.speed = 40
        const path: number[] = []
        const seen: Pilot['hazards'][] = []
        for (let tick = 0; tick < 20 / step; tick++) {
          car.update(step, pilot.drive(car, step), settings)
          if (tick % 30) continue
          path.push(car.x, car.s, car.yaw, car.speed)
          seen.push(pilot.hazards.map((hazard) => ({ ...hazard })))
        }
        return { path, seen, walked }
      }
      const plain = drive(false)
      const listed = drive(true)
      expect(plain.seen.some((hazards) => hazards.length > 3)).toBe(true)
      expect(listed.seen).toEqual(plain.seen)
      expect(listed.path).toEqual(plain.path)
    },
  )

  test('are looked up on the road once each, however often the list is read', () => {
    const { world, around } = roadside('forest')
    const car = new CarPhysics(world)
    const pilot = new Pilot(3)
    let read = 0
    const watched = around(1000).map((trunks) =>
      trunks.map((trunk) => ({
        ...trunk,
        get x() {
          read++
          return trunk.x
        },
      })),
    )
    pilot.lists = (_s, _x, rows) => rows.push(...watched)
    const gather = Reflect.get(pilot, 'gather') as (car: CarPhysics, a: number, b: number) => void
    gather.call(pilot, car, 900, 1120)
    const first = read
    const found = pilot.hazards.length
    expect(found).toBeGreaterThan(0)
    gather.call(pilot, car, 900, 1120)
    expect(read).toBe(first)
    expect(pilot.hazards.length).toBe(found)
    expect(first).toBeLessThanOrEqual(watched.flat().length * 2)
  })
})

describe('a car that lies on its side or roof', () => {
  function lie(roll: number, offset: number) {
    const settings: Settings = { ...defaults, vehicle: 'pickup', landscape: 'desert' }
    const car = new CarPhysics(new World(settings))
    const pilot = new Pilot(1)
    car.reset(300, offset)
    car.roll = roll
    car.y += 2
    let back = Number.NaN
    for (let i = 0; i < 11 / step; i++) {
      car.update(step, pilot.drive(car, step), settings)
      if (pilot.rescues && Number.isNaN(back)) back = i * step
    }
    return { car, pilot, back }
  }

  test.each([
    ['its side on the road', Math.PI / 2, 0],
    ['its roof on the road', Math.PI, 2],
    ['its side in the field', -Math.PI / 2, 25],
  ])('is set upright on the road after a moment, on %s', (_, roll, offset) => {
    const { car, pilot, back } = lie(roll, offset)
    expect(pilot.rescues).toBe(1)
    expect(back).toBeLessThan(7)
    expect(Math.abs(car.roll)).toBeLessThan(0.3)
    expect(car.speed).toBeGreaterThan(5)
  })
})

test('a car that cannot leave one spot beside the road is set back on it before long', () => {
  const settings: Settings = { ...defaults, vehicle: 'pickup', landscape: 'desert' }
  const car = new CarPhysics(new World(settings))
  const pilot = new Pilot(1)
  car.reset(300, 25)
  const { x, s } = car
  let back = Number.NaN
  for (let i = 0; i < 25 / step && !pilot.rescues; i++) {
    car.update(step, pilot.drive(car, step), settings)
    if (pilot.rescues) back = i * step
    else if (Math.hypot(car.x - x, car.s - s) > 1) {
      car.x = x
      car.s = s
      car.speed = 0
    }
  }
  expect(back).toBeGreaterThan(14)
  expect(back).toBeLessThan(17)
  expect(Math.abs(roadCoordinates(car.world, car.x, car.s).distance)).toBeLessThan(
    car.world.roadway.halfWidth,
  )
})

function crossInto(settings: Settings, s: number, speed: number, capped: boolean) {
  const car = new CarPhysics(new World(settings))
  const pilot = new Pilot(1)
  car.reset(s, car.drivingOffset)
  car.speed = speed
  if (capped) car.speed = pilot.carry(car)
  const carried = car.speed
  for (let tick = 0; tick < 5 / step; tick++) car.update(step, pilot.drive(car, step), settings)
  return { carried, hits: car.hits }
}

test('a car that comes from another road enters a bend no faster than the bend allows', () => {
  const canyon: Settings = { ...defaults, landscape: 'canyon', seed: 42, traffic: 'off' }
  expect(crossInto(canyon, 2018, 50, false).hits).toBeGreaterThan(0)
  const capped = crossInto(canyon, 2018, 50, true)
  expect(capped.hits).toBe(0)
  expect(capped.carried).toBeGreaterThan(25)
  expect(capped.carried).toBeLessThan(50)
})

test('a car that comes onto a straight road keeps all of its speed, and a standing one stands', () => {
  const straight: Settings = { ...defaults, roadMode: 'straight', traffic: 'off' }
  expect(crossInto(straight, 2018, 50, true).carried).toBe(50)
  const canyon: Settings = { ...defaults, landscape: 'canyon', seed: 42, traffic: 'off' }
  expect(crossInto(canyon, 2018, 0, true).carried).toBe(0)
  expect(crossInto(canyon, 2018, -3, true).carried).toBe(-3)
})

test('things that stood beside the old road do not slow a car on the new one', () => {
  const settings: Settings = { ...defaults, roadMode: 'straight', traffic: 'off' }
  const car = new CarPhysics(new World(settings))
  const pilot = new Pilot(1)
  car.reset(2018, car.drivingOffset)
  car.speed = 50
  const road = car.world.road(2040)
  const lists = (_s: number, _x: number, _rows: (readonly Trunk[])[], loose: Trunk[]) => {
    loose.push({ x: road.x, s: 2040, radius: 3, top: road.y + 5, material: 'rock' })
  }
  pilot.lists = lists
  expect(pilot.carry(car)).toBe(50)
  expect(pilot.lists).toBe(lists)
})

test('after a change of land the pilot has forgotten the barriers of the old road', () => {
  const plan = (pilot: Pilot, world: World) => {
    const car = new CarPhysics(world)
    car.reset(2018, car.drivingOffset)
    car.speed = 40
    pilot.plan(car, 2018, 0, 0)
    return [...pilot.line.offset.slice(0, pilot.line.count)]
  }
  const canyon: Settings = { ...defaults, landscape: 'canyon', seed: 42, traffic: 'off' }
  const world = new World({ ...canyon, landscape: 'alpine' })
  const pilot = new Pilot(1)
  plan(pilot, world)
  world.settings = canyon
  pilot.reset()
  expect(plan(pilot, world)).toEqual(plan(new Pilot(1), new World(canyon)))
})
