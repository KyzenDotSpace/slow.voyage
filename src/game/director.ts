import * as THREE from 'three'
import type { FenceSpan, Footprint, Trunk } from './collision'
import { type CrossingWorld, underRoof } from './crossings'
import type { RoadUser } from './following'
import { groundLayout } from './ground-grid'
import type { OvertakePhase } from './overtake'
import { guardrailAt, roadCoordinates, roadPoint } from './road'
import { type SceneryFootprint, tileFootprints } from './scenery-footprints'
import { angleDifference, clamp, damp, type World } from './world'

export const shotKinds = ['track', 'roadside', 'heli', 'bumper', 'orbit', 'follow'] as const
export type ShotKind = (typeof shotKinds)[number]
export type Moment = 'bend' | 'crest' | 'tunnel' | 'overtake'

export const directing = {
  shortest: 6,
  longest: 12,
  lead: 2.2,
  leadLeast: 30,
  spacing: 80,
  bend: 1 / 260,
  rest: 14,
  sharper: 2,
  notice: 1.2,
  scan: [1.4, 1.9, 2.4, 2.9],
  straight: 1 / 700,
  straightReach: 260,
  crest: 0.017,
  climbing: 0.01,
  brow: 25,
  clearance: 0.7,
  ground: 0.3,
  rail: { band: 0.8, height: 1.5 },
  carGap: 1.4,
  canopyShare: 0.04,
  canopyReach: 5.5,
  crownBase: 0.35,
  sight: 12,
  track: {
    out: 2.3,
    far: 3.4,
    farthest: 12,
    back: 0.75,
    least: 0.9,
    side: 1.39,
    front: 0.8,
    rear: 2.3,
    height: 0.55,
    railed: 2,
    look: 4,
    ahead: 8,
    fov: 50,
    turn: 5,
  },
  squeeze: 0.45,
  roadside: {
    over: 2,
    ahead: 2.8,
    nearest: 45,
    farthest: 200,
    out: [1.5, 3, 5, 8],
    height: [2.4, 3.4, 1.6],
    frame: 4.4,
    widest: 48,
    tightest: 6,
    after: 2.4,
    lead: 0.12,
    empty: 2,
  },
  heli: {
    back: 24,
    up: 14,
    out: 8,
    fov: 44,
    turn: 0.9,
    above: 7,
    over: 3,
    look: 14,
    portrait: { back: 15, up: 8, out: 5 },
  },
  bumper: { forward: 0.35, height: 0.62, look: 42, fov: 72, longest: 6 },
  orbit: { radius: 7.5, least: 4.8, height: 2, rate: 0.13, fov: 46, turn: 4 },
  foresight: 0.25,
  follow: { back: 8, up: 2.6, fov: 58 },
  portrait: 0.9,
  foreground: { reach: 45, step: 1.5, camera: 1, cone: 0.3, widest: 3, line: 0.25, tiles: 6 },
  step: 0.5,
  widest: 96,
  framing: {
    edge: 0.96,
    floor: 1 / 3,
    day: 0.4,
    night: 0.6,
    portrait: 0.9,
    rises: [0.15, 0.65, 1.15],
    size: 0.14,
    least: 0.1,
    zoom: 0.92,
    narrowest: 2.5,
  },
  cover: {
    range: 12,
    floor: 0.25,
    most: 0.25,
    plan: 0.2,
    every: 0.05,
    lens: 1,
    path: 2,
    cell: 0.5,
    grid: [5, 4],
    coarse: [4, 3],
    samples: [0.5, 1, 1.6, 2.4, 3.4, 4.6, 6, 7.8, 10, 12.5],
  },
  spare: 3,
}

export interface View {
  x: number
  y: number
  s: number
  tx: number
  ty: number
  ts: number
  fov: number
}

export interface DirectorSubject {
  x: number
  y: number
  s: number
  yaw: number
  speed: number
}

export interface CollisionSet {
  trunks(s: number, x: number): Iterable<Trunk>
  fences(s: number, out: FenceSpan[], reach?: number): void
  traffic(): readonly RoadUser[]
  scenery?(s: number): readonly SceneryFootprint[]
}

export type DirectedWorld = Pick<World, 'road' | 'surface' | 'roadway' | 'guardrail'> &
  CrossingWorld

export interface Shot {
  kind: ShotKind
  start: number
  length: number
  side: 1 | -1
  anchor: { x: number; y: number; s: number } | null
  angle: number
  radius: number
  rise: number
  moment: Moment | null
}

interface Pose {
  x: number
  y: number
  s: number
  yaw: number
}

interface Moving extends Pose {
  speed: number
}

