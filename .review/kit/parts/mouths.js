import './lift'
import { neutralInput } from './src/game/controls'
import { crossingLayout, crossingsIn } from './src/game/crossings'
import { groundLayout } from './src/game/ground-grid'
import { CarPhysics } from './src/game/physics'
import { DrawnWorld } from './src/game/solid-drawn'
import { headless } from './src/game/solid-trials'
import { defaults, World } from './src/game/world'

const [land, most = '6'] = process.argv.slice(2)
const { portal, thickness, wing, crown } = crossingLayout.tunnel
headless()
const out = { land, sites: 0, runs: 0, up: 0, through: 0, highest: 0, cases: [] }
const seeds = [42, 1, 7, 99, 226, 13]
for (let round = 0; round < 2; round++)
  for (const seed of seeds) {
    const world = new World({ ...defaults, landscape: land, seed, traffic: 'off' })
    const site = crossingsIn(world, 0, 60000).filter((c) => c.kind === 'tunnel')[round]
    if (!site || out.sites >= Number(most)) continue
    const drawn = await new DrawnWorld(world).load(),
      L = groundLayout.tileLength,
      tiles = []
    for (let id = Math.floor((site.start - 60) / L); id <= Math.floor((site.end + 60) / L); id++)
      tiles.push(await drawn.tile(id))
    const trunks = tiles.flatMap((t) => t.trunks),
      fences = tiles.flatMap((t) => t.fences)
    out.sites++
    const reach = world.roadway.halfWidth + crossingLayout.tunnel.wall + wing
    for (const vehicle of ['supercar', 'touring', 'bus'])
      for (const [face, o] of [
        [site.start, -1],
        [site.end, 1],
      ])
        for (const from of ['hill', 'over', 'road', 'beside'])
          for (const d of from === 'over' || from === 'beside' ? [-1, 1] : [-3, 0, 3])
            for (const kmh of [20, 45, 74]) {
              const settings = { ...defaults, landscape: land, seed, traffic: 'off', vehicle },
                road = world.road(face),
                car = new CarPhysics(world),
                v = kmh / 3.6
              const [a, across, turn] =
                from === 'hill'
                  ? [-12, d, 0]
                  : from === 'road'
                    ? [14, d * 2.6 + (d ? Math.sign(d) * 2 : 0), Math.PI]
                    : from === 'over'
                      ? [-0.9, d * 24, (d * Math.PI) / 2]
                      : [2.6, d * 24, (d * Math.PI) / 2]
              const yaw = road.yaw + (o < 0 ? Math.PI : 0),
                along = a * o
              const x = road.x + Math.cos(road.yaw) * across - Math.sin(road.yaw) * along,
                s = face + Math.sin(road.yaw) * across + Math.cos(road.yaw) * along
              const reach2 = 14
              car.trunks = (at, xx) =>
                trunks.filter(
                  (t) =>
                    Math.abs(t.s - at) < reach2 + t.radius &&
                    Math.abs(t.x - xx) < reach2 + t.radius,
                )
              car.fences = (at, into) => {
                for (const f of fences) if (Math.abs((f.as + f.bs) / 2 - at) < 25) into.push(f)
              }
              car.reset(face, 0)
              car.x = x
              car.s = s
              car.y = world.height(x, s)
              car.yaw = from === 'hill' || from === 'road' ? yaw + turn : road.yaw + turn
              car.speed = v
              car.suspension.reset(car)
              const ys = [car.y]
              let up = 0,
                through = '',
                was = null,
                upAt = ''
              for (let i = 0; i < 60 * 9; i++) {
                const hits = car.hits
                car.update(1 / 120, { ...neutralInput, throttle: car.speed < v ? 1 : 0 }, settings)
                car.update(1 / 120, { ...neutralInput, throttle: car.speed < v ? 1 : 0 }, settings)
                ys.push(car.y)
                const rise = car.y - Math.min(...ys.slice(-6))
                if (rise > up) {
                  up = rise
                  if (rise > 3)
                    upAt ||= `${(i / 60).toFixed(2)} s, s ${car.s.toFixed(1)} x ${car.x.toFixed(1)}`
                }
                const dx = car.x - road.x,
                  ds = car.s - face,
                  side = dx * Math.cos(road.yaw) + ds * Math.sin(road.yaw),
                  out2 =
                    (-dx * Math.sin(road.yaw) + ds * Math.cos(road.yaw)) * o - thickness / 2 + 0.1
                const over = car.y - road.y,
                  solid =
                    over < portal - 0.1 &&
                    (Math.abs(side) > world.roadway.halfWidth + 1.4
                      ? Math.abs(side) < reach - 0.8
                      : over > crown)
                if (was && was.solid && solid && was.out2 * out2 < 0 && car.hits === 0)
                  through ||= `${(i / 60).toFixed(2)} s, side ${side.toFixed(1)}, ${over.toFixed(1)} m above the road`
                was = { out2, solid }
              }
              out.runs++
              out.highest = Math.max(out.highest, up)
              if (up > 3) {
                out.up++
                out.cases.push(['up', seed, face, vehicle, from, d, kmh, up.toFixed(1), upAt])
              }
              if (through) {
                out.through++
                out.cases.push(['through', seed, face, vehicle, from, d, kmh, through])
              }
            }
  }
await Bun.write(process.env.OUT, JSON.stringify(out))
console.log(
  land,
  'sites',
  out.sites,
  'runs',
  out.runs,
  'up',
  out.up,
  'through',
  out.through,
  'highest',
  out.highest.toFixed(1),
)
for (const c of out.cases.slice(0, 14)) console.log('  ', c.join(' | '))
process.exit(0)
