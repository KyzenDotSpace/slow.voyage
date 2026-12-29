import './lift'
import { bodyHeight } from './src/game/collision'
import { crossingLayout, crossingsIn } from './src/game/crossings'
import { groundLayout } from './src/game/ground-grid'
import { DrawnWorld } from './src/game/solid-drawn'
import { SolidSweep, sweepLayout } from './src/game/solid-sweep'
import { headless } from './src/game/solid-trials'
import { defaults, World } from './src/game/world'

const [land, seedList = '42,7,99', most = '2'] = process.argv.slice(2),
  step = sweepLayout.step,
  { crown, portal } = crossingLayout.tunnel
headless()
if (process.env.VEHICLES) sweepLayout.vehicles = process.env.VEHICLES.split(',')
const none = {
  throttle: 0,
  brake: 0,
  regenBrake: 0,
  steer: 0,
  steeringSource: 'analog',
  handbrake: false,
  boost: false,
}
const ways = {
  throttle: { throttle: 1 },
  reverse: { brake: 1 },
  'throttle left': { throttle: 1, steer: -1 },
  'throttle right': { throttle: 1, steer: 1 },
  'reverse left': { brake: 1, steer: -1 },
  'reverse right': { brake: 1, steer: 1 },
}
const sum = {
    land,
    sites: 0,
    drives: 0,
    met: 0,
    inside: 0,
    insideNoWay: 0,
    atWall: 0,
    cannotMove: 0,
    fellThrough: 0,
  },
  rows = []
for (const seed of seedList.split(',').map(Number)) {
  const world = new World({ ...defaults, landscape: land, seed, traffic: 'off' }),
    drawn = await new DrawnWorld(world).load(),
    L = groundLayout.tileLength
  for (const site of crossingsIn(world, 0, 60000)
    .filter((c) => c.kind === 'tunnel')
    .slice(0, Number(most)))
    for (const [face, outward] of [
      [site.start, -1],
      [site.end, 1],
    ]) {
      sum.sites += 0.5
      const id = Math.floor(face / L),
        tiles = []
      for (let k = id - 1; k <= id + 1; k++) tiles.push(await drawn.tile(k))
      const sweep = new SolidSweep(world, tiles, tiles[1]),
        road = {
          ...world.road(face),
          yaw: world.road(face).yaw,
          x: world.road(face).x,
          y: world.road(face).y,
        },
        C = Math.cos(road.yaw),
        Y = Math.sin(road.yaw)
      for (const across of [-4, -2, 0, 2, 4])
        for (const turn of [-0.7, 0, 0.7])
          for (const speed of [4, 12])
            for (const push of [false, true])
              for (const vehicle of sweepLayout.vehicles) {
                const { car, settings, footprint } = sweep.cars.get(vehicle)
                world.settings = settings
                const back = -outward * (footprint.front + 4),
                  start = {
                    x: road.x + C * across - Y * back,
                    s: face + Y * across + C * back,
                    yaw: road.yaw + (outward < 0 ? Math.PI : 0) + turn,
                  }
                const depth = () => {
                  let d = 0
                  sweep.inside(sweep.solid, car, footprint, (spot, deep, right, forward) => {
                    if (spot.thing.kind !== 'tunnel' || spot.y < road.y + crown || deep <= d) return
                    if (bodyHeight(car, right, forward) + sweepLayout.brush < spot.y) d = deep
                  })
                  return d
                }
                const place = () => {
                  const dx = car.x - road.x,
                    ds = car.s - face
                  return {
                    out: (-dx * Y + ds * C) * outward,
                    side: dx * C + ds * Y,
                    up: car.y - road.y,
                  }
                }
                const drive = (after) => {
                  globalThis.liftSkip = !!after
                  world.fences.clear()
                  car.reset(start.s)
                  car.x = start.x
                  car.s = start.s
                  car.yaw = start.yaw
                  car.y = world.surface(start.x, start.s, road.y + 40).height
                  car.suspension.reset(car)
                  car.speed = speed
                  let first = -1,
                    last = 0,
                    hits = car.hits,
                    spot = null,
                    far = 0,
                    clear = -1
                  for (let t = 0; t < 14; t += step) {
                    const since = first < 0 ? -1 : t - first
                    car.update(
                      step,
                      since > 2 && after
                        ? { ...none, ...after }
                        : push && since < 1
                          ? { ...none, throttle: 1 }
                          : none,
                      settings,
                    )
                    const d = depth(),
                      at = place(),
                      near =
                        at.up > crown - 1.5 &&
                        Math.abs(at.out) < (footprint.front > 4 ? footprint.front + 4 : 5) &&
                        Math.abs(at.side) < 9
                    if (first < 0) {
                      if (near && (d > 0.3 || car.hits !== hits)) first = t
                      else if (t > 5) break
                      else {
                        hits = car.hits
                        continue
                      }
                    }
                    if (since <= 2) {
                      if (d > 0.3) last = since
                      continue
                    }
                    if (!spot) {
                      spot = {
                        x: car.x,
                        s: car.s,
                        deep: d,
                        near,
                        speed: Math.hypot(car.speed, car.lateralSpeed ?? 0),
                        roll: car.roll,
                        pitch: car.pitch,
                        ...at,
                      }
                      if (!after) break
                    }
                    far = Math.max(far, Math.hypot(car.x - spot.x, car.s - spot.s))
                    if (clear < 0 && d < 0.1) clear = since - 2
                    if (since > 6) break
                  }
                  return { first, last, spot, far, clear }
                }
                sum.drives++
                const run = drive(null)
                if (run.first < 0 || !run.spot) continue
                sum.met++
                const { spot } = run
                if (spot.up < crown - 1.5) {
                  sum.fellThrough++
                  continue
                }
                const inside = spot.deep > 0.3,
                  still = spot.near && spot.speed < 0.6
                if (!inside && !still) continue
                if (inside) sum.inside++
                if (still) sum.atWall++
                const outs = Object.fromEntries(
                    Object.entries(ways).map(([n, w]) => [n, drive(w)]),
                  ),
                  best = Math.max(...Object.values(outs).map((o) => o.far)),
                  leaves = Object.values(outs).some((o) => o.clear >= 0)
                const noWay = inside && !leaves,
                  held = still && best < 2
                if (noWay) sum.insideNoWay++
                if (held) sum.cannotMove++
                rows.push({
                  land,
                  seed,
                  face: Math.round(face),
                  across,
                  turn,
                  speed,
                  push,
                  vehicle,
                  inside,
                  still,
                  noWay,
                  held,
                  best,
                  ...spot,
                  speed,
                })
              }
    }
}
console.log(JSON.stringify(sum))
for (const r of rows.filter((r) => r.noWay || r.held).slice(0, 30))
  console.log(
    ' ',
    r.noWay ? 'INSIDE NO WAY OUT' : '',
    r.held ? 'CANNOT MOVE 2 m' : '',
    r.land,
    r.seed,
    'face',
    r.face,
    'across',
    r.across,
    'turn',
    r.turn,
    r.speed,
    'm/s',
    r.push ? 'push' : 'coast',
    r.vehicle,
    `deep ${r.deep.toFixed(2)} best ${r.best.toFixed(1)} m out ${r.out.toFixed(1)} side ${r.side.toFixed(1)} up ${r.up.toFixed(1)} roll ${r.roll.toFixed(1)} pitch ${r.pitch.toFixed(1)}`,
  )
if (process.env.OUT) await Bun.write(process.env.OUT, JSON.stringify({ ...sum, rows }))
process.exit(0)
