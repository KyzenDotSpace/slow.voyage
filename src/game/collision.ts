import type { BarrierContact } from './barrier'
import {
  bridgeArch,
  bridgeBays,
  bridgePiers,
  type Crossing,
  type CrossingWorld,
  crossingAt,
  crossingLayout,
  crossingSpan,
  crossingWall,
  paved,
} from './crossings'
import {
  guardrailAt,
  RoadFrame,
  type RoadSample,
  type Roadway,
  roadCoordinates,
  roadLayout,
  roadLevel,
} from './road'
import { clamp, SurfaceSample, type Vehicle, type World } from './world'

export interface Footprint {
  front: number
  rear: number
  halfWidth: number
}

export const obstacleMaterials = [
  'car',
  'tree',
  'fence',
  'wire',
  'gate',
  'rail',
  'metal',
  'pole',
  'rock',
  'masonry',
  'bale',
  'animal',
  'water',
] as const

export type ObstacleMaterial = (typeof obstacleMaterials)[number]

export interface SignPlate {
  ground: number
  low: number
  alongX: number
  alongS: number
  sway: number
}

export interface Trunk {
  x: number
  s: number
  radius: number
  top: number
  material: ObstacleMaterial
  sign?: SignPlate
  mass?: number
  rise?: number
  under?: number
  wing?: true
}

export const branchReach = 1.25

export interface Obstacle {
  material: ObstacleMaterial
  contacts: BarrierContact[]
  penetration: number
  normalX: number
  normalS: number
  glances: boolean
  mass?: number
  top?: number
  around?: boolean
}

export const footprints: Record<Vehicle, Footprint> = {
  touring: { front: 2.12, rear: 2.01, halfWidth: 0.85 },
  roadster: { front: 2.12, rear: 2.03, halfWidth: 0.85 },
  motorcycle: { front: 1.04, rear: 1.12, halfWidth: 0.38 },
  bus: { front: 4.5, rear: 4.88, halfWidth: 1.18 },
  pickup: { front: 2.68, rear: 2.79, halfWidth: 1.04 },
  hatchback: { front: 1.89, rear: 1.85, halfWidth: 0.88 },
  supercar: { front: 2.23, rear: 2.2, halfWidth: 1.01 },
}

export function railFaces(roadway: Roadway) {
  return { inner: roadway.railOffset - 0.02, outer: roadway.railOffset + 0.12 }
}
export const railTerminal = { reach: 2.6, sink: 0.47, flare: 0.25, recent: 10 } as const

export function railEnd(world: World, s: number, side: number) {
  if (guardrailAt(world, s, side)) return 0
  const span = roadLayout.railSegmentLength
  const behind = s - Math.floor(s / span) * span
  const ahead = Math.ceil(s / span) * span - s
  let past = Number.POSITIVE_INFINITY
  if (guardrailAt(world, s - span, side)) past = behind
  if (guardrailAt(world, s + span, side)) past = Math.min(past, ahead)
  return past <= railTerminal.reach ? past : null
}

export function barrierFace(world: World, s: number, side: number) {
  const site = crossingAt(world, s, 8)
  if (site && crossingSpan(site, s)) return crossingWall(world, site).offset - 0.02
  return railAt(world, s, side) ? railFaces(world.roadway).inner : null
}

export function railAt(world: World, s: number, side: number) {
  return railEnd(world, s, side) !== null
}
export const trunkSize = { base: 0.25, canopyShare: 0.02 }
const outlineSpacing = 1.5

export function trunkRadius(canopyWidth: number) {
  return trunkSize.base + canopyWidth * trunkSize.canopyShare
}

const outlines = new WeakMap<Footprint, { localX: number; localS: number }[]>()

export function outlineOf(footprint: Footprint) {
  let points = outlines.get(footprint)
  if (!points) {
    points = outline(footprint)
    outlines.set(footprint, points)
  }
  return points
}

export function outline(footprint: Footprint) {
  const length = footprint.front + footprint.rear
  const segments = Math.max(1, Math.ceil(length / outlineSpacing))
  const points: { localX: number; localS: number }[] = []
  for (let index = 0; index <= segments; index++) {
    const localS = footprint.front - (index / segments) * length
    for (const side of [-1, 1]) points.push({ localX: side * footprint.halfWidth, localS })
  }
  return points
}

export interface Place {
  x: number
  s: number
  yaw: number
}

