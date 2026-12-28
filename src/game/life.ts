import * as THREE from 'three'
import type { Trunk } from './collision'
import { layShade } from './contact-shadow'
import {
  animalGeometry,
  type Creature,
  coats,
  creatureRadius,
  creatureStature,
  outfits,
  personGeometry,
  type Species,
  species,
} from './creatures'
import { farmClearing, farmLayout, farmstead, framePoint } from './farmsteads'
import { fenceLayout, fencePost, fenceStretch } from './fences'
import { heldAhead } from './frontier'
import { garageLayout, garagesNear, keptClear } from './garages'
import { landscapeIds, landscapeProfiles } from './landscapes'
import {
  alarm,
  bulky,
  type Driver,
  type Fate,
  fall,
  fallenPose,
  flee,
  freshFate,
  observed,
  reactionLayout,
  struck,
  type Trail,
  threatened,
} from './reactions'
import { guardrailAt, RoadPose, roadPoint } from './road'
import { chevronPanel, chevronSpots, roadsideLayout } from './roadside'
import { sendFirst } from './send-first'
import { villageClearing } from './shores'
import type { CryVoice } from './sound-design'
import { finished, type Steps } from './steps'
import { type LifeLevel, random, type Settings, shoreHeight, type World } from './world'

export function voiceOf(phase: number): CryVoice {
  return Math.floor(phase * 7.3) % 2 ? 'woman' : 'man'
}

export const lifeLayout = {
  slot: 60,
  behind: 150,
  ahead: 420,
  capacity: 40,
  verge: 4.5,
  stride: 44,
  turn: 0.4,
  aside: 14,
  walkers: { quiet: 0.14, lively: 0.46 },
  herds: { quiet: 0.14, lively: 0.34 },
  calmShare: 0.5,
  body: 0.3,
  sign: 0.42,
  railEnd: 3.2,
  joggers: { quiet: 0.08, lively: 0.14 },
  jogPace: [2.5, 3.2],
  farmers: { quiet: 0.4, lively: 0.8 },
  gatekeepers: { quiet: 0.06, lively: 0.15 },
  tendPace: 1.05,
  tendRoam: [1.8, 4.2],
  herdRoom: 12,
  early: 2,
  budget: 0.3,
} as const

export const workwear = {
  shirts: ['#4a5a3a', '#6b4a2e', '#3d4f63', '#8a3b2e', '#5c5c52', '#2f4a5a'],
  trousers: ['#2e3640', '#3a3328', '#4a4a40', '#26282b'],
  sport: ['#d8452b', '#2f6fd1', '#e8e4d8', '#f0c419', '#1f8a5b', '#d23a7a'],
  tights: ['#1a1a1d', '#2b2d33', '#23314a'],
} as const

export type Activity = 'stroll' | 'jog' | 'tend' | 'graze'

export function castKinds(settings: Settings): Creature[] {
  return settings.life === 'none'
    ? []
    : ['person', ...landscapeProfiles[settings.landscape].herds.species]
}

const herdSize: Record<Species, [fewest: number, most: number]> = {
  cow: [4, 8],
  sheep: [5, 10],
  deer: [2, 4],
  horse: [2, 5],
  goat: [3, 6],
  camel: [2, 4],
  elephant: [2, 4],
}

export const walkerDrift = { surge: 0.45, surgeRate: 0.23, weave: 0.16, weaveRate: 0.31 } as const

export interface Member {
  kind: Creature
  along: number
  across: number
  pace: number
  phase: number
  heading: number
  scale: number
  roam: number
  grazer: number
  gait: number
  tints: [THREE.Color, THREE.Color, THREE.Color]
  home?: { x: number; s: number }
}

export interface Plan {
  base: number
  side: number
  walkers: boolean
  activity: Activity
  members: Member[]
  posts: Trunk[]
}

export function walkRange(base: number) {
  return { from: base + 8 - lifeLayout.turn - 1.6, to: base + 8 + lifeLayout.stride + 3.6 }
}

function* walkBlocked(world: World, base: number, side: number): Steps<boolean> {
  const { from, to } = walkRange(base)
  for (let s = from - lifeLayout.railEnd; s <= to + lifeLayout.railEnd; s += 2.5) {
    if (guardrailAt(world, s, side)) return true
    yield
  }
  const reach = garageLayout.apron.u + garageLayout.approach
  for (const garage of garagesNear(world, (from + to) / 2, (to - from) / 2 + reach))
    if (garage.s > from - reach && garage.s < to + reach) return true
  return false
}

function* walkPosts(world: World, base: number, side: number): Steps<Trunk[]> {
  const { from, to } = walkRange(base)
  const posts: Trunk[] = []
  const { chevronSpacing, postSpacing } = roadsideLayout
  for (
    let s = Math.ceil((from - 20) / chevronSpacing) * chevronSpacing;
    s < to + 20;
    s += chevronSpacing
  ) {
    yield
    for (const spot of chevronSpots(world, s, chevronSpacing / 2))
      if (spot.side === side)
        posts.push({
          x: spot.x,
          s: spot.s,
          radius: lifeLayout.sign,
          top: spot.ground + chevronPanel.top,
          material: 'metal',
        })
  }
  const postOffset = roadsideLayout.postOffset + world.roadway.widening
  for (let s = Math.ceil((from - 5) / postSpacing) * postSpacing; s < to + 5; s += postSpacing) {
    yield
    const point = roadPoint(world.road(s), s, side * postOffset)
    posts.push({
      x: point.x,
      s: point.s,
      radius: 0.07,
      top: world.height(point.x, point.s) + roadsideLayout.postHeight,
      material: 'metal',
    })
  }
  return posts
}

