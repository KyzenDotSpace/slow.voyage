import type { Choices } from '../src/rooms/protocol'
import type { Race, RacePlan, Runner, Score } from '../src/rooms/race'
import { inTheRunning, racePoints, raceTimes } from '../src/rooms/race'
import { clockSpan } from '../src/rooms/room-clock'

export const raceRules = {
  lead: 4000,
  close: 60000,
  back: 10000,
  wait: raceTimes.wait * 1000,
  perKilometre: raceTimes.perKilometre * 1000,
  slack: 2000,
  least: 2,
} as const

export interface Racer extends Runner {
  id: string
  ready: boolean
  gone: number | null
}

export interface RaceRecord {
  phase: Race['phase']
  plan: RacePlan
  race: number
  car: Choices | null
  round: number
  cup: Record<string, number>
  rounds: number
  front: number
  start: number | null
  until: number | null
  runners: Racer[]
}

export type Scores = Record<string, { points: number; wins: number }>

export function gridOrder<R extends { id: string; seat: number }>(
  drivers: readonly R[],
  last: readonly string[],
): R[] {
  const row = ({ id, seat }: R) => {
    const place = last.indexOf(id)
    return place < 0 ? last.length + seat : last.length - 1 - place
  }
  return [...drivers].sort((one, other) => row(one) - row(other))
}

const roundFor = (drivers: number) =>
  drivers < raceTimes.crowd ? raceTimes.round : raceTimes.short

export function newRace(
  drivers: readonly { id: string; seat: number; name: string; twin: number }[],
  plan: RacePlan,
  front: number,
  car: Choices | null = null,
  earlier: RaceRecord | null = null,
): RaceRecord {
  const cup = earlier?.cup ?? {}
  return {
    phase: 'grid',
    plan,
    race: earlier ? earlier.race + 1 : 1,
    car,
    round: roundFor(drivers.length),
    cup,
    rounds: 0,
    front,
    start: null,
    until: null,
    runners: drivers.map(({ id, seat, name, twin }) => ({
      id,
      seat,
      name,
      twin,
      s: front,
      time: null,
      out: null,
      place: null,
      points: 0,
      cup: cup[id] ?? 0,
      ready: false,
      gone: null,
    })),
  }
}

function changeRunner(race: RaceRecord, id: string, change: Partial<Racer>): RaceRecord {
  if (race.phase === 'done' || !race.runners.some((runner) => runner.id === id)) return race
  return {
    ...race,
    runners: race.runners.map((runner) => (runner.id === id ? { ...runner, ...change } : runner)),
  }
}

export const readyFor = (race: RaceRecord, id: string) =>
  race.phase === 'grid' ? changeRunner(race, id, { ready: true }) : race

export const leaveRace = (race: RaceRecord, id: string, s: number | null, now: number) =>
  changeRunner(race, id, { gone: now, seat: 0, ...(s !== null && { s }) })

export const returnTo = (
  race: RaceRecord,
  id: string,
  { seat, name, twin }: Pick<Racer, 'seat' | 'name' | 'twin'>,
) => changeRunner(race, id, { gone: null, seat, name, twin })

export function withdraw(race: RaceRecord, id: string): RaceRecord {
  if (race.phase === 'done' || !race.runners.some((runner) => runner.id === id)) return race
  return { ...race, runners: race.runners.filter((runner) => runner.id !== id) }
}

export function giveStart(race: RaceRecord, start: number): RaceRecord | null {
  if (race.phase !== 'grid') return race
  const runners = race.runners.filter(({ ready, gone }) => ready || gone !== null)
  if (runners.filter(({ ready }) => ready).length < raceRules.least) return null
  return { ...race, phase: 'run', start, runners, round: roundFor(runners.length) }
}

export function finish(race: RaceRecord, id: string, time: number, now: number): RaceRecord {
  const { phase, start, runners, plan } = race
  if (typeof plan.goal !== 'number') return race
  const runner = runners.find((other) => other.id === id)
  if (phase !== 'run' || start === null || !runner || runner.time !== null) return race
  if (!(time > 0) || time * 1000 > now - start + raceRules.slack) return race
  return {
    ...changeRunner(race, id, { time: Math.round(time * 100) / 100 }),
    until: race.until ?? now + raceRules.close,
  }
}

const present = ({ gone }: Racer) => gone === null
const farther = (one: Racer, other: Racer) =>
  Number(present(other)) - Number(present(one)) || other.s - one.s

