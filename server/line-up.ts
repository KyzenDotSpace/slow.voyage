import type { LineUp } from '../src/rooms/protocol'
import { clockSpan } from '../src/rooms/room-clock'

export const lineUpRules = {
  wait: 12000,
  lead: { road: 600, grid: 4000 },
  gap: { road: { usual: 14, long: 20 }, grid: { usual: 9, long: 14 } },
  least: 2,
} as const

export interface Placed {
  id: string
  seat: number
  s: number
  ready: boolean
  gone: boolean
}

export interface LineUpRecord {
  grid: boolean
  gap: number
  cars: Placed[]
  until: number
  start: number | null
}

export function newLineUp(
  cars: readonly { id: string; seat: number; s: number }[],
  long: boolean,
  now: number,
  grid = false,
): LineUpRecord | null {
  if (cars.length < lineUpRules.least) return null
  const inLine = grid
    ? cars
    : [...cars].sort((one, other) => one.s - other.s || one.seat - other.seat)
  return {
    grid,
    gap: lineUpRules.gap[grid ? 'grid' : 'road'][long ? 'long' : 'usual'],
    cars: inLine.map(({ id, seat, s }) => ({ id, seat, s, ready: false, gone: false })),
    until: now + lineUpRules.wait,
    start: null,
  }
}

export function settleLineUp(lineUp: LineUpRecord, now: number): LineUpRecord {
  if (lineUp.start !== null) return lineUp
  const waiting = lineUp.cars.some(({ ready, gone }) => !ready && !gone)
  if (waiting && now < lineUp.until) return lineUp
  return { ...lineUp, start: now + lineUpRules.lead[lineUp.grid ? 'grid' : 'road'] }
}

export function changeCar(
  lineUp: LineUpRecord,
  id: string,
  change: Partial<Pick<Placed, 'seat' | 'ready' | 'gone'>>,
): LineUpRecord {
  if (!lineUp.cars.some((car) => car.id === id)) return lineUp
  return {
    ...lineUp,
    cars: lineUp.cars.map((car) => (car.id === id ? { ...car, ...change } : car)),
  }
}

export function lineUpView({ grid, gap, cars, start }: LineUpRecord): LineUp {
  return {
    grid,
    gap,
    cars: cars.map(({ seat, s, ready }) => ({ seat, s, ready })),
    start: start === null ? null : (start % clockSpan) / 1000,
  }
}
