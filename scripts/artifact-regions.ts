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
  const { cell } = rule
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const counts = new Uint16Array(columns * rows)
  const sums = new Float64Array(columns * rows)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3
      let most = 0
      for (let channel = 0; channel < 3; channel++)
        most = Math.max(
          most,
          Math.abs((before[at + channel] as number) - (after[at + channel] as number)),
        )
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