interface Pose extends Place {
  before?: Place
  y?: number
  pitch?: number
  roll?: number
}

export const clearance = { underbody: 0.15, ground: 0.5, surfaceStep: 0.3, ride: 1.2 }
export const mound = { spread: 1.15 }

export function rideable(trunk: Trunk, wheelRadius: number) {
  return trunk.rise !== undefined && trunk.rise <= wheelRadius * clearance.ride
}

export const underbody = { felt: 0.01, full: 0.12, loss: 1.4, shake: 0.9, tread: 0.12 }

export const floorClearance: Record<Vehicle, number> = {
  touring: 0.14,
  roadster: 0.12,
  motorcycle: 0.16,
  bus: 0.2,
  pickup: 0.23,
  hatchback: 0.15,
  supercar: 0.11,
}

export function underbodyExcess(
  pose: Pose,
  footprint: Footprint,
  trunk: Trunk,
  track: number,
  floor: number,
) {
  if (trunk.rise === undefined) return 0
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw)
  const dx = trunk.x - pose.x,
    ds = trunk.s - pose.s
  const right = dx * cos + ds * sin
  const forward = -dx * sin + ds * cos
  if (Math.abs(right) + trunk.radius * mound.spread > track / 2 - underbody.tread) return 0
  if (forward > footprint.front || forward < -footprint.rear) return 0
  return Math.max(0, trunk.top - (bodyHeight(pose, right, forward) - clearance.underbody + floor))
}

export function moundAt(trunk: Trunk, x: number, s: number) {
  const reach = trunk.radius * mound.spread
  const dx = x - trunk.x
  const ds = s - trunk.s
  const share = 1 - (dx * dx + ds * ds) / (reach * reach)
  if (share <= 0 || trunk.rise === undefined) return null
  const lean = (-4 * trunk.rise * share) / (reach * reach)
  return { lift: trunk.rise * share * share, slopeX: lean * dx, slopeS: lean * ds }
}

export function bodyHeight(pose: Pose, localX: number, localS: number) {
  if (pose.y === undefined) return Number.NEGATIVE_INFINITY
  const pitch = pose.pitch ?? 0
  return (
    pose.y +
    clearance.underbody +
    localS * Math.sin(pitch) +
    localX * Math.sin(pose.roll ?? 0) * Math.cos(pitch)
  )
}

class Spot {
  x = 0
  s = 0
}

const cornerSpot = new Spot()
const cornerFrame = new RoadFrame()
const cornerGround = new SurfaceSample()

function toWorld(pose: Pose, localX: number, localS: number, into = new Spot()) {
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw)
  into.x = pose.x + localX * cos - localS * sin
  into.s = pose.s + localX * sin + localS * cos
  return into
}

export const slideOff = 0.05

function deepestEntry(pose: Pose, footprint: Footprint, toward?: { x: number; s: number }) {
  const { before } = pose
  if (!before) return Number.POSITIVE_INFINITY
  const x = pose.x - before.x
  const s = pose.s - before.s
  const swung = Math.abs(pose.yaw - before.yaw) * Math.max(footprint.front, footprint.rear)
  const travel = toward ? Math.abs(x * toward.x + s * toward.s) : Math.hypot(x, s)
  return travel + swung + slideOff
}

function surfacePush(pose: Pose, footprint: Footprint, normalX: number, normalS: number) {
  return Math.min(clearance.surfaceStep, deepestEntry(pose, footprint, { x: normalX, s: normalS }))
}

function railAcross(
  world: World,
  place: Place,
  point: { localX: number; localS: number },
  side: number,
  site: ReturnType<typeof crossingAt>,
  wall: ReturnType<typeof crossingWall> | null,
) {
  const position = toWorld(place, point.localX, point.localS, cornerSpot)
  const frame = roadCoordinates(world, position.x, position.s, undefined, cornerFrame)
  const spanned = site && wall && crossingSpan(site, frame.s) ? wall : null
  const end = spanned ? 0 : railEnd(world, frame.s, side)
  if (end === null) return null
  const taper = end / railTerminal.reach
  const flare = railTerminal.flare * taper
  const rails = railFaces(world.roadway)
  return {
    frame,
    spanned,
    taper,
    across: frame.distance * side,
    inner: spanned ? spanned.offset - 0.02 : rails.inner + flare,
    outer: spanned ? spanned.offset + spanned.thickness : rails.outer + flare,
  }
}

