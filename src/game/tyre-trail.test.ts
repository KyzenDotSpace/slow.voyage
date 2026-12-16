import { expect, test } from 'bun:test'
import { impression, SkidMarks, trailLayout } from './tyre-trail'

test('rubber needs slip, but soft ground compacts under load', () => {
  const wheel = { contact: true, slip: 0, load: 3700, locked: false, spinning: false, puddle: 0 }
  expect(impression(wheel, 'asphalt', 22, false)).toBe(0)
  for (const surface of ['snow', 'dirt', 'grass', 'mud', 'sand'] as const) {
    const mark = impression(wheel, surface, 12, false)
    expect(mark).toBeGreaterThan(0)
    expect(impression({ ...wheel, load: 1500 }, surface, 12, false)).toBeLessThan(mark)
    expect(impression({ ...wheel, contact: false }, surface, 12, false)).toBe(0)
  }
  wheel.locked = true
  expect(impression(wheel, 'asphalt', 22, true)).toBeLessThan(
    impression(wheel, 'asphalt', 22, false),
  )
  expect(impression({ ...wheel, puddle: 1 }, 'asphalt', 22, true)).toBe(0)
})

test('the print spans the fitted tire and follows the cross slope', () => {
  const marks = new SkidMarks()
  for (const z of [0, -1]) marks.trace(0, true, 0, 0, z, 0.27, 'mud', 0.25, 0.3, 0)
  const position = marks.mesh.geometry.getAttribute('position')
  expect(position.getX(1) - position.getX(0)).toBeCloseTo(0.27)
  expect(position.getY(1) - position.getY(0)).toBeCloseTo(0.081)
  marks.dispose()
})

test('skid marks join steady slides and break on gaps, lifts and jumps', () => {
  const marks = new SkidMarks()
  expect(marks.trace(0, true, 0, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 0.1, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 0.6, 0, 0)).toBe(true)
  expect(marks.trace(0, true, 1.2, 0, 0)).toBe(true)
  expect(marks.trace(0, false, 1.8, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 2.4, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 3, 0, 0)).toBe(true)
  expect(marks.trace(0, true, 30, 0, 0)).toBe(false)
  expect(marks.trace(1, true, 5, 0, 5)).toBe(false)
  expect(marks.trace(1, true, 5, 0, 5.5)).toBe(true)
  expect(marks.written).toBe(4)
  const position = marks.mesh.geometry.getAttribute('position')
  expect(Math.abs(position.getZ(0) - position.getZ(1))).toBeCloseTo(trailLayout.markWidth, 6)
  expect(position.getX(2)).toBeCloseTo(0.6, 6)
  marks.clear()
  expect(position.getX(2)).toBe(0)
  marks.dispose()
})
