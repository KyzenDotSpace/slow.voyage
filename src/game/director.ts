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
  track: { out: 2.3, least: 0.9, lead: 0.6, height: 0.55, railed: 1.85, look: 4, fov: 50, turn: 5 },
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
  },
  heli: { back: 24, up: 14, out: 8, fov: 44, turn: 0.9, above: 7, over: 3, look: 14 },
  bumper: { forward: 0.35, height: 0.62, look: 42, fov: 72 },
  orbit: { radius: 7.5, least: 4.8, height: 2, rate: 0.13, fov: 46, turn: 4 },
  foresight: 0.5,
  follow: { back: 8, up: 2.6, fov: 58 },
  portrait: 0.9,
  foreground: { reach: 45, step: 1.5, camera: 1, cone: 0.3, widest: 3, line: 0.25, tiles: 6 },
  step: 0.5,
  widest: 96,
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
      if (Math.hypot(trunk.x - x, trunk.s - s) < trunk.radius * 2 && y < trunk.top) return false
    }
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
  const { track } = directing
  const a = across(car.yaw)
  const out = (body.halfWidth + shot.radius) * shot.side
  const x = car.x + f.x * track.lead + a.x * out
  const s = car.s + f.s * track.lead + a.s * out
  return { x, y: Math.max(world.surface(x, s).height, car.y) + shot.rise, s }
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

export class Director {
  readonly position = new THREE.Vector3()
  readonly target = new THREE.Vector3()
  fov = 50
  cut = false
  shot: Shot | null = null
  cuts = 0
  private clock = 0
  private random: () => number
  private passing = false
  private spent = Number.NEGATIVE_INFINITY
  private pending: { kind: Moment; s: number } | null = null
  private marked = Number.NEGATIVE_INFINITY
  private last: ShotKind | null = null
  private heading = 0
  private aim = new THREE.Vector3()

  constructor(seed = 1) {
    this.random = seeded(seed)
  }

