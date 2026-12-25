import { expect, test } from 'bun:test'
import { soaked, soakLook } from './terrain'

test('wet leaves, grass and ground darken with the water and dry back to their own colour', () => {
  for (const kind of ['leaf', 'grass', 'ground'] as const) {
    expect(soaked(0, kind)).toBe(1)
    expect(soaked(1, kind)).toBeCloseTo(1 - soakLook.shade[kind], 6)
    expect(soaked(0.5, kind)).toBeGreaterThan(soaked(1, kind))
    expect(soaked(1, kind)).toBeGreaterThan(0.6)
  }
})
