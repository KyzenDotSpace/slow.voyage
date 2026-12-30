import type { Race, RaceLength, Runner, Score } from '../src/rooms/race'
import { racePoints } from '../src/rooms/race'
import { clockSpan } from '../src/rooms/room-clock'

export const raceRules = {
  lead: 4000,
  close: 60000,
  back: 10000,
  wait: 120000,
  perKilometre: 180000,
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
  length: RaceLength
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

export function newRace(
  drivers: readonly { id: string; seat: number; name: string; twin: number }[],
  length: RaceLength,
  front: number,
): RaceRecord {
  return {
    phase: 'grid',
    length,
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
      place: null,
      points: 0,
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
  return { ...race, phase: 'run', start, runners }
}

export function finish(race: RaceRecord, id: string, time: number, now: number): RaceRecord {
  const { phase, start, runners } = race
  const runner = runners.find((other) => other.id === id)
  if (phase !== 'run' || start === null || !runner || runner.time !== null) return race
  if (!(time > 0) || time * 1000 > now - start + raceRules.slack) return race
  return {
    ...changeRunner(race, id, { time: Math.round(time * 100) / 100 }),
    until: race.until ?? now + raceRules.close,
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

const lastCall = ({ start, until, length }: RaceRecord) =>
  until ?? (start ?? 0) + raceRules.wait + length * raceRules.perKilometre

export function settleRace(
  race: RaceRecord,
  now: number,
  along: (id: string) => number | null,
): RaceRecord | null {
  const { phase, runners } = race
  if (phase !== 'run') return race
  const home = ({ time, gone }: Racer) =>
    time !== null || (gone !== null && now - gone > raceRules.back)
  const over = now >= lastCall(race)
  if (!over && !runners.every(home)) return race
  if (!over && runners.every(({ time }) => time === null)) return null
  const placed = runners.map((runner) => ({ ...runner, s: along(runner.id) ?? runner.s }))
  return { ...race, phase: 'done', until: null, runners: awarded(placed) }
}

export function addScores(scores: Scores, race: RaceRecord): Scores {
  const next = { ...scores }
  for (const { id, points, place } of race.runners) {
    const before = next[id] ?? { points: 0, wins: 0 }
    next[id] = { points: before.points + points, wins: before.wins + (place === 1 ? 1 : 0) }
  }
  return next
}

export function raceView({ phase, length, front, start, runners }: RaceRecord): Race {
  return {
    phase,
    length,
    front,
    start: start === null ? null : (start % clockSpan) / 1000,
    runners: runners.map(({ seat, name, twin, s, time, place, points }) => ({
      seat,
      name,
      twin,
      s,
      time,
      place,
      points,
    })),
  }
}

export function scoreView(scores: Scores, seats: readonly { id: string; seat: number }[]): Score[] {
  return seats.flatMap(({ id, seat }) => {
    const score = scores[id]
    return score ? [{ seat, ...score }] : []
  })
}