const placed = (runners: readonly Racer[]) =>
  runners.map((runner, index) => ({
    ...runner,
    place: index + 1,
    points: racePoints[index] ?? 0,
  }))

function knockOut(
  race: RaceRecord,
  now: number,
  lost: (runner: Racer) => boolean,
  runners: readonly Racer[],
): RaceRecord {
  const rounds = Math.floor((now - (race.start ?? now)) / 1000 / race.round)
  const due = rounds - race.rounds
  const left = runners.filter(inTheRunning)
  const away = left.filter(lost)
  if (!away.length && due <= 0) return race
  const last = left
    .filter((runner) => !lost(runner))
    .sort(farther)
    .slice(1)
    .reverse()
    .slice(0, Math.max(0, due))
  const before = runners.length - left.length
  const leaving = [...away, ...last].map(({ id }) => id)
  return {
    ...race,
    rounds: Math.max(rounds, race.rounds),
    runners: runners.map((runner) => {
      const at = leaving.indexOf(runner.id)
      return at < 0 ? runner : { ...runner, out: before + at + 1 }
    }),
  }
}

function awarded(runners: readonly Racer[]) {
  const home = runners
    .filter(({ time }) => time !== null)
    .sort((one, other) => (one.time ?? 0) - (other.time ?? 0))
  const out = runners
    .filter(({ time, gone }) => time === null && gone === null)
    .sort((one, other) => other.s - one.s)
  return [
    ...home.map((runner) => {
      const place = home.findIndex(({ time }) => time === runner.time) + 1
      return { ...runner, place, points: racePoints[place - 1] ?? 0 }
    }),
    ...out,
  ]
}

function conclude(race: RaceRecord, ranks: readonly Racer[]): RaceRecord | null {
  if (!ranks.length) return null
  const runners = ranks.map((runner) => ({ ...runner, cup: runner.cup + runner.points }))
  const cup = { ...race.cup, ...Object.fromEntries(runners.map(({ id, cup }) => [id, cup])) }
  return { ...race, phase: 'done', until: null, runners, cup }
}

export function settleRace(
  race: RaceRecord,
  now: number,
  along: (id: string) => number | null,
): RaceRecord | null {
  const { phase, until, start } = race
  const { goal } = race.plan
  if (phase !== 'run') return race
  const lost = ({ gone }: Racer) => gone !== null && now - gone > raceRules.back
  const runners = race.runners.map((runner) => ({ ...runner, s: along(runner.id) ?? runner.s }))
  if (goal === 'knockout') {
    const next = knockOut(race, now, lost, runners)
    if (next.runners.filter(inTheRunning).length > 1) return next
    const order = (runner: Racer) => runner.out ?? Number.POSITIVE_INFINITY
    return conclude(
      next,
      placed(next.runners.filter(present).sort((one, other) => order(other) - order(one))),
    )
  }
  const timed = goal === 'farthest'
  const begun = start ?? 0
  const end = timed
    ? begun + raceTimes.farthest * 1000
    : (until ?? begun + raceRules.wait + goal * raceRules.perKilometre)
  const over = now >= end
  if (!over && !runners.every((runner) => !inTheRunning(runner) || lost(runner))) return race
  if (timed) return conclude(race, placed(runners.filter(present).sort(farther)))
  if (!over && runners.every(({ time }) => time === null)) return null
  return conclude(race, awarded(runners))
}

export function addScores(scores: Scores, race: RaceRecord): Scores {
  const next = { ...scores }
  for (const { id, points, place } of race.runners) {
    const before = next[id] ?? { points: 0, wins: 0 }
    next[id] = { points: before.points + points, wins: before.wins + (place === 1 ? 1 : 0) }
  }
  return next
}

export function raceView(record: RaceRecord): Race {
  const { phase, plan, race, car, round, front, start, runners } = record
  return {
    phase,
    goal: plan.goal,
    race,
    races: plan.races,
    car,
    round,
    front,
    start: start === null ? null : (start % clockSpan) / 1000,
    runners: runners.map(({ seat, name, twin, s, time, out, place, points, cup }) => ({
      seat,
      name,
      twin,
      s,
      time,
      out,
      place,
      points,
      cup,
    })),
  }
}

export function scoreView(scores: Scores, seats: readonly { id: string; seat: number }[]): Score[] {
  return seats.flatMap(({ id, seat }) => {
    const score = scores[id]
    return score ? [{ seat, ...score }] : []
  })
}
