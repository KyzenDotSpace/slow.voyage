import { garageLayout } from './garages'

export interface Spot {
  u: number
  v: number
}

export interface Rect {
  u0: number
  u1: number
  v0: number
  v1: number
}

export interface BayCar {
  halfWidth: number
  front: number
  rear: number
  height: number
  clearance: number
  wheelbase: number
  lifts: boolean
  sill?: number
}

export interface BayWheel {
  u: number
  v: number
  radius: number
  width: number
}

export const bayRoom = {
  wall: 0.15,
  height: 5.2,
  post: 2,
  postSize: 0.32,
  postHeight: 3.6,
} as const

export const crewSpace = {
  body: 0.25,
  walk: 0.36,
  laden: 0.5,
  lane: 2.85,
  staged: 2.25,
  spray: 2.6,
  idle: 2.6,
  rear: 0.35,
  band: 0.42,
  tail: 0.5,
  clear: 0.9,
  trolley: { out: 0, back: 0.95 },
} as const

export const liftGeometry = {
  rest: 0.07,
  pad: 0.05,
  arm: 1.18,
  tucked: 0.62,
  pivot: 1.77,
  carriage: 0.42,
  bar: 0.055,
  longest: 1.3,
  beam: 3.66,
  inset: 0.2,
  rise: 0.35,
  high: 1.85,
  droop: 0.07,
} as const

const { bay, front, back, half } = garageLayout

export const bayFurniture: readonly Rect[] = [
  { u0: -8.63, u1: -5.97, v0: back - 1.13, v1: back - 0.15 },
  { u0: -2.82, u1: 0.42, v0: back - 1.05, v1: back - 0.15 },
  { u0: 1.02, u1: 2.56, v0: back - 1.1, v1: back - 0.15 },
  { u0: 7.38, u1: 8.62, v0: front + 2.28, v1: front + 4.72 },
]

export const bayPosts: readonly Rect[] = [-1, 1].map((side) => ({
  u0: bay.u + side * bayRoom.post - bayRoom.postSize / 2,
  u1: bay.u + side * bayRoom.post + bayRoom.postSize / 2,
  v0: bay.v - bayRoom.postSize / 2,
  v1: bay.v + bayRoom.postSize / 2,
}))

export function liftRects(swung: boolean, across = 0.6, along = 0.7): Rect[] {
  return [-1, 1].map((side) => {
    const inner = bay.u + side * (swung ? across - 0.1 : liftGeometry.pivot - liftGeometry.bar)
    const outer = bay.u + side * (bayRoom.post + liftGeometry.carriage / 2)
    const reach = (swung ? Math.max(along, liftGeometry.tucked) : liftGeometry.tucked) + 0.08
    return {
      u0: Math.min(inner, outer),
      u1: Math.max(inner, outer),
      v0: bay.v - reach,
      v1: bay.v + reach,
    }
  })
}

export const bayInterior: Rect = {
  u0: -half + bayRoom.wall,
  u1: half - bayRoom.wall,
  v0: front + bayRoom.wall,
  v1: back - 2 * bayRoom.wall,
}

export function bayCentre(car: Pick<BayCar, 'front'>) {
  return Math.min(bay.v, bayInterior.v1 - 0.45 - car.front)
}

export function carRect(car: BayCar): Rect {
  const centre = bayCentre(car)
  return {
    u0: bay.u - car.halfWidth,
    u1: bay.u + car.halfWidth,
    v0: centre - car.rear,
    v1: centre + car.front,
  }
}

export function grow(rect: Rect, margin: number): Rect {
  return {
    u0: rect.u0 - margin,
    u1: rect.u1 + margin,
    v0: rect.v0 - margin,
    v1: rect.v1 + margin,
  }
}

export function inside(rect: Rect, spot: Spot) {
  return spot.u > rect.u0 && spot.u < rect.u1 && spot.v > rect.v0 && spot.v < rect.v1
}

