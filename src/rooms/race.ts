export const raceLengths = [2, 5, 10] as const
export type RaceLength = (typeof raceLengths)[number]

export const racePoints = [10, 6, 4, 3, 2, 1, 1, 1] as const
export const placing = { swap: 2, rows: 4 } as const

export interface Runner {
  seat: number
  name: string
  twin: number
  s: number
  time: number | null
  place: number | null
  points: number
}

export interface Race {
  phase: 'grid' | 'run' | 'done'
  length: RaceLength
  front: number
  start: number | null
  runners: Runner[]
}

export interface Score {
  seat: number
  points: number
  wins: number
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
    .filter((car) => car.time === null)
    .sort((one, other) => known(one) - known(other) || other.ahead - one.ahead)
  const line: C[] = []
  for (const car of out) {
    const at = line.findIndex((other) => car.ahead - other.ahead > placing.swap)
    line.splice(at < 0 ? line.length : at, 0, car)
  }
  return [...home, ...line]
}

export function shownRows(count: number, mine: number, rows: number = placing.rows) {
  if (count <= rows) return Array.from({ length: count }, (_, index) => index)
  const around = rows - 1
  const first = Math.max(1, Math.min(count - around, mine - Math.floor(around / 2)))
  return [0, ...Array.from({ length: around }, (_, index) => first + index)]
}

export function clockWords(seconds: number) {
  const hundredths = Math.round(seconds * 100)
  const minutes = Math.floor(hundredths / 6000)
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')
  return `${minutes}:${rest}`
}
