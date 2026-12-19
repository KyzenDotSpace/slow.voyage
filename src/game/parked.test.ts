import { describe, expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { parkedBody, parkedCars, parkedLayout, parkedSolids, parkedTrailers } from './parked'
import { roadCoordinates } from './road'
import { roadsideNearest } from './road-clearance'
import { angleDifference, defaults, World } from './world'

const span = 30_000

describe('parked vehicles', () => {
  test('cars wait in lay-bys and at gates now and then, never in a lane', () => {
    for (const landscape of landscapeIds) {
      const world = new World({ ...defaults, landscape })
      const cars = parkedCars(world, 0, span)
      expect(cars.length).toBeLessThan(span / 500)
      for (const car of cars) {
        const frame = roadCoordinates(world, car.x, car.s)
        const across = Math.abs(frame.distance)
        if (car.kind === 'layby') {
          const nearest = roadsideNearest(world.roadway, parkedBody.halfWidth)
          expect(across).toBeGreaterThanOrEqual(nearest - 0.01)
          expect(across).toBeLessThan(nearest + parkedLayout.kerbJitter + 0.01)
          expect(Math.abs(Math.sin(angleDifference(car.yaw, frame.road.yaw)))).toBeLessThan(0.1)
        }
        if (car.kind === 'gate') {
          expect(across).toBeGreaterThan(world.roadway.halfWidth + 1.8)
          expect(Math.abs(Math.cos(angleDifference(car.yaw, frame.road.yaw)))).toBeLessThan(0.3)
        }
        if (car.kind === 'yard') expect(across).toBeGreaterThan(25)
        expect(Math.abs(car.pitch)).toBeLessThanOrEqual(parkedLayout.tilt)
        expect(Math.abs(car.roll)).toBeLessThanOrEqual(parkedLayout.tilt)
        expect(Number.isInteger(car.model) && car.model >= 0).toBe(true)
      }
    }
    const highlands = parkedCars(new World({ ...defaults }), 0, span)
    expect(highlands.some((car) => car.kind === 'layby')).toBe(true)
    expect(highlands.some((car) => car.kind === 'gate')).toBe(true)
  })

  test('parked cars face the way traffic flows on their side', () => {
    for (const rightHandDrive of [false, true]) {
      const world = new World({ ...defaults, rightHandDrive })
      for (const car of parkedCars(world, 0, span)) {
        if (car.kind !== 'layby') continue
        const frame = roadCoordinates(world, car.x, car.s)
        const forward = Math.cos(angleDifference(car.yaw, frame.road.yaw)) > 0
        expect(forward).toBe(Math.sign(frame.distance) > 0 !== rightHandDrive)
      }
    }
  })

  test('nobody parks when roadside life is switched off, and the plan never changes', () => {
    expect(parkedCars(new World({ ...defaults, life: 'none' }), 0, span)).toEqual([])
    const world = new World({ ...defaults })
    expect(parkedCars(world, 0, span)).toEqual(parkedCars(new World({ ...defaults }), 0, span))
    expect(parkedTrailers(world, 0, span)).toEqual(
      parkedTrailers(new World({ ...defaults }), 0, span),
    )
  })

  test('a parked car blocks the ground it stands on', () => {
    const car = parkedCars(new World({ ...defaults }), 0, span)[0]
    if (!car) throw new Error('No car was parked')
    const solids = parkedSolids(car, 0.9, 2.2)
    expect(solids.length).toBe(3)
    for (const solid of solids) {
      expect(Math.hypot(solid.x - car.x, solid.s - car.s)).toBeLessThan(1.4)
      expect(solid.top).toBeGreaterThan(car.y + 1)
    }
  })
})
