import type { CarBody } from './car-bodies'
import { footprints } from './collision'
import { clamp, type Vehicle } from './world'

export const roofs: Record<Vehicle, number> = {
  touring: 1.45,
  roadster: 1.26,
  motorcycle: 1.2,
  bus: 2.93,
  pickup: 1.86,
  hatchback: 1.48,
  supercar: 1.13,
}

export const tumble = {
  sink: 0.03,
  damping: 0.5,
  friction: 0.55,
  spin: 1.2,
  corner: Math.PI / 6,
  level: 0.6,
  settle: 0.8,
  tipped: 1,
  tread: 0.3,
  struck: 1,
  sill: 0.22,
  belt: 0.58,
  shoulder: 0.78,
  cabin: 0.55,
}

export interface HullPoint {
  x: number
  y: number
  s: number
}

export interface Strike {
  point: HullPoint
  x: number
  s: number
  speed: number
  onRoad: boolean
}

export function roofOf(vehicle: Vehicle, body: CarBody | null) {
  return body?.height ?? roofs[vehicle]
}

export function tripHeight(reach: number | undefined, roof: number) {
  const middle = (tumble.sill + roof) / 2
  return reach === undefined ? middle : clamp(reach, tumble.sill, middle)
}

export function hullOf(vehicle: Vehicle, body: CarBody | null): HullPoint[] {
  const { front, rear, halfWidth } = body?.footprint ?? footprints[vehicle]
  const roof = roofOf(vehicle, body)
  const points: HullPoint[] = []
  for (const s of [front, -rear])
    for (const side of [-1, 1])
      points.push(
        { x: side * halfWidth, y: tumble.sill, s },
        { x: side * halfWidth, y: roof * tumble.belt, s },
        { x: side * halfWidth * tumble.shoulder, y: roof, s: s * tumble.cabin },
      )
  return points
}

export function rollLever(x: number, y: number, centre: number, roll: number) {
  return x * Math.cos(roll) - (y - centre) * Math.sin(roll)
}

export function upright(roll: number, pitch: number) {
  return Math.cos(roll) * Math.cos(pitch) > tumble.tread
}
