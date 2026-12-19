import { fault, latticeValue, smoothStep } from './field'
import type { Landscape } from './landscapes'
import { type RoadSample, type Roadway, roadCoordinates, roadLayout, roadPoint } from './road'

export type CrossingKind = 'tunnel' | 'bridge'
export type CrossingStyle = 'stone' | 'steel'

export interface Crossing {
  kind: CrossingKind
  style: CrossingStyle
  s: number
  start: number
  end: number
  height: number
  water: boolean
  phase: number
  key: number
}

export interface CrossingWorld {
  settings: { landscape: Landscape }
  course: string
  shapeSeed: number
  roadway: Roadway
  road(s: number): RoadSample
  wild(x: number, s: number): number
}

export const crossingLayout = {
  stretch: 5200,
  margin: 700,
  scan: 20,
  probe: 38,
  straight: 0.45,
  row: 1.25,
  wobble: 14,
  tunnel: {
    length: [70, 150],
    cover: [22, 32],
    face: 9,
    ramp: 24,
    flank: 30,
    cut: 5.4,
    slope: 1.35,
    across: [70, 170],
    wall: 1,
    spring: 3.7,
    crown: 6.5,
    portal: 10.6,
    wing: 9,
    thickness: 1.4,
    floor: 2.5,
    lamp: 7.5,
  },
  bridge: {
    span: [64, 112],
    depth: [12, 18],
    water: 34,
    shallow: 6,
    floor: 0.42,
    bank: 3,
    across: [110, 210],
    parapet: { stone: 1.05, steel: 1.1 },
    thickness: { stone: 0.5, steel: 0.18 },
    bay: { stone: 19, steel: 30 },
  },
  clearing: { tunnel: 40, bridge: 30, ends: 10 },
} as const

const crossingPlans: Record<
  Landscape,
  { tunnel: number; bridge: number; style: CrossingStyle; water: boolean }
> = {
  alpine: { tunnel: 0.5, bridge: 0.35, style: 'stone', water: true },
  fjord: { tunnel: 0.4, bridge: 0.45, style: 'steel', water: true },
  highlands: { tunnel: 0, bridge: 0.7, style: 'stone', water: true },
  forest: { tunnel: 0.25, bridge: 0.45, style: 'stone', water: true },
  jungle: { tunnel: 0.3, bridge: 0.45, style: 'steel', water: true },
  canyon: { tunnel: 0.45, bridge: 0.35, style: 'steel', water: false },
  desert: { tunnel: 0, bridge: 0, style: 'steel', water: false },
}

const plans = new WeakMap<object, { course: string; stretches: Map<number, Crossing | null> }>()

function angleGap(a: number, b: number) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
}

function lerp(range: readonly [number, number], t: number) {
  return range[0] + (range[1] - range[0]) * t
}

function snap(value: number) {
  return Math.round(value / crossingLayout.row) * crossingLayout.row
}

export function crossingReach(site: Crossing) {
  return site.kind === 'tunnel'
    ? crossingLayout.tunnel.flank + crossingLayout.wobble + 4
    : crossingLayout.wobble + 4
}

function planStretch(world: CrossingWorld, stretch: number): Crossing | null {
  const plan = crossingPlans[world.settings.landscape]
  let draw = 0
  const roll = () => (latticeValue(stretch, draw++, world.shapeSeed + 7717) + 1) / 2
  const pick = roll()
  if (pick >= plan.tunnel + plan.bridge) return null
  const kind: CrossingKind = pick < plan.tunnel ? 'tunnel' : 'bridge'
  const length =
    kind === 'tunnel'
      ? lerp(crossingLayout.tunnel.length, roll())
      : lerp(crossingLayout.bridge.span, roll())
  const flank = kind === 'tunnel' ? crossingLayout.tunnel.flank : crossingLayout.bridge.bank * 4
  const from = stretch * crossingLayout.stretch + crossingLayout.margin
  const to = (stretch + 1) * crossingLayout.stretch - crossingLayout.margin
  let best = { score: Number.NEGATIVE_INFINITY, s: 0 }
  for (let s = from; s <= to; s += crossingLayout.scan) {
    const reach = length / 2 + flank
    if (angleGap(world.road(s + reach).yaw, world.road(s - reach).yaw) > crossingLayout.straight)
      continue
    const road = world.road(s)
    const sides = [-1, 1].map((side) => {
      const point = roadPoint(road, s, side * crossingLayout.probe)
      return world.wild(point.x, point.s) - road.y
    })
    const score = kind === 'tunnel' ? Math.min(...sides) : -Math.max(...sides)
    if (score > best.score) best = { score, s }
  }
  if (!Number.isFinite(best.score)) return null
  const start = snap(best.s - length / 2)
  const end = start + snap(length)
  const center = (start + end) / 2
  const level = world.road(center).y
  const wet = kind === 'bridge' && plan.water && level + 2.5 <= crossingLayout.bridge.water
  const height =
    kind === 'tunnel'
      ? lerp(crossingLayout.tunnel.cover, roll())
      : wet
        ? Math.max(level + 2.5, crossingLayout.bridge.shallow)
        : lerp(crossingLayout.bridge.depth, roll())
  return {
    kind,
    style: plan.style,
    s: center,
    start,
    end,
    height,
    water: wet,
    phase: roll() * Math.PI * 2,
    key: stretch,
  }
}