function seeded(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function bendAt(world: Pick<World, 'road'>, s: number) {
  return angleDifference(world.road(s + 8).yaw, world.road(s - 8).yaw) / 16
}

function canopy(trunk: Trunk) {
  return trunk.material === 'tree'
    ? Math.max(
        trunk.radius,
        Math.min(
          (trunk.radius - 0.25) / directing.canopyShare,
          trunk.radius + directing.canopyReach,
        ),
      )
    : trunk.radius
}

function segmentDistance(x: number, s: number, span: FenceSpan) {
  const dx = span.bx - span.ax
  const ds = span.bs - span.as
  const length = dx * dx + ds * ds
  const t = length > 0 ? clamp(((x - span.ax) * dx + (s - span.as) * ds) / length, 0, 1) : 0
  return Math.hypot(x - (span.ax + dx * t), s - (span.as + ds * t))
}

export function cameraClear(
  world: DirectedWorld,
  set: CollisionSet,
  x: number,
  y: number,
  s: number,
) {
  const { clearance } = directing
  if (!Number.isFinite(x + y + s)) return false
  if (y < world.surface(x, s).height + directing.ground) return false
  for (const trunk of set.trunks(s, x)) {
    const reach = canopy(trunk) + clearance
    if (Math.abs(trunk.s - s) > reach || Math.abs(trunk.x - x) > reach) continue
    const distance = Math.hypot(trunk.x - x, trunk.s - s)
    if (distance >= reach || y >= trunk.top + clearance) continue
    if (trunk.material === 'tree' && distance > trunk.radius + clearance) {
      const ground = world.surface(trunk.x, trunk.s).height
      if (y < ground + (trunk.top - ground) * directing.crownBase) continue
    }
    return false
  }
  const spans: FenceSpan[] = []
  set.fences(s, spans, 4)
  for (const span of spans)
    if (y < span.top + clearance && segmentDistance(x, s, span) < clearance) return false
  const place = roadCoordinates(world, x, s)
  const across = Math.abs(place.distance)
  if (
    Math.abs(across - world.roadway.railOffset) < directing.rail.band &&
    y < place.road.y + directing.rail.height &&
    guardrailAt(world, place.s, Math.sign(place.distance) || 1)
  )
    return false
  for (const user of set.traffic()) {
    if (Math.abs(user.s - s) > user.halfLength + directing.carGap) continue
    const point = roadPoint(world.road(user.s), user.s, user.offset)
    if (Math.abs(point.x - x) < user.halfWidth + directing.carGap && y < point.y + 2.4) return false
  }
  if (!sceneryClear(world, set, x, y, s)) return false
  if (underRoof(world, s)) {
    const site = roadCoordinates(world, x, s)
    if (Math.abs(site.distance) > world.roadway.halfWidth + 1 || y > site.road.y + 4) return false
  }
  return true
}

export function inSight(
  world: DirectedWorld,
  set: CollisionSet,
  from: { x: number; y: number; s: number },
  to: { x: number; y: number; s: number },
) {
  for (let i = 1; i < directing.sight; i++) {
    const t = i / directing.sight
    const x = from.x + (to.x - from.x) * t
    const s = from.s + (to.s - from.s) * t
    const y = from.y + (to.y - from.y) * t
    if (world.surface(x, s).height > y) return false
    if (t > 0.85) continue
    for (const trunk of set.trunks(s, x)) {
      if (trunk.material !== 'tree' && trunk.material !== 'rock' && trunk.material !== 'masonry')
        continue
      const distance = Math.hypot(trunk.x - x, trunk.s - s)
      if (distance < trunk.radius * 2 && y < trunk.top) return false
      if (trunk.material !== 'tree' || distance >= canopy(trunk) || y >= trunk.top) continue
      const ground = world.surface(trunk.x, trunk.s).height
      if (y > ground + (trunk.top - ground) * directing.crownBase) return false
    }
    if (!sceneryClear(world, set, x, y, s, 0)) return false
  }
  return true
}

const forward = (yaw: number) => ({ x: -Math.sin(yaw), s: Math.cos(yaw) })
const across = (yaw: number) => ({ x: Math.cos(yaw), s: Math.sin(yaw) })

export function shotSpot(
  shot: Shot,
  car: Pose,
  world: Pick<World, 'surface'>,
  body: Footprint,
  later: number,
) {
  const f = forward(car.yaw)
  if (shot.kind === 'bumper') {
    const reach = body.front + directing.bumper.forward
    return { x: car.x + f.x * reach, y: car.y + directing.bumper.height, s: car.s + f.s * reach }
  }
  if (shot.kind === 'orbit') {
    const yaw = car.yaw + shot.angle - directing.orbit.rate * later * Math.sign(shot.angle || 1)
    const o = forward(yaw)
    const x = car.x + o.x * shot.radius
    const s = car.s + o.s * shot.radius
    return { x, y: Math.max(world.surface(x, s).height, car.y) + directing.orbit.height, s }
  }
  const a = across(car.yaw)
  const ahead = Math.cos(shot.angle) * shot.radius
  const out = Math.sin(shot.angle) * shot.radius * shot.side
  const x = car.x + f.x * ahead + a.x * out
  const s = car.s + f.s * ahead + a.s * out
  return { x, y: Math.max(world.surface(x, s).height, car.y) + shot.rise, s }
}

function basis(view: View, aspect: number) {
  let fx = view.tx - view.x
  let fy = view.ty - view.y
  let fs = view.ts - view.s
  const length = Math.hypot(fx, fy, fs) || 1
  fx /= length
  fy /= length
  fs /= length
  let rx = -fs
  let rs = fx
  const flat = Math.hypot(rx, rs)
  if (flat < 1e-6) {
    rx = 1
    rs = 0
  } else {
    rx /= flat
    rs /= flat
  }
  const flip = rs * fx - rx * fs < 0 ? -1 : 1
  const tanV = Math.tan(THREE.MathUtils.degToRad(view.fov) / 2)
  return {
    fx,
    fy,
    fs,
    rx,
    rs,
    ux: -rs * fy * flip,
    uy: (rs * fx - rx * fs) * flip,
    us: rx * fy * flip,
    tanV,
    tanH: tanV * aspect,
  }
}

export function carShare(view: View, aspect: number, car: Pose, body: Footprint) {
  return carFrame(view, aspect, car, body).share
}

export function carSpan(view: View, aspect: number, car: Pose, body: Footprint) {
  return carFrame(view, aspect, car, body).span
}

function carFrame(view: View, aspect: number, car: Pose, body: Footprint) {
  const frame = basis(view, aspect)
  const { edge, rises } = directing.framing
  const f = forward(car.yaw)
  const a = across(car.yaw)
  let inside = 0
  let total = 0
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (let i = 0; i <= 4; i++) {
    const along = -body.rear + ((body.front + body.rear) * i) / 4
    for (const side of [-1, 0, 1])
      for (const rise of rises) {
        total++
        const px = car.x + f.x * along + a.x * side * body.halfWidth - view.x
        const ps = car.s + f.s * along + a.s * side * body.halfWidth - view.s
        const py = car.y + rise - view.y
        const z = px * frame.fx + py * frame.fy + ps * frame.fs
        if (z < 0.1) continue
        const u = (px * frame.rx + ps * frame.rs) / (z * frame.tanH)
        const v = (px * frame.ux + py * frame.uy + ps * frame.us) / (z * frame.tanV)
        low = Math.min(low, v)
        high = Math.max(high, v)
        if (Math.abs(u) <= edge && Math.abs(v) <= edge) inside++
      }
  }
  return { share: inside / total, span: high > low ? (high - low) / 2 : 0 }
}

const trees = new Set(['woodland tree', 'scattered tree', 'hedgerow tree', 'palm'])
const standing: Record<string, number> = {
  'roadside plant': 1.8,
  'verge thicket': 1.4,
  'dry scrub': 1.1,
  flora: 0.9,
  'scattered shrub': 2.2,
  'hedgerow shrub': 2.2,
  understory: 2.2,
  'road sign': 2.6,
  'field sign': 2.6,
  chevron: 1.6,
  'utility pole': 9,
  'fence post': 1.3,
  landmark: 10,
  homestead: 7,
}
function solidBounds(item: SceneryFootprint, ground: number) {
  if (trees.has(item.kind) && item.rise !== undefined)
    return { bottom: ground + item.rise * directing.crownBase, top: ground + item.rise }
  if (item.top !== undefined) return { bottom: -Infinity, top: item.top }
  if (item.rise !== undefined) return { bottom: -Infinity, top: ground + item.rise }
  if (item.kind.startsWith('parked')) return { bottom: -Infinity, top: ground + 1.7 }
  return { bottom: -Infinity, top: ground + (standing[item.kind] ?? item.reach * 2) }
}

export function sceneryClear(
  world: DirectedWorld,
  set: CollisionSet,
  x: number,
  y: number,
  s: number,
  lens = directing.cover.lens,
) {
  const scenery = set.scenery
  if (!scenery) return true
  const seen = new Set<readonly SceneryFootprint[]>()
  for (const at of [s - 3, s, s + 3]) {
    const list = scenery(at)
    if (seen.has(list)) continue
    seen.add(list)
    for (const item of list) {
      if (passable.has(item.kind) || trees.has(item.kind)) continue
      const reach = item.reach + lens
      if (Math.abs(item.s - s) > reach || Math.abs(item.x - x) > reach) continue
      if (Math.hypot(item.x - x, item.s - s) >= reach) continue
      const bounds = solidBounds(item, world.surface(item.x, item.s).height)
      if (y < bounds.top + lens / 2 && y > bounds.bottom - lens / 2) return false
    }
  }
  return true
}

export function coverLimit(view: View, car: Pose, body: Footprint, kind: ShotKind) {
  if (kind === 'bumper') return directing.cover.range
  return (
    Math.hypot(car.x - view.x, car.y - view.y, car.s - view.s) - Math.max(body.front, body.rear)
  )
}

export function frameCover(
  view: View,
  aspect: number,
  world: DirectedWorld,
  set: CollisionSet,
  limit: number,
  grid: readonly number[] = directing.cover.grid,
) {
  const { cover } = directing
  const range = Math.min(cover.range, limit)
  if (range <= (cover.samples[0] ?? 0)) return 0
  const frame = basis(view, aspect)
  const heights = new Map<number, number>()
  const ground = (x: number, s: number) => {
    const key = Math.round(x / cover.cell) * 100003 + Math.round(s / cover.cell)
    let height = heights.get(key)
    if (height === undefined) {
      height = world.surface(x, s).height
      heights.set(key, height)
    }
    return height
  }
  const solids: { x: number; s: number; reach: number; bottom: number; top: number }[] = []
  const seen = new Set<unknown>()
  const flat = Math.hypot(frame.fx, frame.fs) || 1
  for (const along of [0, range]) {
    const x = view.x + (frame.fx / flat) * along
    const s = view.s + (frame.fs / flat) * along
    for (const trunk of set.trunks(s, x)) {
      if (seen.has(trunk)) continue
      seen.add(trunk)
      const crown = set.scenery ? trunk.radius : canopy(trunk)
      if (Math.hypot(trunk.x - view.x, trunk.s - view.s) > range + crown + 1) continue
      solids.push({
        x: trunk.x,
        s: trunk.s,
        reach: trunk.radius,
        bottom: -Infinity,
        top: trunk.top,
      })
      if (crown <= trunk.radius) continue
      const foot = ground(trunk.x, trunk.s)
      const bottom = foot + (trunk.top - foot) * directing.crownBase
      solids.push({ x: trunk.x, s: trunk.s, reach: crown, bottom, top: trunk.top })
    }
    const list = set.scenery?.(s)
    if (!list || seen.has(list)) continue
    seen.add(list)
    for (const item of list) {
      if (passable.has(item.kind) || (trees.has(item.kind) && item.rise === undefined)) continue
      if (Math.hypot(item.x - view.x, item.s - view.s) > range + item.reach + 1) continue
      solids.push({
        x: item.x,
        s: item.s,
        reach: item.reach,
        ...solidBounds(item, ground(item.x, item.s)),
      })
    }
  }
  for (const user of set.traffic()) {
    if (Math.abs(user.s - view.s) > range + user.halfLength + 1) continue
    const road = world.road(user.s)
    const point = roadPoint(road, user.s, user.offset)
    const f = forward(road.yaw)
    const reach = Math.max(user.halfWidth, user.halfLength / 3) + 0.2
    for (const along of [-2 / 3, 0, 2 / 3])
      solids.push({
        x: point.x + f.x * along * user.halfLength,
        s: point.s + f.s * along * user.halfLength,
        reach,
        bottom: -Infinity,
        top: point.y + 2.4,
      })
  }
  const [columns = 1, rows = 1] = grid
  let hits = 0
  for (let i = 0; i < columns; i++)
    for (let j = 0; j < rows; j++) {
      const u = ((2 * i + 1) / columns - 1) * frame.tanH
      const v = ((2 * j + 1) / rows - 1) * frame.tanV
      let dx = frame.fx + frame.rx * u + frame.ux * v
      let dy = frame.fy + frame.uy * v
      let ds = frame.fs + frame.rs * u + frame.us * v
      const length = Math.hypot(dx, dy, ds) || 1
      dx /= length
      dy /= length
      ds /= length
      for (const d of cover.samples) {
        if (d > range) break
        const x = view.x + dx * d
        const y = view.y + dy * d
        const s = view.s + ds * d
        const height = ground(x, s)
        if (y < height) {
          if (height > view.y - cover.floor) hits++
          break
        }
        if (
          solids.some(
            (solid) =>
              y < solid.top &&
              y > solid.bottom &&
              Math.hypot(solid.x - x, solid.s - s) < solid.reach,
          )
        ) {
          hits++
          break
        }
      }
    }
  return hits / (columns * rows)
}

const reachFor = (aspect: number) => Math.max(1, directing.portrait / Math.max(aspect, 0.1))

function widen(fov: number, reach: number) {
  return Math.min(
    THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * reach)),
    directing.widest,
  )
}

