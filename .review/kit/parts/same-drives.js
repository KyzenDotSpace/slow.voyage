import './lift'
import { neutralInput } from './src/game/controls'
import { CarPhysics } from './src/game/physics'
import { roadPoint } from './src/game/road'
import { advance, clearRoad, loadModels, prepare } from './src/game/traffic-trials'
import { defaults, World } from './src/game/world'

const all = {}
const offRoad = (car) =>
  car.suspension.wheels.some((wheel) => !car.world.surface(wheel.x, wheel.s, car.y).onRoad) ? 1 : 0
await loadModels()
for (const landscape of (
  process.env.LANDS ?? 'alpine,canyon,desert,fjord,forest,highlands,jungle'
).split(',')) {
  for (const vehicle of ['supercar', 'bus', 'motorcycle']) {
    const run = await prepare(
      { landscape, vehicle, seed: defaults.seed },
      { start: 900, speed: 18, quiet: true, scenery: true },
    )
    clearRoad(run)
    const path = []
    for (let i = 0; i < 60 * 40; i++) {
      advance(run, 1 / 120)
      advance(run, 1 / 120)
      path.push([run.car.x, run.car.s, run.car.y, run.car.roll, run.car.pitch, offRoad(run.car)])
    }
    all[`road ${landscape} ${vehicle}`] = path
    const settings = { ...defaults, landscape, vehicle, traffic: 'off' },
      world = new World(settings)
    for (let n = 0; n < 24; n++) {
      const at = 1500 + n * 411,
        side = n % 2 ? 1 : -1,
        off = side * (15 + ((n * 7) % 60)),
        road = world.road(at),
        p = roadPoint(road, at, off),
        car = new CarPhysics(world),
        path = []
      car.reset(at)
      car.x = p.x
      car.s = p.s
      car.y = world.surface(p.x, p.s, road.y + 60).height
      car.yaw = road.yaw + n * 1.3
      car.speed = 8 + (n % 4) * 5
      const v = car.speed
      car.suspension.reset(car)
      for (let i = 0; i < 60 * 12; i++) {
        car.update(
          1 / 120,
          { ...neutralInput, throttle: car.speed < v ? 0.6 : 0, steer: Math.sin(i / 90 + n) * 0.3 },
          settings,
        )
        car.update(
          1 / 120,
          { ...neutralInput, throttle: car.speed < v ? 0.6 : 0, steer: Math.sin(i / 90 + n) * 0.3 },
          settings,
        )
        path.push([car.x, car.s, car.y, car.roll, car.pitch])
      }
      all[`open ${landscape} ${vehicle} ${n}`] = path
    }
  }
}
await Bun.write(process.env.OUT, JSON.stringify(all))
console.log('paths', Object.keys(all).length)
process.exit(0)
