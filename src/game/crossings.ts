import { fault, latticeValue, smoothStep } from './field'
import type { Landscape } from './landscapes'
import {
  RoadFrame,
  type RoadLateral,
  type RoadSample,
  type Roadway,
  roadCoordinates,
  roadLayout,
  roadPoint,
} from './road'
import { remember, type Steps } from './steps'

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
  outlets: readonly [number, number]
  key: number
}

export interface CrossingWorld {
  settings: { landscape: Landscape }
  course: string
  shapeSeed: number
  roadway: Roadway
  road(s: number, into?: RoadSample): RoadSample
  lateral?(s: number): RoadLateral
  wild(x: number, s: number): number
}

export const crossingLayout = {
  stretch: 5200,
  remembered: 256,
  margin: 700,
  scan: 20,
  probed: 8,
  probe: 38,
  straight: 0.45,
  row: 1.25,
  wobble: 14,
  tunnel: {
    length: [70, 150],
    cover: [22, 32],
    face: 9,
    shelf: { length: 9, climb: 0.06 },
    ramp: 24,
    flank: 30,
    cut: 0.7,
    shoulder: 7,
    slope: 1.35,
    across: [70, 170],
    wall: 1,
    spring: 3.7,
    crown: 6.5,
    portal: 10.6,
    coping: 0.4,
    wing: 9,
    thickness: 1.4,
    back: 2.55,
    rows: [0.7, -0.6, -1.9],
    recess: 0.15,
    post: 0.75,
    spacing: 0.55,
    lip: 0.05,
    floor: 2.5,
    lamp: 7.5,
    crest: {
      offset: 28,
      width: 55,
      lift: 0.3,
      base: 0.82,
      dome: 0.35,
      round: 90,
      sag: 0.1,
      lumps: 0.18,
    },
  },
  bridge: {
    span: [64, 112],
    depth: [12, 18],
    water: 34,
    shallow: 6,
    floor: 0.36,
    bank: 3,
    meander: 30,
    bend: 70,
    ripple: 0.35,
    channel: 0.22,
    slope: 30,
    open: [24, 170],
    wash: 1.6,
    dry: [190, 240],
    dryFloor: 1.6,
    outlet: { reach: 360, step: 8, rise: 8, wet: 0.01, fade: 50, inlet: 40 },
    reach: 80,
    parapet: { stone: 1.05, steel: 1.1 },
    thickness: { stone: 0.5, steel: 0.18 },
    bay: { stone: 19, steel: 30 },
    under: 3,
    deck: { stone: 1.3, steel: 0.4 },
    pier: { stone: 2.6, steel: 1.6 },
    column: 1.3,
    arch: 9,
  },
  clearing: { tunnel: 40, bridge: 30, water: 52, ends: 24 },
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

interface Plans {
  course: string
  stretches: Map<number, Crossing | null>
  searches: Map<number, Steps<Crossing | null>>
}

const plans = new WeakMap<object, Plans>()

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
    ? crossingLayout.tunnel.flank + crossingLayout.wobble * 2 + 6
    : crossingLayout.bridge.reach
}

function ramp(value: number, from: number, span: number) {
  return smoothStep(Math.min(1, Math.max(0, (value - from) / span)))
}

export function channelCentre(site: Crossing, distance: number) {
  const { meander, bend, ripple, open } = crossingLayout.bridge
  const grow = ramp(Math.abs(distance), open[0] * 0.8, open[1] * 0.7)
  return (
    (meander *
      grow *
      (Math.sin(distance / bend + site.phase) +
        ripple * Math.sin(distance / (bend * 0.38) + site.phase * 2))) /
    (1 + ripple)
  )
}

const frames = new WeakMap<Crossing, { x: number; level: number; across: number; lean: number }>()

function siteFrame(world: CrossingWorld, site: Crossing) {
  let frame = frames.get(site)
  if (!frame) {
    const road = world.road(site.s)
    frame = { x: road.x, level: road.y, across: Math.cos(road.yaw), lean: Math.sin(road.yaw) }
    frames.set(site, frame)
  }
  return frame
}

export class BridgeFrame {
  distance = 0
  along = 0
  level = 0
}

export function bridgeFrame(
  world: CrossingWorld,
  site: Crossing,
  x: number,
  s: number,
  into = new BridgeFrame(),
) {
  const road = siteFrame(world, site)
  const { across, lean } = road
  const dx = x - road.x
  const ds = s - site.s
  into.distance = dx * across + ds * lean
  into.along = (ds * across - dx * lean) * across
  into.level = road.level
  return into
}