export function shotView(
  shot: Shot,
  car: Moving,
  heading: number,
  world: DirectedWorld,
  set: CollisionSet,
  body: Footprint,
  later: number,
  aspect: number,
  want: number,
): View | null {
  const reach = reachFor(aspect)
  const steered = { x: car.x, y: car.y, s: car.s, yaw: heading }
  let view: View
  if (shot.kind === 'bumper') {
    const { bumper } = directing
    const spot = shotSpot(shot, car, world, body, later)
    const offset = roadCoordinates(world, car.x, car.s).distance
    const ahead = car.s + bumper.look * Math.sign(car.speed || 1)
    const point = roadPoint(world.road(ahead), ahead, offset)
    return { ...spot, tx: point.x, ty: point.y + 0.9, ts: point.s, fov: widen(bumper.fov, reach) }
  }
  if (shot.kind === 'roadside') {
    const anchor = shot.anchor
    if (!anchor) return null
    const { roadside } = directing
    const f = forward(car.yaw)
    const lead = Math.abs(car.speed) * roadside.lead
    const tx = car.x + f.x * lead
    const ts = car.s + f.s * lead
    const distance = Math.hypot(anchor.x - tx, anchor.y - car.y, anchor.s - ts)
    const fov = clamp(
      THREE.MathUtils.radToDeg(2 * Math.atan2(roadside.frame * reach, distance)),
      roadside.tightest,
      roadside.widest,
    )
    view = { ...anchor, tx, ty: car.y + 0.6, ts, fov: widen(fov, reach) }
  } else if (shot.kind === 'heli') {
    const { heli } = directing
    const f = forward(heading)
    const a = across(heading)
    const tall = aspect < 1
    const back = tall ? heli.portrait.back : heli.back * reach
    const out = (tall ? heli.portrait.out : heli.out) * shot.side
    const x = car.x - f.x * back + a.x * out
    const s = car.s - f.s * back + a.s * out
    let y = Math.max(
      car.y + (tall ? heli.portrait.up : heli.up),
      world.surface(x, s).height + heli.above,
    )
    for (const trunk of set.trunks(s, x)) {
      const reachOut = canopy(trunk) + directing.clearance
      if (Math.hypot(trunk.x - x, trunk.s - s) < reachOut) y = Math.max(y, trunk.top + heli.over)
    }
    for (let i = 1; i < directing.sight; i++) {
      const t = i / directing.sight
      const px = car.x + (x - car.x) * t
      const ps = car.s + (s - car.s) * t
      let block = world.surface(px, ps).height + 1
      if (t > 0.2) {
        for (const trunk of set.trunks(ps, px))
          if (Math.hypot(trunk.x - px, trunk.s - ps) < canopy(trunk) + directing.clearance)
            block = Math.max(block, trunk.top + 1)
        for (const item of set.scenery?.(ps) ?? []) {
          if (item.rise === undefined || !trees.has(item.kind)) continue
          if (Math.abs(item.s - ps) > item.reach + 2 || Math.abs(item.x - px) > item.reach + 2)
            continue
          if (Math.hypot(item.x - px, item.s - ps) < item.reach + directing.clearance)
            block = Math.max(block, world.surface(item.x, item.s).height + item.rise + 1)
        }
      }
      const lift = (block - (car.y + (y - car.y) * t)) / t
      if (lift > 0) y += lift
    }
    view = {
      x,
      y,
      s,
      tx: car.x + f.x * heli.look,
      ty: car.y,
      ts: car.s + f.s * heli.look,
      fov: widen(heli.fov, reach),
    }
  } else if (shot.kind === 'orbit') {
    const spot = shotSpot(shot, steered, world, body, later)
    view = {
      ...spot,
      tx: car.x,
      ty: car.y + 0.7,
      ts: car.s,
      fov: widen(directing.orbit.fov, reach),
    }
  } else if (shot.kind === 'track') {
    const { track } = directing
    const spot = shotSpot(shot, steered, world, body, later)
    const f = forward(heading)
    const lead =
      shot.angle < track.side - 0.2
        ? 0
        : (shot.angle > track.side + 0.2 ? track.ahead : track.look) / (reach * reach)
    view = {
      ...spot,
      tx: car.x + f.x * lead,
      ty: car.y + 0.55,
      ts: car.s + f.s * lead,
      fov: widen(track.fov, reach),
    }
  } else {
    const { follow } = directing
    const f = forward(heading)
    const x = car.x - f.x * follow.back * reach
    const s = car.s - f.s * follow.back * reach
    view = {
      x,
      y: Math.max(world.surface(x, s).height + 1.2, car.y + follow.up),
      s,
      tx: car.x + f.x * 6,
      ty: car.y + 0.8,
      ts: car.s + f.s * 6,
      fov: widen(follow.fov, reach),
    }
  }
  if (want <= 0) return view
  const f = forward(car.yaw)
  const middle = (body.front - body.rear) / 2
  const centre = { x: car.x + f.x * middle, y: car.y + 0.6, s: car.s + f.s * middle }
  const base = { x: view.tx, y: view.ty, s: view.ts }
  aim(view, base, centre, aspect, car, body, want)
  if (aspect >= 1 || shot.kind === 'track' || shot.kind === 'orbit') return view
  const { size, zoom, narrowest } = directing.framing
  const span = carSpan(view, aspect, car, body)
  if (span <= 0 || span >= size) return view
  const half = THREE.MathUtils.degToRad(view.fov) / 2
  let fov = Math.max(
    narrowest,
    THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(half) * span) / size)),
  )
  for (; fov < view.fov; fov /= zoom) {
    const trial = { ...view, fov }
    aim(trial, base, centre, aspect, car, body, want)
    if (carShare(trial, aspect, car, body) >= want) return trial
  }
  return view
}

