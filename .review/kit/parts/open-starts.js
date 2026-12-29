import './lift'
import { neutralInput } from './src/game/controls'
import { CarPhysics } from './src/game/physics'
import { roadPoint } from './src/game/road'
import { defaults, World } from './src/game/world'

const all = {}
const ways = [
  { throttle: 1 },
  { brake: 1 },
  { throttle: 1, steer: -1 },
  { throttle: 1, steer: 1 },
  { brake: 1, steer: -1 },
  { brake: 1, steer: 1 },
]
for (const landscape of (
  process.env.LANDS ?? 'alpine,canyon,desert,fjord,forest,highlands,jungle'
).split(','))
  for (const seed of [1, 7])
    for (const vehicle of ['supercar', 'bus', 'motorcycle']) {
      const settings = { ...defaults, landscape, seed, vehicle, traffic: 'off' },
        world = new World(settings)
      for (let n = 0; n < 36; n++) {
        globalThis.liftSkip = false
        const at = 1700 + n * 397,
          off = (n % 2 ? 1 : -1) * (15 + ((n * 11) % 60)),
          road = world.road(at),
          p = roadPoint(road, at, off),
          car = new CarPhysics(world)
        car.reset(at)
        car.x = p.x
        car.s = p.s
        car.y = world.surface(p.x, p.s, road.y + 60).height
        car.yaw = road.yaw + n * 1.7
        car.speed = 8 + (n % 4) * 5
        const v = car.speed
        car.suspension.reset(car)
        let deep = 0,
          jump = 0,
          was = car.y,
          mark = 0
        for (let i = 0; i < 720; i++) {
          car.update(
            1 / 120,
            {
              ...neutralInput,
              throttle: car.speed < v ? 0.6 : 0,
              steer: Math.sin(i / 90 + n) * 0.3,
            },
            settings,
          )
          car.update(
            1 / 120,
            {
              ...neutralInput,
              throttle: car.speed < v ? 0.6 : 0,
              steer: Math.sin(i / 90 + n) * 0.3,
            },
            settings,
          )
          if (i > 5) deep = Math.max(deep, world.surface(car.x, car.s, car.y).height - car.y)
          jump = Math.max(jump, Math.abs(car.y - was))
          was = car.y
          mark = mark * 0.9 + car.x + car.s + car.y
        }
        const over = Math.cos(car.roll) < 0.36
        let far = 99
        globalThis.liftSkip = true
        if (over || Math.abs(car.speed) < 1.5) {
          far = 0
          for (const way of ways) {
            const x = car.x,
              s = car.s
            for (let i = 0; i < 150 && far < 2; i++) {
              car.update(1 / 120, { ...neutralInput, ...way }, settings)
              car.update(1 / 120, { ...neutralInput, ...way }, settings)
              far = Math.max(far, Math.hypot(car.x - x, car.s - s))
            }
            if (far >= 2) break
          }
        }
        all[`${landscape} ${seed} ${vehicle} ${n}`] = [mark, deep, jump, over, far]
      }
    }
await Bun.write(process.env.OUT, JSON.stringify(all))
console.log('drives', Object.keys(all).length)
process.exit(0)
