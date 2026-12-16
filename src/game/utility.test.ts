import { expect, test } from 'bun:test'
import { roadCoordinates } from './road'
import {
  catenary,
  utilityLayout,
  utilityLine,
  utilityPoles,
  utilityShare,
  utilitySide,
  wireAnchor,
} from './utility'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'highlands', seed: 4 })

test('wires sag about 1.6 percent of the span at the middle and meet each pole', () => {
  const span = utilityLayout.span
  const sag = span * utilityLayout.sag
  expect(catenary(span, sag, 0)).toBeCloseTo(0, 6)
  expect(catenary(span, sag, span)).toBeCloseTo(0, 6)
  expect(-catenary(span, sag, span / 2)).toBeCloseTo(sag, 1)
  expect(catenary(span, sag, span / 4)).toBeGreaterThan(catenary(span, sag, span / 2))
})

test('a line keeps one side of the road for a long stretch', () => {
  const stretch = utilityLayout.stretch
  for (let index = 0; index < 20; index++) {
    const s = index * stretch + 5
    expect(utilitySide(world, s)).toBe(utilitySide(world, s + stretch - 10))
  }
})

test('some stretches have no line, most do, matching the landscape share', () => {
  let lined = 0
  const count = 400
  for (let index = 0; index < count; index++)
    if (utilitySide(world, index * utilityLayout.stretch)) lined++
  expect(lined / count).toBeGreaterThan(utilityShare.highlands - 0.12)
  expect(lined / count).toBeLessThan(utilityShare.highlands + 0.12)
})

test('poles stand clear of the road and are evenly spaced', () => {
  const poles = utilityPoles(world, 0, 4000)
  expect(poles.length).toBeGreaterThan(20)
  for (const pole of poles) {
    const distance = Math.abs(roadCoordinates(world, pole.x, pole.s).distance)
    expect(distance).toBeGreaterThan(utilityLayout.offset - 1)
    expect(pole.station % utilityLayout.span).toBe(0)
  }
})

test('every wire hangs from an insulator on each crossarm', () => {
  const line = utilityLine(world, 0, 4000)
  expect(line.frames.length).toBe(line.poles.length)
  expect(line.wires.length).toBeGreaterThan(line.poles.length * 0.7)
  const pole = line.poles[0]
  if (!pole) throw new Error('expected a pole')
  for (let wire = 0; wire < utilityLayout.wires.length; wire++) {
    const anchor = wireAnchor(pole, wire)
    expect(anchor.y).toBeGreaterThan(pole.y + utilityLayout.height - 0.5)
    expect(Math.hypot(anchor.x - pole.x, anchor.s - pole.s)).toBeCloseTo(
      Math.abs(utilityLayout.wires[wire] ?? 0),
      5,
    )
  }
  for (const geometry of [...line.frames, ...line.wires]) geometry.dispose()
})

test('wires never pass below the height of a lorry', () => {
  const span = utilityLayout.span
  const lowest =
    utilityLayout.height -
    utilityLayout.arm.below +
    catenary(span, span * utilityLayout.sag, span / 2)
  expect(lowest).toBeGreaterThan(5)
})