  reset() {
    this.shot = null
    this.passing = false
    this.pending = null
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

  private predict(subject: DirectorSubject, world: DirectedWorld, offset: number, later: number) {
    if (later <= 0) return { x: subject.x, y: subject.y, s: subject.s, yaw: subject.yaw }
    const s = subject.s + subject.speed * later
    const road = world.road(s)
    const point = roadPoint(road, s, offset)
    return { x: point.x, y: world.surface(point.x, point.s).height, s: point.s, yaw: road.yaw }
  }

  private railed(subject: DirectorSubject, world: DirectedWorld, side: number) {
    const along = (subject.speed || 1) * directing.longest
    const roadSide = side * (Math.cos(subject.yaw) >= 0 ? 1 : -1)
    for (let d = 0; Math.abs(d) <= Math.abs(along); d += Math.sign(along) * 10)
      if (guardrailAt(world, subject.s + d, roadSide)) return true
    return false
  }

  private horizon(
    shot: Shot,
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    body: Footprint,
  ) {
    const offset = roadCoordinates(world, subject.x, subject.s).distance
    for (let later = 0; later <= directing.longest; later += directing.foresight) {
      const car = this.predict(subject, world, offset, later)
      const spot = shotSpot(shot, car, world, body, later)
      if (!cameraClear(world, set, spot.x, spot.y, spot.s)) return later
      if (shot.kind === 'heli' && underRoof(world, car.s)) return later
    }
    return Number.POSITIVE_INFINITY
  }

  frame(
    subject: DirectorSubject,
    world: DirectedWorld,
    set: CollisionSet,
    phase: OvertakePhase,
    body: Footprint,
    aspect: number,
    elapsed: number,
  ) {
    const dt = clamp(Number.isFinite(elapsed) ? elapsed : 0, 0, directing.step)
    this.cut = false
    this.clock += dt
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
      if (!this.pose(shot, subject, world, set, body, aspect, 0)) continue
      this.shot = shot
      this.last = kind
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
    return [...order, ...shuffled(['track', 'bumper', 'roadside']), 'heli', 'follow'] as ShotKind[]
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
    const reach = Math.max(1, directing.portrait / Math.max(aspect, 0.1))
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
    if (kind === 'follow') return shot
    if (kind === 'track') {
      shot.radius = directing.track.out
      const offset = roadCoordinates(world, subject.x, subject.s).distance
      const inward = (offset > 0 ? -1 : 1) as 1 | -1
      for (const side of [inward, -inward as 1 | -1]) {
        shot.side = side
        shot.rise = this.railed(subject, world, side)
          ? directing.track.railed
          : directing.track.height
        if (settle(this.horizon(shot, subject, world, set, body))) return shot
      }
      return null
    }
    if (kind === 'orbit') {
      for (let radius = shot.radius; radius >= directing.orbit.least; radius -= 0.9) {
        shot.radius = radius
        if (settle(this.horizon(shot, subject, world, set, body))) return shot
      }
      return null
    }
    if (kind === 'bumper')
      return settle(this.horizon(shot, subject, world, set, body)) ? shot : null
    if (kind === 'heli') {
      for (let later = 0; later <= directing.longest; later += directing.foresight)
        if (underRoof(world, subject.s + subject.speed * later)) return settle(later) ? shot : null
      return shot
    }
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
          if (!inSight(world, set, anchor, { x: subject.x, y: subject.y + 0.8, s: subject.s }))
            continue
          const arrive = (point.s - subject.s) / speed
          shot.anchor = anchor
          shot.length = clamp(
            arrive + roadside.after * reach,
            directing.shortest,
            directing.longest,
          )
          return shot
        }
    return null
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
    const reach = Math.max(1, directing.portrait / Math.max(aspect, 0.1))
    const sx = subject.x
    const ss = subject.s
    const sy = subject.y
    const age = this.clock - shot.start
    const settle = (rate: number) => {
      this.heading +=
        angleDifference(subject.yaw, this.heading) * (dt > 0 ? 1 - Math.exp(-rate * dt) : 1)
      return this.heading
    }
    const look = (x: number, y: number, s: number) => this.target.set(x, y, -s)
    const place = (spot: { x: number; y: number; s: number }) => {
      if (!cameraClear(world, set, spot.x, spot.y, spot.s)) return false
      this.position.set(spot.x, spot.y, -spot.s)
      return true
    }
    let fov = 50
    const squeeze = (yaw: number, least: number) => {
      for (; shot.radius >= least; shot.radius -= directing.squeeze)
        if (place(shotSpot(shot, { x: sx, y: sy, s: ss, yaw }, world, body, age))) return true
      return false
    }
    if (shot.kind === 'track') {
      const { track } = directing
      const heading = settle(track.turn)
      if (!squeeze(heading, track.least)) return false
      const f = forward(heading)
      const lead = track.look / (reach * reach)
      look(sx + f.x * lead, sy + 0.55, ss + f.s * lead)
      fov = track.fov
    } else if (shot.kind === 'orbit') {
      if (!squeeze(settle(directing.orbit.turn), directing.orbit.least)) return false
      look(sx, sy + 0.7, ss)
      fov = directing.orbit.fov
    } else if (shot.kind === 'bumper') {
      const { bumper } = directing
      if (!place(shotSpot(shot, { x: sx, y: sy, s: ss, yaw: subject.yaw }, world, body, age)))
        return false
      const offset = roadCoordinates(world, sx, ss).distance
      const ahead = ss + bumper.look * Math.sign(subject.speed || 1)
      const point = roadPoint(world.road(ahead), ahead, offset)
      this.aim.set(point.x, point.y + 0.9, -point.s)
      if (dt > 0) this.target.lerp(this.aim, 1 - Math.exp(-8 * dt))
      else this.target.copy(this.aim)
      fov = bumper.fov
    } else if (shot.kind === 'roadside') {
      const anchor = shot.anchor
      if (!anchor) return false
      const { roadside } = directing
      this.position.set(anchor.x, anchor.y, -anchor.s)
      const f = forward(subject.yaw)
      const lead = Math.abs(subject.speed) * roadside.lead
      const tx = sx + f.x * lead
      const ts = ss + f.s * lead
      look(tx, sy + 0.6, ts)
      const distance = Math.hypot(anchor.x - tx, anchor.y - sy, anchor.s - ts)
      fov = clamp(
        THREE.MathUtils.radToDeg(2 * Math.atan2(roadside.frame * reach, distance)),
        roadside.tightest,
        roadside.widest,
      )
    } else if (shot.kind === 'heli') {
      if (underRoof(world, ss)) return false
      const { heli } = directing
      const heading = settle(heli.turn)
      const f = forward(heading)
      const a = across(heading)
      const back = heli.back * reach
      const x = sx - f.x * back + a.x * heli.out * shot.side
      const s = ss - f.s * back + a.s * heli.out * shot.side
      let y = sy + heli.up
      y = Math.max(y, world.surface(x, s).height + heli.above)
      for (const trunk of set.trunks(s, x)) {
        const reachOut = canopy(trunk) + directing.clearance
        if (Math.hypot(trunk.x - x, trunk.s - s) < reachOut) y = Math.max(y, trunk.top + heli.over)
      }
      for (let i = 1; i < directing.sight; i++) {
        const t = i / directing.sight
        const ground = world.surface(sx + (x - sx) * t, ss + (s - ss) * t).height + 1
        const lift = (ground - (sy + (y - sy) * t)) / t
        if (lift > 0) y += lift
      }
      if (!place({ x, y, s })) return false
      look(sx + f.x * heli.look, sy, ss + f.s * heli.look)
      fov = heli.fov
    } else {
      const { follow } = directing
      const f = forward(settle(3))
      const x = sx - f.x * follow.back * reach
      const s = ss - f.s * follow.back * reach
      this.position.set(x, Math.max(world.surface(x, s).height + 1.2, sy + follow.up), -s)
      look(sx + f.x * 6, sy + 0.8, ss + f.s * 6)
      fov = follow.fov
    }
    const wide = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * reach),
    )
    this.fov = dt > 0 ? damp(this.fov, Math.min(wide, directing.widest), 5, dt) : wide
    return true
  }
}