const nearby: Trunk[] = []

export function clearOf(
  spot: { x: number; s: number },
  body: number,
  away: { x: number; s: number },
  ...groups: (Iterable<Trunk> | null)[]
) {
  nearby.length = 0
  for (const group of groups)
    if (group)
      for (const solid of group) {
        const reach = solid.radius + body + 2
        if (Math.abs(solid.x - spot.x) < reach && Math.abs(solid.s - spot.s) < reach)
          nearby.push(solid)
      }
  if (!nearby.length) return spot
  const free = (x: number, s: number) => {
    for (const solid of nearby)
      if (Math.hypot(x - solid.x, s - solid.s) < solid.radius + body) return false
    return true
  }
  const startX = spot.x
  const startS = spot.s
  for (let pass = 0; pass < 8; pass++) {
    let moved = false
    for (const solid of nearby) {
      const reach = solid.radius + body
      const dx = spot.x - solid.x
      const ds = spot.s - solid.s
      const gap = Math.hypot(dx, ds)
      if (gap >= reach) continue
      const ax = gap > 1e-4 ? dx / gap : away.x
      const as = gap > 1e-4 ? ds / gap : away.s
      spot.x = solid.x + ax * (reach + 0.004)
      spot.s = solid.s + as * (reach + 0.004)
      moved = true
    }
    if (!moved) return spot
  }
  if (free(spot.x, spot.s)) return spot
  for (let step = 1; step <= 60; step++)
    for (const sign of [1, -1]) {
      const x = startX + away.x * sign * step * 0.1
      const s = startS + away.s * sign * step * 0.1
      if (!free(x, s)) continue
      spot.x = x
      spot.s = s
      return spot
    }
  return spot
}

export interface Placed {
  kind: Creature
  x: number
  y: number
  s: number
  slopeX: number
  slopeS: number
  shade: number
  yaw: number
  step: number
  stride: number
  graze: number
  mood: number
  tip: number
  age: number
  pace: number
  member: Member
}

export interface Knock {
  kind: Creature
  x: number
  s: number
  distance: number
  voice: CryVoice
}

function hashed(index: number, salt: number) {
  let value = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 7, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function ease(value: number) {
  const bounded = Math.max(0, Math.min(1, value))
  return bounded * bounded * (3 - 2 * bounded)
}

export interface Stage {
  has(kind: Creature): boolean
  begin(): void
  place(spot: Placed, dt: number, near: number): void
  rehearse(members: Iterable<Member>): boolean
  end(): void
}

function tender(
  rng: () => number,
  home: { x: number; s: number },
  phase: number,
  index: number,
): Member {
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)] as T
  const [least, most] = lifeLayout.tendRoam
  return {
    kind: 'person',
    along: index * 1.3,
    across: 0,
    pace: lifeLayout.tendPace * (0.85 + rng() * 0.3),
    phase: phase + index * 17.3,
    heading: rng() * Math.PI * 2,
    scale: 0.92 + rng() * 0.14,
    roam: least + rng() * (most - least),
    grazer: 0,
    gait: rng() * Math.PI * 2,
    home: { x: home.x + index * 1.4, s: home.s + index * 0.9 },
    tints: [
      new THREE.Color(pick(workwear.shirts)),
      new THREE.Color(pick(workwear.trousers)),
      new THREE.Color(pick(outfits.skin)),
    ],
  }
}

function* tendSteps(
  world: World,
  slot: number,
  level: Exclude<LifeLevel, 'none'>,
): Steps<Plan | null> {
  const { seed } = world.settings
  const base = slot * lifeLayout.slot
  const end = base + lifeLayout.slot
  const rng = random(seed * 53 + Math.imul(slot, 104729) + 991)
  const farmIndex = Math.floor(base / farmLayout.stretch)
  for (const index of [farmIndex, farmIndex + 1]) {
    yield
    const farm = farmstead(world, index)
    const house = farm?.buildings[0]
    if (!farm || !house || farm.s < base || farm.s >= end) continue
    if (rng() >= lifeLayout.farmers[level]) return null
    const lx = (rng() < 0.5 ? -1 : 1) * (house.length / 2 + 1.5 + rng() * 3)
    const lz = -(house.width / 2 + 2 + rng() * 4)
    const home = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
    const phase = rng() * 200
    const count = rng() < 0.3 ? 2 : 1
    const members = Array.from({ length: count }, (_, member) => tender(rng, home, phase, member))
    return { base, side: farm.side, walkers: false, activity: 'tend', members, posts: [] }
  }
  const { stretch } = fenceLayout
  for (const side of [-1, 1]) {
    const found = fenceStretch(world, base + 1, side)
    if (!found || found.gate === null) continue
    yield
    const hinge = fencePost(world, side, found.gate)
    const latch = fencePost(world, side, found.gate + 1)
    if (!hinge?.gate || !latch?.gate) continue
    const middleS = (hinge.s + latch.s) / 2
    if (middleS < base || middleS >= end || Math.floor(middleS / stretch) !== found.index) continue
    if (rng() >= lifeLayout.gatekeepers[level]) continue
    const road = world.road(middleS)
    const beyond = 1.6 + rng() * 1.2
    const home = {
      x: (hinge.x + latch.x) / 2 + side * Math.cos(road.yaw) * beyond,
      s: middleS + side * Math.sin(road.yaw) * beyond,
    }
    if (world.height(home.x, home.s) < shoreHeight + 0.4) continue
    const member = tender(rng, home, rng() * 200, 0)
    member.roam = 1.2 + rng() * 0.8
    return { base, side, walkers: false, activity: 'tend', members: [member], posts: [] }
  }
  return null
}