export function onDeck(world: World, place: { x: number; s: number }) {
  const { distance, s } = roadCoordinates(world, place.x, place.s, undefined, cornerFrame)
  return crossingAt(world, s, 0)?.kind === 'bridge' && paved(world, s, distance)
}

function belowDeck(road: RoadSample, pose: Pose, site: Crossing) {
  if (site.kind !== 'bridge' || pose.y === undefined) return false
  return pose.y + branchReach < road.y - crossingLayout.bridge.deck[site.style]
}

function droveInto(
  world: World,
  pose: Pose,
  point: { localX: number; localS: number },
  side: number,
  inside: boolean,
  site: ReturnType<typeof crossingAt>,
  wall: ReturnType<typeof crossingWall> | null,
) {
  const { before } = pose
  if (!before) return true
  const was = railAcross(world, before, point, side, site, wall)
  if (!was || (inside ? was.across <= was.inner : was.across >= was.outer)) return true
  const earlier = {
    x: pose.x - (pose.x - before.x) * railTerminal.recent,
    s: pose.s - (pose.s - before.s) * railTerminal.recent,
    yaw: pose.yaw,
  }
  return !railAcross(world, earlier, point, side, site, wall)
}

export function railObstacles(world: World, pose: Pose, footprint: Footprint) {
  const center = roadCoordinates(world, pose.x, pose.s, undefined, cornerFrame).distance
  const obstacles: Obstacle[] = []
  const rails = railFaces(world.roadway)
  const site = crossingAt(world, pose.s, 8)
  const wall = site ? crossingWall(world, site) : null
  const outline = outlineOf(footprint)
  const least = Math.min(rails.inner, wall ? wall.offset - 0.02 : rails.inner)
  const most = Math.max(
    rails.outer + railTerminal.flare,
    wall ? wall.offset + wall.thickness : rails.outer,
  )
  for (let side = -1; side <= 1; side += 2) {
    if (center * side > least && center * side < most) {
      const head = railHeadOn(world, pose, footprint, center, side, site, wall)
      if (head) {
        obstacles.push(head)
        continue
      }
    }
    let deepest: Obstacle | null = null
    let contacts: BarrierContact[] | null = null
    for (const point of outline) {
      const place = railAcross(world, pose, point, side, site, wall)
      if (!place) continue
      const { frame, spanned, taper, across, inner, outer } = place
      if (spanned && site && belowDeck(frame.road, pose, site)) continue
      const inside = center * side < (inner + outer) / 2
      const depth = inside ? across - inner : outer - across
      if (depth < 0) continue
      const top = spanned
        ? frame.road.y + spanned.height
        : roadLevel(frame.road, side * world.roadway.railOffset, world.roadway) +
          roadLayout.railHeight -
          railTerminal.sink * taper
      if (bodyHeight(pose, point.localX, point.localS) > top) continue
      const direction = inside ? side : -side
      const normalX = direction * Math.cos(frame.road.yaw),
        normalS = direction * Math.sin(frame.road.yaw)
      const penetration = Math.min(
        depth,
        droveInto(world, pose, point, side, inside, site, wall)
          ? clearance.surfaceStep
          : surfacePush(pose, footprint, normalX, normalS),
      )
      contacts ??= []
      contacts.push({ localX: point.localX, localS: point.localS, normalX, normalS })
      if (!deepest || penetration > deepest.penetration)
        deepest = {
          material: spanned ? spanned.material : 'rail',
          contacts,
          penetration,
          normalX,
          normalS,
          glances: true,
          top,
        }
    }
    if (deepest) obstacles.push(deepest)
  }
  return obstacles
}

