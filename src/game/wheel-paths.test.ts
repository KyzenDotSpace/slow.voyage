import { expect, test } from 'bun:test'
import { pathSpan, WheelPaths } from './wheel-paths'

function sample(paths: WheelPaths, station: number, distance: number) {
  const { width, height, data } = paths.texture.image
  if (!data) throw new Error('Missing contact texture')
  const row = Math.floor(((((station / pathSpan) % 1) + 1) % 1) * height)
  const col = Math.floor((distance / 8 + 0.5) * width)
  return data[row * width + col] ?? 0
}

test('compression follows separate contact patches through a texture wrap and breaks at lost contact', () => {
  const paths = new WheelPaths()
  for (const s of [-2, 2]) {
    paths.advance(s, 0.04, true)
    paths.trace(0, s, 0.8, 0.24, 4, 1)
    paths.trace(1, s, -0.8, 0.24, 4, 0.5)
  }
  expect(sample(paths, 0, 0)).toBe(0)
  expect(sample(paths, 0, 0.8)).toBeGreaterThan(sample(paths, 0, -0.8))
  expect(sample(paths, 0, -0.8)).toBeGreaterThan(0)
  paths.trace(0, 3, 0.8, 0.24, 4, 0)
  paths.trace(0, 6, 0.8, 0.24, 4, 1)
  expect(sample(paths, 4, 0.8)).toBe(0)
  paths.advance(6 + pathSpan, 0.04, true)
  expect(sample(paths, 6 + pathSpan, 0.8)).toBe(0)
})

test('puddles refill before compacted snow fades and neither repeats with distance', () => {
  for (const snow of [true, false]) {
    const paths = new WheelPaths()
    paths.advance(0, 0, snow)
    paths.trace(0, 0, 0, 0.24, 4, 1)
    for (let i = 0; i < 40; i++) paths.advance(0, 0.05, snow)
    expect(sample(paths, 0, 0) > 0).toBe(snow)
    for (let i = 1; i <= pathSpan; i++) paths.advance(-i, 0.01, snow)
    expect(sample(paths, -pathSpan, 0)).toBe(0)
  }
})
