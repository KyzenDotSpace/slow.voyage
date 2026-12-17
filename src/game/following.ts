export interface Leader {
  gap: number
  speed: number
}

export const following = { headway: 1.5, standstill: 6, comfort: 2.5 } as const

export function followLimit(leader: Leader, comfort: number = following.comfort) {
  const pace = Math.max(0, leader.speed)
  const room = leader.gap - following.standstill - pace * following.headway
  return Math.sqrt(Math.max(0, pace * pace + 2 * comfort * room))
}

export function followBraking(speed: number, leader: Leader) {
  const pace = Math.max(0, leader.speed)
  if (speed <= pace) return 0
  const room = Math.max(0.5, leader.gap - following.standstill)
  return (speed * speed - pace * pace) / (2 * room)
}
