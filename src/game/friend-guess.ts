import type { CarState } from '../rooms/car-frame'
import { type RoadPlace, RoadPose, roadCoordinates, roadLevel } from './road'
import { tumble } from './rollover'
import { angleDifference, type World } from './world'

export type FriendPose = Omit<CarState, 'time' | 'flags' | 'rpm' | 'slip'>

const poseFields = [
  'x',
  's',
  'y',
  'yaw',
  'pitch',
  'roll',
  'speed',
  'accel',
  'lateralSpeed',
  'steering',
  'yawRate',
] as const satisfies readonly (keyof FriendPose)[]

export const guessLaw = {
  step: 0.05,
  reach: 1.9,
  pull: 1,
  slide: 0.5,
  turn: 0.4,
  lean: 1,
  off: 7,
  loose: 0.5,
  bend: 2,
  sideways: 9,
} as const

export const resting = () => Object.fromEntries(poseFields.map((field) => [field, 0])) as FriendPose

const slides = ({ lateralSpeed }: FriendPose) => Math.abs(lateralSpeed) > guessLaw.sideways

function climb(pose: FriendPose, travelled: number) {
  if (Math.max(Math.abs(pose.pitch), Math.abs(pose.roll)) < tumble.level)
    pose.y += Math.tan(pose.pitch) * travelled
}

function slide(pose: FriendPose, seconds: number) {
  const { yaw, yawRate, speed, lateralSpeed } = pose
  const turn = yawRate * seconds
  pose.x += (Math.cos(yaw) * lateralSpeed - Math.sin(yaw) * speed) * seconds
  pose.s += (Math.cos(yaw) * speed + Math.sin(yaw) * lateralSpeed) * seconds
  climb(pose, speed * seconds)
  pose.yaw += turn
  pose.speed = speed * Math.cos(turn) - lateralSpeed * Math.sin(turn)
  pose.lateralSpeed = lateralSpeed * Math.cos(turn) + speed * Math.sin(turn)
}

export function carry(pose: FriendPose, seconds: number) {
  if (slides(pose)) {
    slide(pose, seconds)
    return
  }
  const { speed, accel } = pose
  const slowing = speed * accel < 0
  const pulled = slowing ? Math.min(seconds, -speed / accel) : seconds
  const heading = pose.yaw + (pose.yawRate * seconds) / 2
  const travelled = speed * pulled + (accel * pulled * pulled) / 2
  const slid = pose.lateralSpeed * seconds
  pose.x += Math.cos(heading) * slid - Math.sin(heading) * travelled
  pose.s += Math.cos(heading) * travelled + Math.sin(heading) * slid
  climb(pose, travelled)
  pose.yaw += pose.yawRate * seconds
  pose.speed = speed + accel * pulled
}

export const fade = (seconds: number, span: number) => Math.exp(-seconds / span)

export class FriendGuess {
  readonly pose = resting()
  private readonly road = new RoadPose()
  private readonly before = new RoadPose()
  private readonly after = new RoadPose()
  private known = false
  private onRoad = false
  private age = 0
  private along = 0
  private distance = 0
  private lean = 0
  private back = 0
  private spin = 0
  private lift = 0
  private tilt = 0

  constructor(private readonly world: World | null) {}

  forget() {
    this.known = false
  }

  set(state: CarState) {
    const { pose, world } = this
    for (const field of poseFields) pose[field] = state[field]
    this.known = true
    this.age = 0
    this.onRoad = false
    if (world && Math.max(Math.abs(pose.pitch), Math.abs(pose.roll)) < tumble.level)
      this.follow(world, roadCoordinates(world, pose.x, pose.s))
  }

  private follow(world: World, { road, s, distance }: RoadPlace) {
    const { pose } = this
    const lean = angleDifference(pose.yaw, road.yaw)
    this.back = Math.abs(lean) > Math.PI / 2 ? Math.PI : 0
    this.lean = angleDifference(lean, this.back)
    this.along = s
    this.distance = distance
    this.onRoad =
      Math.abs(distance) < guessLaw.off && Math.abs(this.lean) < guessLaw.loose && !slides(pose)
    if (!this.onRoad) return
    this.lift = pose.y - roadLevel(road, distance, world.roadway)
    this.tilt = pose.pitch - this.climb(road.dx, road.dy)
    this.spin = pose.yawRate - this.bend(world) * this.pace(road.dx, this.bend(world))
  }

  private climb(dx: number, dy: number) {
    return Math.atan(dy / Math.hypot(1, dx)) * Math.cos(this.back)
  }

  private bend(world: World) {
    const { along, before, after } = this
    const reach = guessLaw.bend
    const turn = angleDifference(
      world.road(along + reach, after).yaw,
      world.road(along - reach, before).yaw,
    )
    return turn / (2 * reach)
  }

  private pace(dx: number, bend: number) {
    const { pose, lean, back } = this
    const forward = pose.speed * Math.cos(lean + back) + pose.lateralSpeed * Math.sin(lean + back)
    return forward / (Math.hypot(1, dx) + bend * this.distance)
  }

  advance(seconds: number) {
    if (!this.known || seconds <= 0) return
    const left = Math.min(seconds, guessLaw.reach - this.age)
    this.age += seconds
    for (let rest = left; rest > 1e-6; rest -= guessLaw.step)
      this.move(Math.min(rest, guessLaw.step))
    const { pose } = this
    if (this.age >= guessLaw.reach) pose.speed = pose.lateralSpeed = pose.yawRate = pose.accel = 0
  }

  private move(seconds: number) {
    const { pose, world } = this
    if (!world || !this.onRoad) {
      carry(pose, seconds)
      pose.accel *= fade(seconds, guessLaw.pull)
      return
    }
    const slowing = pose.speed * pose.accel < 0
    const pulled = slowing ? Math.min(seconds, -pose.speed / pose.accel) : seconds
    const speed = pose.speed + pose.accel * pulled
    pose.speed = (pose.speed + speed) / 2
    const bend = this.bend(world)
    const pace = this.pace(world.road(this.along, this.road).dx, bend)
    const heading = this.lean + this.back
    this.distance +=
      (pose.lateralSpeed * Math.cos(heading) - pose.speed * Math.sin(heading)) * seconds
    this.along += pace * seconds
    this.lean = (this.lean + this.spin * seconds) * fade(seconds, guessLaw.lean)
    this.spin *= fade(seconds, guessLaw.turn)
    pose.lateralSpeed *= fade(seconds, guessLaw.slide)
    pose.speed = speed
    pose.accel *= fade(seconds, guessLaw.pull)
    const road = world.road(this.along, this.road)
    pose.x = road.x + Math.cos(road.yaw) * this.distance
    pose.s = this.along + Math.sin(road.yaw) * this.distance
    pose.y = roadLevel(road, this.distance, world.roadway) + this.lift
    pose.yaw = road.yaw + this.back + this.lean
    pose.pitch = this.tilt + this.climb(road.dx, road.dy)
    pose.yawRate = bend * pace + this.spin
  }
}