export function bridgeNear(world: CrossingWorld, x: number, s: number, frame: BridgeFrame) {
  const site = crossingOn(world, Math.floor(s / crossingLayout.stretch))
  if (site?.kind !== 'bridge') return null
  bridgeFrame(world, site, x, s, frame)
  const { reach, dry, outlet } = crossingLayout.bridge
  const limit = site.water
    ? Math.max(site.outlets[0], site.outlets[1]) + outlet.fade
    : dry[0] + dry[1]
  if (Math.abs(frame.distance) > limit) return null
  const along = site.s + frame.along
  return along > site.start - reach && along < site.end + reach ? site : null
}

export function channelPoint(world: CrossingWorld, site: Crossing, distance: number) {
  const road = siteFrame(world, site)
  const { across, lean } = road
  const along = channelCentre(site, distance) / across
  return {
    x: road.x + across * distance - lean * along,
    s: site.s + lean * distance + across * along,
  }
}

function* outletSteps(
  world: CrossingWorld,
  site: Crossing,
  side: number,
  level: number,
): Steps<number | null> {
  const { reach, step, rise, wet } = crossingLayout.bridge.outlet
  for (let away = step * 2; away <= reach; away += step) {
    if (away % (step * crossingLayout.probed) === 0) yield
    const point = channelPoint(world, site, side * away)
    const ground = world.wild(point.x, point.s)
    if (ground <= wet) return away + step
    if (ground > level + rise) return null
  }
  return null
}

