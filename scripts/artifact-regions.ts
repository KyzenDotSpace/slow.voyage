export interface Region {
  left: number
  top: number
  width: number
  height: number
  pixels: number
  strength: number
}

export const regionRule = { cell: 8, channel: 26, share: 0.3, cells: 2 }

export function changedRegions(
  before: Uint8Array,
  after: Uint8Array,
  width: number,
  height: number,
  rule = regionRule,
): Region[] {
  const difference = new Uint8Array(width * height)
  for (let at = 0; at < difference.length; at++)
    for (let channel = 0; channel < 3; channel++)
      difference[at] = Math.max(
        difference[at] as number,
        Math.abs((before[at * 3 + channel] as number) - (after[at * 3 + channel] as number)),
      )
  return grouped(difference, width, height, rule)
}

export interface Look {
  image: Uint8Array
  metres: Uint16Array
  passed: number
}

export function stillAhead(before: Look, after: Look) {
  const image = after.image.slice()
  for (let at = 0; at < after.metres.length; at++)
    if (Math.min(before.metres[at] as number, after.metres[at] as number) <= after.passed)
      for (let channel = at * 3; channel < at * 3 + 3; channel++)
        image[channel] = before.image[channel] as number
  return image
}

export const strayRule = { below: 0x211f, above: 0x63d0 }

export function strayPixels(halves: Uint16Array, width: number): Region[] {
  const strays: Region[] = []
  for (let at = 0; at * 4 < halves.length; at++) {
    let strength = 0
    for (let channel = 0; channel < 3; channel++) {
      const bits = halves[at * 4 + channel] as number
      const size = bits & 0x7fff
      if (size > (bits & 0x8000 ? strayRule.below : strayRule.above))
        strength = Math.max(strength, size)
    }
    if (!strength) continue
    const row = Math.floor(at / width)
    const top = halves.length / 4 / width - 1 - row
    strays.push({ left: at % width, top, width: 1, height: 1, pixels: 1, strength })
  }
  return strays
}

export const crawlRule = { cell: 8, channel: 40, share: 0.2, cells: 2 }

export function crawlingRegions(
  still: Uint8Array,
  half: Uint8Array,
  width: number,
  height: number,
  rule = crawlRule,
): Region[] {
  const difference = new Uint8Array(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width - 1; x++) {
      const at = y * width + x
      for (let channel = 0; channel < 3; channel++) {
        const here = still[at * 3 + channel] as number
        const next = still[(at + 1) * 3 + channel] as number
        const seen = half[at * 3 + channel] as number
        const outside = Math.max(Math.min(here, next) - seen, seen - Math.max(here, next), 0)
        difference[at] = Math.max(difference[at] as number, outside)
      }
    }
  return grouped(difference, width, height, rule)
}

function grouped(
  difference: Uint8Array,
  width: number,
  height: number,
  rule: typeof regionRule,
): Region[] {
  const { cell } = rule
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const counts = new Uint16Array(columns * rows)
  const sums = new Float64Array(columns * rows)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const most = difference[y * width + x] as number
      if (most <= rule.channel) continue
      const index = Math.floor(y / cell) * columns + Math.floor(x / cell)
      counts[index] = (counts[index] as number) + 1
      sums[index] = (sums[index] as number) + most
    }
  const hot = (index: number) => (counts[index] as number) >= cell * cell * rule.share
  const seen = new Uint8Array(columns * rows)
  const regions: Region[] = []
  for (let first = 0; first < counts.length; first++) {
    if (seen[first] || !hot(first)) continue
    seen[first] = 1
    const stack = [first]
    const found: number[] = []
    for (let index = stack.pop(); index !== undefined; index = stack.pop()) {
      found.push(index)
      const column = index % columns
      const row = Math.floor(index / columns)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = column + dx
          const y = row + dy
          const next = y * columns + x
          if (x < 0 || y < 0 || x >= columns || y >= rows || seen[next] || !hot(next)) continue
          seen[next] = 1
          stack.push(next)
        }
    }
    if (found.length < rule.cells) continue
    const xs = found.map((index) => index % columns)
    const ys = found.map((index) => Math.floor(index / columns))
    const pixels = found.reduce((sum, index) => sum + (counts[index] as number), 0)
    const left = Math.min(...xs) * cell
    const top = Math.min(...ys) * cell
    regions.push({
      left,
      top,
      width: Math.min(width, (Math.max(...xs) + 1) * cell) - left,
      height: Math.min(height, (Math.max(...ys) + 1) * cell) - top,
      pixels,
      strength: found.reduce((sum, index) => sum + (sums[index] as number), 0) / pixels,
    })
  }
  return regions.sort((a, b) => b.pixels - a.pixels)
}

export function nearness(metres: ArrayLike<number>, region: Region, width: number, share = 0.25) {
  const { left, top } = region
  const found: number[] = []
  for (let y = top; y < top + region.height; y++)
    for (let x = left; x < left + region.width; x++) found.push(metres[y * width + x] as number)
  found.sort((a, b) => a - b)
  return found[Math.floor(found.length * share)] as number
}