function railHeadOn(
  world: World,
  pose: Pose,
  footprint: Footprint,
  center: number,
  side: number,
  site: ReturnType<typeof crossingAt>,
  wall: ReturnType<typeof crossingWall> | null,
): Obstacle | null {
  const rails = railFaces(world.roadway)
  let struck: Obstacle | null = null
  for (let end = 1; end >= -1; end -= 2) {
    const localS = end > 0 ? footprint.front : -footprint.rear
    const position = toWorld(pose, 0, localS, cornerSpot)
    const frame = roadCoordinates(world, position.x, position.s, undefined, cornerFrame)
    const spanned = site && wall && crossingSpan(site, frame.s)
    if (spanned && belowDeck(frame.road, pose, site)) continue
    const past = spanned ? 0 : railEnd(world, frame.s, side)
    if (past === null) continue
    const taper = past / railTerminal.reach
    const flare = railTerminal.flare * taper
    const inner = spanned ? wall.offset - 0.02 : rails.inner + flare
    const outer = spanned ? wall.offset + wall.thickness : rails.outer + flare
    const across = frame.distance * side
    if (across < inner || across > outer) continue
    const top = spanned
      ? frame.road.y + wall.height
      : roadLevel(frame.road, side * world.roadway.railOffset, world.roadway) +
        roadLayout.railHeight -
        railTerminal.sink * taper
    if (bodyHeight(pose, 0, localS) > top) continue
    if (struck) {
      const direction = center * side < (inner + outer) / 2 ? side : -side
      const normalX = direction * Math.cos(frame.road.yaw)
      const normalS = direction * Math.sin(frame.road.yaw)
      return {
        ...struck,
        contacts: [{ localX: 0, localS: 0, normalX, normalS }],
        penetration: surfacePush(pose, footprint, normalX, normalS),
        normalX,
        normalS,
      }
    }
    const normalX = -Math.sin(pose.yaw) * end
    const normalS = Math.cos(pose.yaw) * end
    const push = surfacePush(pose, footprint, normalX, normalS)
    struck = {
      material: spanned ? wall.material : 'rail',
      contacts: [{ localX: 0, localS, normalX, normalS }],
      penetration: spanned ? push : Math.min(railTerminal.reach - past, push),
      normalX,
      normalS,
      glances: false,
      top,
    }
  }
  return struck
}

export function separate(pose: { x: number; s: number }, obstacles: readonly Obstacle[]) {
  let movedX = 0
  let movedS = 0
  for (const { normalX, normalS, penetration } of obstacles) {
    const clear = Math.min(0, movedX * normalX + movedS * normalS)
    const push = Math.max(0, clear + penetration + 0.001)
    pose.x -= normalX * push
    pose.s -= normalS * push
    movedX -= normalX * push
    movedS -= normalS * push
  }
}

export const freeing = { slower: 2, after: 0.25 } as const

export interface WayOut {
  side: number
  x: number
  s: number
  length: number
}

export function wayOut(
  pose: Pose,
  footprint: Footprint,
  obstacles: readonly Obstacle[],
  trunks: readonly Trunk[],
  kept: WayOut | null,
): WayOut | null {
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw)
  const { front, rear, halfWidth } = footprint
  const firm = obstacles.filter(
    ({ around, material, penetration }) =>
      !around && (material !== 'rock' || penetration >= terrainBounds.slide),
  )
  let way: WayOut | null = null
  const sides = [
    [1, 0, halfWidth, halfWidth],
    [-1, 0, halfWidth, halfWidth],
    [0, 1, front, rear],
    [0, -1, rear, front],
  ] as const
  for (const [side, [right, forward, lead, trail]] of sides.entries()) {
    const x = right * cos - forward * sin
    const s = right * sin + forward * cos
    const blocked = firm.some(
      ({ material, normalX, normalS }) =>
        !(side === kept?.side && material === 'rock') && x * normalX + s * normalS > 0.5,
    )
    if (blocked) continue
    const stretches: { from: number; to: number }[] = []
    for (const trunk of trunks) {
      const dx = trunk.x - pose.x,
        ds = trunk.s - pose.s
      const across = dx * cos + ds * sin
      const along = -dx * sin + ds * cos
      const beside = right
        ? Math.max(0, along - front, -rear - along)
        : Math.max(0, Math.abs(across) - halfWidth)
      if (beside >= trunk.radius) continue
      const half = Math.sqrt(trunk.radius ** 2 - beside ** 2)
      const ahead = right * across + forward * along
      stretches.push({ from: ahead - half - lead, to: ahead + half + trail })
    }
    stretches.sort((a, b) => a.from - b.from)
    let length = 0
    for (const { from, to } of stretches) if (from <= length) length = Math.max(length, to)
    if (side === kept?.side && kept.length > 0) length = Math.min(length, kept.length)
    if (!way || length < way.length) way = { side, x, s, length }
  }
  return way
}

export const boxSolidity = { radius: 0.35, pitch: 0.55 } as const