function aim(
  view: View,
  base: { x: number; y: number; s: number },
  centre: { x: number; y: number; s: number },
  aspect: number,
  car: Pose,
  body: Footprint,
  want: number,
) {
  for (let k = 0; k <= 4; k++) {
    const t = k / 4
    view.tx = base.x + (centre.x - base.x) * t
    view.ty = base.y + (centre.y - base.y) * t
    view.ts = base.s + (centre.s - base.s) * t
    if (carShare(view, aspect, car, body) >= want) return
  }
}

export function sceneryField(world: World) {
  const tiles = new Map<number, SceneryFootprint[]>()
  return (s: number) => {
    const id = Math.floor(s / groundLayout.tileLength)
    let list = tiles.get(id)
    if (!list) {
      list = tileFootprints(world, id)
      tiles.set(id, list)
      if (tiles.size > directing.foreground.tiles) tiles.delete(tiles.keys().next().value as number)
    }
    return list
  }
}

const passable = new Set(['fence', 'delineator', 'far flora'])
const lowCover = new Set(['verge thicket', 'flora', 'scree', 'rubble', 'boulder', 'dry scrub'])

export function foregroundClear(
  set: CollisionSet,
  from: { x: number; s: number },
  to: { x: number; s: number },
  high = false,
) {
  const scenery = set.scenery
  if (!scenery) return true
  const { foreground } = directing
  const length = Math.hypot(to.x - from.x, to.s - from.s)
  const reach = Math.min(length, foreground.reach)
  const ux = length > 0 ? (to.x - from.x) / length : 0
  const us = length > 0 ? (to.s - from.s) / length : 0
  const seen = new Set<readonly SceneryFootprint[]>()
  for (let d = 0; d <= reach; d += foreground.step) {
    const list = scenery(from.s + us * d)
    if (seen.has(list)) continue
    seen.add(list)
    for (const item of list) {
      if (passable.has(item.kind) || (high && lowCover.has(item.kind))) continue
      const along = (item.x - from.x) * ux + (item.s - from.s) * us
      if (along < -item.reach - foreground.camera || along > reach + item.reach) continue
      const t = clamp(along, 0, reach)
      const gap = Math.hypot(item.x - from.x - ux * t, item.s - from.s - us * t)
      const pad = Math.max(
        foreground.line,
        Math.min(foreground.widest, foreground.camera + foreground.cone * t) *
          (t < foreground.reach / 3 ? 1 : 0),
      )
      if (gap < item.reach + pad) return false
    }
  }
  return true
}