export function planSlot(world: World, slot: number, level: LifeLevel): Plan | null {
  return finished(planSteps(world, slot, level))
}

export function* planSteps(world: World, slot: number, level: LifeLevel): Steps<Plan | null> {
  if (level === 'none') return null
  const { landscape, seed, season } = world.settings
  const base = slot * lifeLayout.slot
  const tended = yield* tendSteps(world, slot, level)
  if (tended) return tended
  const rng = random(seed * 31 + slot * 7919 + landscapeIds.indexOf(landscape) * 131 + 17)
  const roll = rng()
  const firstSide = rng() > 0.5 ? 1 : -1
  const walkers =
    lifeLayout.walkers[level] * (world.settings.roadMode === 'calm' ? lifeLayout.calmShare : 1)
  const grazing = lifeLayout.herds[level] * (season === 'winter' ? 0.5 : 1)
  const verge = lifeLayout.verge + world.roadway.widening
  if (roll < walkers) {
    for (const side of [firstSide, -firstSide]) {
      let flat = true
      for (let step = 0; step <= 6 && flat; step++) {
        yield
        const s = base + 6 + (step * (lifeLayout.slot - 12)) / 6
        const road = world.road(s)
        for (const reach of [verge, verge + 2.2]) {
          const point = roadPoint(road, s, side * reach)
          const ground = world.height(point.x, point.s)
          if (Math.abs(ground - road.y) > 0.55 || ground < shoreHeight + 0.4) flat = false
        }
        if (world.guardrail(s, side)) flat = false
      }
      if (!flat || (yield* walkBlocked(world, base, side))) continue
      const jogging = hashed(slot, seed * 13 + 4099) < lifeLayout.joggers[level]
      const grouped = 1 + Math.floor(rng() * rng() * 6.9)
      const count = jogging ? 1 : grouped
      const heading = rng() > 0.5 ? 1 : -1
      const [slowJog, fastJog] = lifeLayout.jogPace
      const amble = 1.15 + rng() * 0.35
      const pace = jogging ? slowJog + (amble - 1.15) * ((fastJog - slowJog) / 0.35) : amble
      const phase = rng() * 200
      const members: Member[] = []
      for (let index = 0; index < count; index++) {
        const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)] as T
        members.push({
          kind: 'person',
          along: Math.floor(index / 3) * (0.9 + rng() * 0.9) + (index % 3) * (0.2 + rng() * 0.6),
          across: verge + (index % 3) * (0.6 + rng() * 0.3),
          pace,
          phase,
          heading,
          scale: 0.92 + rng() * 0.14,
          roam: 0,
          grazer: 0,
          gait: rng() * Math.PI * 2,
          tints: [
            new THREE.Color(pick(jogging ? workwear.sport : outfits.shirts)),
            new THREE.Color(pick(jogging ? workwear.tights : outfits.trousers)),
            new THREE.Color(pick(outfits.skin)),
          ],
        })
      }
      return {
        base,
        side,
        walkers: true,
        activity: jogging ? 'jog' : 'stroll',
        members,
        posts: yield* walkPosts(world, base, side),
      }
    }
    return null
  }
  if (roll < walkers + grazing) {
    const { species: pool, ceiling } = landscapeProfiles[landscape].herds
    const kind = pool[Math.floor(rng() * pool.length)] ?? 'cow'
    for (const side of [firstSide, -firstSide]) {
      const across = 17 + world.roadway.widening + rng() * 16
      const centre = base + lifeLayout.slot / 2
      const road = world.road(centre)
      const home = roadPoint(road, centre, side * across)
      let open = true
      for (const [dx, ds] of [
        [0, 0],
        [9, 0],
        [-9, 0],
        [0, 9],
        [0, -9],
      ] as const) {
        yield
        const here = world.height(home.x + dx, home.s + ds)
        const slope =
          Math.hypot(
            world.height(home.x + dx + 1, home.s + ds) - here,
            world.height(home.x + dx, home.s + ds + 1) - here,
          ) / 1
        if (here < shoreHeight + 0.7 || slope > 0.3) open = false
      }
      const snow = ceiling !== undefined && world.height(home.x, home.s) > ceiling
      if (farmClearing(world, home.x, home.s, lifeLayout.herdRoom)) open = false
      if (!open || snow) continue
      const [fewest, most] = herdSize[kind]
      const count = fewest + Math.floor(rng() * (most - fewest + 1))
      const palette = coats[kind]
      const members: Member[] = []
      for (let index = 0; index < count; index++) {
        const angle = rng() * Math.PI * 2
        const spread = 2 + Math.sqrt(rng()) * 6
        const [coat, patch] = palette[Math.floor(rng() * palette.length)] ?? ['#ffffff', '#ffffff']
        members.push({
          kind,
          along: lifeLayout.slot / 2 + Math.sin(angle) * spread,
          across: across + Math.cos(angle) * spread * side,
          pace: 0.5 + rng() * 0.4,
          phase: rng() * 100,
          heading: rng() * Math.PI * 2,
          scale: 0.88 + rng() * 0.22,
          roam: 1.5 + rng() * 2.5,
          grazer: kind === 'elephant' ? 0.12 : rng() < 0.78 ? 1 : 0.15,
          gait: 0,
          tints: [new THREE.Color(coat), new THREE.Color(patch), new THREE.Color(coat)],
        })
      }
      let trespassing = false
      for (const member of members) {
        yield
        trespassing = onForecourt(world, base, side, member)
        if (trespassing) break
      }
      if (trespassing) continue
      return { base, side, walkers: false, activity: 'graze', members, posts: [] }
    }
  }
  return null
}

