import { describe, expect, test } from 'bun:test'
import { lampGlow, lampKind, lampRamp, rampLamp, tailGlow } from './lamp-glow'

function settle(kind: 'led' | 'bulb', on: boolean, seconds: number, from: number) {
  let level = from
  for (let t = 0; t < seconds; t += 1 / 120) level = rampLamp(level, on, kind, 1 / 120)
  return level
}

describe('brake lamps', () => {
  test('LEDs light within about 60 ms and fade within about 120 ms', () => {
    expect(lampRamp.led.rise).toBeCloseTo(0.06, 3)
    expect(lampRamp.led.fall).toBeCloseTo(0.12, 3)
    expect(settle('led', true, 0.03, 0)).toBeGreaterThan(0.4)
    expect(settle('led', true, 0.03, 0)).toBeLessThan(0.6)
    expect(settle('led', true, 0.07, 0)).toBe(1)
    expect(settle('led', false, 0.13, 1)).toBe(0)
  })

  test('bulbs warm and cool more slowly than LEDs', () => {
    expect(settle('bulb', true, 0.06, 0)).toBeLessThan(settle('led', true, 0.06, 0))
    expect(settle('bulb', false, 0.12, 1)).toBeGreaterThan(0)
    expect(settle('bulb', true, 0.16, 0)).toBe(1)
    expect(settle('bulb', false, 0.26, 1)).toBe(0)
  })

  test('a tap shorter than the rise never reaches full brightness', () => {
    expect(settle('bulb', true, 0.05, 0)).toBeLessThan(0.5)
  })

  test('the unlit tail still reads as a red lens and the brake light reaches bloom range', () => {
    expect(tailGlow(0, false, 'led')).toBeCloseTo(lampGlow.tail, 5)
    expect(lampGlow.tail).toBeGreaterThanOrEqual(0.4)
    expect(tailGlow(0, true, 'led')).toBeGreaterThan(tailGlow(0, false, 'led'))
    expect(tailGlow(1, false, 'led')).toBeGreaterThanOrEqual(8)
    expect(tailGlow(1, false, 'led')).toBeLessThanOrEqual(20)
    expect(tailGlow(0.5, false, 'bulb')).toBeLessThanOrEqual(tailGlow(0.5, false, 'led'))
  })

  test('older brake hardware gets filament lamps', () => {
    expect(lampKind('drum')).toBe('bulb')
    expect(lampKind('ceramic')).toBe('led')
  })
})
