import { roadCoordinates } from './road'
import type { World } from './world'

export interface RoadPose {
  x: number
  s: number
  yaw: number
}

export interface RoadOffset {
  right: number
  forward: number
}

export interface LineReading {
  charge: number
  ready: boolean
  boosting: boolean
  strained: boolean
  flow: number
  road: () => readonly RoadOffset[]
}

export const roadAheadLayout = { reach: 600, step: 25 }

export function roadOffset(pose: RoadPose, x: number, s: number): RoadOffset {
  const dx = x - pose.x
  const ds = s - pose.s
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  return { right: dx * cos + ds * sin, forward: ds * cos - dx * sin }
}

export function roadGuide(world: World, pose: RoadPose) {
  const frame = roadCoordinates(world, pose.x, pose.s)
  const offset = roadOffset(pose, frame.road.x, frame.s)
  return {
    s: frame.s,
    distance: Math.abs(frame.distance),
    angle: Math.atan2(offset.right, offset.forward),
  }
}

export function roadAhead(world: World, s: number, yaw: number): RoadOffset[] {
  const { reach, step } = roadAheadLayout
  const start = world.road(s)
  const way = Math.cos(yaw - start.yaw) < 0 ? -1 : 1
  const pose = { x: start.x, s, yaw: way > 0 ? start.yaw : start.yaw + Math.PI }
  const points: RoadOffset[] = []
  for (let away = 0; away <= reach; away += step)
    points.push(roadOffset(pose, world.road(s + way * away).x, s + way * away))
  return points
}
