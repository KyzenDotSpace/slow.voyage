import * as THREE from 'three'
import type { FenceSpan, Trunk } from './collision'
import { fenceKey } from './fence-damage'
import { garageClearing } from './garages'
import type { Landscape } from './landscapes'
import { guardrailAt, roadPoint } from './road'
import { roadCurvature } from './roadside'
import type { World } from './world'

export const fenceLayout = {
  stretch: 340,
  offset: 9.4,
  wander: 1.1,
  bay: 2.9,
  bayJitter: 0.32,
  post: { width: 0.1, height: 1.18, gatePost: 0.16, gateHeight: 1.32 },
  rails: [0.44, 0.92],
  wires: [0.36, 0.66, 0.96],
  rail: { height: 0.085, depth: 0.04 },
  wire: 0.016,
  lean: 0.035,
  twist: 0.12,
  broken: 0.04,
  missing: 0.015,
  fallen: 0.03,
  gate: { chance: 0.45, bars: 5, open: 0.4 },
  below: 1.6,
  above: 3.5,
}

export const fenceShare: Record<Landscape, number> = {
  highlands: 0.75,
  alpine: 0.45,
  desert: 0.3,
  forest: 0.35,
  canyon: 0.3,
  fjord: 0.6,
  jungle: 0.2,
}

export const signLayout = {
  station: 60,
  offset: 4.9,
  warnFrom: 70,
  warnTo: 150,
  bend: 1 / 150,
  calm: 1 / 400,
  spare: 0.08,
  post: 0.07,
  lean: 0.03,
  old: 0.05,
}

export const clutterTones = {
  wood: [0.2, 0.16, 0.12],
  silver: [0.3, 0.29, 0.26],
  steel: [0.2, 0.21, 0.22],
  galvanised: [0.38, 0.39, 0.38],
  wire: [0.12, 0.12, 0.12],
  red: [0.5, 0.03, 0.02],
  white: [0.72, 0.72, 0.69],
  black: [0.02, 0.02, 0.02],
  blue: [0.02, 0.08, 0.32],
  back: [0.3, 0.31, 0.31],
} as const

type Tone = readonly number[]

