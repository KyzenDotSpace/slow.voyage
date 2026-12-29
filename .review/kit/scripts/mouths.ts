import { air, CarPhysics, crossingsIn, energy, follow, lying, moves, neutralInput, roadPoint, setting, step, turnOf, World } from './measure'

const [seedText, vehicle, siteText, out] = process.argv.slice(2) as [string, string, string, string]
const seed = Number(seedText)
const settings = setting('canyon', seed, vehicle)
const world = new World(settings)
const site = crossingsIn(world, 0, 60000).filter((crossing: any) => crossing.kind === 'tunnel')[Number(siteText)]
const rows = []

for (const shift of site ? [0, 0.1, -0.2, 0.3] : [])
  for (const part of [0.15, 0.5, 0.85])
    for (const wanted of [6, 15, 23])
      for (const angle of [90, 50, 130]) {
        const at = site.start + (site.end - site.start) * part + shift
        const road = world.road(at)
        const place = roadPoint(road, at, 34)
        const car = new CarPhysics(world)
        car.reset(at)
        car.x = place.x
        car.s = place.s
        car.y = world.surface(place.x, place.s, road.y + 40).height
        car.yaw = road.yaw + (angle * Math.PI) / 180
        car.speed = wanted
        car.suspension.reset(car)
        let tip = -1,
          still = -1,
          top = 0,
          topAt = 0,
          gain = 0,
          gainAt = 0
        const drive = (t: number) => {
          const before = car.roll
          const throttle = t < 14 && car.speed < wanted ? 0.8 : 0
          car.update(step, { ...neutralInput, throttle }, settings)
          return turnOf(before, car.roll)
        }
        let i = 0
        for (; i * step < (tip < 0 ? 20 : tip + 20); i++) {
          const t = i * step
          const before = energy(car)
          drive(t)
          if (tip < 0 && lying(car)) tip = t
          const more = energy(car) - before
          if (tip >= 0 && more > gain) {
            gain = more
            gainAt = t
          }
          const height = air(car, world)
          if (height > top) {
            top = height
            topAt = t
          }
          still = moves(car) < 0.4 ? (still < 0 ? t : still) : -1
        }
        const end = lying(car)
        rows.push({
          id: `canyon ${seed} ${vehicle} mouth ${siteText} shift ${shift} part ${part} speed ${wanted} angle ${angle}`,
          tip,
          top,
          topAt,
          gain,
          gainAt,
          still,
          end,
          settled: tip >= 0 && end && still < 0 ? follow(car, drive, i, tip + 120) : still,
        })
      }

await Bun.write(out, JSON.stringify(rows))
console.log('step', step, 'starts', rows.length)
