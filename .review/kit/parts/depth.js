import './lift'
import { crossingsIn } from './src/game/crossings'
import { CarPhysics } from './src/game/physics'
import { roadCoordinates, roadPoint } from './src/game/road'
import { defaults, World } from './src/game/world'

const seed = Number(process.argv[2]),
  shifts = (process.argv[3] ?? '0').split(',').map(Number),
  rest = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false, horn: false }
const settings = { ...defaults, landscape: 'canyon', seed, traffic: 'off' },
  world = new World(settings)
const all = [],
  rolled = []
let time = 0
for (const site of crossingsIn(world, 0, 60000)
  .filter((c) => c.kind === 'tunnel')
  .slice(0, 4))
  for (const shift of shifts)
    for (const part of [0.15, 0.5, 0.85])
      for (const speed of [6, 15, 23])
        for (const angle of [90, 50, 130]) {
          const at = site.start + (site.end - site.start) * part + shift,
            road = world.road(at),
            start = roadPoint(road, at, 34),
            car = new CarPhysics(world)
          car.reset(at)
          car.x = start.x
          car.s = start.s
          car.y = world.surface(start.x, start.s, road.y + 40).height
          car.yaw = road.yaw + (angle * Math.PI) / 180
          car.speed = speed
          car.suspension.reset(car)
          let side = 34,
            sunk = 0,
            lean = 0,
            inside = 0,
            leanAt = 0
          for (let t = 0; t < 840 && side > -34; t++) {
            car.update(1 / 120, { ...rest, throttle: car.speed < speed ? 0.8 : 0 }, settings)
            car.update(1 / 120, { ...rest, throttle: car.speed < speed ? 0.8 : 0 }, settings)
            side = roadCoordinates(world, car.x, car.s).distance
            if (t < 5) continue
            const d = world.surface(car.x, car.s, car.y).height - car.y
            if (d > 0.3) inside++
            if (d > sunk) {
              sunk = d
              leanAt = Math.abs(car.roll)
            }
            lean = Math.max(lean, Math.abs(car.roll))
          }
          all.push(sunk)
          time += inside / 60
          if (lean > 1) rolled.push(1)
        }
await Bun.write(process.env.OUT, JSON.stringify(all))
const over = (v) => all.filter((d) => d > v).length
console.log(
  'seed',
  seed,
  'drives',
  all.length,
  'rolled',
  rolled.length,
  'deeper than .2/.3/.45/.6:',
  over(0.2),
  over(0.3),
  over(0.45),
  over(0.6),
  'seconds deeper than .3:',
  time.toFixed(2),
)