export function boxCircles(width: number, depth: number, x = 0, z = 0) {
  const radius = Math.min(boxSolidity.radius, width / 2, depth / 2)
  const across = width / 2 - radius
  const along = depth / 2 - radius
  const columns = Math.max(1, Math.ceil((across * 2) / boxSolidity.pitch))
  const rows = Math.max(1, Math.ceil((along * 2) / boxSolidity.pitch))
  const circles: { x: number; z: number; radius: number }[] = []
  if (Math.min(across, along) > radius) {
    const core = Math.min(width, depth) / 2
    const reachX = width / 2 - core
    const reachZ = depth / 2 - core
    const count = Math.ceil(Math.max(reachX, reachZ) / core)
    for (let step = 0; step <= count; step++) {
      const share = count ? (step / count) * 2 - 1 : 0
      circles.push({ x: x + reachX * share, z: z + reachZ * share, radius: core })
    }
  }
  for (let column = 0; column <= columns; column++) {
    const at = x - across + (column / columns) * across * 2
    circles.push({ x: at, z: z - along, radius })
    if (along > 0) circles.push({ x: at, z: z + along, radius })
  }
  for (let row = 1; row < rows; row++) {
    const at = z - along + (row / rows) * along * 2
    circles.push({ x: x - across, z: at, radius })
    if (across > 0) circles.push({ x: x + across, z: at, radius })
  }
  return circles
}

function localTo(place: Place, x: number, s: number) {
  const cos = Math.cos(place.yaw)
  const sin = Math.sin(place.yaw)
  const dx = x - place.x
  const ds = s - place.s
  return { right: dx * cos + ds * sin, forward: -dx * sin + ds * cos }
}

export function entryFace(before: Place, now: Place, footprint: Footprint, x: number, s: number) {
  const from = localTo(before, x, s)
  const to = localTo(now, x, s)
  const { front, rear, halfWidth } = footprint
  const faces = [
    { right: 1, forward: 0, start: from.right - halfWidth, end: to.right - halfWidth },
    { right: -1, forward: 0, start: -from.right - halfWidth, end: -to.right - halfWidth },
    { right: 0, forward: 1, start: from.forward - front, end: to.forward - front },
    { right: 0, forward: -1, start: -from.forward - rear, end: -to.forward - rear },
  ]
  let last = -1
  let entered: { right: number; forward: number; depth: number } | null = null
  for (const { right, forward, start, end } of faces) {
    if (start <= 0 || end > 0) continue
    const at = start / (start - end)
    if (at <= last) continue
    last = at
    entered = { right, forward, depth: -end }
  }
  return entered
}

const stonework = { round: 0.3, apart: 0.5, row: 0.3 }

export function underBridgeObstacles(
  world: World,
  pose: Pose & { y: number },
  footprint: Footprint,
) {
  const found: Obstacle[] = []
  const reach = Math.max(footprint.front, footprint.rear) + footprint.halfWidth + 1
  const site = crossingAt(world, pose.s, reach)
  if (site?.kind !== 'bridge') return found
  const { pier, column, deck } = crossingLayout.bridge
  const { round, apart, row } = stonework
  const add = (road: RoadSample, s: number, right: number, ahead: number, top: number) => {
    const obstacle = trunkObstacle(pose, footprint, {
      x: road.x + Math.cos(road.yaw) * right - Math.sin(road.yaw) * ahead,
      s: s + Math.sin(road.yaw) * right + Math.cos(road.yaw) * ahead,
      radius: round,
      top: road.y + top,
      material: 'masonry',
    })
    if (obstacle) found.push(obstacle)
  }
  if (site.style === 'steel') {
    const half = column / 2 - round
    for (const { s } of bridgePiers(world, site)) {
      if (Math.abs(s - pose.s) > reach + world.roadway.halfWidth) continue
      const road = world.road(s)
      for (const side of [-1, 1])
        for (const right of [-half, 0, half])
          for (const ahead of [-half, 0, half])
            add(road, s, side * (world.roadway.halfWidth - 1) + right, ahead, -deck.steel)
    }
    return found
  }
  const barrier = crossingWall(world, site)
  const edge = barrier.offset + barrier.thickness
  const wall = (s: number, half: number, open: boolean, top: number) => {
    const road = world.road(s)
    const posts = open ? 1 : Math.ceil((2 * (half - round)) / apart)
    for (let post = 0; post <= posts; post++)
      add(road, s, (half - round) * ((2 * post) / posts - 1), 0, top)
  }
  for (let index = 0; index < bridgeBays(site); index++) {
    const { from, to, underside } = bridgeArch(site, index)
    if (to < pose.s - reach || from > pose.s + reach) continue
    const inner = to - from - 2 * round
    const rows = Math.ceil(inner / row)
    for (let step = 0; step <= rows; step++) {
      const s = from + round + (inner * step) / rows
      if (Math.abs(s - pose.s) > reach) continue
      const road = world.road(s)
      const lowest = road.y + underside(s)
      if (lowest <= pose.y + branchReach)
        wall(s, edge, lowest < world.height(road.x, s), -deck.stone)
    }
  }
  const thick = pier.stone - 2 * round
  const courses = Math.ceil(thick / apart)
  for (const { s, spring } of bridgePiers(world, site)) {
    if (Math.abs(s - pose.s) > reach + pier.stone) continue
    for (let course = 0; course <= courses; course++)
      wall(s - thick / 2 + (thick * course) / courses, edge + 0.35, false, spring + 0.4)
  }
  return found
}

