import type { Steps } from './steps'

export const canopyShade = { opacity: 0.34, spread: 0.62, lift: 0.07 }
export const contactPool = { spread: 0.32, crowded: 0.4, open: 0.5 }

export function shadeDepth(away: number) {
  return away >= 1 ? 0 : (1 - away * away) ** 2
}

export function shadeTone(strength: number) {
  const level = Math.round(255 * Math.min(1, Math.max(0, strength)))
  return `rgb(${level}, ${level}, ${level})`
}

export const shadeStops = [0, 0.2, 0.4, 0.6, 0.8, 1].map(
  (away) => [away, shadeDepth(away)] as const,
)

export function canopyCover(pools: ArrayLike<number>, x: number, s: number) {
  let open = 1
  for (let index = 0; index + 2 < pools.length; index += 3) {
    const reach = (pools[index + 2] ?? 0) * canopyShade.spread
    if (reach <= 0) continue
    const away = Math.hypot(x - (pools[index] ?? 0), s - (pools[index + 1] ?? 0)) / reach
    open *= 1 - canopyShade.opacity * shadeDepth(away)
  }
  return 1 - open
}

export const tuftShade = { depth: 1.5, cell: 8 }

const cellColumns = 2 ** 26

function cellKey(column: number, row: number) {
  return column * cellColumns + row
}

export class CanopyIndex {
  private cells = new Map<number, number[]>()
  constructor(pools: ArrayLike<number> = []) {
    this.add(pools, 0, pools.length)
  }
  static *steps(pools: ArrayLike<number>, batch = 90): Steps<CanopyIndex> {
    const index = new CanopyIndex()
    for (let from = 0; from < pools.length; from += batch) {
      if (from) yield
      index.add(pools, from, Math.min(pools.length, from + batch))
    }
    return index
  }
  private add(pools: ArrayLike<number>, from: number, to: number) {
    const { cell } = tuftShade
    for (let index = from; index + 2 < to; index += 3) {
      const x = pools[index] ?? 0
      const s = pools[index + 1] ?? 0
      const width = pools[index + 2] ?? 0
      const reach = width * canopyShade.spread
      if (reach <= 0) continue
      for (
        let column = Math.floor((x - reach) / cell);
        column <= Math.floor((x + reach) / cell);
        column++
      )
        for (
          let row = Math.floor((s - reach) / cell);
          row <= Math.floor((s + reach) / cell);
          row++
        ) {
          const key = cellKey(column, row)
          const list = this.cells.get(key)
          if (list) list.push(x, s, width)
          else this.cells.set(key, [x, s, width])
        }
    }
  }
  cover(x: number, s: number) {
    const { cell } = tuftShade
    const list = this.cells.get(cellKey(Math.floor(x / cell), Math.floor(s / cell)))
    return list ? canopyCover(list, x, s) : 0
  }
}

export function* contactSteps(
  cover: CanopyIndex,
  feet: ArrayLike<number>,
  batch = 90,
): Steps<number[]> {
  const pools: number[] = []
  for (let index = 0; index + 2 < feet.length; index += 3) {
    if (index && index % batch === 0) yield
    const x = feet[index] ?? 0
    const s = feet[index + 1] ?? 0
    if (cover.cover(x, s) < contactPool.crowded)
      pools.push(x, s, ((feet[index + 2] ?? 0) * contactPool.spread) / canopyShade.spread)
  }
  return pools
}

export function tuftLight(cover: number) {
  return Math.max(0.2, 1 - cover * tuftShade.depth)
}