export function crosses(rect: Rect, from: Spot, to: Spot) {
  let enter = 0
  let exit = 1
  const du = to.u - from.u
  const dv = to.v - from.v
  for (const [delta, start, low, high] of [
    [du, from.u, rect.u0, rect.u1],
    [dv, from.v, rect.v0, rect.v1],
  ] as const) {
    if (Math.abs(delta) < 1e-9) {
      if (start <= low || start >= high) return false
      continue
    }
    const a = (low - start) / delta
    const b = (high - start) / delta
    enter = Math.max(enter, Math.min(a, b))
    exit = Math.min(exit, Math.max(a, b))
    if (enter >= exit) return false
  }
  return true
}

export function distanceToRect(rect: Rect, spot: Spot) {
  const du = Math.max(rect.u0 - spot.u, 0, spot.u - rect.u1)
  const dv = Math.max(rect.v0 - spot.v, 0, spot.v - rect.v1)
  if (du > 0 || dv > 0) return Math.hypot(du, dv)
  return -Math.min(spot.u - rect.u0, rect.u1 - spot.u, spot.v - rect.v0, rect.v1 - spot.v)
}

export type CrewSide = 1 | -1

export interface BayPlan {
  car: Rect
  solids: Rect[]
  props: Rect[]
  tail: number
  nose: number
  lane(side: CrewSide): number
  band(side: CrewSide): number
  home(side: CrewSide): Spot
  trolley(side: CrewSide): Spot
}

export function bayPlan(car: BayCar): BayPlan {
  const rect = carRect(car)
  const lane = (side: CrewSide) =>
    bay.u + side * Math.max(crewSpace.lane, car.halfWidth + crewSpace.staged)
  const band = (side: CrewSide) =>
    bay.u +
    side *
      Math.min(
        car.halfWidth + crewSpace.band,
        liftGeometry.pivot - liftGeometry.bar - crewSpace.body - 0.01,
      )
  const home = (side: CrewSide) => ({
    u: bay.u + side * (car.halfWidth + crewSpace.idle),
    v: Math.max(bayInterior.v0 + 1.3, rect.v0 - crewSpace.rear),
  })
  return {
    car: rect,
    solids: [rect, ...bayFurniture],
    props: [],
    tail: rect.v0 - crewSpace.tail,
    nose: Math.min(rect.v1 + crewSpace.tail, bayInterior.v1 - 1.25),
    lane,
    band,
    home,
    trolley: (side) => ({
      u: home(side).u + side * crewSpace.trolley.out,
      v: home(side).v - crewSpace.trolley.back,
    }),
  }
}

export function crewRoom(side: CrewSide | 0, margin: number): Rect {
  const room = grow(bayInterior, -margin)
  if (side > 0) room.u0 = Math.max(room.u0, bay.u + crewSpace.body + 0.04)
  if (side < 0) room.u1 = Math.min(room.u1, bay.u - crewSpace.body - 0.04)
  return room
}

function within(room: Rect, spot: Spot) {
  return spot.u >= room.u0 && spot.u <= room.u1 && spot.v >= room.v0 && spot.v <= room.v1
}

export function legClear(solids: readonly Rect[], from: Spot, to: Spot, margin: number) {
  for (const solid of solids) if (crosses(grow(solid, margin), from, to)) return false
  return true
}

export function routeClear(solids: readonly Rect[], points: readonly Spot[], margin: number) {
  for (let index = 1; index < points.length; index++)
    if (!legClear(solids, points[index - 1] as Spot, points[index] as Spot, margin)) return false
  return true
}

export function freeSpot(spot: Spot, solids: readonly Rect[], room: Rect, margin: number): Spot {
  const free = {
    u: Math.min(room.u1, Math.max(room.u0, spot.u)),
    v: Math.min(room.v1, Math.max(room.v0, spot.v)),
  }
  const blocked = (spot: Spot) => {
    if (!within(room, spot)) return true
    for (const solid of solids) if (inside(grow(solid, margin + 0.004), spot)) return true
    return false
  }
  if (!blocked(free)) return free
  let best: Spot | null = null
  let nearest = Number.POSITIVE_INFINITY
  for (const solid of solids) {
    const wide = grow(solid, margin + 0.012)
    const edges = [
      { u: wide.u0, v: free.v },
      { u: wide.u1, v: free.v },
      { u: free.u, v: wide.v0 },
      { u: free.u, v: wide.v1 },
      { u: wide.u0, v: wide.v0 },
      { u: wide.u0, v: wide.v1 },
      { u: wide.u1, v: wide.v0 },
      { u: wide.u1, v: wide.v1 },
    ]
    for (const edge of edges) {
      const far = Math.hypot(edge.u - free.u, edge.v - free.v)
      if (far >= nearest || blocked(edge)) continue
      nearest = far
      best = edge
    }
  }
  return best ?? free
}

