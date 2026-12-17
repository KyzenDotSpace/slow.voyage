import type { BarrierContact } from './barrier'
import { guardrailAt, type Roadway, roadCoordinates, roadLayout, roadLevel } from './road'
import { clamp, type Vehicle, type World } from './world'

export interface Footprint {
  front: number
  rear: number
  halfWidth: number
}

export interface Trunk {
  x: number
  s: number
  radius: number
  top: number
  rise?: number
}

export type ObstacleMaterial = 'rail' | 'trunk' | 'water' | 'rock'

export interface Obstacle {
  material: ObstacleMaterial
  contacts: BarrierContact[]
  penetration: number
  normalX: number
  normalS: number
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
export const railTerminal = 1.4

export function railAt(world: World, s: number, side: number) {
  return (
    guardrailAt(world, s, side) ||
    guardrailAt(world, s - railTerminal, side) ||
    guardrailAt(world, s + railTerminal, side)
  )
}
export const trunkSize = { base: 0.25, canopyShare: 0.02 }
const outlineSpacing = 1.5

export function trunkRadius(canopyWidth: number) {
  return trunkSize.base + canopyWidth * trunkSize.canopyShare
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

interface Pose {
  x: number
  s: number
  yaw: number
  y?: number
  pitch?: number
  roll?: number
}

export const clearance = { underbody: 0.15, ground: 0.5, railStep: 0.3, step: 1.6 }
export const mound = { spread: 1.15 }

export function rideable(trunk: Trunk, wheelRadius: number) {
  return trunk.rise !== undefined && trunk.rise <= wheelRadius * clearance.step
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

function toWorld(pose: Pose, localX: number, localS: number) {
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw)
  return { x: pose.x + localX * cos - localS * sin, s: pose.s + localX * sin + localS * cos }
}

export function railObstacles(world: World, pose: Pose, footprint: Footprint) {
  const center = roadCoordinates(world, pose.x, pose.s).distance
  const obstacles: Obstacle[] = []
  const faces = railFaces(world.roadway)
  for (const side of [-1, 1]) {
    const inside = center * side < faces.inner
    const outside = center * side > faces.outer
    if (!inside && !outside) continue
    let deepest: Obstacle | null = null
    const contacts: BarrierContact[] = []
    for (const point of outline(footprint)) {
      const position = toWorld(pose, point.localX, point.localS)
      const frame = roadCoordinates(world, position.x, position.s)
      const across = frame.distance * side
      const penetration = Math.min(
        inside ? across - faces.inner : faces.outer - across,
        clearance.railStep,
      )
      if (penetration < 0 || !railAt(world, frame.s, side)) continue
      if (
        bodyHeight(pose, point.localX, point.localS) >
        roadLevel(frame.road, side * world.roadway.railOffset, world.roadway) +
          roadLayout.railHeight
      )
        continue
      const direction = inside ? side : -side
      const normalX = direction * Math.cos(frame.road.yaw),
        normalS = direction * Math.sin(frame.road.yaw)
      contacts.push({ localX: point.localX, localS: point.localS, normalX, normalS })
      if (!deepest || penetration > deepest.penetration)
        deepest = { material: 'rail', contacts, penetration, normalX, normalS }
    }
    if (deepest) obstacles.push(deepest)
  }
  return obstacles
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
    const exit = exits.reduce((best, candidate) =>
      candidate.depth < best.depth ? candidate : best,
    )
    normalRight = exit.right
    normalForward = exit.forward
    contactX = exit.right ? exit.right * footprint.halfWidth : right
    contactS = exit.forward ? (exit.forward > 0 ? footprint.front : -footprint.rear) : forward
    gap = -exit.depth
  }
  const normalX = normalRight * cos - normalForward * sin
  const normalS = normalRight * sin + normalForward * cos
  return {
    material: 'trunk',
    contacts: [{ localX: contactX, localS: contactS, normalX, normalS }],
    penetration: trunk.radius - gap,
    normalX,
    normalS,
  }
}

export const terrainBounds = {
  waterLevel: 0,
  wadeDepth: 0.6,
  step: 0.25,
  steep: 0.95,
  slide: 0.02,
}

export function boundaryObstacle(world: World, pose: Pose, footprint: Footprint): Obstacle | null {
  const contacts: BarrierContact[] = []
  let deepest: Obstacle | null = null
  for (const point of outline(footprint)) {
    const position = toWorld(pose, point.localX, point.localS)
    const ground = world.surface(position.x, position.s)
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
    contacts.push({ localX: point.localX, localS: point.localS, normalX, normalS })
    if (!deepest || penetration > deepest.penetration)
      deepest = { material: wall ? 'rock' : 'water', contacts, penetration, normalX, normalS }
  }
  return deepest
}

export function wadingDrag(depth: number, speed: number) {
  const immersion = clamp(depth / terrainBounds.wadeDepth, 0, 1.5)
  return immersion * (0.4 * Math.abs(speed) + 0.12 * speed * speed)
}
