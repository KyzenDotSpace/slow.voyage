import { Color } from 'three'
import { groundGeometry } from '../src/game/ground'
import { groundLayout, groundSurface } from '../src/game/ground-grid'
import { nodeSize, openLayout } from '../src/game/open-grid'
import { cutAt, openGeometry } from '../src/game/open-ground'
import { shoreMap } from '../src/game/shore-line'
import { finished } from '../src/game/steps'
import { ShoreDepth } from '../src/game/water'
import { defaults, type Landscape, World } from '../src/game/world'
import { option } from './media-capture'

type Spot = readonly [x: number, s: number]

class Spots {
  private cells = new Map<string, Spot[]>()
  count = 0
  add(spot: Spot) {
    this.count++
    const key = `${Math.floor(spot[0] / 2)}/${Math.floor(spot[1] / 2)}`
    const kept = this.cells.get(key)
    if (kept) kept.push(spot)
    else this.cells.set(key, [spot])
  }
  nearest([x, s]: Spot, reach = 4) {
    let best = reach
    const column = Math.floor(x / 2)
    const row = Math.floor(s / 2)
    for (let ring = 0; ring <= reach / 2 + 1 && (ring - 1) * 2 < best; ring++)
      for (let across = -ring; across <= ring; across++)
        for (let along = -ring; along <= ring; along++) {
          if (Math.max(Math.abs(across), Math.abs(along)) !== ring) continue
          for (const spot of this.cells.get(`${column + across}/${row + along}`) ?? [])
            best = Math.min(best, Math.hypot(spot[0] - x, spot[1] - s))
        }
    return best
  }
  *all() {
    for (const spots of this.cells.values()) yield* spots
  }
}

const tone = new Color()
const spacing = 0.1

function contour(
  corners: readonly (readonly [number, number, number])[],
  give: (x: number, s: number) => void,
) {
  const ends: Spot[] = []
  for (let at = 0; at < 3; at++) {
    const [ax, ah, as] = corners[at] as readonly [number, number, number]
    const [bx, bh, bs] = corners[(at + 1) % 3] as readonly [number, number, number]
    if (ah < 0 === bh < 0) continue
    const share = ah / (ah - bh)
    ends.push([ax + (bx - ax) * share, as + (bs - as) * share])
  }
  const [from, to] = ends
  if (!from || !to) return
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / spacing))
  for (let step = 0; step <= steps; step++)
    give(from[0] + ((to[0] - from[0]) * step) / steps, from[1] + ((to[1] - from[1]) * step) / steps)
}

export function drawnEdge(world: World, from: number, to: number, reach: number) {
  const edge = new Spots()
  const { tileLength, fullRows } = groundLayout
  const size = nodeSize(0)
  const inner = cutAt(0)
  const lowered = new Map<string, Float32Array>()
  const line = openLayout.cells + 1
  const step = size / openLayout.cells
  const openAt = (x: number, s: number) => {
    const column = Math.floor(x / size)
    const row = Math.floor(s / size)
    const heights = lowered.get(`${column}/${row}`)
    if (!heights) return Number.NEGATIVE_INFINITY
    const u = (x - column * size) / step
    const v = (s - row * size) / step
    const c = Math.min(openLayout.cells - 1, Math.floor(u))
    const r = Math.min(openLayout.cells - 1, Math.floor(v))
    const at = r * line + c
    const [a, b, d, e] = [heights[at], heights[at + 1], heights[at + line], heights[at + line + 1]]
    const p = u - c
    const q = v - r
    if (p + q <= 1) return (a ?? 0) + ((b ?? 0) - (a ?? 0)) * p + ((d ?? 0) - (a ?? 0)) * q
    return (e ?? 0) + ((d ?? 0) - (e ?? 0)) * (1 - p) + ((b ?? 0) - (e ?? 0)) * (1 - q)
  }
  for (let row = Math.floor(from / size); row * size < to; row++) {
    const road = world.road((row + 0.5) * size)
    for (
      let column = Math.floor((road.x - reach) / size) - 1;
      column * size < road.x + reach + size;
      column++
    ) {
      const geometry = finished(
        openGeometry(world, { level: 0, column, row }, tone, tone, Number.POSITIVE_INFINITY),
      )
      const position = geometry.getAttribute('position')
      const heights = new Float32Array(line * line)
      for (let at = 0; at < heights.length; at++) heights[at] = position.getY(at)
      lowered.set(`${column}/${row}`, heights)
      const index = geometry.index?.array ?? []
      for (let at = 0; at < openLayout.cells ** 2 * 6; at += 3) {
        const corners = [0, 1, 2].map((part) => {
          const vertex = index[at + part] as number
          return [
            position.getX(vertex),
            position.getY(vertex),
            row * size - position.getZ(vertex),
          ] as const
        })
        contour(corners, (x, s) => {
          if (s < from || s >= to) return
          const away = Math.abs(x - world.road(s).x)
          if (away > reach || away < inner) return
          if (away >= groundLayout.reach || (groundSurface(world, x, s)?.height ?? 0) <= 0)
            edge.add([x, s])
        })
      }
      geometry.dispose()
    }
  }
  for (let tile = Math.floor(from / tileLength); tile * tileLength < to; tile++) {
    const start = tile * tileLength
    const geometry = groundGeometry(world, start, tone, tone, fullRows)
    const position = geometry.getAttribute('position')
    const index = geometry.index?.array ?? []
    for (let at = 0; at < index.length; at += 3) {
      const corners = [0, 1, 2].map((part) => {
        const vertex = index[at + part] as number
        return [
          position.getX(vertex),
          position.getY(vertex),
          start - position.getZ(vertex),
        ] as const
      })
      contour(corners, (x, s) => {
        if (s < from || s >= to) return
        const away = Math.abs(x - world.road(s).x)
        if (away < inner || openAt(x, s) <= 0) edge.add([x, s])
      })
    }
    geometry.dispose()
  }
  for (let s = from; s < to; s += spacing)
    for (const side of [-1, 1]) {
      const road = world.road(s).x
      const outer = road + side * (groundLayout.reach - 0.01)
      const strip = (x: number) => groundSurface(world, x, s)?.height ?? 0
      if (Math.max(strip(outer), openAt(outer, s)) < 0 !== openAt(outer + side * 0.02, s) < 0)
        edge.add([outer, s])
      const cut = road + side * inner
      if (strip(cut) < 0 !== Math.max(strip(cut), openAt(cut, s)) < 0) edge.add([cut, s])
    }
  return edge
}

