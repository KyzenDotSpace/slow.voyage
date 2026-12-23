import { expect, test } from 'bun:test'
import { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, type Vehicle, World } from './world'

export function testAutodriveExtremes(vehicle: Vehicle) {
  test(`${vehicle} autodrive handles maximum cruise across traction and terrain extremes`, () => {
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
  }, 600000)
}