const turning: Partial<Record<ShotKind, number>> = {
  track: directing.track.turn,
  orbit: directing.orbit.turn,
  heli: directing.heli.turn,
  follow: 3,
}

export class Director {
  readonly position = new THREE.Vector3()
  readonly target = new THREE.Vector3()
  fov = 50
  cut = false
  shot: Shot | null = null
  cuts = 0
  dark = false
  private clock = 0
  private random: () => number
  private passing = false
  private spent = Number.NEGATIVE_INFINITY
  private pending: { kind: Moment; s: number } | null = null
  private marked = Number.NEGATIVE_INFINITY
  private covered = Number.NEGATIVE_INFINITY
  private last: ShotKind | null = null
  private recent: ShotKind[] = []
  private heading = 0
  private aim = new THREE.Vector3()

  constructor(seed = 1) {
    this.random = seeded(seed)
  }

  reset() {
    this.shot = null
    this.passing = false
    this.pending = null
    this.recent = []
    this.spent = Number.NEGATIVE_INFINITY
    this.marked = Number.NEGATIVE_INFINITY
  }

  private detect(subject: DirectorSubject, world: DirectedWorld) {
    const speed = Math.max(Math.abs(subject.speed), 8)
    const now = Math.abs(bendAt(world, subject.s))
    for (const lead of directing.scan) {
      const ahead = subject.s + Math.max(directing.leadLeast, speed * lead)
      if (ahead < this.spent + directing.spacing) continue
      if (underRoof(world, ahead) && !underRoof(world, subject.s))
        return { kind: 'tunnel' as Moment, s: ahead }
      const sharp = Math.abs(bendAt(world, ahead))
      if (sharp > directing.bend && sharp > now * directing.sharper)
        return { kind: 'bend' as Moment, s: ahead }
      const before = world.road(ahead - directing.brow).dy
      const after = world.road(ahead + directing.brow).dy
      if (before > directing.climbing && before - after > directing.crest)
        return { kind: 'crest' as Moment, s: ahead }
    }
    return null
  }

