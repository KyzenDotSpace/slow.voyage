import type { Choices } from './protocol'

export const raceGoals = [2, 5, 10, 'knockout', 'farthest'] as const
export type RaceGoal = (typeof raceGoals)[number]
export const cupSizes = [1, 3, 5] as const
export type CupSize = (typeof cupSizes)[number]
export const raceTimes = {
  round: 30,
  short: 20,
  crowd: 7,
  farthest: 180,
  wait: 120,
  perKilometre: 180,
} as const

export interface RacePlan {
  goal: RaceGoal
  races: CupSize
  sameCar: boolean
}

export const racePoints = [10, 6, 4, 3, 2, 1, 1, 1, 1, 1] as const
export const placing = { swap: 2, rows: 4 } as const

export interface Runner {
  seat: number
  name: string
  twin: number
  s: number
  time: number | null
  out: number | null
  place: number | null
  points: number
  cup: number
}

export interface Race {
  phase: 'grid' | 'run' | 'done'
  goal: RaceGoal
  race: number
  races: CupSize
  car: Choices | null
  round: number
  front: number
  start: number | null
  runners: Runner[]
}

export interface Score {
  seat: number
  points: number
  wins: number
}

export const inTheRunning = ({ time, out }: Pick<Runner, 'time' | 'out'>) =>
  time === null && out === null

export function cupWinners({ race, races, runners }: Race) {
  if (races === 1 || race < races) return []
  const most = Math.max(...runners.map(({ cup }) => cup))
  return runners.filter(({ cup }) => cup === most)
}

export function cupTable({ races, runners }: Pick<Race, 'races' | 'runners'>) {
  if (races === 1) return runners
  return [...runners]
    .sort((one, other) => other.cup - one.cup)
    .map((runner) => ({
      ...runner,
      place: runners.filter(({ cup }) => cup > runner.cup).length + 1,
    }))
}

export function timeLeft({ goal, round }: Pick<Race, 'goal' | 'round'>, gone: number) {
  if (gone < 0 || typeof goal === 'number') return null
  if (goal === 'farthest') return Math.max(0, raceTimes.farthest - gone)
  return round - (gone % round)
}

export const underway = (race: Pick<Race, 'phase'> | null) => race !== null && race.phase !== 'done'

export function leaderOf(scores: readonly Score[]) {
  const ranked = [...scores].sort(
    (one, other) => other.points - one.points || other.wins - one.wins,
  )
  const [first, second] = ranked
  if (!first?.points) return null
  if (second && second.points === first.points && second.wins === first.wins) return null
  return first.seat
}

export interface Contender {
  seat: number
  ahead: number
  time: number | null
  out: number | null
}

export function ranked<C extends Contender>(cars: readonly C[], before: readonly number[]): C[] {
  const home = cars
    .filter((car) => car.time !== null)
    .sort((one, other) => (one.time ?? 0) - (other.time ?? 0))
  const known = (car: C) => {
    const at = before.indexOf(car.seat)
    return at < 0 ? before.length : at
  }
  const out = cars
    .filter(inTheRunning)
    .sort((one, other) => known(one) - known(other) || other.ahead - one.ahead)
  const line: C[] = []
  for (const car of out) {
    const at = line.findIndex((other) => car.ahead - other.ahead > placing.swap)
    line.splice(at < 0 ? line.length : at, 0, car)
  }
  const lost = cars
    .filter((car) => car.out !== null)
    .sort((one, other) => (other.out ?? 0) - (one.out ?? 0))
  return [...home, ...line, ...lost]
}

export function shownRows(count: number, mine: number, rows: number = placing.rows) {
  if (count <= rows) return Array.from({ length: count }, (_, index) => index)
  const around = rows - 1
  const first = Math.max(1, Math.min(count - around, mine - Math.floor(around / 2)))
  return [0, ...Array.from({ length: around }, (_, index) => first + index)]
}

export function leftWords(seconds: number) {
  const whole = Math.ceil(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export function clockWords(seconds: number) {
  const hundredths = Math.round(seconds * 100)
  const minutes = Math.floor(hundredths / 6000)
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')
  return `${minutes}:${rest}`
}