export function crossingOn(world: CrossingWorld, stretch: number) {
  if (stretch < 1) return null
  let cache = plans.get(world)
  const course = world.course
  if (!cache || cache.course !== course) {
    cache = { course, stretches: new Map() }
    plans.set(world, cache)
  }
  if (!cache.stretches.has(stretch)) cache.stretches.set(stretch, planStretch(world, stretch))
  return cache.stretches.get(stretch) ?? null
}

export function crossingAt(world: CrossingWorld, s: number, reach?: number) {
  const site = crossingOn(world, Math.floor(s / crossingLayout.stretch))
  if (!site) return null
  const margin = reach ?? crossingReach(site)
  return s > site.start - margin && s < site.end + margin ? site : null
}

export function crossingsIn(world: CrossingWorld, start: number, length: number) {
  const found: Crossing[] = []
  const first = Math.floor(start / crossingLayout.stretch)
  const last = Math.floor((start + length) / crossingLayout.stretch)
  for (let stretch = first; stretch <= last; stretch++) {
    const site = crossingOn(world, stretch)
    if (!site) continue
    const reach = crossingReach(site)
    if (site.end + reach > start && site.start - reach < start + length) found.push(site)
  }
  return found
}

function wobble(site: Crossing, distance: number) {
  const far = smoothStep(Math.min(1, Math.max(0, (Math.abs(distance) - 30) / 60)))
  return crossingLayout.wobble * far * (Math.sin(distance / 64 + site.phase) - Math.sin(site.phase))
}

function fade(distance: number, range: readonly [number, number]) {
  return 1 - smoothStep(Math.min(1, Math.max(0, (Math.abs(distance) - range[0]) / range[1])))
}

export function crossingGround(
  site: Crossing,
  s: number,
  distance: number,
  level: number,
  ground: number,
  seed: number,
) {
  const along = s - site.s
  const half = (site.end - site.start) / 2
  const reach = Math.abs(along - wobble(site, distance))
  const rough = 0.84 + 0.32 * (fault(distance / 21, s / 21, seed + 4409) * 0.5 + 0.5)
  if (site.kind === 'tunnel') {
    const { flank, cut, slope, across } = crossingLayout.tunnel
    const { face, ramp } = crossingLayout.tunnel
    const rise =
      reach <= half
        ? face + (site.height - face) * smoothStep(Math.min(1, (half - reach) / ramp))
        : face * (1 - smoothStep(Math.min(1, (reach - half) / flank)))
    const raised = Math.max(ground, level + rise * fade(distance, across) * rough)
    if (Math.abs(along) <= half) return raised
    const cap = ground + Math.max(0, Math.abs(distance) - cut) * slope
    return Math.max(ground, Math.min(raised, cap))
  }
  const { floor, bank, across } = crossingLayout.bridge
  const bed = half * floor
  const sink = reach <= bed ? 1 : 1 - smoothStep(Math.min(1, (reach - bed) / (half - bank - bed)))
  const carve = site.water ? 1 + (rough - 0.84) * 0.6 : rough
  return Math.min(ground, level - site.height * sink * fade(distance, across) * carve)
}

export function crossingSpan(site: Crossing, s: number) {
  return s >= site.start && s <= site.end
}

export function crossingWall(world: CrossingWorld, site: Crossing) {
  if (site.kind === 'tunnel')
    return {
      offset: world.roadway.halfWidth + crossingLayout.tunnel.wall,
      thickness: 0.6,
      height: crossingLayout.tunnel.crown,
      material: 'masonry' as const,
    }
  return {
    offset: world.roadway.railOffset,
    thickness: crossingLayout.bridge.thickness[site.style],
    height: crossingLayout.bridge.parapet[site.style],
    material: site.style === 'stone' ? ('masonry' as const) : ('rail' as const),
  }
}

export function paved(world: CrossingWorld, s: number, distance: number) {
  const site = crossingAt(world, s, crossingLayout.tunnel.thickness)
  if (!site) return false
  const wall = crossingWall(world, site)
  if (site.kind === 'bridge')
    return crossingSpan(site, s) && Math.abs(distance) <= wall.offset + wall.thickness
  return (
    s > site.start - crossingLayout.tunnel.thickness &&
    s < site.end + crossingLayout.tunnel.thickness &&
    Math.abs(distance) <= wall.offset + crossingLayout.tunnel.floor
  )
}

export function boreFaces(world: CrossingWorld, start: number, length: number) {
  return crossingsIn(world, start, length)
    .filter((site) => site.kind === 'tunnel')
    .map((site) => ({
      start: site.start,
      end: site.end,
      reach: crossingWall(world, site).offset + 0.5,
    }))
}

export function crossingClearing(world: CrossingWorld, x: number, s: number) {
  const site = crossingAt(world, s)
  if (!site) return false
  const { clearing } = crossingLayout
  const distance = Math.abs(roadCoordinates(world, x, s).distance)
  if (site.kind === 'tunnel')
    return (
      distance < clearing.tunnel &&
      s > site.start - crossingLayout.tunnel.flank &&
      s < site.end + crossingLayout.tunnel.flank
    )
  return (
    distance < clearing.bridge && s > site.start - clearing.ends && s < site.end + clearing.ends
  )
}

export function crossingRail(world: CrossingWorld, s: number) {
  const site = crossingAt(world, s, 0)
  return !!site && s > site.start - roadLayout.railSegmentLength && s < site.end
}
