import { expect, test } from 'bun:test'
import {
  gatherFragment,
  glowSpread,
  glowTaps,
  levelLayout,
  levelQuads,
  levelsFragment,
} from './glow'

type Shares = Map<number, number>

function read(shares: Shares, at: number, share: number) {
  const low = Math.floor(at - 0.5)
  const part = at - 0.5 - low
  shares.set(low, (shares.get(low) ?? 0) + share * (1 - part))
  shares.set(low + 1, (shares.get(low + 1) ?? 0) + share * part)
}

function chain(steps: number, pixel: number, step: (pixel: number) => Shares) {
  let shares = step(pixel)
  for (let index = 1; index < steps; index++) {
    const next: Shares = new Map()
    for (const [at, share] of shares)
      for (const [place, part] of step(at)) next.set(place, (next.get(place) ?? 0) + share * part)
    shares = next
  }
  return shares
}

function grown(pixel: number) {
  const shares: Shares = new Map()
  for (const side of [-1, 1]) read(shares, (pixel + 0.5) / 2 + side * glowTaps.grow, 0.5)
  return shares
}

function furthest(one: Shares, other: Shares) {
  return Math.max(
    ...[...one.keys(), ...other.keys()].map((at) =>
      Math.abs((one.get(at) ?? 0) - (other.get(at) ?? 0)),
    ),
  )
}

type Read = [at: number, share: number]

function rowReads(level: number, across: number, size: readonly number[]) {
  const [quarter = 1, second = 1, third = 1] = size
  const { shrink } = glowTaps
  const halves = (spot: number) => {
    const first = Math.floor(spot - shrink - 0.5) + 0.5
    const share = [0, 1, 2, 3].map((index) => {
      const away = first + index - spot
      return (
        0.5 * (Math.max(1 - Math.abs(away + shrink), 0) + Math.max(1 - Math.abs(away - shrink), 0))
      )
    })
    return { first, share }
  }
  const inside = (at: number, length: number) => Math.min(length - 0.5, Math.max(0.5, at))
  const row: Read[] = []
  const put = (middle: number, share: number) =>
    row.push([middle - shrink, share / 2], [middle + shrink, share / 2])
  if (level === 0) put(across * quarter, 1)
  else if (level === 1) {
    const { first, share } = halves(across * second)
    for (const [index, part] of share.entries())
      if (part > 0) put((inside(first + index, second) * quarter) / second, part)
  } else {
    const held = new Array<number>(glowTaps.reads / 2).fill(0)
    const { first, share } = halves(across * third)
    let start = 0
    for (const [index, part] of share.entries()) {
      const inner = halves((inside(first + index, third) * second) / third)
      if (index === 0) start = inner.first
      for (const [next, piece] of inner.share.entries()) {
        const place = Math.floor(inner.first - start + 0.5) + next
        expect(place).toBeLessThan(held.length)
        held[place] = (held[place] ?? 0) + piece * part
      }
    }
    for (const [index, part] of held.entries())
      if (part > 0) put((inside(start + index, second) * quarter) / second, part)
  }
  return row
}