const wingReach = 30

const wingCache = new WeakMap<Crossing, { offset: number; faces: [Trunk[], Trunk[]] }>()

export function wingPosts(world: CrossingWorld, site: Crossing, outward: 1 | -1) {
  const { offset } = crossingWall(world, site)
  let known = wingCache.get(site)
  if (known?.offset !== offset) {
    known = { offset, faces: [standWings(world, site, -1), standWings(world, site, 1)] }
    wingCache.set(site, known)
  }
  return known.faces[outward < 0 ? 0 : 1]
}

function standWings(world: CrossingWorld, site: Crossing, outward: 1 | -1) {
  const { portal, coping, wing, rows, recess, post, spacing } = crossingLayout.tunnel
  const face = outward < 0 ? site.start : site.end
  const road = world.road(face)
  const wall = crossingWall(world, site).offset
  const posts: Trunk[] = []
  for (const side of [-1, 1])
    for (let along = wall + 0.7; along < wall + wing; along += spacing)
      for (const row of rows) {
        const d = row < 0 ? along + recess : along
        const a = outward * row
        posts.push({
          x: road.x + Math.cos(road.yaw) * side * d - Math.sin(road.yaw) * a,
          s: face + Math.sin(road.yaw) * side * d + Math.cos(road.yaw) * a,
          radius: post,
          top: road.y + portal + coping,
          material: 'masonry',
          rise: portal,
          wing: true,
        })
      }
  return posts
}

const noPosts: readonly Trunk[] = []

export function wingsNear(world: CrossingWorld, s: number): readonly Trunk[] {
  const site = crossingAt(world, s, wingReach)
  if (site?.kind !== 'tunnel') return noPosts
  const fromStart = Math.abs(s - site.start)
  const fromEnd = Math.abs(s - site.end)
  if (Math.min(fromStart, fromEnd) > wingReach) return noPosts
  return wingPosts(world, site, fromStart < fromEnd ? -1 : 1)
}

export function archObstacles(world: World, pose: Pose & { y: number }, footprint: Footprint) {
  const found: Obstacle[] = []
  const site = crossingAt(world, pose.s, 8)
  if (site?.kind !== 'tunnel') return found
  const { crown, portal, coping, rows, post: radius, spacing } = crossingLayout.tunnel
  const wall = crossingWall(world, site).offset
  const face = pose.s - site.start < site.end - pose.s ? site.start : site.end
  const road = world.road(face)
  if (road.y + crown > pose.y + branchReach) return found
  const outward = face === site.end ? 1 : -1
  const cos = Math.cos(road.yaw),
    sin = Math.sin(road.yaw)
  const posts = Math.ceil((2 * (wall + 0.7)) / spacing)
  for (const row of rows)
    for (let post = 1; post < posts; post++) {
      const across = (wall + 0.7) * ((2 * post) / posts - 1)
      const out = outward * row
      const obstacle = trunkObstacle(pose, footprint, {
        x: road.x + cos * across - sin * out,
        s: face + sin * across + cos * out,
        radius,
        top: road.y + portal + coping,
        material: 'masonry',
      })
      if (obstacle) found.push(obstacle)
    }
  return found
}