  moment(subject: DirectorSubject, world: DirectedWorld, phase: OvertakePhase) {
    const passing = phase === 'out' || phase === 'pass' || phase === 'back'
    if (passing && !this.passing) this.pending = { kind: 'overtake', s: subject.s }
    if (!passing && this.pending?.kind === 'overtake') this.pending = null
    this.passing = passing
    const speed = Math.max(Math.abs(subject.speed), 8)
    const pending = this.pending
    if (pending && pending.kind !== 'overtake' && pending.s - subject.s < speed * directing.notice)
      this.pending = null
    if (!this.pending) this.pending = this.detect(subject, world)
    return this.pending
  }

  straightAhead(subject: DirectorSubject, world: DirectedWorld) {
    for (let d = 0; d <= directing.straightReach; d += 20)
      if (Math.abs(bendAt(world, subject.s + d)) > directing.straight) return false
    return true
  }

  private predict(
    subject: DirectorSubject,
    world: DirectedWorld,
    offset: number,
    later: number,
  ): Moving {
    if (later <= 0)
      return { x: subject.x, y: subject.y, s: subject.s, yaw: subject.yaw, speed: subject.speed }
    const s = subject.s + subject.speed * later
    const road = world.road(s)
    const point = roadPoint(road, s, offset)
    return {
      x: point.x,
      y: world.surface(point.x, point.s).height,
      s: point.s,
      yaw: road.yaw,
      speed: subject.speed,
    }
  }

  private railed(subject: DirectorSubject, world: DirectedWorld, side: number) {
    const along = (subject.speed || 1) * directing.longest
    const roadSide = side * (Math.cos(subject.yaw) >= 0 ? 1 : -1)
    for (let d = 0; Math.abs(d) <= Math.abs(along); d += Math.sign(along) * 10)
      if (guardrailAt(world, subject.s + d, roadSide)) return true
    return false
  }

  private want(kind: ShotKind, aspect: number) {
    if (kind === 'bumper') return 0
    if (aspect < 1) return 1
    return this.dark ? directing.framing.night : directing.framing.day
  }

  private floor(kind: ShotKind, aspect: number) {
    if (kind === 'bumper') return 0
    return aspect < 1 ? directing.framing.portrait : directing.framing.floor
  }

  private horizon(
    shot: Shot,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
    aspect: number,
  ) {
    const offset = roadCoordinates(world, subject.x, subject.s).distance
    const want = this.want(shot.kind, aspect)
    const { cover } = directing
    let last: View | null = null
    for (let later = 0; later <= directing.longest; later += directing.foresight) {
      const car = this.predict(subject, world, offset, later)
      const view = shotView(shot, car, car.yaw, world, set, body, later, aspect, want)
      if (!view || !cameraClear(world, set, view.x, view.y, view.s)) return later
      if ((shot.kind === 'heli' || shot.kind === 'orbit') && underRoof(world, car.s)) return later
      if (last && !this.swept(last, view, world, set)) return later - directing.foresight
      last = view
      if (want > 0 && carShare(view, aspect, car, body) < want) return later
      const limit = coverLimit(view, car, body, shot.kind)
      if (frameCover(view, aspect, world, set, limit, cover.coarse) > cover.plan) return later
    }
    return Number.POSITIVE_INFINITY
  }

