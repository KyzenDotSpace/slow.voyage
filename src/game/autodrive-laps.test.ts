import { expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import { roadCoordinates } from './road'
import { defaults, World } from './world'

const step = 1 / 120
const seconds = 60

test.each([...landscapeIds])('autodrive laps %s fast and clean', (landscape) => {
  const settings = { ...defaults, landscape }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.trunks = obstacleField(world)
  car.fences = fenceField(world)
  car.reset(400, car.lane)
  car.wall = 150
  const pilot = new Pilot(5)
  let widest = 0
  for (let frame = 0; frame < seconds / step; frame++) {
    car.update(step, pilot.drive(car, step), settings)
    widest = Math.max(widest, Math.abs(roadCoordinates(world, car.x, car.s).distance))
  }
  expect(car.hits).toBe(0)
  expect(pilot.rescues).toBe(0)
  expect(widest).toBeLessThan(world.roadway.halfWidth)
  expect((car.distance / seconds) * 3.6).toBeGreaterThan(140)
})