function hash(...parts: number[]) {
  let value = 0x2545f491
  for (const part of parts) {
    value = Math.imul(value ^ Math.imul(part | 0, 0x9e3779b1), 0x85ebca77)
    value ^= value >>> 15
  }
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

export class ClutterKit {
  positions: number[] = []
  normals: number[] = []
  colors: number[] = []
  indices: number[] = []
  private point = new THREE.Vector3()
  private normal = new THREE.Vector3()
  private turn = new THREE.Matrix3()

  private vertex(matrix: THREE.Matrix4, x: number, y: number, z: number, n: number[], tone: Tone) {
    this.point.set(x, y, z).applyMatrix4(matrix)
    this.normal
      .set(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0)
      .applyMatrix3(this.turn)
      .normalize()
    this.positions.push(this.point.x, this.point.y, this.point.z)
    this.normals.push(this.normal.x, this.normal.y, this.normal.z)
    this.colors.push(tone[0] ?? 0, tone[1] ?? 0, tone[2] ?? 0)
    return this.positions.length / 3 - 1
  }

  slab(
    matrix: THREE.Matrix4,
    outline: readonly (readonly [number, number])[],
    depth: number,
    tone: Tone,
    face: Tone = tone,
  ) {
    this.turn.getNormalMatrix(matrix)
    const half = depth / 2
    const front = outline.map(([x, y]) => this.vertex(matrix, x, y, half, [0, 0, 1], face))
    for (let index = 1; index + 1 < front.length; index++)
      this.indices.push(front[0] ?? 0, front[index] ?? 0, front[index + 1] ?? 0)
    const back = outline.map(([x, y]) => this.vertex(matrix, x, y, -half, [0, 0, -1], tone))
    for (let index = 1; index + 1 < back.length; index++)
      this.indices.push(back[0] ?? 0, back[index + 1] ?? 0, back[index] ?? 0)
    for (let index = 0; index < outline.length; index++) {
      const [ax, ay] = outline[index] ?? [0, 0]
      const [bx, by] = outline[(index + 1) % outline.length] ?? [0, 0]
      const length = Math.hypot(bx - ax, by - ay) || 1
      const side = [(by - ay) / length, -(bx - ax) / length, 0]
      const a = this.vertex(matrix, ax, ay, half, side, tone)
      const b = this.vertex(matrix, bx, by, half, side, tone)
      const c = this.vertex(matrix, bx, by, -half, side, tone)
      const d = this.vertex(matrix, ax, ay, -half, side, tone)
      this.indices.push(a, c, b, a, d, c)
    }
  }

  box(
    matrix: THREE.Matrix4,
    width: number,
    height: number,
    depth: number,
    tone: Tone,
    face?: Tone,
  ) {
    const x = width / 2
    const y = height / 2
    this.slab(
      matrix,
      [
        [-x, -y],
        [x, -y],
        [x, y],
        [-x, y],
      ],
      depth,
      tone,
      face,
    )
  }

  geometry() {
    if (!this.indices.length) return null
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    return geometry
  }
}

function polygon(sides: number, radius: number, turn = 0) {
  return Array.from({ length: sides }, (_, index) => {
    const angle = turn + (index / sides) * Math.PI * 2
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  })
}

function faded(tone: Tone, old: boolean) {
  if (!old) return tone
  return tone.map((value) => value * 0.6 + 0.2)
}

function scaled(tone: Tone, amount: number) {
  return tone.map((value) => value * amount)
}

export type FenceKind = 'rail' | 'wire'

export function fenceStretch(world: World, s: number, side: number) {
  const index = Math.floor(s / fenceLayout.stretch)
  const seed = world.settings.seed
  if (hash(seed, index, side, 11) >= fenceShare[world.settings.landscape]) return null
  const kind: FenceKind =
    world.settings.landscape === 'desert' || hash(seed, index, side, 23) < 0.55 ? 'wire' : 'rail'
  const offset = fenceLayout.offset + (hash(seed, index, side, 37) - 0.5) * 2 * fenceLayout.wander
  const gate =
    hash(seed, index, side, 41) < fenceLayout.gate.chance
      ? Math.floor(
          (index * fenceLayout.stretch) / fenceLayout.bay +
            4 +
            hash(seed, index, side, 43) * (fenceLayout.stretch / fenceLayout.bay - 10),
        )
      : null
  return { index, kind, offset, gate }
}

export interface FencePost {
  bay: number
  side: number
  x: number
  y: number
  s: number
  yaw: number
  height: number
  lean: number
  tilt: number
  kind: FenceKind
  stretch: number
  broken: boolean
  gate: boolean
  tone: number
  snapped: boolean
}

export function fencePost(
  world: World,
  side: number,
  bay: number,
  clear: (x: number, s: number) => boolean = () => false,
): FencePost | null {
  const seed = world.settings.seed
  const s = (bay + (hash(seed, bay, side, 3) - 0.5) * fenceLayout.bayJitter) * fenceLayout.bay
  const stretch = fenceStretch(world, s, side)
  if (!stretch) return null
  if (hash(seed, bay, side, 5) < fenceLayout.missing) return null
  const road = world.road(s)
  const wobble = Math.sin(s * 0.013 + side) * 0.35 + (hash(seed, bay, side, 7) - 0.5) * 0.14
  const point = roadPoint(road, s, side * (stretch.offset + world.roadway.widening + wobble))
  if (garageClearing(world, point.x, point.s) || clear(point.x, point.s)) return null
  const ground = world.height(point.x, point.s)
  if (ground < 0.4) return null
  if (ground < road.y - fenceLayout.below || ground > road.y + fenceLayout.above) return null
  const gate = stretch.gate !== null && (bay === stretch.gate || bay === stretch.gate + 1)
  const broken = !gate && hash(seed, bay, side, 13) < fenceLayout.broken
  const lean = broken
    ? (0.22 + hash(seed, bay, side, 17) * 0.3) * (hash(seed, bay, side, 19) < 0.5 ? -1 : 1)
    : (hash(seed, bay, side, 17) - 0.5) * 2 * fenceLayout.lean
  return {
    bay,
    side,
    x: point.x,
    y: ground,
    s: point.s,
    yaw: road.yaw + (hash(seed, bay, side, 29) - 0.5) * 2 * fenceLayout.twist,
    height:
      (gate ? fenceLayout.post.gateHeight : fenceLayout.post.height) *
      (broken && hash(seed, bay, side, 31) < 0.4 ? 0.5 : 0.9 + hash(seed, bay, side, 31) * 0.18),
    lean,
    tilt: (hash(seed, bay, side, 47) - 0.5) * 2 * fenceLayout.lean * 0.7,
    kind: stretch.kind,
    stretch: stretch.index,
    broken,
    gate,
    tone: 0.78 + hash(seed, bay, side, 53) * 0.4,
    snapped: false,
  }
}

export const stump = { height: 0.24, rest: 0.05 }

export function damagedPost(world: World, post: FencePost): FencePost {
  const fall = world.fences.post(post.side, post.bay)
  if (!fall) return post
  if (fall.snapped) return { ...post, snapped: true, lean: 0, tilt: 0, height: stump.height }
  const cos = Math.cos(post.yaw)
  const sin = Math.sin(post.yaw)
  return {
    ...post,
    lean: post.lean - fall.amount * (fall.fallX * cos + fall.fallS * sin),
    tilt: post.tilt + fall.amount * (fall.fallX * sin - fall.fallS * cos),
  }
}

function railEnd(post: FencePost, level: number, anchor: number) {
  if (post.snapped) return new THREE.Vector3(post.x, post.y + stump.rest, anchor - post.s)
  return postPoint(post, Math.min(level, post.height - 0.05), anchor)
}

const frame = new THREE.Matrix4()
const twist = new THREE.Matrix4()
const spot = new THREE.Vector3()

function postFrame(post: FencePost, anchor: number, target = new THREE.Matrix4()) {
  target.makeRotationY(post.yaw)
  target.multiply(twist.makeRotationZ(post.lean))
  target.multiply(twist.makeRotationX(post.tilt))
  target.setPosition(post.x, post.y, anchor - post.s)
  return target
}

export function postPoint(post: FencePost, rise: number, anchor: number) {
  return spot
    .set(0, rise, 0)
    .applyMatrix4(postFrame(post, anchor, frame))
    .clone()
}

function span(
  kit: ClutterKit,
  from: THREE.Vector3,
  to: THREE.Vector3,
  height: number,
  depth: number,
  tone: Tone,
) {
  const along = new THREE.Vector3().subVectors(to, from)
  const length = along.length()
  if (length < 0.05) return
  along.divideScalar(length)
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(along, -along.y).normalize()
  const out = new THREE.Vector3().crossVectors(along, up)
  const matrix = new THREE.Matrix4().makeBasis(along, up, out)
  matrix.setPosition(from.clone().add(to).multiplyScalar(0.5))
  kit.box(matrix, length, height, depth, tone)
}

export function gateShape(hinge: FencePost, latch: FencePost) {
  const seed = hinge.bay * 31 + hinge.side
  const width = Math.hypot(latch.x - hinge.x, latch.s - hinge.s) - 0.18
  const open = hash(seed, 59) < fenceLayout.gate.open ? 0.2 + hash(seed, 61) * 1.1 : 0
  const toward = Math.atan2(latch.s - hinge.s, latch.x - hinge.x)
  const timber = hash(seed, 67) < 0.45
  const tone = timber
    ? scaled(clutterTones.silver, 0.85 + hash(seed, 71) * 0.3)
    : clutterTones.galvanised
  return { width, open, toward, timber, tone, bar: timber ? 0.09 : 0.045 }
}

export const gateLeafRise = { low: 0.18, span: 0.92 }

function gateLeaf(kit: ClutterKit, hinge: FencePost, latch: FencePost, anchor: number) {
  const { width, open, toward, tone, bar } = gateShape(hinge, latch)
  const base = new THREE.Matrix4().makeRotationY(toward - open)
  base.setPosition(hinge.x, hinge.y, anchor - hinge.s)
  const piece = new THREE.Matrix4()
  const place = (x: number, y: number, turn = 0) =>
    piece
      .copy(base)
      .multiply(twist.makeTranslation(0.09 + x, y, 0))
      .multiply(twist.makeRotationZ(turn))
  for (let index = 0; index < fenceLayout.gate.bars; index++) {
    const rise = gateLeafRise.low + (index / (fenceLayout.gate.bars - 1)) * gateLeafRise.span
    kit.box(place(width / 2, rise), width, bar, bar * 0.8, tone)
  }
  for (const end of [0.03, width - 0.03]) kit.box(place(end, 0.64), bar, 1, bar, tone)
  const brace = Math.hypot(width, 0.92)
  kit.box(place(width / 2, 0.64, Math.atan2(0.92, width)), brace, bar * 0.8, bar * 0.7, tone)
}

export interface Clutter {
  geometry: THREE.BufferGeometry | null
  feet: Trunk[]
  spans: FenceSpan[]
  posts: number
  gates: number
  signs: number
}

function gateSpan(hinge: FencePost, latch: FencePost, key: number): FenceSpan {
  const shape = gateShape(hinge, latch)
  const angle = shape.toward - shape.open
  const dirX = Math.cos(angle)
  const dirS = Math.sin(angle)
  return {
    key,
    side: hinge.side,
    bay: Math.min(hinge.bay, latch.bay),
    ax: hinge.x + dirX * 0.09,
    as: hinge.s + dirS * 0.09,
    bx: hinge.x + dirX * (0.09 + shape.width),
    bs: hinge.s + dirS * (0.09 + shape.width),
    length: shape.width,
    top: hinge.y + gateLeafRise.low + gateLeafRise.span + shape.bar,
    ground: Math.min(hinge.y, latch.y),
    material: shape.timber ? 'fence' : 'gate',
    gate: true,
    timber: shape.timber,
  }
}

export function fenceLine(
  kit: ClutterKit | null,
  world: World,
  start: number,
  length: number,
  clear?: (x: number, s: number) => boolean,
) {
  let posts = 0
  let gates = 0
  const spans: FenceSpan[] = []
  const lone: Trunk[] = []
  const seed = world.settings.seed
  const damage = world.fences
  const first = Math.ceil(start / fenceLayout.bay)
  const last = Math.ceil((start + length) / fenceLayout.bay)
  const { width } = fenceLayout.post
  const kin = (a: FencePost | null, b: FencePost | null) =>
    !!a && !!b && a.stretch === b.stretch && a.kind === b.kind
  for (const side of [-1, 1]) {
    let previous = fencePost(world, side, first - 1, clear)
    for (let bay = first; bay < last; bay++) {
      const post = fencePost(world, side, bay, clear)
      const next = post ? fencePost(world, side, bay + 1, clear) : null
      if (post) {
        posts++
        const shown = kit ? damagedPost(world, post) : post
        const thick = post.gate ? fenceLayout.post.gatePost : width
        kit?.box(
          postFrame(shown, start, frame).multiply(
            twist.makeTranslation(0, shown.height / 2 - 0.05, 0),
          ),
          thick,
          shown.height + 0.1,
          thick,
          faded(scaled(clutterTones.wood, post.tone), post.broken),
        )
        if (!kin(previous, post) && !kin(post, next))
          lone.push({
            x: post.x,
            s: post.s,
            radius: thick / 2,
            top: post.y + post.height,
            material: post.kind === 'wire' ? 'wire' : 'fence',
          })
        if (next && kin(post, next)) {
          const key = fenceKey(side, bay)
          const broken = !kit || damage.broken(key)
          const after = kit ? damagedPost(world, next) : next
          if (post.gate && next.gate) {
            gates++
            const hinge = side > 0 ? post : next
            const latch = side > 0 ? next : post
            const leaf = gateSpan(hinge, latch, key)
            spans.push(leaf)
            if (kit && !broken) gateLeaf(kit, hinge, latch, start)
          } else {
            const levels = post.kind === 'rail' ? fenceLayout.rails : fenceLayout.wires
            const rail = post.kind === 'rail'
            const low = Math.min(post.height, next.height) - 0.06
            let highest = -1
            for (const [index, level] of levels.entries()) {
              const dropped = hash(seed, bay, side, 79 + index) < fenceLayout.fallen
              if (!rail && dropped) continue
              if (level > low && !dropped) continue
              if (!dropped) highest = Math.max(highest, level)
              if (!kit || broken) continue
              const from = railEnd(shown, level, start)
              const to = dropped
                ? new THREE.Vector3(next.x, next.y + 0.05, start - next.s)
                : railEnd(after, level, start)
              if (rail)
                span(
                  kit,
                  from,
                  to,
                  fenceLayout.rail.height,
                  fenceLayout.rail.depth,
                  faded(scaled(clutterTones.wood, post.tone * 0.95), post.broken),
                )
              else {
                const middle = from.clone().lerp(to, 0.5)
                middle.y -= 0.035 + hash(seed, bay, side, 83) * 0.05
                for (const [a, b] of [
                  [from, middle],
                  [middle, to],
                ] as const)
                  span(kit, a, b, fenceLayout.wire, fenceLayout.wire, clutterTones.wire)
              }
            }
            const reach = Math.hypot(next.x - post.x, next.s - post.s)
            if (highest > 0 && reach > 0.2)
              spans.push({
                key,
                side,
                bay,
                ax: post.x,
                as: post.s,
                bx: next.x,
                bs: next.s,
                length: reach,
                top: Math.min(post.y, next.y) + highest + fenceLayout.rail.height,
                ground: Math.min(post.y, next.y),
                material: rail ? 'fence' : 'wire',
                gate: false,
                timber: rail,
              })
          }
        }
      }
      previous = post
    }
  }
  return { posts, gates, spans, lone }
}

export function fenceSpans(
  world: World,
  start: number,
  length: number,
  clear?: (x: number, s: number) => boolean,
) {
  return fenceLine(null, world, start, length, clear)
}

export interface SignSpot {
  kind: 'bend' | 'limit' | 'info'
  x: number
  s: number
  y: number
  yaw: number
  side: number
  turn: number
  lean: number
  old: boolean
}

export function signSpots(
  world: World,
  start: number,
  length: number,
  clear: (x: number, s: number) => boolean = () => false,
) {
  const spots: SignSpot[] = []
  const seed = world.settings.seed
  const { station } = signLayout
  const first = Math.ceil(start / station)
  for (let index = first; index * station < start + length; index++) {
    const s = index * station
    const here = Math.abs(roadCurvature(world, s))
    let kind: SignSpot['kind'] | null = null
    let turn = 0
    if (here < signLayout.calm)
      for (let ahead = signLayout.warnFrom; ahead <= signLayout.warnTo; ahead += 20) {
        const bend = roadCurvature(world, s + ahead)
        const before = roadCurvature(world, s + ahead - station)
        if (Math.abs(bend) >= signLayout.bend && Math.abs(before) < signLayout.bend) {
          kind = 'bend'
          turn = Math.sign(bend)
          break
        }
      }
    if (!kind && hash(seed, index, 97) < signLayout.spare)
      kind = hash(seed, index, 101) < 0.6 ? 'limit' : 'info'
    if (!kind) continue
    const side = hash(seed, index, 103) < 0.8 ? 1 : -1
    if (guardrailAt(world, s, side)) continue
    const road = world.road(s)
    const point = roadPoint(
      road,
      s,
      side * (signLayout.offset + world.roadway.widening + hash(seed, index, 107) * 0.5),
    )
    if (garageClearing(world, point.x, point.s) || clear(point.x, point.s)) continue
    const ground = world.height(point.x, point.s)
    if (ground < road.y - 1.5 || ground > road.y + 2) continue
    const old = hash(seed, index, 109) < signLayout.old
    spots.push({
      kind,
      x: point.x,
      s: point.s,
      y: ground,
      yaw: road.yaw + (hash(seed, index, 113) - 0.5) * 0.16,
      side,
      turn,
      lean: (hash(seed, index, 127) - 0.5) * 2 * (old ? 0.16 : signLayout.lean),
      old,
    })
  }
  return spots
}

export const signFace = { top: 2.1, size: 0.75, proud: 0.012 }

function signPanel(kit: ClutterKit, spot: SignSpot, anchor: number) {
  const base = new THREE.Matrix4().makeRotationY(spot.yaw)
  base.multiply(twist.makeRotationZ(spot.lean))
  base.setPosition(spot.x, spot.y, anchor - spot.s)
  const tone = (value: Tone) => faded(value, spot.old)
  const at = (x: number, y: number, z: number, turn = 0) =>
    new THREE.Matrix4()
      .copy(base)
      .multiply(twist.makeTranslation(x, y, z))
      .multiply(new THREE.Matrix4().makeRotationZ(turn))
  const { top, size, proud } = signFace
  kit.box(at(0, top / 2, -0.04), signLayout.post, top, signLayout.post, clutterTones.steel)
  const middle = top - size / 2
  if (spot.kind === 'bend') {
    const triangle = polygon(3, size * 0.62, Math.PI / 2)
    kit.slab(at(0, middle, 0), triangle, 0.02, clutterTones.back, tone(clutterTones.red))
    kit.slab(
      at(0, middle - size * 0.03, proud),
      polygon(3, size * 0.44, Math.PI / 2),
      0.01,
      tone(clutterTones.white),
    )
    const hand = spot.turn || 1
    kit.box(at(-0.04 * hand, middle - 0.1, proud * 2), 0.035, 0.16, 0.01, clutterTones.black)
    kit.box(at(0.0, middle - 0.0, proud * 2, -0.75 * hand), 0.035, 0.12, 0.01, clutterTones.black)
    kit.slab(
      at(0.045 * hand, middle + 0.06, proud * 2, -0.75 * hand),
      polygon(3, 0.045, Math.PI / 2),
      0.01,
      clutterTones.black,
    )
    return
  }
  if (spot.kind === 'limit') {
    kit.slab(
      at(0, middle, 0),
      polygon(18, size * 0.42),
      0.02,
      clutterTones.back,
      tone(clutterTones.red),
    )
    kit.slab(at(0, middle, proud), polygon(18, size * 0.32), 0.01, tone(clutterTones.white))
    for (const offset of [-0.07, 0.07])
      kit.box(at(offset, middle, proud * 2), 0.05, 0.22, 0.01, clutterTones.black)
    return
  }
  kit.box(
    at(0, middle, 0),
    size * 1.25,
    size * 0.7,
    0.02,
    clutterTones.back,
    tone(clutterTones.blue),
  )
  kit.box(at(-0.05, middle, proud), 0.36, 0.06, 0.01, tone(clutterTones.white))
  kit.slab(at(0.17, middle, proud), polygon(3, 0.08), 0.01, tone(clutterTones.white))
}

export function roadsideClutter(
  world: World,
  start: number,
  length: number,
  clear?: (x: number, s: number) => boolean,
): Clutter {
  const kit = new ClutterKit()
  const fences = fenceLine(kit, world, start, length, clear)
  const spots = signSpots(world, start, length, clear)
  for (const spot of spots) signPanel(kit, spot, start)
  const feet: Trunk[] = spots.map((spot) => ({
    x: spot.x,
    s: spot.s,
    radius: signLayout.post,
    top: spot.y + signFace.top,
    material: 'metal',
  }))
  feet.push(...fences.lone)
  return {
    geometry: kit.geometry(),
    feet,
    spans: fences.spans,
    posts: fences.posts,
    gates: fences.gates,
    signs: spots.length,
  }
}

export { hash as clutterHash }