  private swept(from: View, to: View, world: DirectedWorld, set: CollisionSet) {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.s - from.s) / directing.cover.path)
    for (let k = 1; k < steps; k++) {
      const t = k / steps
      const x = from.x + (to.x - from.x) * t
      const y = from.y + (to.y - from.y) * t
      const s = from.s + (to.s - from.s) * t
      if (!sceneryClear(world, set, x, y, s)) return false
    }
    return true
  }

  frame(
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    phase: OvertakePhase,
    body: Footprint,
    aspect: number,
    elapsed: number,
    dark = false,
  ) {
    const dt = clamp(Number.isFinite(elapsed) ? elapsed : 0, 0, directing.step)
    this.cut = false
    this.clock += dt
    this.dark = dark
    const moment = this.moment(subject, world, phase)
    const shot = this.shot
    const age = shot ? this.clock - shot.start : Number.POSITIVE_INFINITY
    let due = !shot || age >= shot.length
    const rested = moment?.kind === 'overtake' || this.clock - this.marked >= directing.rest
    if (shot && !due && moment && rested && age >= directing.shortest) due = true
    if (shot && !due && phase === 'abort' && shot.moment === 'overtake') due = true
    if (shot && !due && !this.pose(shot, subject, world, set, body, aspect, dt)) due = true
    if (due) this.choose(rested ? moment : null, subject, world, set, body, aspect)
  }

  private choose(
    moment: { kind: Moment; s: number } | null,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
    aspect: number,
  ) {
    const order = this.order(moment?.kind ?? null, subject, world)
    for (const kind of order) {
      const shot = this.compose(kind, moment, subject, world, set, body, aspect)
      if (!shot) continue
      this.heading = subject.yaw
      this.covered = Number.NEGATIVE_INFINITY
      if (!this.pose(shot, subject, world, set, body, aspect, 0)) continue
      this.shot = shot
      this.last = kind
      this.recent = [...this.recent, kind].slice(-directing.spare)
      this.cut = true
      this.cuts++
      if (moment && shot.moment) {
        this.spent = moment.s
        this.pending = null
        this.marked = this.clock
      }
      return
    }
  }

  private order(moment: Moment | null, subject: DirectorSubject, world: DirectedWorld) {
    const covered = underRoof(world, subject.s)
    const shuffled = (kinds: ShotKind[]) => {
      const list = kinds.filter((kind) => kind !== this.last)
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        const swap = list[i] as ShotKind
        list[i] = list[j] as ShotKind
        list[j] = swap
      }
      return list
    }
    let order: ShotKind[]
    if (moment === 'overtake') order = ['track', ...shuffled(['bumper', 'heli'])]
    else if (moment === 'bend') order = shuffled(['roadside', 'heli', 'track'])
    else if (moment === 'crest') order = ['roadside', ...shuffled(['bumper', 'heli'])]
    else if (moment === 'tunnel') order = ['bumper', ...shuffled(['track', 'roadside'])]
    else if (!covered && this.straightAhead(subject, world) && this.last !== 'orbit')
      order = ['orbit', ...shuffled(['track', 'roadside', 'heli', 'bumper'])]
    else order = shuffled(['track', 'roadside', 'heli', 'bumper', 'orbit'])
    if (covered) order = order.filter((kind) => kind !== 'heli' && kind !== 'orbit')
    const all = [
      ...order,
      ...shuffled(['track', 'bumper', 'roadside']),
      'heli',
      'follow',
    ] as ShotKind[]
    return this.recent.includes('bumper') ? all.filter((kind) => kind !== 'bumper') : all
  }

  private compose(
    kind: ShotKind,
    moment: { kind: Moment; s: number } | null,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
    aspect: number,
  ): Shot | null {
    const span = directing.longest - directing.shortest
    const reach = reachFor(aspect)
    const shot: Shot = {
      kind,
      start: this.clock,
      length: directing.shortest + this.random() * span,
      side: this.random() < 0.5 ? -1 : 1,
      anchor: null,
      angle: (this.random() < 0.5 ? -1 : 1) * (0.7 + this.random() * 0.6),
      radius: directing.orbit.radius * reach,
      rise: directing.track.height,
      moment: moment && this.fits(kind, moment.kind) ? moment.kind : null,
    }
    const enough = directing.shortest + directing.foresight
    const settle = (clear: number) => {
      if (clear < enough) return false
      shot.length = Math.min(shot.length, clear - directing.foresight)
      return true
    }
    const want = this.want(kind, aspect)
    const now: Moving = {
      x: subject.x,
      y: subject.y,
      s: subject.s,
      yaw: subject.yaw,
      speed: subject.speed,
    }
    if (kind === 'follow') return shot
    if (kind === 'track') {
      const { track } = directing
      const portrait = aspect < 1
      const night = this.random() < 0.5 ? [track.front, track.rear] : [track.rear, track.front]
      const bearings = portrait ? [track.rear] : this.dark ? night : [track.side]
      const nearest = portrait || this.dark ? track.far : track.out
      const offset = roadCoordinates(world, subject.x, subject.s).distance
      const inward = (offset > 0 ? -1 : 1) as 1 | -1
      for (const bearing of bearings)
        for (const side of [inward, -inward as 1 | -1])
          for (const rise of this.railed(subject, world, side)
            ? [track.railed]
            : [track.height, track.railed]) {
            shot.angle = bearing
            shot.side = side
            shot.rise = rise
            for (let gap = nearest; gap <= track.farthest; gap += track.back) {
              shot.radius = body.halfWidth + gap
              const view = shotView(shot, now, subject.yaw, world, set, body, 0, aspect, want)
              if (!view || carShare(view, aspect, now, body) < want) continue
              if (settle(this.horizon(shot, subject, world, set, body, aspect))) return shot
              break
            }
          }
      return null
    }
    if (kind === 'orbit') {
      for (let radius = shot.radius; radius >= directing.orbit.least; radius -= 0.9) {
        shot.radius = radius
        if (settle(this.horizon(shot, subject, world, set, body, aspect))) return shot
      }
      return null
    }
    if (kind === 'bumper') {
      shot.length = directing.bumper.longest
      return settle(this.horizon(shot, subject, world, set, body, aspect)) ? shot : null
    }
    if (kind === 'heli')
      return settle(this.horizon(shot, subject, world, set, body, aspect)) ? shot : null
    const speed = Math.max(Math.abs(subject.speed), 4)
    const { roadside } = directing
    const s =
      moment && shot.moment
        ? moment.s + 12
        : subject.s + clamp(speed * roadside.ahead, roadside.nearest, roadside.farthest)
    const road = world.road(s)
    const turn = Math.sign(bendAt(world, s)) || (this.random() < 0.5 ? -1 : 1)
    for (const side of [-turn, turn])
      for (const out of roadside.out)
        for (const rise of roadside.height) {
          const point = roadPoint(road, s, side * (world.roadway.railOffset + out))
          const y = Math.max(world.surface(point.x, point.s).height + rise, road.y + rise * 0.7)
          if (!cameraClear(world, set, point.x, y, point.s)) continue
          const anchor = { x: point.x, y, s: point.s }
          if (!inSight(world, set, anchor, { x: road.x, y: road.y + 0.8, s })) continue
          const high = rise >= roadside.over
          if (!foregroundClear(set, anchor, { x: road.x, s }, high)) continue
          const approach = s - directing.foreground.reach
          const coming = roadPoint(world.road(approach), approach, 0)
          if (!foregroundClear(set, anchor, coming, high)) continue
          if (!inSight(world, set, anchor, { x: coming.x, y: coming.y + 0.8, s: coming.s }))
            continue
          const arrive = (point.s - subject.s) / speed
          shot.anchor = anchor
          shot.length = clamp(arrive + roadside.after, directing.shortest, directing.longest)
          if (this.watched(shot, subject, world, set, body, aspect)) return shot
        }
    return null
  }

  private watched(
    shot: Shot,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
    aspect: number,
  ) {
    const anchor = shot.anchor
    if (!anchor) return false
    const offset = roadCoordinates(world, subject.x, subject.s).distance
    const want = this.want(shot.kind, aspect)
    const { cover } = directing
    let index = 0
    for (let later = 0; later <= shot.length; later += directing.foresight, index++) {
      const car = this.predict(subject, world, offset, later)
      if (
        later >= directing.roadside.empty &&
        !inSight(world, set, anchor, { x: car.x, y: car.y + 0.8, s: car.s })
      )
        return false
      if (index % 4) continue
      const view = shotView(shot, car, car.yaw, world, set, body, later, aspect, want)
      if (!view) return false
      const limit = coverLimit(view, car, body, shot.kind)
      if (frameCover(view, aspect, world, set, limit, cover.coarse) > cover.plan) return false
    }
    return true
  }

  private fits(kind: ShotKind, moment: Moment) {
    if (moment === 'overtake') return kind === 'track' || kind === 'bumper' || kind === 'heli'
    if (moment === 'tunnel') return kind === 'bumper' || kind === 'track' || kind === 'roadside'
    if (moment === 'crest') return kind === 'roadside' || kind === 'bumper' || kind === 'heli'
    return kind === 'roadside' || kind === 'heli' || kind === 'track'
  }

  private pose(
    shot: Shot,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
    aspect: number,
    dt: number,
  ) {
    const age = this.clock - shot.start
    const rate = turning[shot.kind]
    if (rate === undefined) this.heading = subject.yaw
    else
      this.heading +=
        angleDifference(subject.yaw, this.heading) * (dt > 0 ? 1 - Math.exp(-rate * dt) : 1)
    const car: Moving = {
      x: subject.x,
      y: subject.y,
      s: subject.s,
      yaw: subject.yaw,
      speed: subject.speed,
    }
    const want = this.want(shot.kind, aspect)
    const least =
      shot.kind === 'track'
        ? body.halfWidth + directing.track.least
        : shot.kind === 'orbit'
          ? directing.orbit.least
          : shot.radius
    if (shot.kind === 'follow') {
      const view = shotView(shot, car, this.heading, world, set, body, age, aspect, want)
      return view ? this.place(view, shot, dt) : false
    }
    const floor = this.floor(shot.kind, aspect)
    const checking = this.clock >= this.covered
    if (checking) this.covered = this.clock + directing.cover.every
    let view: View | null = null
    for (;;) {
      const candidate = shotView(shot, car, this.heading, world, set, body, age, aspect, want)
      if (
        candidate &&
        cameraClear(world, set, candidate.x, candidate.y, candidate.s) &&
        (floor <= 0 || carShare(candidate, aspect, car, body) >= floor) &&
        (aspect >= 1 ||
          (shot.kind !== 'heli' && shot.kind !== 'roadside') ||
          carSpan(candidate, aspect, car, body) >= directing.framing.least) &&
        (!checking ||
          frameCover(candidate, aspect, world, set, coverLimit(candidate, car, body, shot.kind)) <=
            directing.cover.most)
      ) {
        view = candidate
        break
      }
      if (shot.radius - directing.squeeze < least) break
      shot.radius -= directing.squeeze
    }
    if (!view) return false
    return this.place(view, shot, dt)
  }

  private place(view: View, shot: Shot, dt: number) {
    this.position.set(view.x, view.y, -view.s)
    this.aim.set(view.tx, view.ty, -view.ts)
    if (shot.kind === 'bumper' && dt > 0) this.target.lerp(this.aim, 1 - Math.exp(-8 * dt))
    else this.target.copy(this.aim)
    this.fov = view.fov
    return true
  }
}
