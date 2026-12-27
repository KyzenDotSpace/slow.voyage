import { expect, test } from 'bun:test'
import { wideGrow, wideShrink, wideTaps } from './wide-glow'

type Shares = Map<number, number>

function read(shares: Shares, at: number, share: number) {
  const low = Math.floor(at)
  const part = at - low
  shares.set(low, (shares.get(low) ?? 0) + share * (1 - part))
  if (part > 0) shares.set(low + 1, (shares.get(low + 1) ?? 0) + share * part)
}

function thirteen(middle: number) {
  const shares: Shares = new Map()
  for (const at of [-1, 1]) read(shares, middle + at, 0.25)
  for (const at of [-2, 0, 2]) read(shares, middle + at, 0.05556 * 3)
  return shares
}

test('nine reads weigh every texel of a row as the thirteen before them did', () => {
  for (const [middle, { far, outer, middle: centre }] of [
    [10, wideTaps.same],
    [10.5, wideTaps.halve],
  ] as const) {
    const shares: Shares = new Map()
    read(shares, middle - far, outer)
    read(shares, middle, centre)
    read(shares, middle + far, outer)
    const before = thirteen(middle)
    for (const at of new Set([...shares.keys(), ...before.keys()]))
      expect(Math.abs((shares.get(at) ?? 0) - (before.get(at) ?? 0))).toBeLessThan(2e-4)
    expect(outer * 2 + centre).toBeCloseTo(1, 4)
  }
})

test('four reads grow a wide level as wide as the nine before them did', () => {
  const nine = (0.25 + 0.25) * 1
  expect(wideTaps.grow ** 2).toBeCloseTo(nine, 9)
  expect(wideGrow.match(/texture2D\(/g)).toHaveLength(5)
  expect(wideGrow).toContain('mix(texture2D(supportBuffer, vUv).rgb, color * 0.25, radius)')
})

test('light from outside the picture still counts as none, and both glow programs are used', async () => {
  expect(wideShrink).toContain('vec2 kept = step(abs(spot - 0.5), vec2(0.5));')
  expect(wideShrink).toContain('kept.x * kept.y')
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  expect(ultra).toContain('leanBlur(blur.downsamplingMaterial, wideShrink)')
  expect(ultra).toContain('leanBlur(blur.upsamplingMaterial, wideGrow)')
})
