import { expect, test } from 'bun:test'
import { hazardBlink, hazardLevel } from './hazards'

test('hazards blink on and off while switched on', () => {
  expect(hazardLevel(true, 0.1)).toBe(1)
  expect(hazardLevel(true, hazardBlink.on + 0.05)).toBe(0)
  expect(hazardLevel(true, hazardBlink.period + 0.1)).toBe(1)
})

test('hazards stay dark while switched off', () => {
  for (let seconds = 0; seconds < 2; seconds += 0.1) expect(hazardLevel(false, seconds)).toBe(0)
})