export function crewRoute(
  from: Spot,
  to: Spot,
  solids: readonly Rect[],
  room: Rect,
  margin: number,
  last: number = margin,
): Spot[] | null {
  if (Math.hypot(to.u - from.u, to.v - from.v) < 0.02) return [to]
  const tight = margin - 0.004
  const close = Math.min(margin, last) - 0.004
  const open = (spot: Spot) => {
    if (!within(grow(room, 0.01), spot)) return false
    for (const solid of solids) if (inside(grow(solid, tight), spot)) return false
    return true
  }
  if (legClear(solids, from, to, close)) return [to]
  const nodes: Spot[] = [from, to]
  for (const solid of solids) {
    const wide = grow(solid, margin + 0.012)
    for (const corner of [
      { u: wide.u0, v: wide.v0 },
      { u: wide.u0, v: wide.v1 },
      { u: wide.u1, v: wide.v0 },
      { u: wide.u1, v: wide.v1 },
    ])
      if (open(corner)) nodes.push(corner)
  }
  const count = nodes.length
  const cost = new Array<number>(count).fill(Number.POSITIVE_INFINITY)
  const before = new Array<number>(count).fill(-1)
  const done = new Array<boolean>(count).fill(false)
  cost[0] = 0
  for (let pass = 0; pass < count; pass++) {
    let best = -1
    for (let index = 0; index < count; index++)
      if (!done[index] && (best < 0 || (cost[index] as number) < (cost[best] as number)))
        best = index
    if (best < 0 || cost[best] === Number.POSITIVE_INFINITY) break
    if (best === 1) break
    done[best] = true
    const here = nodes[best] as Spot
    for (let index = 1; index < count; index++) {
      if (done[index]) continue
      const there = nodes[index] as Spot
      const length = Math.hypot(there.u - here.u, there.v - here.v)
      const total = (cost[best] as number) + length
      if (total >= (cost[index] as number)) continue
      if (!legClear(solids, here, there, index === 1 ? close : tight)) continue
      cost[index] = total
      before[index] = best
    }
  }
  if (before[1] === -1) return null
  const route: Spot[] = []
  for (let index = 1; index > 0; index = before[index] as number)
    route.unshift(nodes[index] as Spot)
  return route
}

export function routeLength(from: Spot, points: readonly Spot[]) {
  let total = 0
  let last = from
  for (const point of points) {
    total += Math.hypot(point.u - last.u, point.v - last.v)
    last = point
  }
  return total
}

export interface LiftReach {
  angle: number
  length: number
  across: number
  along: number
}

export function liftReach(car: BayCar): LiftReach {
  const across = Math.max(0.35, car.halfWidth - liftGeometry.inset)
  const inward = Math.max(0.12, liftGeometry.pivot - across)
  const most = Math.sqrt(Math.max(0.01, liftGeometry.longest ** 2 - inward ** 2))
  const least = Math.sqrt(Math.max(0.01, (liftGeometry.tucked + 0.06) ** 2 - inward ** 2))
  const along = Math.min(most, Math.max(least, car.wheelbase * 0.3))
  return {
    angle: Math.atan2(inward, along),
    length: Math.hypot(inward, along),
    across: liftGeometry.pivot - inward,
    along,
  }
}

export interface LiftPose {
  arm: number
  car: number
  total: number
}

export function liftRise(car: BayCar, wanted: number) {
  return Math.max(0.3, Math.min(wanted, liftGeometry.beam - 0.25 - car.height))
}

