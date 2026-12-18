import { roadCoordinates } from '../src/game/road'
import { drive, loadModels, report, trafficScenario } from '../src/game/traffic-trials'

const count = Number(process.argv.find((arg) => arg.startsWith('--count='))?.slice(8) ?? 40)
const first = Number(process.argv.find((arg) => arg.startsWith('--seed='))?.slice(7) ?? 1)
const seconds = Number(process.argv.find((arg) => arg.startsWith('--seconds='))?.slice(10) ?? 70)
const watch = process.argv.includes('--watch')

await loadModels()
let failed = 0
let passes = 0
for (let index = 0; index < count; index++) {
  const seed = first + index
  const { run, name, placed } = await trafficScenario(seed)
  let last = -1
  const log = drive(run, seconds, undefined, (time) => {
    if (!watch || Math.floor(time * 4) === last) return
    last = Math.floor(time * 4)
    const side = Math.sign(run.car.lane) || 1
    const frame = roadCoordinates(run.world, run.car.x, run.car.s)
    const near = run.traffic.cars
      .filter((other) => Math.abs(other.s - run.car.s) < 120)
      .map(
        (other) =>
          `${other.direction > 0 ? 'L' : 'O'}${(other.s - run.car.s).toFixed(1)}@${(other.speed * 3.6).toFixed(0)}/${(side * other.offset).toFixed(1)}`,
      )
      .join(' ')
    console.log(
      `  ${time.toFixed(2)} ${run.pilot.overtake.phase.padEnd(6)} v ${(run.car.speed * 3.6).toFixed(0).padStart(3)} own ${(side * frame.distance).toFixed(2)} hits ${run.car.hits} | ${near}`,
    )
  })
  const outcome = report(run, log)
  const bad =
    outcome.contacts > 0 ||
    outcome.hits > 0 ||
    (outcome.nearest !== null && outcome.nearest < 1.5) ||
    outcome.wrongLane > 0 ||
    outcome.offRoad > 1 ||
    outcome.longestStall > 20 ||
    outcome.rescues > 0
  if (bad) failed++
  passes += outcome.passes
  console.log(
    `${bad ? 'FAIL' : 'ok  '} #${seed} ${name} | km ${(outcome.distance / 1000).toFixed(2)} avg ${outcome.average} passes ${outcome.passes} aborts ${outcome.aborts} contacts ${outcome.contacts} hits ${outcome.hits}${outcome.materials ? ` (${outcome.materials})` : ''} nearest ${outcome.nearest} wrong ${outcome.wrongLane} off ${outcome.offRoad} stall ${outcome.longestStall} rescues ${outcome.rescues}`,
  )
  if (bad) {
    console.log(`     ${placed.join(', ')}`)
    for (const event of log.events.slice(0, 8)) console.log(`     ${event}`)
  }
}
console.log(`${count - failed}/${count} clean, ${passes} passes`)
