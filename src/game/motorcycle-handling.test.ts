import { describe, expect, it } from 'bun:test'
import { CarPhysics, type Input } from './physics'
import { defaults, type Settings, steeringAssists, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
}

const step = 1 / 120
const cruise: Input = {
  throttle: 0.3,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: 'digital',
  handbrake: false,
  regenBrake: 0,
}

function arrowKey(settings: Settings, kmh: number, held: number) {
  const bike = new CarPhysics(new FlatWorld(settings))
  bike.speed = kmh / 3.6
  for (let frame = 0; frame < 240; frame++) bike.update(step, cruise, settings)
  let cornering = 0
  let turningAfter = 0
  let tyreSlip = 0
  for (let frame = 0; frame < 360; frame++) {
    const time = frame * step
    bike.update(step, { ...cruise, steer: time < held ? 1 : 0 }, settings)
    cornering = Math.max(cornering, Math.abs(bike.yawRate * bike.speed) / 9.81)
    tyreSlip = Math.max(tyreSlip, ...bike.suspension.wheels.map((wheel) => wheel.slip))
    if (time > held && Math.abs(bike.yawRate) > 0.05) turningAfter = time - held
  }
  return { cornering, turningAfter, tyreSlip, heading: Math.abs(bike.yaw) * (180 / Math.PI) }
}

describe('motorcycle keyboard steering', () => {
  for (const assist of steeringAssists)
    it.each([60, 90, 115])(
      `leans through a held turn within grip at %i km/h with ${assist} assist`,
      (kmh) => {
        const ride = arrowKey(
          { ...defaults, vehicle: 'motorcycle', steeringAssist: assist },
          kmh,
          1.2,
        )
        expect(ride.cornering).toBeLessThan(0.95)
        expect(ride.tyreSlip).toBeLessThan(0.05)
        expect(ride.turningAfter).toBeLessThan(0.3)
      },
    )

  it('nudges the line with a tap instead of swinging the bike round', () => {
    const ride = arrowKey({ ...defaults, vehicle: 'motorcycle' }, 40, 0.15)
    expect(ride.heading).toBeLessThan(6)
    expect(ride.turningAfter).toBeLessThan(0.25)
  })
})