function onForecourt(world: World, base: number, side: number, member: Member) {
  const s = base + member.along
  const centre = roadPoint(world.road(s), s, side * member.across)
  const reach = member.roam + creatureRadius[member.kind]
  for (const [dx, ds] of [
    [0, 0],
    [reach, 0],
    [-reach, 0],
    [0, reach],
    [0, -reach],
  ] as const)
    if (
      keptClear(world, centre.x + dx, centre.s + ds) ||
      villageClearing(world, centre.x + dx, centre.s + ds)
    )
      return true
  return false
}

export const wanderLayout = {
  nearest: 0.55,
  sweep: 2.4,
  swing: 0.9,
  curl: 0.33,
  share: 0.6,
  ramp: 0.2,
  chords: 16,
}

type Roamer = Pick<Member, 'phase' | 'roam' | 'heading' | 'pace'>

function wanderRest(member: Roamer, index: number) {
  const angle =
    member.heading +
    index * wanderLayout.sweep +
    (hashed(index, Math.floor(member.phase * 97)) - 0.5) * wanderLayout.swing
  const reach =
    member.roam *
    (wanderLayout.nearest +
      (1 - wanderLayout.nearest) * hashed(index, Math.floor(member.phase * 31) + 3))
  return { x: Math.cos(angle) * reach, s: Math.sin(angle) * reach }
}

function wanderFace(member: Roamer, index: number) {
  const from = wanderRest(member, index - 1)
  const to = wanderRest(member, index + 1)
  const span = Math.hypot(to.x - from.x, to.s - from.s) || 1
  return { x: (to.x - from.x) / span, s: (to.s - from.s) / span }
}

function trackAt(track: Track, t: number, along: boolean) {
  const { from, to } = track
  const r = 1 - t
  return along
    ? r * r * r * from.s + 3 * r * r * t * track.as + 3 * r * t * t * track.bs + t * t * t * to.s
    : r * r * r * from.x + 3 * r * r * t * track.ax + 3 * r * t * t * track.bx + t * t * t * to.x
}

class Track {
  readonly from: { x: number; s: number }
  readonly to: { x: number; s: number }
  readonly leave: { x: number; s: number }
  readonly arrive: { x: number; s: number }
  readonly ax: number
  readonly as: number
  readonly bx: number
  readonly bs: number
  readonly marks = new Float64Array(wanderLayout.chords + 1)
  readonly phase: number
  readonly roam: number
  readonly heading: number

  constructor(
    member: Roamer,
    readonly cycle: number,
  ) {
    this.phase = member.phase
    this.roam = member.roam
    this.heading = member.heading
    const from = wanderRest(member, cycle - 1)
    const to = wanderRest(member, cycle)
    const leave = wanderFace(member, cycle - 1)
    const arrive = wanderFace(member, cycle)
    const curl = Math.hypot(to.x - from.x, to.s - from.s) * wanderLayout.curl
    this.from = from
    this.to = to
    this.leave = leave
    this.arrive = arrive
    this.ax = from.x + leave.x * curl
    this.as = from.s + leave.s * curl
    this.bx = to.x - arrive.x * curl
    this.bs = to.s - arrive.s * curl
    let lastX = from.x
    let lastS = from.s
    for (let chord = 1; chord <= wanderLayout.chords; chord++) {
      const x = trackAt(this, chord / wanderLayout.chords, false)
      const s = trackAt(this, chord / wanderLayout.chords, true)
      this.marks[chord] = (this.marks[chord - 1] ?? 0) + Math.hypot(x - lastX, s - lastS)
      lastX = x
      lastS = s
    }
  }
}

const tracks = new WeakMap<Roamer, Track>()

function trackOf(member: Roamer, cycle: number) {
  const known = tracks.get(member)
  if (
    known &&
    known.cycle === cycle &&
    known.phase === member.phase &&
    known.roam === member.roam &&
    known.heading === member.heading
  )
    return known
  const track = new Track(member, cycle)
  tracks.set(member, track)
  return track
}

export function wander(member: Roamer, time: number) {
  const period = 13 + (member.phase % 9)
  const clock = time / period + member.phase
  const cycle = Math.floor(clock)
  const part = clock - cycle
  const track = trackOf(member, cycle)
  const { from, to, leave, arrive, ax, as, bx, bs, marks } = track
  const length = marks[wanderLayout.chords] ?? 0
  const ramp = wanderLayout.ramp
  const share = Math.min(wanderLayout.share, length / (member.pace * (1 - ramp)) / period)
  const stage = share > 0 ? part / share : 1
  if (stage >= 1)
    return {
      x: to.x,
      s: to.s,
      headX: arrive.x,
      headS: arrive.s,
      speed: 0,
      travelled: length,
      length,
      share,
      part,
      cycle,
    }
  const edge = ramp * (1 - ramp)
  const glide =
    stage < ramp
      ? (stage * stage) / (2 * edge)
      : stage > 1 - ramp
        ? 1 - ((1 - stage) * (1 - stage)) / (2 * edge)
        : (stage - ramp / 2) / (1 - ramp)
  const rate =
    (stage < ramp ? stage / edge : stage > 1 - ramp ? (1 - stage) / edge : 1 / (1 - ramp)) /
    (share * period)
  const travelled = glide * length
  let chord = 0
  while (chord < wanderLayout.chords - 1 && (marks[chord + 1] ?? 0) < travelled) chord++
  const before = marks[chord] ?? 0
  const piece = (marks[chord + 1] ?? before) - before
  const t = (chord + (piece > 0 ? (travelled - before) / piece : 0)) / wanderLayout.chords
  const r = 1 - t
  const slopeX = 3 * r * r * (ax - from.x) + 6 * r * t * (bx - ax) + 3 * t * t * (to.x - bx)
  const slopeS = 3 * r * r * (as - from.s) + 6 * r * t * (bs - as) + 3 * t * t * (to.s - bs)
  const steep = Math.hypot(slopeX, slopeS)
  return {
    x: trackAt(track, t, false),
    s: trackAt(track, t, true),
    headX: steep > 1e-6 ? slopeX / steep : leave.x,
    headS: steep > 1e-6 ? slopeS / steep : leave.s,
    speed: length * rate,
    travelled,
    length,
    share,
    part,
    cycle,
  }
}

