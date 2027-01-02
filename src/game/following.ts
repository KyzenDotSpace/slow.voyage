export interface Leader {
  gap: number
  speed: number
  headway?: number
}

export const following = {
  headway: 1.5,
  standstill: 6,
  comfort: 2.5,
  lag: 1,
  reserve: 0.5,
} as const

export function followLimit(leader: Leader, comfort: number = following.comfort) {
  const pace = Math.max(0, leader.speed)
  const room = leader.gap - following.standstill - pace * (leader.headway ?? following.headway)
  if (room < 0) return Math.sqrt(Math.max(0, pace * pace + 2 * comfort * room))
  const lag = following.lag * comfort
  return pace + Math.sqrt(lag * lag + 2 * comfort * room) - lag
}

export function followBraking(speed: number, leader: Leader) {
  const pace = Math.max(0, leader.speed)
  if (speed <= pace) return 0
  const room = Math.max(0.5, leader.gap - following.standstill - pace * following.reserve)
  return ((speed - pace) * (speed - pace)) / (2 * room)
}

export interface RoadUser {
  s: number
  offset: number
  direction: 1 | -1
  speed: number
  halfLength: number
  halfWidth: number
  readonly rightHandDrive?: boolean
}
