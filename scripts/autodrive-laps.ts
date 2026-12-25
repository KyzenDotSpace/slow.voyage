import { type Landscape, landscapeIds } from '../src/game/landscapes'
import { CarPhysics } from '../src/game/physics'
import { Pilot } from '../src/game/pilot'
import { fenceField, obstacleField } from '../src/game/pilot-trials'
import { roadCoordinates } from '../src/game/road'
import { defaults, type Settings, World } from '../src/game/world'

const read = (name: string) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)
const seconds = Number(read('seconds') ?? 300)
const seeds = (read('seeds') ?? '5').split(',').map(Number)
const only = read('only')?.split(',')
const patch: Partial<Settings> = Object.fromEntries(
  process.argv
    .filter((arg) => arg.startsWith('--set-'))
    .map((arg) => arg.slice(6).split('='))
    .map(([key, value]) => [key, Number.isNaN(Number(value)) ? value : Number(value)]),
)
const step = 1 / 120

export function lap(landscape: Landscape, pilotSeed: number) {
  const settings: Settings = { ...defaults, landscape, ...patch }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.trunks = obstacleField(world)
  car.fences = fenceField(world)
  car.reset(400, car.lane)
  car.wall = 150
  const pilot = new Pilot(pilotSeed)
  let off = 0
  let excursions = 0
  let outside = false
  let top = 0
  let leaned = 0
  let slid = 0
  let spent = 0
  for (let frame = 0; frame < seconds / step; frame++) {
    const input = pilot.drive(car, step)
    const began = performance.now()
    car.update(step, input, settings)
    spent += performance.now() - began
    const away =
      Math.abs(roadCoordinates(world, car.x, car.s).distance) > world.roadway.halfWidth + 0.3
    if (away) off += step
    if (away && !outside) excursions++
    outside = away
    top = Math.max(top, car.speed)
    leaned = Math.max(leaned, Math.abs(car.roll))
    slid = Math.max(slid, Math.abs(Math.atan2(car.lateralSpeed, Math.max(1, Math.abs(car.speed)))))
  }
  return {
    average: (car.distance / seconds) * 3.6,
    top: top * 3.6,
    hits: car.hits,
    rescues: pilot.rescues,
    excursions,
    off,
    leaned: (leaned * 180) / Math.PI,
    slid: (slid * 180) / Math.PI,
    cost: (spent * step * 1000) / seconds,
  }
}

for (const landscape of landscapeIds) {
  if (only && !only.includes(landscape)) continue
  for (const seed of seeds) {
    const run = lap(landscape, seed)
    console.log(
      `${landscape.padEnd(11)} seed ${seed} average ${run.average.toFixed(1)} km/h top ${run.top.toFixed(0)} hits ${run.hits} rescues ${run.rescues} excursions ${run.excursions} off ${run.off.toFixed(1)} s roll ${run.leaned.toFixed(1)} slide ${run.slid.toFixed(1)} step ${run.cost.toFixed(1)} us`,
    )
  }
}
