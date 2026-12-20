import { describe, expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { driveModes } from './drive-modes'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import { roadCoordinates } from './road'
import { balanceRider } from './stability'
import { rosterEntry } from './vehicle-roster'
import { defaults, type Settings, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const step = 1 / 120

function bike(key: string, extra: Partial<Settings> = {}): Settings {
  const patch = rosterEntry(key)?.patch
  if (!patch) throw new Error(key)
  return { ...defaults, ...patch, ...extra }
}

describe('a motorcycle at speed', () => {
  test.each(
    ['bike:panigalev4', 'bike:r1300gs'].flatMap((key) =>
      driveModes.flatMap((driveMode) => [190, 220].map((kmh) => [key, driveMode, kmh] as const)),
    ),
  )(
    '%s in %s mode straightens up after a steering flick while coasting at %i km/h',
    (key, driveMode, kmh) => {
      const settings = bike(key, { driveMode })
      const car = new CarPhysics(new FlatWorld(settings))
      car.trunks = () => []
      car.reset(0)
      car.speed = kmh / 3.6
      for (let frame = 0; frame < 0.5 / step; frame++)
        car.update(step, { ...neutralInput, steer: 0.05, steeringSource: 'automatic' }, settings)
      expect(Math.abs(car.yawRate)).toBeGreaterThan(0.1)
      for (let frame = 0; frame < 1.5 / step; frame++) car.update(step, neutralInput, settings)
      expect(Math.abs(car.yawRate)).toBeLessThan(0.02)
      expect(Math.abs(car.lateralSpeed)).toBeLessThan(0.5)
    },
  )

  test('the rider leaves the bike alone below motorway speed', () => {
    const state = { speed: 24, lateralSpeed: 2, yawRate: 0.4, steering: 0 }
    expect(balanceRider(state, 9.81, 1.4, step)).toBe(0)
    expect(state).toEqual({ speed: 24, lateralSpeed: 2, yawRate: 0.4, steering: 0 })
  })

  test.each([
    ['bike:panigalev4', 'fjord', 7400, 50],
    ['bike:panigalev4', 'fjord', 7800, 50],
    ['bike:streettriple765', 'desert', 20000, 45],
  ] as const)(
    'autodrive on %s keeps to the %s road flat out from %i m',
    (key, landscape, start, speed) => {
      const settings = bike(key, { landscape, seed: 42, traffic: 'off' })
      const world = new World(settings)
      const car = new CarPhysics(world)
      car.trunks = obstacleField(world)
      car.fences = fenceField(world)
      car.reset(start, car.lane)
      car.speed = speed
      car.wall = car.s - 250
      const pilot = new Pilot(3)
      let fastest = 0
      let widest = 0
      while (car.s < start + 1500) {
        car.update(step, pilot.drive(car, step), settings)
        fastest = Math.max(fastest, car.speed)
        widest = Math.max(widest, Math.abs(roadCoordinates(world, car.x, car.s).distance))
      }
      expect(fastest * 3.6).toBeGreaterThan(185)
      expect(car.hits).toBe(0)
      expect(pilot.rescues).toBe(0)
      expect(widest).toBeLessThan(world.roadway.halfWidth)
    },
  )
})