export function stroll(travelled: number) {
  const span = lifeLayout.stride
  const turn = lifeLayout.turn
  const arc = Math.PI * turn
  const lap = (span + arc) * 2
  const lapse = ((travelled % lap) + lap) % lap
  if (lapse < span) return { along: lapse, out: 0, headAlong: 1, headOut: 0 }
  if (lapse < span + arc) {
    const angle = (lapse - span) / turn
    return {
      along: span + Math.sin(angle) * turn,
      out: (1 - Math.cos(angle)) * turn,
      headAlong: Math.cos(angle),
      headOut: Math.sin(angle),
    }
  }
  if (lapse < span * 2 + arc)
    return { along: span * 2 + arc - lapse, out: turn * 2, headAlong: -1, headOut: 0 }
  const angle = (lapse - span * 2 - arc) / turn
  return {
    along: -Math.sin(angle) * turn,
    out: (1 + Math.cos(angle)) * turn,
    headAlong: -Math.cos(angle),
    headOut: -Math.sin(angle),
  }
}

const underfoot = new RoadPose()

export function placeMember(
  world: World,
  plan: Plan,
  member: Member,
  time: number,
  car: { x: number; s: number },
  solids: ((s: number, x: number) => Iterable<Trunk>) | null = null,
): Placed {
  if (member.kind === 'person' && member.home) {
    const path = wander(member, time)
    const point = { x: member.home.x + path.x, s: member.home.s + path.s }
    clearOf(
      point,
      lifeLayout.body * member.scale,
      { x: path.headS, s: -path.headX },
      solids ? solids(point.s, point.x) : null,
    )
    const ground = world.surface(point.x, point.s)
    return {
      kind: 'person',
      x: point.x,
      y: ground.height,
      s: point.s,
      slopeX: ground.slopeX,
      slopeS: ground.slopeS,
      shade: 0,
      yaw: Math.atan2(path.headX, -path.headS),
      step: path.cycle * 7 + path.travelled * 2.6,
      stride: path.speed > 0 ? 0.62 * Math.min(1, path.speed / (member.pace * 0.6)) : 0,
      graze: 0,
      mood: 0,
      tip: 0,
      age: 0,
      pace: path.speed,
      member,
    }
  }
  if (member.kind === 'person') {
    const surgeAt = time * walkerDrift.surgeRate + member.gait
    const surge = Math.sin(surgeAt) * walkerDrift.surge
    const pace = member.pace + Math.cos(surgeAt) * walkerDrift.surge * walkerDrift.surgeRate
    const travelled = time * member.pace + member.phase + surge
    const walk = stroll(travelled - member.along)
    const s = plan.base + 8 + walk.along
    const road = world.road(s, underfoot)
    const out =
      member.across +
      walk.out +
      Math.sin(time * walkerDrift.weaveRate + member.gait * 1.7) * walkerDrift.weave
    const centre = roadPoint(road, s, plan.side * out)
    const near = Math.hypot(centre.x - car.x, centre.s - car.s)
    const aside = ease(1 - near / lifeLayout.aside) * 1.3
    const point = roadPoint(road, s, plan.side * (out + aside))
    const sin = Math.sin(road.yaw)
    const cos = Math.cos(road.yaw)
    const headX = -sin * walk.headAlong + plan.side * cos * walk.headOut
    const headS = cos * walk.headAlong + plan.side * sin * walk.headOut
    clearOf(
      point,
      lifeLayout.body * member.scale,
      { x: plan.side * cos, s: plan.side * sin },
      plan.posts,
      solids ? solids(point.s, point.x) : null,
    )
    const ground = world.surface(point.x, point.s)
    return {
      kind: 'person',
      x: point.x,
      y: ground.height + Math.abs(Math.sin(travelled * 2.6)) * 0.022,
      s: point.s,
      slopeX: ground.slopeX,
      slopeS: ground.slopeS,
      shade: 0,
      yaw: Math.atan2(headX, -headS),
      step: travelled * 2.6,
      stride: 0.62,
      graze: 0,
      mood: 0,
      tip: 0,
      age: 0,
      pace,
      member,
    }
  }
  const s = plan.base + member.along
  const home = roadPoint(world.road(s, underfoot), s, plan.side * member.across)
  const path = wander(member, time)
  const x = home.x + path.x
  const along = home.s + path.s
  const ground = world.surface(x, along)
  return {
    kind: member.kind,
    x,
    y: ground.height,
    s: along,
    slopeX: ground.slopeX,
    slopeS: ground.slopeS,
    shade: 0,
    yaw: Math.atan2(path.headX, -path.headS),
    step: (path.cycle * 7 + path.travelled * 3.2) * 1.6,
    stride:
      path.speed > 0
        ? 0.42 * Math.min(1, path.speed / (member.pace * 0.6))
        : 0.035 * Math.max(0, Math.sin(time * 0.7 + member.phase * 3)),
    graze:
      member.grazer *
      ease((path.part - path.share - 0.06) / 0.12) *
      (1 - ease((path.part - 0.86) / 0.1)) *
      (0.9 + 0.1 * Math.sin(time * 2.6 + member.phase * 5)),
    mood: 0,
    tip: 0,
    age: 0,
    pace: path.speed,
    member,
  }
}

