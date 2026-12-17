import type { BarrierContact } from './barrier'
import { type Footprint, type Obstacle, outlineOf } from './collision'
import { groundLayout } from './ground-grid'

export const frontierLayout = {
  trail: 250,
  cover: 160,
  tilesBehind: 4,
  garageShut: 26,
  garageExit: 60,
  lifeMargin: 2.5,
} as const

export class Frontier {
  furthest: number
  trail: number = frontierLayout.trail
  constructor(s = 0) {
    this.furthest = s
  }
  get wall() {
    return this.furthest - this.trail
  }
  reach(s: number) {
    if (s > this.furthest) this.furthest = s
    return this.wall
  }
  restart(s: number) {
    this.furthest = s
    return this.wall
  }
}

interface Pose {
  x: number
  s: number
  yaw: number
}

export function wallObstacle(wall: number, pose: Pose, footprint: Footprint): Obstacle | null {
  const span = Math.max(footprint.front, footprint.rear) + footprint.halfWidth
  if (pose.s - wall > span) return null
  const sin = Math.sin(pose.yaw)
  const cos = Math.cos(pose.yaw)
  const contacts: BarrierContact[] = []
  let penetration = 0
  for (const point of outlineOf(footprint)) {
    const depth = wall - (pose.s + point.localX * sin + point.localS * cos)
    if (depth <= 0) continue
    contacts.push({ localX: point.localX, localS: point.localS, normalX: 0, normalS: -1 })
    penetration = Math.max(penetration, depth)
  }
  if (!contacts.length) return null
  return { material: 'rail', contacts, penetration, normalX: 0, normalS: -1, glances: true }
}

export function retireLine(wall: number) {
  return wall - frontierLayout.cover
}

export function corridorTiles(s: number, ahead: number, wall: number) {
  const current = Math.floor(s / groundLayout.tileLength)
  const kept = Math.floor(retireLine(wall) / groundLayout.tileLength)
  return {
    current,
    first: Math.min(current, Math.max(current - frontierLayout.tilesBehind, kept)),
    last: current + ahead,
  }
}

export const lightReach = {
  ahead: 8,
  softwareAhead: 7,
  behind: 0,
  shadowsBehind: 0,
  rearDetail: 3,
}

export function castsShadow(gap: number, light: boolean) {
  return gap <= 1 && gap >= -(light ? lightReach.shadowsBehind : 1)
}

export function exitsForward(wall: number, garageS: number) {
  return garageS - wall < frontierLayout.garageExit
}

export function heldAhead(wall: number, s: number) {
  return Math.max(s, wall + frontierLayout.lifeMargin)
}
