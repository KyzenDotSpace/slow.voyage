import { expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { crossingsIn } from './crossings'
import { Frontier } from './frontier'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { roadCoordinates } from './road'
import { defaults, type Settings, World } from './world'

const last = -126
const step = 1 / 120
const settingsOf = (landscape: Settings['landscape']): Settings => ({
  ...defaults,
  landscape,
  seed: 918,
  traffic: 'off',
})

test.each(landscapeIds)('the road behind 0 m carries a row of cars in the %s', (landscape) => {
  const world = new World(settingsOf(landscape))
  expect(crossingsIn(world, last - 40, 40 - last)).toEqual([])
  for (let s = last - 10; s <= 0; s += 2) {
    const { x, y } = world.road(s)
    const ground = world.footing(x, s, y)
    expect(ground.onRoad).toBe(true)
    expect(Math.abs(ground.height - y)).toBeLessThan(0.5)
  }
})

for (const landscape of landscapeIds)
  for (const way of ['by hand', 'with autodrive'] as const)
    test(`the last guest drives off at once ${way} in the ${landscape}`, () => {
      const settings = settingsOf(landscape)
      const car = new CarPhysics(new World(settings))
      const frontier = new Frontier()
      const pilot = new Pilot(1)
      car.reset(last, car.drivingOffset)
      car.wall = frontier.restart(last)
      for (let time = 0; time < 2; time += step) car.update(step, neutralInput, settings)
      expect(Math.abs(car.s - last)).toBeLessThan(0.5)
      expect(car.wall).toBeLessThan(last - 200)
      const from = car.s
      let aside = 0
      let back = 0
      for (let time = 0; time < 6; time += step) {
        const input =
          way === 'by hand'
            ? { ...car.autoInput(20), throttle: 1, brake: 0 }
            : pilot.drive(car, step)
        car.update(step, input, settings)
        car.wall = frontier.reach(car.s)
        aside = Math.max(aside, Math.abs(roadCoordinates(car.world, car.x, car.s).distance))
        back = Math.min(back, car.s - from)
      }
      expect(car.s - from).toBeGreaterThan(40)
      expect(back).toBeGreaterThan(-0.5)
      expect(aside).toBeLessThan(car.world.roadway.halfWidth)
      expect(car.hits).toBe(0)
    })