export function liftPose(
  travel: number,
  car: BayCar,
  rise: number = liftGeometry.rise,
  target: LiftPose = { arm: 0, car: 0, total: 0 },
) {
  const sill = car.sill ?? car.clearance
  const touch = Math.max(0, sill - liftGeometry.rest - liftGeometry.pad)
  const total = touch + rise
  const raised = Math.min(1, Math.max(0, travel)) * total
  target.arm = liftGeometry.rest + raised
  target.car = Math.max(0, raised - touch)
  target.total = total
  return target
}

export const cameraRoom = {
  fov: 40,
  ease: 1.6,
  car: 3,
  people: 1.5,
  solid: 0.5,
  aside: 0.07,
  cut: 7,
} as const

export interface Eye {
  u: number
  v: number
  y: number
}

export interface Framing {
  eye: Eye
  look: Eye
  fov: number
}

export type Shot = 'arrive' | 'ready' | 'leave' | 'high' | 'tips' | 'quarter' | 'bow' | 'hub'

export const shotFov: Record<Shot, number> = {
  arrive: 38,
  ready: 44,
  leave: 36,
  high: 42,
  tips: 30,
  quarter: 34,
  bow: 34,
  hub: 20,
}

export const shotLayout = {
  flank: 6.1,
  rise: 3.2,
  back: 7.4,
  leave: 1.5,
  arrive: 2.5,
  across: -5.2,
  menu: 2.4,
} as const

export const shotIndoors: Record<Shot, boolean> = {
  arrive: false,
  ready: true,
  leave: false,
  high: false,
  tips: false,
  quarter: true,
  bow: true,
  hub: true,
}

export interface ShotScene {
  car: BayCar
  focus: Spot
  height: number
  lift: number
  drift: number
  direction: 1 | -1
  pose: DrivePose
}

function aim(target: Eye, u: number, v: number, y: number) {
  target.u = u
  target.v = v
  target.y = y
}

export function shotFrame(
  shot: Shot,
  scene: ShotScene,
  target: Framing = { eye: { u: 0, v: 0, y: 0 }, look: { u: 0, v: 0, y: 0 }, fov: cameraRoom.fov },
) {
  const { car, focus, lift, pose } = scene
  target.fov = shotFov[shot]
  const centre = bayCentre(car)
  const tail = centre - car.rear
  const apart = car.halfWidth + cameraRoom.car + 0.45
  const { eye, look } = target
  if (shot === 'arrive') {
    aim(eye, bay.u - scene.direction * shotLayout.arrive, shotLayout.across, 3)
    aim(look, pose.u, pose.v, 0.75)
  } else if (shot === 'ready') {
    aim(eye, bay.u + apart, back - 1.9, shotLayout.menu)
    aim(look, bay.u, centre - 0.3, 0.55 + lift * 0.5)
  } else if (shot === 'leave') {
    aim(eye, bay.u + scene.direction * shotLayout.leave, shotLayout.across, 3)
    aim(look, pose.u, pose.v, 0.7)
  } else if (shot === 'high') {
    aim(eye, bay.u + 0.5, Math.min(front - 2.2, tail - 3.6), 3)
    aim(look, bay.u, centre - 0.2, 0.55 + lift)
  } else if (shot === 'tips') {
    aim(eye, bay.u + 1.5, tail - 3.4, 0.82)
    aim(look, bay.u, tail + 0.2, 0.45 + lift)
    if (lift > 0.5) {
      eye.u = bay.u + 2.45
      eye.y = 0.66
      target.fov = 24
      look.y = lift - 0.05
    }
  } else if (shot === 'quarter') {
    aim(eye, bay.u + Math.max(car.halfWidth + shotLayout.flank, apart), front + 1, shotLayout.rise)
    aim(look, focus.u, focus.v, scene.height)
  } else if (shot === 'bow') {
    aim(eye, bay.u + Math.max(car.halfWidth + shotLayout.flank, apart), back - 1.9, shotLayout.rise)
    aim(look, focus.u, focus.v, scene.height)
  } else {
    aim(
      eye,
      bay.u + Math.max(car.halfWidth + 4.45, apart),
      focus.v > centre ? back - 1.9 : front + 1,
      1.1,
    )
    aim(look, focus.u, focus.v, scene.height)
  }
  return target
}

