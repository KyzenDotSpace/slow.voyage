import { expect, test } from 'bun:test'
import type { CarState } from '../rooms/car-frame'
import { type FriendPose, guessLaw } from './friend-guess'
import { FriendMotion } from './friend-motion'

const still: FriendPose = {
  x: 0,
  s: 100,
  y: 4,
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 0,
  accel: 0,
  lateralSpeed: 0,
  steering: 0,
  yawRate: 0,
}

const packState = (time: number, pose: FriendPose, flags: number): CarState => ({
  ...pose,
  time,
  rpm: 0,
  slip: 0,
  flags,
})

function follow(seconds: number, ahead: (time: number) => FriendPose, delay = () => 0.06) {
  const motion = new FriendMotion()
  const pending: { at: number; state: CarState }[] = []
  let largestJump = 0
  for (let frame = 0; frame < seconds * 60; frame++) {
    const now = frame / 60
    if (frame % 6 === 0) pending.push({ at: now + delay(), state: packState(now, ahead(now), 0) })
    while (pending[0] && pending[0].at <= now)
      motion.receive((pending.shift() as { state: CarState }).state, now)
    const before = motion.shown.s
    motion.step(1 / 60, now)
    if (now > 1) largestJump = Math.max(largestJump, Math.abs(motion.shown.s - before))
  }
  return { motion, largestJump }
}

test('a friend at 40 m/s stays near where they really are and never jumps', () => {
  const uneven = (() => {
    let turn = 0
    return () => [0.05, 0.09, 0.06, 0.12][turn++ % 4] ?? 0.05
  })()
  const { motion, largestJump } = follow(
    4,
    (time) => ({ ...still, s: 100 + 40 * time, speed: 40 }),
    uneven,
  )
  expect(Math.abs(motion.shown.s - (100 + 40 * (4 - 1 / 60)))).toBeLessThan(4)
  expect(largestJump).toBeLessThan((40 / 60) * 1.6)
})

test('a friend who falls silent stops instead of driving on', () => {
  const motion = new FriendMotion()
  motion.receive(packState(0, { ...still, speed: 30 }, 0), 0)
  for (let frame = 0; frame < 300; frame++) motion.step(1 / 60, frame / 60)
  expect(motion.shown.s).toBeLessThanOrEqual(100 + 30 * guessLaw.reach + 0.01)
  expect(motion.shown.speed).toBe(0)
})

test('a friend who is put back on the road appears there at once', () => {
  const motion = new FriendMotion()
  motion.receive(packState(0, still, 0), 0)
  motion.step(1 / 60, 0)
  motion.receive(packState(0.1, { ...still, s: 900 }, 0), 0.1)
  motion.step(1 / 60, 0.1)
  expect(motion.shown.s).toBe(900)
})

test('a friend who is heard again after a silence does not slide across the road', () => {
  const motion = new FriendMotion()
  motion.receive(packState(0, still, 0), 0)
  motion.step(1 / 60, 0)
  expect([motion.silent(1.8), motion.silent(2)]).toEqual([false, true])
  motion.receive(packState(2.4, { ...still, s: 118 }, 0), 2.5)
  expect(motion.silent(2.5)).toBe(false)
  motion.step(1 / 60, 2.5)
  expect(motion.shown.s).toBe(118)
})

const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

test('a friend who rolls over the roof is seen turning the same way all along', () => {
  const motion = new FriendMotion()
  for (let frame = 0; frame < 240; frame++) {
    const now = frame / 60
    if (frame % 2 === 0)
      motion.receive(packState(now, { ...still, roll: wrapped(3 * now) }, 0), now)
    const before = motion.shown.roll
    motion.step(1 / 60, now)
    if (now > 1) expect(Math.abs(wrapped(motion.shown.roll - 3 * now))).toBeLessThan(0.5)
    if (now > 1) expect(Math.abs(motion.shown.roll - before)).toBeLessThan(0.1)
  }
})

test.each([
  { pitch: 1.1, roll: 0 },
  { pitch: 0.5, roll: 2.6 },
])('a friend who slides along tipped over at %p stays at their height', (tipped) => {
  const motion = new FriendMotion()
  for (let frame = 0; frame < 120; frame++) {
    const now = frame / 60
    const pose = { ...still, ...tipped, s: 100 + 8 * now, speed: 8 }
    if (frame % 6 === 0) motion.receive(packState(now - 0.1, pose, 0), now)
    motion.step(1 / 60, now)
    expect(Math.abs(motion.shown.y - still.y)).toBeLessThan(0.05)
  }
})

test('a push that no message has answered yet slides and turns a friend less and less', () => {
  const pushed = (shock: { x: number; s: number; spin: number }) => {
    const motion = new FriendMotion()
    motion.receive(packState(0, { ...still, speed: 10 }, 0), 0.3)
    motion.strike(shock, 0.3)
    for (let frame = 1; frame <= 40; frame++) motion.step(1 / 60, 0.3 + frame / 60)
    return motion.shown
  }
  const aside = pushed({ x: 8, s: 0, spin: 0 })
  expect(aside.x).toBeGreaterThan(2)
  expect(aside.x).toBeLessThan(3.5)
  expect(aside.lateralSpeed).toBeLessThan(3)
  const turned = pushed({ x: 0, s: 0, spin: 3 })
  expect(turned.yaw).toBeLessThan(1.05)
  expect(turned.yawRate).toBeLessThan(1)
})
