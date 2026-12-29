import './lift'
import * as THREE from 'three'
import { DrivingCamera } from './src/game/camera'
import { crossingsIn } from './src/game/crossings'
import { CarPhysics } from './src/game/physics'
import { roadCoordinates, roadPoint } from './src/game/road'
import { defaults, World } from './src/game/world'

const land = process.argv[2],
  rest = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false, horn: false }
let entries = 0,
  runs = 0,
  bad = 0
const kinds = {}
const rows = []
for (const seed of [42, 7, 99]) {
  const settings = { ...defaults, landscape: land, seed, traffic: 'off' },
    world = new World(settings)
  const sites = crossingsIn(world, 0, 60000)
    .filter((c) => c.kind === 'tunnel')
    .slice(0, 4)
  for (const site of sites)
    for (const part of [0.15, 0.5, 0.85])
      for (const speed of [6, 15, 23])
        for (const angle of [90, 50, 130])
          for (const mode of ['chase', 'cockpit']) {
            const at = site.start + (site.end - site.start) * part + Number(process.env.SHIFT ?? 0),
              road = world.road(at),
              start = roadPoint(road, at, 34),
              car = new CarPhysics(world)
            let rise = 0,
              riseAt = 0,
              wet = 0,
              dark = 0
            const ys = []
            car.reset(at)
            car.x = start.x
            car.s = start.s
            car.y = world.surface(start.x, start.s, road.y + 40).height
            car.yaw = road.yaw + (angle * Math.PI) / 180
            car.speed = speed
            car.suspension.reset(car)
            const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600),
              view = new DrivingCamera(camera)
            let far = 0,
              under = 0,
              sunk = 0,
              side = 34,
              t = 0,
              low = false,
              entry = '',
              roof = '',
              camera0 = ''
            for (; t < 60 * 14 && side > -34; t++) {
              car.update(1 / 120, { ...rest, throttle: car.speed < speed ? 0.8 : 0 }, settings)
              car.update(1 / 120, { ...rest, throttle: car.speed < speed ? 0.8 : 0 }, settings)
              view.update(car, world, mode, 1 / 60)
              const road2 = roadCoordinates(world, car.x, car.s)
              side = road2.distance
              if (t < 5) continue
              const beneath = world.height(car.x, car.s) - car.y > 1.2
              if (beneath && !low) {
                const inside = Math.min(road2.s - site.start, site.end - road2.s)
                const text = `${(t / 60).toFixed(2)} s at ${car.s.toFixed(1)} along ${road2.s.toFixed(1)} side ${side.toFixed(1)} inside ${inside.toFixed(1)}`
                if (inside > 1.5) roof ||= text
                else entry ||= text
              }
              low = beneath
              const p = camera.position,
                high = world.surface(p.x, -p.z, p.y).height,
                over = Math.hypot(p.x - car.x, p.y - car.y, -p.z - car.s)
              ys.push(car.y)
              const up = car.y - Math.min(...ys.slice(-6))
              if (up > rise) {
                rise = up
                riseAt = t / 60
              }
              const dig = world.surface(car.x, car.s, car.y).height - car.y
              if (dig > 0.45) wet++
              if (high - p.y > 0.2 && car.y > world.height(car.x, car.s) - 1) dark++
              far = Math.max(far, over)
              if (car.y > world.height(car.x, car.s) - 1) {
                under = Math.max(under, high - p.y)
                if (high - p.y > 0.2)
                  camera0 ||= `${(t / 60).toFixed(2)} s camera ${p.x.toFixed(1)} ${(-p.z).toFixed(1)} level ${p.y.toFixed(2)} ground ${high.toFixed(2)} car ${car.x.toFixed(1)} ${car.s.toFixed(1)} side ${side.toFixed(1)}`
              }
              sunk = Math.max(sunk, world.surface(car.x, car.s, car.y).height - car.y)
            }
            runs++
            if (entry && mode === 'chase') {
              entries++
              console.log('drove in', seed, at.toFixed(0), part, speed, angle, entry)
            }
            const why = [
              far > 16 && 'far',
              under > 0.2 && 'camera in ground',
              sunk > 0.45 && 'car in ground',
              roof && 'through the roof',
            ].filter(Boolean)
            rows.push([
              seed,
              at.toFixed(0),
              speed,
              angle,
              mode,
              why.join('+'),
              rise,
              riseAt,
              wet,
              dark,
              sunk,
              under,
              far,
              side,
            ])
            if (why.length) {
              bad++
              for (const w of why) kinds[w] = (kinds[w] ?? 0) + 1
              console.log(
                land,
                seed,
                at.toFixed(0),
                'part',
                part,
                speed,
                'm/s',
                angle,
                mode,
                why.join('+'),
                'far',
                far.toFixed(1),
                'under',
                under.toFixed(2),
                'sunk',
                sunk.toFixed(2),
                'side',
                side.toFixed(0),
                roof,
                camera0,
              )
            }
          }
}
console.log(land, 'runs', runs, 'bad', bad, JSON.stringify(kinds), 'drove in at a mouth', entries)

if (process.env.OUT) await Bun.write(process.env.OUT, JSON.stringify(rows))
process.exit(0)
