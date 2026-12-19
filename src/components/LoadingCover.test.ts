import { expect, test } from 'bun:test'
import { contourRing, coverLayout } from './LoadingCover'

test('contour rings are closed sharp vector paths that grow outward without overlapping', () => {
  const widths = Array.from({ length: coverLayout.rings }, (_, index) => {
    const path = contourRing(index)
    expect(path.startsWith('M ')).toBe(true)
    expect(path.endsWith(' Z')).toBe(true)
    const xs = path
      .replace(/[MLZ]/g, ' ')
      .trim()
      .split(/\s+/)
      .map(Number)
      .filter((_, at) => at % 2 === 0)
    expect(xs.every(Number.isFinite)).toBe(true)
    return Math.max(...xs) - Math.min(...xs)
  })
  for (let index = 1; index < widths.length; index++)
    expect(widths[index] ?? 0).toBeGreaterThan(widths[index - 1] ?? 0)
})