export interface DrivePose {
  u: number
  v: number
  heading: number
}

export interface DriveLeg {
  reverse: boolean
  rolling?: boolean
  length: number
  u: number[]
  v: number[]
  along: number[]
  bend: number[]
  heading: number[]
}

export interface DriveSample {
  u: number
  v: number
  heading: number
  bend: number
}

export const turnBlend = 0.8

function eased(values: number[], along: number[], length: number) {
  const out: number[] = []
  let low = 0
  let high = 0
  for (let index = 0; index < values.length; index++) {
    const here = along[index] as number
    const reach = Math.min(turnBlend, here, length - here)
    while ((along[low] as number) < here - reach - 1e-9) low++
    while (high < values.length - 1 && (along[high + 1] as number) <= here + reach + 1e-9) high++
    let total = 0
    let weight = 0
    for (let near = low; near <= high; near++) {
      const share = reach > 1e-9 ? 1 - Math.abs((along[near] as number) - here) / (reach + 1e-9) : 1
      total += (values[near] as number) * share
      weight += share
    }
    out.push(weight > 0 ? total / weight : (values[index] as number))
  }
  return out
}

export function traced(points: Spot[], reverse: boolean, rolling = false): DriveLeg {
  const leg: DriveLeg = {
    reverse,
    rolling,
    length: 0,
    u: [],
    v: [],
    along: [],
    bend: [],
    heading: [],
  }
  for (const [index, point] of points.entries()) {
    const before = points[index - 1]
    if (before) leg.length += Math.hypot(point.u - before.u, point.v - before.v)
    leg.u.push(point.u)
    leg.v.push(point.v)
    leg.along.push(leg.length)
    const after = points[index + 1]
    const from = before ?? point
    const to = after ?? point
    let heading = Math.atan2(to.v - from.v, to.u - from.u)
    const previous = leg.heading[index - 1]
    if (previous !== undefined)
      heading = previous + Math.atan2(Math.sin(heading - previous), Math.cos(heading - previous))
    leg.heading.push(heading)
  }
  leg.heading = eased(leg.heading, leg.along, leg.length)
  const reach = 0.25
  let back = 0
  let ahead = 0
  for (let index = 0; index < leg.along.length; index++) {
    const here = leg.along[index] as number
    while (back < index && here - (leg.along[back + 1] as number) >= reach) back++
    while (ahead < leg.along.length - 1 && (leg.along[ahead] as number) - here < reach) ahead++
    const span = (leg.along[ahead] as number) - (leg.along[back] as number)
    leg.bend.push(
      span > 1e-6 ? ((leg.heading[ahead] as number) - (leg.heading[back] as number)) / span : 0,
    )
  }
  return leg
}

export function sampleLeg(leg: DriveLeg, distance: number, target: DriveSample): DriveSample {
  const along = Math.min(leg.length, Math.max(0, distance))
  let index = 1
  while (index < leg.along.length - 1 && (leg.along[index] as number) < along) index++
  const a = leg.along[index - 1] as number
  const b = leg.along[index] as number
  const t = b > a ? (along - a) / (b - a) : 0
  const u0 = leg.u[index - 1] as number
  const v0 = leg.v[index - 1] as number
  const u1 = leg.u[index] as number
  const v1 = leg.v[index] as number
  target.u = u0 + (u1 - u0) * t
  target.v = v0 + (v1 - v0) * t
  const h0 = leg.heading[index - 1] as number
  const h1 = leg.heading[index] as number
  const travel = h0 + (h1 - h0) * t
  target.heading = leg.reverse ? travel + Math.PI : travel
  const bend0 = leg.bend[index - 1] as number
  const bend1 = leg.bend[index] as number
  target.bend = bend0 + (bend1 - bend0) * t
  return target
}
