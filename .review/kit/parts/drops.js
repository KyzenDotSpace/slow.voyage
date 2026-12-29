import { footprints } from './src/game/collision'
import { neutralInput } from './src/game/controls'
import { CarPhysics } from './src/game/physics'
import { roofs } from './src/game/rollover'
import { vehicleMetrics } from './src/game/vehicles'
import { defaults, World } from './src/game/world'

const step = 1 / 120
const start = { s: 12 }
const gravity = 9.81

class Bank extends World {
  slope = 0
  road(_s) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  surface(_x, s) {
    const rising = s > 0
    return {
      height: rising ? s * this.slope : 0,
      onRoad: false,
      sand: false,
      slopeX: 0,
      slopeS: rising ? this.slope : 0,
    }
  }
  guardrail() {
    return false
  }
}

function land(vehicle, { slope, height, speed, yaw, roll }) {
  const settings = { ...defaults, vehicle }
  const world = new Bank(settings)
  world.slope = slope
  const car = new CarPhysics(world)
  car.trunks = () => []
  car.fences = () => {}
  car.reset(start.s)
  car.x = 60
  car.s = start.s
  car.yaw = yaw
  car.y = start.s * slope + height + slope * footprints[vehicle].rear + (roll ? roofs[vehicle] : 0)
  car.pitch = 0
  car.roll = roll
  car.speed = speed
  const centre = vehicleMetrics[vehicle].centerOfMassHeight
  const energy = () =>
    (car.speed ** 2 + car.lateralSpeed ** 2 + car.verticalSpeed ** 2) / 2 +
    gravity * (car.y + centre * Math.cos(car.pitch) * Math.cos(car.roll))
  const before = energy()
  const fastest = Math.sqrt(2 * (before - gravity * start.s * slope))
  let met = false
  let gained = 0
  let rebound = 0
  for (let time = 0; time < 5; time += step) {
    car.update(step, neutralInput, settings)
    gained = Math.max(gained, energy() - before)
    met ||= car.suspension.wheels.some((wheel) => wheel.load > 0) || car.suspension.grazed !== null
    if (met) rebound = Math.max(rebound, car.verticalSpeed)
  }
  return { gained, rebound, met, fastest }
}

const slopes = [0, 0.4, 0.8, 1.2, 2]
const heights = [0.5, 2, 6, 15]
const speeds = [0, 12, 25]
const headings = [0, Math.PI / 2, Math.PI]
const rolls = [0, 1.5, Math.PI]

const all = {}
for (const vehicle of ['touring', 'bus', 'motorcycle'])
  for (const slope of slopes)
    for (const height of heights)
      for (const speed of speeds)
        for (const yaw of headings)
          for (const roll of vehicle === 'motorcycle' ? [0] : rolls) {
            const r = land(vehicle, { slope, height, speed, yaw, roll })
            all[
              `${vehicle} slope ${slope} from ${height} m at ${speed} yaw ${yaw.toFixed(2)} roll ${roll.toFixed(2)}`
            ] = [r.gained, r.rebound, r.fastest * 0.75 + 1, r.met]
          }
await Bun.write(process.env.OUT, JSON.stringify(all))