export function trunkObstacle(pose: Pose, footprint: Footprint, trunk: Trunk): Obstacle | null {
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw)
  const dx = trunk.x - pose.x,
    ds = trunk.s - pose.s
  const right = dx * cos + ds * sin
  const forward = -dx * sin + ds * cos
  const reach = Math.max(footprint.front, footprint.rear) + footprint.halfWidth + trunk.radius
  if (right * right + forward * forward > reach * reach) return null
  const nearestX = Math.max(-footprint.halfWidth, Math.min(footprint.halfWidth, right))
  const nearestS = Math.max(-footprint.rear, Math.min(footprint.front, forward))
  if (bodyHeight(pose, nearestX, nearestS) > trunk.top) return null
  let normalRight = right - nearestX
  let normalForward = forward - nearestS
  let gap = Math.hypot(normalRight, normalForward)
  let contactX = nearestX,
    contactS = nearestS
  if (gap > 0) {
    if (gap >= trunk.radius) return null
    normalRight /= gap
    normalForward /= gap
  } else {
    const exits = [
      { depth: footprint.halfWidth - right, right: 1, forward: 0 },
      { depth: footprint.halfWidth + right, right: -1, forward: 0 },
      { depth: footprint.front - forward, right: 0, forward: 1 },
      { depth: footprint.rear + forward, right: 0, forward: -1 },
    ]
    const exit =
      (pose.before && entryFace(pose.before, pose, footprint, trunk.x, trunk.s)) ??
      exits.reduce((best, candidate) => (candidate.depth < best.depth ? candidate : best))
    normalRight = exit.right
    normalForward = exit.forward
    contactX = exit.right ? exit.right * footprint.halfWidth : right
    contactS = exit.forward ? (exit.forward > 0 ? footprint.front : -footprint.rear) : forward
    gap = -exit.depth
  }
  const normalX = normalRight * cos - normalForward * sin
  const normalS = normalRight * sin + normalForward * cos
  return {
    material: trunk.material,
    contacts: [{ localX: contactX, localS: contactS, normalX, normalS }],
    penetration: Math.min(trunk.radius - gap, deepestEntry(pose, footprint)),
    normalX,
    normalS,
    glances: false,
    mass: trunk.mass,
    top: trunk.top,
    around: true,
  }
}

export type FenceMaterial = 'fence' | 'wire' | 'gate'

export interface FenceSpan {
  key: number
  side: number
  bay: number
  ax: number
  as: number
  bx: number
  bs: number
  length: number
  top: number
  ground: number
  material: FenceMaterial
  gate: boolean
  timber: boolean
}

export function fenceMaterial(material: ObstacleMaterial): material is FenceMaterial {
  return material === 'fence' || material === 'wire' || material === 'gate'
}

export const fenceBody = { half: 0.07 }

const fencePost: Trunk = { x: 0, s: 0, radius: fenceBody.half, top: 0, material: 'fence' }

export function fenceObstacle(pose: Pose, footprint: Footprint, span: FenceSpan): Obstacle | null {
  const { half } = fenceBody
  const length = span.length
  const unitX = (span.bx - span.ax) / length
  const unitS = (span.bs - span.as) / length
  const fromX = pose.x - span.ax
  const fromS = pose.s - span.as
  const along = Math.max(0, Math.min(length, fromX * unitX + fromS * unitS))
  const reach = Math.max(footprint.front, footprint.rear) + footprint.halfWidth + half
  const nearX = fromX - along * unitX
  const nearS = fromS - along * unitS
  if (nearX * nearX + nearS * nearS > reach * reach) return null
  fencePost.material = span.material
  fencePost.top = span.top
  for (let end = 0; end < 2; end++) {
    fencePost.x = end ? span.bx : span.ax
    fencePost.s = end ? span.bs : span.as
    const post = trunkObstacle(pose, footprint, fencePost)
    if (post) return post
  }
  const acrossX = -unitS
  const acrossS = unitX
  const facing = fromX * acrossX + fromS * acrossS >= 0 ? 1 : -1
  const normalX = -facing * acrossX
  const normalS = -facing * acrossS
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  const push = surfacePush(pose, footprint, normalX, normalS)
  let contacts: BarrierContact[] | null = null
  let penetration = 0
  for (const point of outlineOf(footprint)) {
    const x = fromX + point.localX * cos - point.localS * sin
    const s = fromS + point.localX * sin + point.localS * cos
    const at = x * unitX + s * unitS
    if (at < 0 || at > length) continue
    const depth = half - (x * acrossX + s * acrossS) * facing
    if (depth <= 0) continue
    if (bodyHeight(pose, point.localX, point.localS) > span.top) continue
    contacts ??= []
    contacts.push({ localX: point.localX, localS: point.localS, normalX, normalS })
    penetration = Math.max(penetration, Math.min(depth, push))
  }
  if (!contacts) return null
  return {
    material: span.material,
    contacts,
    penetration,
    normalX,
    normalS,
    glances: true,
    around: true,
  }
}

