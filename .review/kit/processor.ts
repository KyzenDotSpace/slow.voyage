import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { openGame, run } from './browser'
import { sides } from './sides'

const rounds = Number(process.argv[2] ?? 6)
const chosen = process.argv[3]?.split(',') ?? [...sides]
const frames = Number(process.argv[4] ?? 400)
const log = `${import.meta.dir}/out/processor.jsonl`
mkdirSync(`${import.meta.dir}/out`, { recursive: true })

interface Row {
  round: number
  side: string
  still: number
  drive: number
  slow: number
}
const rows: Row[] = existsSync(log)
  ? readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  : []

function middle(list: number[]) {
  const all = [...list].sort((a, b) => a - b)
  const half = all.length >> 1
  return all.length % 2 ? all[half]! : (all[half - 1]! + all[half]!) / 2
}

function timeFrames() {
  const shared = window as any
  const { voyage } = shared
  const car = voyage.physics
  const next = window.requestAnimationFrame.bind(window)
  shared.idle = true
  shared.times = []
  window.requestAnimationFrame = (callback) =>
    next((time) => {
      const began = shared.realNow()
      callback(time)
      if (callback === voyage.render) shared.times.push(shared.realNow() - began)
    })
  car.reset(7760, car.drivingOffset)
  car.wall = voyage.frontier.restart(car.s)
  const update = car.update.bind(car)
  car.update = (...all: unknown[]) => {
    const result = update(...all)
    const road = voyage.world.road(car.s)
    car.x = road.x + car.drivingOffset * Math.cos(road.yaw)
    car.yaw = road.yaw
    car.speed = shared.pace ?? 0
    car.lateralSpeed = 0
    car.yawRate = 0
    return result
  }
}

async function measure(side: string) {
  const { page, close } = await openGame(side, 'jungle-226@7.7', 'day')
  try {
    await page.evaluate(timeFrames)
    await run(page, Math.min(240, frames))
    const read = async (pace: number) => {
      await page.evaluate((pace) => Object.assign(window, { pace, times: [] }) && undefined, pace)
      await run(page, frames)
      return page.evaluate(() => (window as any).times as number[])
    }
    const still = await read(0)
    const drive = await read(100 / 3.6)
    const slow = [...drive].sort((a, b) => b - a)[Math.floor(drive.length * 0.05)] ?? 0
    return { still: middle(still), drive: middle(drive), slow }
  } finally {
    await close()
  }
}

for (let round = 0; round < rounds; round++) {
  const order = [...chosen.slice(round % chosen.length), ...chosen.slice(0, round % chosen.length)]
  if (round % 2) order.reverse()
  for (const side of order) {
    if (rows.some((row) => row.round === round && row.side === side)) continue
    const row = { round, side, ...(await measure(side)) }
    rows.push(row)
    appendFileSync(log, `${JSON.stringify(row)}\n`)
    console.log(JSON.stringify(row))
  }
}
const of = (side: string, key: 'still' | 'drive' | 'slow') =>
  rows.filter((row) => row.side === side).map((row) => row[key])
for (const key of ['still', 'drive', 'slow'] as const) {
  console.log(`\n${key}: milliseconds of processor time per frame, middle (lowest to highest)`)
  const base = middle(of('mouths', key))
  for (const side of chosen) {
    const list = of(side, key)
    if (!list.length) continue
    console.log(
      `  ${side}: ${middle(list).toFixed(2)} (${Math.min(...list).toFixed(2)} to ${Math.max(...list).toFixed(2)}), ${(middle(list) - base).toFixed(2)} more than mouths`,
    )
  }
}
process.exit(0)