function* planSteps(world: CrossingWorld, stretch: number): Steps<Crossing | null> {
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
  let scanned = 0
  for (let s = from; s <= to; s += crossingLayout.scan) {
    if (scanned++ % crossingLayout.probed === 0) yield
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
  const site: Crossing = {
    kind,
    style: plan.style,
    s: center,
    start,
    end,
    height,
    water: wet,
    phase: roll() * Math.PI * 2,
    outlets: [0, 0],
    key: stretch,
  }
  if (!wet) return site
  const left = yield* outletSteps(world, site, -1, level)
  const right = yield* outletSteps(world, site, 1, level)
  const { inlet } = crossingLayout.bridge.outlet
  if (left !== null || right !== null) return { ...site, outlets: [left ?? inlet, right ?? inlet] }
  return { ...site, water: false, height: lerp(crossingLayout.bridge.depth, roll()) }
}

function plansOf(world: CrossingWorld) {
  let cache = plans.get(world)
  const course = world.course
  if (!cache || cache.course !== course) {
    cache = { course, stretches: new Map(), searches: new Map() }
    plans.set(world, cache)
  }
  return cache
}

function advanceCrossing(world: CrossingWorld, stretch: number, deadline: number) {
  const { stretches, searches } = plansOf(world)
  const known = stretches.get(stretch)
  if (known !== undefined) return known
  const search = searches.get(stretch) ?? planSteps(world, stretch)
  searches.set(stretch, search)
  let step = search.next()
  while (!step.done) {
    if (performance.now() >= deadline) return undefined
    step = search.next()
  }
  searches.delete(stretch)
  return remember(stretches, stretch, step.value, crossingLayout.remembered)
}

export function crossingOn(world: CrossingWorld, stretch: number) {
  if (stretch < 1) return null
  const known = plansOf(world).stretches.get(stretch)
  if (known !== undefined) return known
  return advanceCrossing(world, stretch, Number.POSITIVE_INFINITY) ?? null
}

export function prepareCrossings(world: CrossingWorld, from: number, to: number, deadline: number) {
  const last = Math.floor(to / crossingLayout.stretch)
  for (
    let stretch = Math.max(1, Math.floor(from / crossingLayout.stretch));
    stretch <= last;
    stretch++
  )
    if (advanceCrossing(world, stretch, deadline) === undefined) return false
  return true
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
  halfWidth: number,
) {
  const along = s - site.s
  const half = (site.end - site.start) / 2
  const reach = Math.abs(along - wobble(site, distance))
  const rough = 0.84 + 0.32 * (fault(distance / 21, s / 21, seed + 4409) * 0.5 + 0.5)
  if (site.kind === 'tunnel') {
    const { flank, slope, across, shoulder } = crossingLayout.tunnel
    const cut = halfWidth + crossingLayout.tunnel.wall + crossingLayout.tunnel.cut
    const { shelf, ramp, crest } = crossingLayout.tunnel
    const into = half - reach
    const face =
      crossingLayout.tunnel.face + shelf.climb * Math.min(shelf.length, Math.max(0, into))
    const ridge = distance - crest.offset * Math.sign(Math.sin(site.phase))
    const peak =
      site.height *
      (crest.base + crest.lift * Math.exp(-((ridge / crest.width) ** 2))) *
      (1 - crest.dome * smoothStep(Math.min(1, Math.abs(ridge) / crest.round))) *
      (1 - crest.sag + crest.sag * Math.cos((Math.PI * along) / Math.max(half, 1))) *
      (1 + crest.lumps * fault(distance / 45, s / 45, seed + 911))
    const rise =
      into >= 0
        ? face +
          (Math.max(peak, face) - face) *
            smoothStep(Math.min(1, Math.max(0, into - shelf.length) / ramp))
        : face * (1 - smoothStep(Math.min(1, (reach - half) / flank)))
    const cover = rise * fade(distance, across)
    const blend = Math.min(1, cover / face)
    const raised = ground + Math.max(0, level + cover * rough - ground) * blend
    if (Math.abs(along) <= half) return raised
    const beside = Math.max(0, Math.abs(distance) - cut)
    const held = Math.min(raised, ground + beside * slope)
    return held + (raised - held) * smoothStep(Math.min(1, beside / shoulder))
  }
  const { floor, bank, channel, slope, open, wash, dry, outlet } = crossingLayout.bridge
  const away = Math.abs(distance)
  const wide = ramp(away, open[0], open[1])
  const bed = half * (floor + (channel - floor) * wide)
  const soft = half - bank - half * floor + (slope - (half - bank - half * floor)) * wide
  const offset = Math.abs(along - channelCentre(site, distance))
  const sink = offset <= bed ? 1 : 1 - smoothStep(Math.min(1, (offset - bed) / soft))
  if (sink <= 0) return ground
  const below = Math.max(0, ground - (level - site.height))
  if (site.water) {
    const mouth = site.outlets[distance < 0 ? 0 : 1]
    const reachOut = 1 - ramp(away, mouth, outlet.fade)
    return ground - below * (1 + (rough - 0.84) * 0.6) * sink * reachOut
  }
  const gully = Math.min(below, site.height + 6) * rough
  const depth = gully + (wash * (1 - ramp(away, dry[0], dry[1])) - gully) * wide
  return Math.max(
    ground - Math.max(0, depth) * sink,
    Math.min(ground, crossingLayout.bridge.dryFloor),
  )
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

export function boreReach(world: CrossingWorld) {
  return world.roadway.halfWidth + crossingLayout.tunnel.wall + 0.5
}

const clearingFrame = new RoadFrame()

export function crossingClearing(world: CrossingWorld, x: number, s: number) {
  const site = crossingAt(world, s)
  if (!site) return false
  const { clearing } = crossingLayout
  const distance = Math.abs(roadCoordinates(world, x, s, undefined, clearingFrame).distance)
  if (site.kind === 'tunnel')
    return (
      distance < clearing.tunnel &&
      s > site.start - crossingLayout.tunnel.flank &&
      s < site.end + crossingLayout.tunnel.flank
    )
  return (
    distance < (site.water ? clearing.water : clearing.bridge) &&
    s > site.start - clearing.ends &&
    s < site.end + clearing.ends
  )
}

export function crossingRail(world: CrossingWorld, s: number) {
  const site = crossingAt(world, s, 0)
  return !!site && s > site.start - roadLayout.railSegmentLength && s < site.end
}

export const shelterLayout = {
  ramp: 6,
  side: 1.2,
  headroom: 3,
  portal: 18,
  roar: 0.55,
  reach: 400,
  points: 4,
} as const

function portalDepth(site: Crossing, s: number) {
  return Math.min(s - site.start, site.end - s)
}

export function overBore(world: CrossingWorld, s: number, rise: number) {
  if (rise <= crossingLayout.tunnel.crown) return false
  return crossingAt(world, s, crossingLayout.tunnel.thickness)?.kind === 'tunnel'
}

export function underDeck(world: CrossingWorld, s: number, rise: number) {
  if (rise >= -crossingLayout.bridge.under || rise === Number.NEGATIVE_INFINITY) return false
  return crossingAt(world, s, 0)?.kind === 'bridge'
}

export interface BridgePier {
  s: number
  spring: number
  floor: number
}

const pierMemory = new WeakMap<Crossing, { width: number; piers: BridgePier[] }>()

export function bridgeBays(site: Crossing) {
  const span = site.end - site.start
  return Math.max(2, Math.round(span / crossingLayout.bridge.bay[site.style]))
}

export function bridgeArch(site: Crossing, index: number) {
  const { deck, pier, arch } = crossingLayout.bridge
  const bays = bridgeBays(site)
  const bay = (site.end - site.start) / bays
  const from = site.start + index * bay + (index ? pier.stone / 2 : 0)
  const to = site.start + (index + 1) * bay - (index < bays - 1 ? pier.stone / 2 : 0)
  const rise = Math.min(bay / 2 - pier.stone / 2, arch)
  const middle = (from + to) / 2
  const open = (to - from) / 2
  const underside = (s: number) => {
    const t = Math.min(1, Math.abs(s - middle) / open)
    return -deck.stone - (rise + 0.2) + rise * Math.sqrt(1 - t * t)
  }
  return { from, to, underside }
}

export function bridgePiers(
  world: CrossingWorld & { height(x: number, s: number): number },
  site: Crossing,
) {
  const barrier = crossingWall(world, site)
  const width = barrier.offset + barrier.thickness
  const known = pierMemory.get(site)
  if (known?.width === width) return known.piers
  const { deck, pier, arch } = crossingLayout.bridge
  const bays = bridgeBays(site)
  const bay = (site.end - site.start) / bays
  const spring =
    site.style === 'stone'
      ? -deck.stone - Math.min(bay / 2 - pier.stone / 2, arch) - 0.2
      : -deck.steel - 2.4
  const piers: BridgePier[] = []
  for (let index = 1; index < bays; index++) {
    const s = site.start + index * bay
    const road = world.road(s)
    const floor =
      Math.min(
        ...[-width, 0, width].map((d) =>
          world.height(road.x + Math.cos(road.yaw) * d, s + Math.sin(road.yaw) * d),
        ),
      ) - road.y
    if (floor <= spring - 0.5) piers.push({ s, spring, floor })
  }
  pierMemory.set(site, { width, piers })
  return piers
}

export function underRoof(world: CrossingWorld, s: number) {
  return crossingAt(world, s, 0)?.kind === 'tunnel'
}

export function shelterAt(world: CrossingWorld, s: number, distance = 0, rise = 0) {
  if (rise > crossingLayout.tunnel.crown) return 0
  const site = crossingAt(world, s, 0)
  if (site?.kind !== 'tunnel') return 0
  if (Math.abs(distance) > crossingWall(world, site).offset + shelterLayout.side) return 0
  return smoothStep(Math.min(1, Math.max(0, portalDepth(site, s) / shelterLayout.ramp)))
}

export function rainHeard(world: CrossingWorld, s: number, distance = 0, rise = 0) {
  const shelter = shelterAt(world, s, distance, rise)
  if (!shelter) return 1
  const site = crossingAt(world, s, 0)
  const depth = site ? portalDepth(site, s) : 0
  return Math.max(1 - shelter, shelterLayout.roar * Math.exp(-depth / shelterLayout.portal))
}

export function tunnelPath(world: CrossingWorld, s: number) {
  const { reach, points, side, headroom } = shelterLayout
  let nearest: Crossing | null = null
  for (const site of crossingsIn(world, s - reach, reach * 2)) {
    if (site.kind !== 'tunnel') continue
    if (!nearest || Math.abs(site.s - s) < Math.abs(nearest.s - s)) nearest = site
  }
  if (!nearest) return null
  const site = nearest
  return {
    site,
    points: Array.from({ length: points }, (_, index) => {
      const along = site.start + ((site.end - site.start) * index) / (points - 1)
      const road = world.road(along)
      return { x: road.x, y: road.y, s: along }
    }),
    width: crossingWall(world, site).offset + side,
    roof: crossingLayout.tunnel.crown + headroom,
  }
}

export function insideBore(
  world: CrossingWorld,
  x: number,
  y: number,
  s: number,
  car: { x: number; y: number; s: number },
  margin = 0.6,
) {
  if (!underRoof(world, s)) return null
  const site = crossingAt(world, s, 0)
  if (!site) return null
  const { spring, crown } = crossingLayout.tunnel
  const wall = crossingWall(world, site).offset
  const driven = roadCoordinates(world, car.x, car.s)
  if (Math.abs(driven.distance) > wall || car.y - driven.road.y > crown) return null
  const place = roadCoordinates(world, x, s)
  const reach = wall - margin
  const distance = Math.max(-reach, Math.min(reach, place.distance))
  const point = roadPoint(place.road, place.s, distance)
  const arch = Math.sqrt(Math.max(0, 1 - (distance / wall) ** 2))
  const ceiling = place.road.y + spring + (crown - spring) * arch - margin
  return {
    x: point.x,
    y: Math.min(y, ceiling),
    s: point.s,
    moved: distance !== place.distance || y > ceiling,
  }
}
