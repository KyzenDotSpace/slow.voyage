import { air, follow, launch, lying, moves, setting, step, turnOf, World } from './measure'

const [landscape, seedText, vehicle, out] = process.argv.slice(2) as [string, string, string, string]
const seed = Number(seedText)
const settings = setting(landscape, seed, vehicle)
const world = new World(settings)
const rows = []

for (let n = 0; n < 36; n++) {
  const { car, input } = launch(world, n)
  let tip = -1,
    still = -1,
    mark = 0
  let top = 0,
    topAt = 0,
    at20 = 0,
    high = 0
  let turned = 0,
    turnedBefore = 0,
    up = false
  const hops: [number, number, string, number][] = []
  const drive = (t: number) => {
    const roll = car.roll
    car.update(step, input(t), settings)
    return turnOf(roll, car.roll)
  }

  let i = 0
  for (; i * step < (tip < 0 ? 20 : tip + 20); i++) {
    const t = i * step
    const turn = drive(t)
    const now = lying(car)
    if (now && tip < 0) tip = t
    const height = air(car, world)
    if (height > top) {
      top = height
      topAt = t
    }
    if (t < 20) at20 = height
    if (tip < 0) {
      mark = (mark * 31 + car.x * 1e3 + car.s * 7e2 + car.y * 3e3 + car.roll * 1e4) % 1e9
      continue
    }
    if (t > tip + 3) {
      const ground = world.surface(car.x, car.s, car.y)
      high = Math.max(high, height)
      if (height > 0.3 && !up) {
        up = true
        hops.push([
          +t.toFixed(1),
          +Math.hypot(ground.slopeX, ground.slopeS).toFixed(2),
          now ? 'lies' : 'wheels',
          +Math.hypot(car.speed, car.lateralSpeed).toFixed(1),
        ])
      }
      if (height < 0.05) up = false
    }
    turned += turn
    if (t > tip + 15 && !turnedBefore) turnedBefore = turned
    still = moves(car) < 0.4 ? (still < 0 ? t : still) : -1
  }

  const ground = world.surface(car.x, car.s, car.y)
  const row = {
    id: `${landscape} ${seed} ${vehicle} ${n}`,
    tip,
    top,
    topAt,
    at20,
    endAir: air(car, world),
    high,
    hops,
    mark,
    still,
    end: lying(car),
    turns: tip < 0 ? 0 : (turned - turnedBefore) / (2 * Math.PI),
    spin: Math.hypot(car.rollRate, car.pitchRate),
    speed: Math.hypot(car.speed, car.lateralSpeed),
    endSlope: Math.hypot(ground.slopeX, ground.slopeS),
    where: [car.s, car.x],
    settled: still,
  }

  const turning = Math.abs(row.turns) > 0.1 || row.spin > 0.5
  if (tip >= 0 && still < 0 && (row.end || turning)) row.settled = follow(car, drive, i, tip + 120)
  rows.push(row)
}

await Bun.write(out, JSON.stringify(rows))
console.log('step', step, 'starts', rows.length)