const poseVertex = `
attribute vec4 rig;
attribute vec2 knee;
attribute float dye;
attribute vec4 gait;
attribute vec3 tintA;
attribute vec3 tintB;
attribute vec3 tintC;
vec3 lifeTurn(vec3 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}
vec3 lifePose(vec3 v, float place) {
  float fold = max(0.0, cos(gait.x) * rig.z) * gait.y * 1.25 * knee.y;
  vec3 kneeAt = vec3(0.0, knee.x, rig.y) * place;
  v = lifeTurn(v - kneeAt, fold) + kneeAt;
  vec3 pivot = vec3(0.0, rig.x, rig.y) * place;
  return lifeTurn(v - pivot, -sin(gait.x) * gait.y * rig.z + gait.z * rig.w) + pivot;
}
`

function lifeMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${poseVertex}`)
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vColor.rgb *= dye < 0.5 ? vec3(1.0) : dye < 1.5 ? tintA : dye < 2.5 ? tintB : tintC;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = lifePose(objectNormal, 0.0);',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = lifePose(transformed, 1.0);',
      )
  }
  material.customProgramCacheKey = () => 'roadside-life'
  return material
}

class Troupe {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  gait: THREE.InstancedBufferAttribute
  tints: THREE.InstancedBufferAttribute[]
  constructor(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) {
    const capacity = lifeLayout.capacity
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    this.gait.setUsage(THREE.DynamicDrawUsage)
    this.tints = ['tintA', 'tintB', 'tintC'].map((name) => {
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
      attribute.setUsage(THREE.DynamicDrawUsage)
      geometry.setAttribute(name, attribute)
      return attribute
    })
    geometry.setAttribute('gait', this.gait)
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }
}

function stains() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    const rng = random(907)
    for (let blot = 0; blot < 26; blot++) {
      const angle = rng() * Math.PI * 2
      const reach = blot < 6 ? rng() * 10 : 14 + rng() * 34
      const size = blot < 6 ? 26 + rng() * 14 : 3 + rng() * 11
      const x = 64 + Math.cos(angle) * reach
      const y = 64 + Math.sin(angle) * reach
      const fade = context.createRadialGradient(x, y, size * 0.35, x, y, size)
      fade.addColorStop(0, 'rgba(255, 255, 255, 1)')
      fade.addColorStop(1, 'rgba(255, 255, 255, 0)')
      context.fillStyle = fade
      context.fillRect(x - size, y - size, size * 2, size * 2)
    }
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: '#3a0504',
      roughness: 0.7,
      alphaMap: new THREE.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    }),
    reactionLayout.stains,
  )
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}

function contactShade() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    const fade = context.createRadialGradient(32, 32, 4, 32, 32, 32)
    fade.addColorStop(0, 'rgba(255, 255, 255, 1)')
    fade.addColorStop(0.6, 'rgba(255, 255, 255, 0.5)')
    fade.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.fillStyle = fade
    context.fillRect(0, 0, 64, 64)
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#0a100a',
      alphaMap: new THREE.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    lifeLayout.capacity * 4,
  )
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}

export class Life {
  group = new THREE.Group()
  private shade = contactShade()
  private stain = stains()
  private fates = new Map<Member, Fate>()
  private trails = new Map<Member, Trail>()
  private scare: { x: number; s: number; until: number } | null = null
  private pace = 0
  knocks: Knock[] = []
  startled: { voice: CryVoice; distance: number; x: number; s: number }[] = []
  stage: Stage | null = null
  shadeAt: ((x: number, s: number) => number) | null = null
  solids: ((s: number, x: number) => Iterable<Trunk>) | null = null
  private clock = 0
  wall = Number.NEGATIVE_INFINITY
  placed: Placed[] = []
  private material = lifeMaterial()
  private troupes = new Map<Creature, Troupe>()
  private plans = new Map<number, Plan | null>()
  private ahead: { slot: number; steps: Steps<Plan | null> } | null = null
  private rehearsed: boolean | null = null
  private company: Member[] = []
  private key = ''
  private pose = new THREE.Object3D()
  private lie = new THREE.Matrix4()
  constructor(private world: World) {
    for (const kind of ['person', ...species] as const)
      this.troupes.set(
        kind,
        new Troupe(kind === 'person' ? personGeometry() : animalGeometry(kind), this.material),
      )
    for (const troupe of this.troupes.values()) this.group.add(troupe.mesh)
    this.group.add(this.shade, this.stain)
  }
  update(
    settings: Settings,
    car: Driver,
    time: number,
    daytime: boolean,
    calm: boolean,
    horn = false,
  ) {
    const key = `${this.world.course}/${settings.season}/${settings.life}`
    if (key !== this.key) {
      this.key = key
      this.plans.clear()
      this.ahead = null
      this.rehearsed = null
      this.fates.clear()
      this.trails.clear()
      this.scare = null
    }
    this.knocks.length = 0
    this.startled.length = 0
    this.pace = car.speed
    let stained = 0
    const scare = this.scare && time < this.scare.until ? this.scare : null
    this.placed.length = 0
    const dt = Math.max(0, Math.min(0.1, time - this.clock))
    this.clock = time
    this.stage?.begin()
    const anchor = Math.round(car.s)
    this.group.position.z = -anchor
    const counts = new Map<Creature, number>()
    if (settings.life !== 'none') {
      const first = Math.max(
        Math.floor((car.s - lifeLayout.behind) / lifeLayout.slot),
        Math.ceil(this.wall / lifeLayout.slot),
      )
      const last = Math.floor((car.s + lifeLayout.ahead) / lifeLayout.slot)
      this.plans.forEach((plan, slot) => {
        if (slot >= first - 4 && slot <= last + 4) return
        this.plans.delete(slot)
        for (const member of plan?.members ?? []) {
          this.fates.delete(member)
          this.trails.delete(member)
        }
      })
      for (let slot = first; slot <= last; slot++) {
        let plan = this.plans.get(slot)
        if (plan === undefined) plan = this.settlePlan(slot, settings.life)
        if (!plan || !this.outside(plan, daytime && calm)) continue
        for (const member of plan.members) {
          const troupe = this.troupes.get(member.kind)
          const index = counts.get(member.kind) ?? 0
          if (!troupe || index >= lifeLayout.capacity) continue
          const spot = placeMember(this.world, plan, member, time, car, this.solids)
          const reach = creatureRadius[member.kind] * member.scale
          let fate = this.fates.get(member)
          const near = Math.hypot(spot.x - car.x, spot.s - car.s)
          if (
            fate?.fallen &&
            time - fate.fallen.at > reactionLayout.mourn &&
            near > reactionLayout.apart
          ) {
            this.fates.delete(member)
            this.trails.delete(member)
            fate = undefined
          }
          if (fate && !fate.fallen) {
            spot.x += fate.dx
            spot.s += fate.ds
          }
          if (!fate?.fallen) spot.s = heldAhead(this.wall, spot.s)
          if (!fate?.fallen && near < 70) {
            const who = {
              kind: member.kind,
              x: spot.x,
              s: spot.s,
              radius: reach,
              top: spot.y + creatureStature[member.kind] * member.scale,
            }
            const wits = reactionLayout.notice * (0.5 + hashed(Math.floor(member.phase * 53), 5))
            if (struck(car, who)) {
              this.fateOf(member).fallen = fall(
                car,
                spot.x,
                spot.s,
                spot.yaw,
                time,
                bulky(member.kind),
              )
              this.knocks.push({
                kind: member.kind,
                x: spot.x,
                s: spot.s,
                distance: near,
                voice: voiceOf(member.phase),
              })
              this.scare = { x: spot.x, s: spot.s, until: time + 0.25 }
            } else {
              let fresh = false
              if (horn && near < reactionLayout.horn)
                fresh =
                  alarm(this.fateOf(member), time, reactionLayout.fleeTime, wits * 1.6) || fresh
              if (scare && Math.hypot(spot.x - scare.x, spot.s - scare.s) < reactionLayout.alarm)
                fresh =
                  alarm(this.fateOf(member), time, reactionLayout.alarmTime, wits * 2.2) || fresh
              if (threatened(car, who))
                alarm(this.fateOf(member), time, reactionLayout.dodgeTime, wits)
              if (fresh && member.kind === 'person')
                this.startled.push({
                  voice: voiceOf(member.phase),
                  distance: near,
                  x: spot.x,
                  s: spot.s,
                })
            }
            fate = this.fates.get(member)
          }
          if (fate?.fallen) {
            const down = fallenPose(fate.fallen, time)
            spot.x = down.x
            spot.s = down.s
            const rest = this.world.surface(down.x, down.s)
            spot.y = rest.height + down.lift
            spot.slopeX = rest.slopeX
            spot.slopeS = rest.slopeS
            spot.yaw = fate.fallen.yaw
            spot.mood = 2
            spot.tip = down.tip
            spot.age = down.age
            spot.stride = spot.graze = 0
            if (settings.blood && down.pool > 0 && stained < reactionLayout.stains) {
              const size = (0.9 + reach * 2.2) * Math.sqrt(down.pool)
              const lie = reach * 2.6
              this.pose.position.set(
                spot.x - Math.sin(spot.yaw) * lie,
                this.world.surface(spot.x, spot.s).height + 0.04,
                anchor - spot.s + Math.cos(spot.yaw) * lie,
              )
              this.pose.rotation.set(0, member.phase * 9, 0)
              this.pose.scale.set(size, 1, size)
              this.pose.updateMatrix()
              this.stain.setMatrixAt(stained++, this.pose.matrix)
            }
          } else if (fate) {
            const road = this.world.road(spot.s)
            const inner = roadPoint(road, spot.s, 0)
            const outer = roadPoint(road, spot.s, plan.side)
            const beforeX = fate.dx
            const beforeS = fate.ds
            const pace = flee(
              fate,
              member.kind,
              car,
              spot.x,
              spot.s,
              { x: outer.x - inner.x, s: outer.s - inner.s },
              time,
              dt,
            )
            const x = spot.x + fate.dx - beforeX
            const along = spot.s + fate.ds - beforeS
            const ground = this.world.surface(x, along).height
            if (ground < shoreHeight + 0.25) {
              fate.dx = beforeX
              fate.ds = beforeS
            } else if (pace !== 0) {
              spot.x = x
              spot.s = along
            }
            if (fate.dx !== 0 || fate.ds !== 0) {
              const stand = this.world.surface(spot.x, spot.s)
              spot.y = stand.height
              spot.slopeX = stand.slopeX
              spot.slopeS = stand.slopeS
            }
            const alert = time < fate.until + 2
            const turned = fate.headX !== 0 || fate.headS !== 0
            if (Math.abs(pace) > reactionLayout.creep) {
              const seen = observed(this.trails.get(member), spot.x, spot.s, time)
              const speed = seen?.speed ?? Math.abs(pace)
              fate.stride += speed * dt * 2.4
              if (seen && seen.speed > reactionLayout.creep)
                spot.yaw = Math.atan2(seen.headX, -seen.headS)
              else if (turned) spot.yaw = Math.atan2(fate.headX, -fate.headS)
              spot.step = fate.stride
              spot.stride = pace > 0 ? 0.95 : 0.6
              spot.graze = 0
              spot.mood = pace > 1.5 ? 1 : 0
              spot.pace = speed
            } else if (alert) {
              spot.graze = 0
              if (turned && spot.pace < reactionLayout.creep)
                spot.yaw = Math.atan2(fate.headX, -fate.headS)
            }
            const trail = this.trails.get(member)
            if (trail) {
              trail.x = spot.x
              trail.s = spot.s
              trail.time = time
            } else this.trails.set(member, { x: spot.x, s: spot.s, time })
          }
          this.placed.push(spot)
          const staged = this.stage?.has(member.kind) ?? false
          if (staged) {
            if (this.shadeAt) spot.shade = this.shadeAt(spot.x, spot.s)
            this.stage?.place(spot, dt, near)
          } else counts.set(member.kind, index + 1)
          this.pose.rotation.order = 'YXZ'
          this.pose.position.set(spot.x, spot.y + spot.tip * reach * 0.5, anchor - spot.s)
          this.pose.rotation.set((-Math.PI / 2) * spot.tip, spot.yaw, 0)
          this.pose.scale.setScalar(member.scale)
          this.pose.updateMatrix()
          if (!staged) troupe.mesh.setMatrixAt(index, this.pose.matrix)
          if (this.placed.length <= this.shade.instanceMatrix.count) {
            this.shade.setMatrixAt(
              this.placed.length - 1,
              layShade(
                this.lie,
                spot,
                reach * (member.kind === 'person' ? 2.6 : 1.9),
                reach * (member.kind === 'person' ? 2.6 : 3.6),
                anchor,
              ),
            )
          }
          troupe.gait.setXYZW(index, spot.step, spot.stride, spot.graze * 0.95, 0)
          for (let at = 0; at < member.tints.length; at++) {
            const { r, g, b } = member.tints[at] as THREE.Color
            troupe.tints[at]?.setXYZ(index, r, g, b)
          }
        }
      }
      this.foresee(first, last, settings.life, daytime && calm)
    }
    this.stage?.end()
    this.shade.count = Math.min(this.placed.length, this.shade.instanceMatrix.count)
    sendFirst(this.shade.instanceMatrix, this.shade.count)
    this.stain.count = stained
    sendFirst(this.stain.instanceMatrix, stained)
    this.troupes.forEach((troupe, kind) => {
      const count = counts.get(kind) ?? 0
      troupe.mesh.count = count
      sendFirst(troupe.mesh.instanceMatrix, count)
      sendFirst(troupe.gait, count)
      for (const tint of troupe.tints) sendFirst(tint, count)
    })
  }
  private outside(plan: Plan, fair: boolean) {
    return fair || !(plan.walkers || plan.activity === 'tend')
  }
  private fateOf(member: Member) {
    const known = this.fates.get(member)
    if (known) return known
    const fate = freshFate()
    this.fates.set(member, fate)
    return fate
  }
  private settlePlan(slot: number, level: LifeLevel) {
    const steps = this.ahead?.slot === slot ? this.ahead.steps : planSteps(this.world, slot, level)
    if (this.ahead?.slot === slot) this.ahead = null
    const plan = finished(steps)
    this.plans.set(slot, plan)
    this.rehearsed = null
    return plan
  }
  private foresee(first: number, last: number, level: LifeLevel, fair: boolean) {
    const deadline = performance.now() + lifeLayout.budget
    for (let slot = last + 1; slot <= last + lifeLayout.early; slot++) {
      if (this.plans.has(slot)) continue
      if (this.ahead?.slot !== slot)
        this.ahead = { slot, steps: planSteps(this.world, slot, level) }
      const { steps } = this.ahead
      for (;;) {
        const step = steps.next()
        if (step.done) {
          this.ahead = null
          this.plans.set(slot, step.value)
          this.rehearsed = null
          break
        }
        if (performance.now() >= deadline) return
      }
      if (performance.now() >= deadline) return
    }
    if (this.rehearsed === fair || !this.stage) return
    const { company } = this
    company.length = 0
    for (let slot = first; slot <= last + 1; slot++) {
      const plan = this.plans.get(slot)
      if (plan && this.outside(plan, fair)) company.push(...plan.members)
    }
    this.rehearsed = this.stage.rehearse(company) ? fair : null
  }
  *obstacles(s: number): Generator<Trunk> {
    const solid = Math.abs(this.pace) < reactionLayout.knock
    for (const spot of this.placed)
      if (
        Math.abs(spot.s - s) < 12 &&
        (spot.mood < 2
          ? solid || bulky(spot.kind)
          : bulky(spot.kind) && spot.age > reactionLayout.settle)
      )
        yield {
          x: spot.x,
          s: spot.s,
          radius: creatureRadius[spot.kind] * spot.member.scale,
          top: spot.y + creatureStature[spot.kind] * spot.member.scale,
          material: 'animal',
        }
  }
  dispose() {
    this.group.removeFromParent()
    for (const troupe of this.troupes.values()) {
      troupe.mesh.geometry.dispose()
      troupe.mesh.dispose()
    }
    this.material.dispose()
    this.shade.geometry.dispose()
    this.shade.material.alphaMap?.dispose()
    this.shade.material.dispose()
    this.shade.dispose()
    this.stain.geometry.dispose()
    this.stain.material.alphaMap?.dispose()
    this.stain.material.dispose()
    this.stain.dispose()
  }
}
