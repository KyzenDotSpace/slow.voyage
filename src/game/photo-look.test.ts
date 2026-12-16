import { expect, test } from 'bun:test'
import { adaptExposure, exposureMeter, exposureTarget } from './exposure'
import { gradeColor, gradeLutPixels } from './grade'
import { beamGloom, headBeam, lampDemand, lowBeam } from './lamps'

const saturation = ([red, green, blue]: number[]) => {
  const most = Math.max(red ?? 0, green ?? 0, blue ?? 0)
  return most > 0 ? (most - Math.min(red ?? 0, green ?? 0, blue ?? 0)) / most : 0
}

test('the grade calms lime greens toward olive and leaves neutral grey almost untouched', () => {
  const lime = gradeColor([0.35, 0.7, 0.2])
  expect(saturation(lime)).toBeLessThan(saturation([0.35, 0.7, 0.2]))
  expect(lime[0] / lime[1]).toBeGreaterThan(0.35 / 0.7)
  const grey = gradeColor([0.5, 0.5, 0.5])
  for (const channel of grey) expect(Math.abs(channel - 0.5)).toBeLessThan(0.04)
})

test('the grade warms highlights, cools shadows and lifts black', () => {
  const bright = gradeColor([0.9, 0.9, 0.9])
  expect(bright[0]).toBeGreaterThan(bright[2])
  const dark = gradeColor([0.08, 0.08, 0.08])
  expect(dark[2]).toBeGreaterThan(dark[0])
  expect(Math.min(...gradeColor([0, 0, 0]))).toBeGreaterThan(0)
})

test('the grade table is a full opaque cube', () => {
  const pixels = gradeLutPixels(4)
  expect(pixels.length).toBe(4 * 4 * 4 * 4)
  for (let index = 3; index < pixels.length; index += 4) expect(pixels[index]).toBe(255)
})

test('auto exposure stays within its range and adapts faster to darkness than to light', () => {
  expect(exposureTarget(-20, 20)).toBe(exposureMeter.range)
  expect(exposureTarget(20, -20)).toBe(-exposureMeter.range)
  const toDark = adaptExposure(0, -1, 0.25)
  const toLight = adaptExposure(0, 1, 0.25)
  expect(Math.abs(toDark)).toBeGreaterThan(Math.abs(toLight))
  expect(adaptExposure(0.3, 0.3, 1)).toBeCloseTo(0.3)
})

test('the low beam is dark above its cutoff and brightest just below it', () => {
  expect(lowBeam(0, 0.05, 1)).toBeLessThan(0.05)
  expect(lowBeam(0, headBeam.peak, 1)).toBeGreaterThan(0.6)
  expect(lowBeam(0.2, headBeam.cutoff + headBeam.kickTop * 0.6, 1)).toBeGreaterThan(
    lowBeam(-0.2, headBeam.cutoff + headBeam.kickTop * 0.6, 1),
  )
})

test('lamps burn in rain and at night, but the beam cone only shows in the dark', () => {
  expect(lampDemand({ night: 0, wet: true, snow: false }, 'rain')).toBe(1)
  expect(lampDemand({ night: 0, wet: false, snow: false }, 'clear')).toBe(0)
  expect(beamGloom(3, 2.2, false)).toBeLessThan(0.1)
  expect(beamGloom(0.9, 0.4, true)).toBe(1)
})