test('the small glow levels hold what a chain of halvings held, at even and odd sizes', () => {
  const bright = (light: readonly number[], at: number) => {
    const spot = Math.min(light.length - 0.5, Math.max(0.5, at)) - 0.5
    const low = Math.floor(spot)
    const next = light[Math.min(light.length - 1, low + 1)] ?? 0
    return (light[low] ?? 0) * (1 - spot + low) + next * (spot - low)
  }
  for (const quarter of [734, 425, 480, 270, 611, 37, 5, 1]) {
    const light = Array.from({ length: quarter }, (_, index) => ((index * 7919) % 31) ** 2 / 90)
    const sizes = [quarter]
    for (let level = 0; level < glowTaps.small; level++)
      sizes.push(Math.max(1, Math.floor((sizes[level] ?? 1) / 2)))
    let before: readonly number[] = light
    for (let level = 0; level < glowTaps.small; level++) {
      const size = sizes[level + 1] ?? 1
      const chained = Array.from({ length: size }, (_, index) => {
        const middle = ((index + 0.5) / size) * before.length
        return (
          (bright(before, middle - glowTaps.shrink) + bright(before, middle + glowTaps.shrink)) / 2
        )
      })
      for (const [index, wanted] of chained.entries()) {
        const row = rowReads(level, (index + 0.5) / size, sizes)
        expect(row.length).toBeLessThanOrEqual(glowTaps.reads)
        expect(row.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1, 9)
        expect(row.reduce((sum, [at, share]) => sum + bright(light, at) * share, 0)).toBeCloseTo(
          wanted,
          6,
        )
      }
      before = chained
    }
  }
  for (const line of [
    'if (level == 0) put(row, across * size.x, 1.0);',
    'clamp(first + float(index), 0.5, size.y - 0.5) * size.x / size.y, share[index]',
    'clamp(first + float(index), 0.5, size.z - 0.5) * size.y / size.z, inner) * share[index]',
    'clamp(start + float(index), 0.5, size.y - 0.5) * size.x / size.y, held[index]',
  ])
    expect(levelsFragment).toContain(line)
})

test('four reads grow a small level as a chain of growing passes did', () => {
  for (const [index, { outer, inner }] of glowSpread.entries()) {
    const steps = index + 2
    const scale = 2 ** steps
    const curve = (shape: readonly number[], part: number) =>
      shape.reduce((sum, value, power) => sum + value * part ** power, 0)
    for (let phase = 0; phase < scale; phase++) {
      const pixel = 40 * scale + phase
      const spot = (pixel + 0.5) / scale - 0.5
      const base = Math.floor(spot)
      const part = spot - base
      const second = curve(inner, part)
      const low = curve(outer, part) + second
      const fourth = curve(outer, 1 - part)
      const high = curve(inner, 1 - part) + fourth
      expect(low + high).toBeCloseTo(1, 5)
      const taps: Shares = new Map()
      read(taps, base - 0.5 + second / low, low)
      read(taps, base + 1.5 + fourth / high, high)
      expect(furthest(taps, chain(steps, pixel, grown))).toBeLessThan(index ? 0.012 : 1e-5)
    }
  }
})

test('the glow levels never touch on their shared sheet and keep their sizes', () => {
  for (const [width, height] of [
    [734, 425],
    [480, 270],
    [91, 53],
    [7, 5],
    [1, 1],
  ] as const) {
    const sheet = levelLayout(width, height)
    let w: number = width
    let h: number = height
    for (const [index, [x, y, across, up]] of sheet.levels.entries()) {
      w = Math.max(1, Math.floor(w / 2))
      h = Math.max(1, Math.floor(h / 2))
      expect([across, up]).toEqual([w, h])
      expect(x + across).toBeLessThanOrEqual(sheet.width)
      expect(y + up).toBeLessThanOrEqual(sheet.height)
      for (const [left, bottom, wide, tall] of sheet.levels.slice(index + 1))
        expect(
          left >= x + across + glowTaps.gutter ||
            bottom >= y + up + glowTaps.gutter ||
            x >= left + wide + glowTaps.gutter ||
            y >= bottom + tall + glowTaps.gutter,
        ).toBe(true)
    }
  }
})

test('one draw fills every glow level and one pass joins them', () => {
  const corners = levelQuads().getAttribute('position')
  expect(corners.count).toBe(glowTaps.small * 6)
  const levels = Array.from({ length: corners.count }, (_, index) => corners.getZ(index))
  expect(new Set(levels)).toEqual(new Set([0, 1, 2]))
  expect(levelsFragment.split('texture2D(')).toHaveLength(2)
  expect(gatherFragment).toContain('clamp(places[level].xy + at * texel')
  expect(gatherFragment.match(/texture2D\(/g)).toHaveLength(2)
})
