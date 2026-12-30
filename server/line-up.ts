import type { LineUp } from '../src/rooms/protocol'
import { clockSpan } from '../src/rooms/room-clock'

export const lineUpRules = {
  wait: 12000,
  lead: 600,
  gap: { usual: 14, long: 20 },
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
  gap: number
  cars: Placed[]
  until: number
  start: number | null
}

export function newLineUp(
  cars: readonly { id: string; seat: number; s: number }[],
  long: boolean,
  now: number,
): LineUpRecord | null {
  if (cars.length < lineUpRules.least) return null
  return {
    gap: long ? lineUpRules.gap.long : lineUpRules.gap.usual,
    cars: [...cars]
      .sort((one, other) => one.s - other.s || one.seat - other.seat)
      .map((car) => ({ ...car, ready: false, gone: false })),
    until: now + lineUpRules.wait,
    start: null,
  }
}

export function settleLineUp(lineUp: LineUpRecord, now: number): LineUpRecord {
  if (lineUp.start !== null) return lineUp
  const waiting = lineUp.cars.some(({ ready, gone }) => !ready && !gone)
  if (waiting && now < lineUp.until) return lineUp
  return { ...lineUp, start: now + lineUpRules.lead }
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

export function lineUpView({ gap, cars, start }: LineUpRecord): LineUp {
  return {
    gap,
    cars: cars.map(({ seat, s, ready }) => ({ seat, s, ready })),
    start: start === null ? null : (start % clockSpan) / 1000,
  }
}
