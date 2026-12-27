import { expect, test } from 'bun:test'
import { impression, SkidMarks, trackSurface, trailLayout } from './tyre-trail'

test('rubber needs slip, but soft ground compacts under load', () => {
  const wheel = {
    contact: true,
    slip: 0,
    load: 3700,
    locked: false,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  expect(impression(wheel, 'asphalt', 22, false)).toBe(0)
  expect(impression(wheel, 'grass', 12, false)).toBe(0)
  expect(impression({ ...wheel, spinning: true }, 'grass', 12, false)).toBeGreaterThan(0)
  for (const surface of ['snow', 'dirt', 'mud', 'sand'] as const) {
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

test('hard cornering and antilock stops leave faint rubber that fades away', () => {
  const wheel = {
    contact: true,
    slip: 0,
    load: 3700,
    locked: false,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  expect(impression(wheel, 'asphalt', 22, false, 0.6)).toBe(0)
  const cornering = impression(wheel, 'asphalt', 22, false, 1.1)
  expect(cornering).toBeGreaterThan(0.08)
  expect(cornering).toBeLessThan(impression({ ...wheel, locked: true }, 'asphalt', 22, false))
  const antilock = impression(wheel, 'asphalt', 22, false, 0, true)
  expect(antilock).toBeGreaterThan(0.06)
  expect(antilock).toBeLessThan(0.14)
  const marks = new SkidMarks()
  marks.age(3)
  marks.trace(0, true, 0, 0, 0)
  marks.trace(0, true, 0, 0, -1)
  const born = marks.mesh.geometry.getAttribute('born')
  expect(born.getX(0)).toBe(3)
  expect(born.getX(3)).toBe(3)
  expect(born.getX(4)).toBeLessThan(-trailLayout.fadeTo + 1)
  marks.age(trailLayout.fadeTo)
  expect(marks.clock.value - born.getX(0)).toBeGreaterThanOrEqual(trailLayout.fadeTo)
  marks.dispose()
})

test('a sheltered floor takes no mark, even under a locked wheel', () => {
  const wheel = {
    contact: true,
    slip: 1,
    load: 3700,
    locked: true,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  for (const surface of ['asphalt', 'snow', 'dirt', 'mud', 'sand'] as const) {
    expect(impression(wheel, surface, 22, false)).toBeGreaterThan(0)
    expect(impression({ ...wheel, shelter: 1 }, surface, 22, false)).toBe(0)
  }
})

test('snow on the road leaves the pressing to the road surface, snow off it takes the print', () => {
  const ground = { onRoad: true, snow: true, sand: false, damp: false, verge: false }
  expect(trackSurface(ground)).toBe('asphalt')
  expect(trackSurface({ ...ground, onRoad: false })).toBe('snow')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, damp: true })).toBe('mud')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, verge: true })).toBe('dirt')
  expect(trackSurface({ ...ground, onRoad: false, snow: false })).toBe('grass')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, bare: true })).toBe('dirt')
})

test('ruts in dirt take the soil of the landscape and darken with the light', () => {
  const marks = new SkidMarks()
  marks.setGround('#6b4535', 0.3)
  for (const z of [0, -1]) marks.trace(0, true, 0, 0, z, 0.2, 'dirt', 0.2)
  const tint = marks.mesh.geometry.getAttribute('color')
  expect(tint.getX(0)).toBeCloseTo(marks.soil.r, 2)
  expect(tint.getX(0)).toBeGreaterThan(tint.getZ(0))
  expect(marks.mesh.material.color.r).toBeCloseTo(0.3)
  marks.setGround('#6b4535', 4)
  expect(marks.mesh.material.color.r).toBe(1)
  marks.dispose()
})
