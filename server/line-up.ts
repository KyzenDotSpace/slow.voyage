import type { CarState } from '../src/rooms/car-frame'
import type { LineUp } from '../src/rooms/protocol'
import { clockSpan } from '../src/rooms/room-clock'

export const lineUpRules = {
  wait: 12000,
  lead: { road: 600, grid: 4000 },
  gap: { road: { usual: 14, long: 20 }, grid: { usual: 9, long: 14 } },
  least: 2,
  carry: 6000,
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

export interface Course {
  s: number
  pace: number
  at: number
}

export function courseOf(
  { time, s, speed, yaw }: Pick<CarState, 'time' | 's' | 'speed' | 'yaw'>,
  now: number,
): Course {
  const age = (((now - Math.round(time * 1000)) % clockSpan) + clockSpan) % clockSpan
  const late = age > clockSpan / 2 ? 0 : Math.min(age, lineUpRules.carry)
  return { s, pace: speed * Math.cos(yaw), at: now - late }
}

export function carriedOn({ s, pace, at }: Course, now: number) {
  return s + (pace * Math.min(now - at, lineUpRules.carry)) / 1000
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