export const fenceSampling = { pitch: 0.7, pad: 0.12 }

export function fenceSamples(span: FenceSpan, out: Trunk[]) {
  const count = Math.max(1, Math.ceil(span.length / fenceSampling.pitch))
  const radius = span.length / (2 * count) + fenceSampling.pad
  for (let index = 0; index < count; index++) {
    const share = (index + 0.5) / count
    out.push({
      x: span.ax + (span.bx - span.ax) * share,
      s: span.as + (span.bs - span.as) * share,
      radius,
      top: span.top,
      material: span.material,
    })
  }
  return out
}

export function signObstacle(
  pose: Pose,
  footprint: Footprint,
  trunk: Trunk,
  roof: number,
): Obstacle | null {
  const { sign } = trunk
  if (!sign || sign.ground + sign.low > (pose.y ?? sign.ground) + roof) return null
  for (const side of [-1, 1]) {
    const edge = trunkObstacle(pose, footprint, {
      ...trunk,
      x: trunk.x + sign.alongX * side,
      s: trunk.s + sign.alongS * side,
    })
    if (edge) return edge
  }
  return null
}

export function plateOf(
  yaw: number,
  width: number,
  ground: number,
  low: number,
  sway = 0,
): SignPlate {
  return {
    ground,
    low,
    alongX: (Math.cos(yaw) * width) / 2,
    alongS: (Math.sin(yaw) * width) / 2,
    sway,
  }
}

export function fenceContact(pose: Pose, obstacle: Obstacle) {
  let localX = 0
  let localS = 0
  for (const contact of obstacle.contacts) {
    localX += contact.localX
    localS += contact.localS
  }
  const count = obstacle.contacts.length || 1
  return toWorld(pose, localX / count, localS / count)
}

export const terrainBounds = {
  waterLevel: 0,
  wadeDepth: 0.6,
  step: 0.25,
  steep: 0.95,
  slide: 0.02,
}

export function boundaryObstacle(
  world: World,
  pose: Pose,
  footprint: Footprint,
  level = pose.y,
): Obstacle | null {
  let contacts: BarrierContact[] | null = null
  let deepest: Obstacle | null = null
  for (const point of outlineOf(footprint)) {
    const position = toWorld(pose, point.localX, point.localS, cornerSpot)
    const ground = world.footing(position.x, position.s, level, cornerGround)
    if (ground.onRoad) continue
    if (
      bodyHeight(pose, point.localX, point.localS) - clearance.underbody >
      ground.height + clearance.ground
    )
      continue
    const depth = terrainBounds.waterLevel - terrainBounds.wadeDepth - ground.height
    const gradient = Math.hypot(ground.slopeX, ground.slopeS)
    const sheer = gradient - terrainBounds.steep
    if (depth <= 0 && sheer <= 0) continue
    const wall = depth <= 0
    let normalX = Math.sign(position.x - world.road(position.s).x) || 1
    let normalS = 0
    if (gradient > 1e-3) {
      normalX = ((wall ? 1 : -1) * ground.slopeX) / gradient
      normalS = ((wall ? 1 : -1) * ground.slopeS) / gradient
    }
    const penetration = wall
      ? Math.min(sheer * 0.05, terrainBounds.slide)
      : Math.min(depth / Math.max(gradient, 0.05), terrainBounds.step)
    contacts ??= []
    contacts.push({ localX: point.localX, localS: point.localS, normalX, normalS })
    if (!deepest || penetration > deepest.penetration)
      deepest = {
        material: wall ? 'rock' : 'water',
        contacts,
        penetration,
        normalX,
        normalS,
        glances: true,
      }
  }
  return deepest
}

export function wadingDrag(depth: number, speed: number) {
  const immersion = clamp(depth / terrainBounds.wadeDepth, 0, 1.5)
  return immersion * (0.4 * Math.abs(speed) + 0.12 * speed * speed)
}