export function foamLine(world: World, from: number, to: number, reach: number) {
  const foam = new Spots()
  const shore = new ShoreDepth(
    (x, s) => world.height(x, s),
    (s) => world.road(s).x,
  )
  const { cell, size } = shoreMap
  const span = (size / 2 - 4) * cell
  for (let middle = from + span / 2; middle - span / 2 < to; middle += span) {
    shore.update(world.road(middle).x, middle)
    const last = Math.ceil((middle + span / 2) / cell)
    for (let row = Math.floor((middle - span / 2) / cell); row < last; row++) {
      const road = world.road(row * cell).x
      const right = Math.ceil((road + reach) / cell)
      for (let column = Math.floor((road - reach) / cell); column < right; column++) {
        const corner = (u: number, v: number) => {
          const x = (column + u) * cell
          const s = (row + v) * cell
          return [x, shore.levelAt(x, s), s] as const
        }
        const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)]
        const give = (x: number, s: number) => {
          if (s < from || s >= to || Math.abs(x - world.road(s).x) > reach) return
          if (Math.abs(shore.waterlineAt(x, s)) > 1e-6) throw new Error('The foam line is off')
          foam.add([x, s])
        }
        contour([a, b, c], give)
        contour([b, d, c], give)
      }
    }
  }
  return foam
}

export interface Gaps {
  spots: number
  mean: number
  p95: number
  p99: number
  worst: number
  over: number
  at: Spot
}

export function gapsBetween(from: Spots, to: Spots, counts: (spot: Spot) => boolean): Gaps {
  const gaps: { gap: number; spot: Spot }[] = []
  for (const spot of from.all()) if (counts(spot)) gaps.push({ gap: to.nearest(spot), spot })
  gaps.sort((a, b) => a.gap - b.gap)
  const at = (share: number) => gaps[Math.floor((gaps.length - 1) * share)]?.gap ?? 0
  return {
    spots: gaps.length,
    mean: gaps.reduce((sum, { gap }) => sum + gap, 0) / Math.max(1, gaps.length),
    p95: at(0.95),
    p99: at(0.99),
    worst: at(1),
    over: gaps.filter(({ gap }) => gap > 0.25).length / Math.max(1, gaps.length),
    at: gaps.at(-1)?.spot ?? [0, 0],
  }
}

if (import.meta.main) {
  const landscapes = (option('landscape') ?? 'fjord,jungle,alpine').split(',') as Landscape[]
  const from = Number(option('from') ?? 0)
  const to = Number(option('to') ?? 20000)
  const reach = Number(option('reach') ?? 150)
  const seed = Number(option('seed') ?? 42)
  const part = 960
  for (const landscape of landscapes) {
    const world = new World({ ...defaults, landscape, seed })
    const sums = { foam: [] as Gaps[], bank: [] as Gaps[] }
    const began = performance.now()
    for (let start = from; start < to; start += part) {
      const end = Math.min(to, start + part)
      const edge = drawnEdge(world, start - 8, end + 8, reach + 8)
      const foam = foamLine(world, start - 8, end + 8, reach + 8)
      const inside = ([x, s]: Spot) =>
        s >= start && s < end && Math.abs(x - world.road(s).x) <= reach
      sums.foam.push(gapsBetween(foam, edge, inside))
      sums.bank.push(gapsBetween(edge, foam, inside))
    }
    for (const [name, parts] of Object.entries(sums)) {
      const spots = parts.reduce((sum, { spots }) => sum + spots, 0)
      const worst = parts.reduce((most, one) => (one.worst > most.worst ? one : most))
      const weigh = (key: 'mean' | 'over') =>
        parts.reduce((sum, one) => sum + one[key] * one.spots, 0) / Math.max(1, spots)
      console.log(
        `${landscape} seed ${seed} ${name}: ${spots} spots, mean ${weigh('mean').toFixed(3)} m, worst ${worst.worst.toFixed(3)} m at s ${worst.at[1].toFixed(1)} x ${worst.at[0].toFixed(1)} (${(worst.at[0] - world.road(worst.at[1]).x).toFixed(1)} from road), over 25 cm ${(weigh('over') * 100).toFixed(3)} %`,
      )
      if (option('parts')) console.log(parts.map((one) => one.worst.toFixed(2)).join(' '))
    }
    console.log(`${Math.round((performance.now() - began) / 1000)} s`)
  }
}
