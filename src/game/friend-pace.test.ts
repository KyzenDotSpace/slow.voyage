import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { type CarState, carFrameBytes, passFrame, readPassedFrame } from '../rooms/car-frame'
import { bodyFootprint } from './car-bodies'
import type { RoadEngine } from './engine'
import { push } from './friend-crash'
import { FriendGuess, guessLaw } from './friend-guess'
import { FriendMotion } from './friend-motion'
import { FriendPace, paceLaw } from './friend-pace'
import { Friends } from './friends'
import { CarPhysics, type Input } from './physics'
import { roadLevel, roadPoint } from './road'
import { SimulationClock } from './simulation-clock'
import { defaults, type Settings, World } from './world'

const hadDocument = Boolean(Reflect.get(globalThis, 'document'))
const element = () => ({
  dataset: {},
  style: { setProperty() {} },
  setAttribute() {},
  toggleAttribute() {},
  append() {},
  after() {},
  remove() {},
  getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
})

beforeAll(() => {
  if (!hadDocument) Reflect.set(globalThis, 'document', { createElement: element })
})

afterAll(() => {
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

const settings: Settings = { ...defaults, landscape: 'forest', seed: 918, traffic: 'off' }
const frame = 1 / 60

const standingAt = (world: World, s: number, distance = 2, back = false): CarState => {
  const road = world.road(s)
  const place = roadPoint(road, s, distance)
  return {
    time: 0,
    x: place.x,
    s: place.s,
    y: roadLevel(road, distance, world.roadway),
    yaw: road.yaw + (back ? Math.PI : 0),
    pitch: 0,
    roll: 0,
    speed: 0,
    accel: 0,
    lateralSpeed: 0,
    steering: 0,
    yawRate: 0,
    rpm: 800,
    slip: 0,
    flags: 0,
  }
}

function drives(seconds: number, nearest: number, input?: (car: CarPhysics, t: number) => Input) {
  const world = new World(settings)
  const car = new CarPhysics(world, 3000)
  car.reset(3000, 2)
  const pace = new FriendPace(world)
  const motion = new FriendMotion(world)
  let sent = 0
  let worst = 0
  for (let n = 0; n < seconds * 60; n++) {
    const time = n * frame
    for (let half = 0; half < 2; half++)
      car.update(frame / 2, input?.(car, time) ?? car.autoInput(27, 2), settings)
    const { x, s, y, yaw, pitch, roll, speed, lateralSpeed, yawRate } = car
    const pose = { x, s, y, yaw, pitch, roll, speed, lateralSpeed, yawRate }
    const state = { ...standingAt(world, 3000), ...pose, time }
    if (pace.due(state, nearest)) {
      pace.told(state)
      motion.receive(state, time)
      sent++
    }
    motion.step(frame, time)
    worst = Math.max(worst, Math.hypot(motion.shown.x - x, motion.shown.s - s))
  }
  return { rate: sent / seconds, worst }
}

test('a car on a winding road needs few messages and is shown where it is', () => {
  const { rate, worst } = drives(60, 10)
  expect(rate).toBeLessThan(3.5)
  expect(worst).toBeLessThan(0.35)
})

test('a car nobody draws tells only where it is on the map', () => {
  const { rate, worst } = drives(60, 1200)
  expect(rate).toBeLessThan(1)
  expect(worst).toBeLessThan(25)
})

test('hard braking is told at once and overshoots by no more than a little', () => {
  const { worst } = drives(20, 10, (car, t) => ({
    ...car.autoInput(27, 2),
    ...(t > 12 && { throttle: 0, brake: 1 }),
  }))
  expect(worst).toBeLessThan(0.5)
})

test('a standing car gives a sign of life once a second', () => {
  const world = new World(settings)
  const pace = new FriendPace(world)
  let sent = 0
  for (let n = 0; n < 600; n++) {
    const state = { ...standingAt(world, 3000), time: n * frame }
    if (!pace.due(state, 10)) continue
    pace.told(state)
    sent++
  }
  expect(sent).toBeGreaterThanOrEqual(10)
  expect(sent).toBeLessThanOrEqual(11)
})

test('while a friend has not been heard yet the own place is told often', () => {
  const world = new World(settings)
  const pace = new FriendPace(world)
  let sent = 0
  for (let n = 0; n < 600; n++) {
    const state = { ...standingAt(world, 3000), time: n * frame }
    if (!pace.due(state, Number.POSITIVE_INFINITY, paceLaw.awaited)) continue
    pace.told(state)
    sent++
  }
  expect(sent).toBeGreaterThan(45)
  expect(sent).toBeLessThanOrEqual(51)
})

test('lights, blows and a message that did not go out are told in the next frame', () => {
  const world = new World(settings)
  const pace = new FriendPace(world)
  const at = (time: number, change: Partial<CarState> = {}) => ({
    ...standingAt(world, 3000),
    time,
    ...change,
  })
  expect(pace.due(at(0), 10)).toBe(true)
  expect(pace.due(at(frame), 10)).toBe(true)
  pace.told(at(frame))
  expect(pace.due(at(2 * frame), 10)).toBe(false)
  expect(pace.due(at(3 * frame, { flags: 1 }), 10)).toBe(true)
  pace.told(at(3 * frame, { flags: 1 }))
  expect(pace.due(at(4 * frame, { flags: 1, lateralSpeed: 2 }), 10)).toBe(true)
})

test('a car takes what the others leave of the limit of the room', () => {
  const world = new World(settings)
  const pace = new FriendPace(world)
  const others = 42
  let sent = 0
  let heard = 0
  for (let n = 0; n < 1200; n++) {
    for (; heard < n * frame * others; heard++) pace.heard()
    const state = { ...standingAt(world, 3000), time: n * frame, flags: n % 2 }
    if (!pace.due(state, 10)) continue
    pace.told(state)
    sent++
  }
  expect(sent).toBeLessThanOrEqual(20 * (paceLaw.room - others) + paceLaw.spare + 1)
  expect(sent).toBeGreaterThan(20 * (paceLaw.room - others) * 0.9)
})

test('in a full room a large miss goes first and a small one waits', () => {
  const world = new World(settings)
  const miss = (off: number) => {
    const pace = new FriendPace(world)
    const at = (time: number) => standingAt(world, 3000, 2 + (time && off))
    pace.due(at(0), 10)
    pace.told(at(0))
    for (let n = 0; n < 6; n++) pace.heard()
    return pace.due({ ...at(1), time: 0.001 }, 10)
  }
  expect([0.2, 0.5].map(miss)).toEqual([false, true])
})

const fullest = (cars: number, delay: number) => {
  const paces = Array.from({ length: cars }, () => new FriendPace(null))
  const road = new World(settings)
  const travelling: { at: number; to: number }[] = []
  const sent: number[] = []
  for (let n = 0; n < 600; n++)
    for (const [who, pace] of paces.entries()) {
      const time = (n + who / cars) * frame
      for (const { to } of travelling.filter(({ at }) => at <= time)) if (to === who) pace.heard()
      const left = travelling.filter(({ at, to }) => at > time || to !== who)
      travelling.splice(0, travelling.length, ...left)
      const state = { ...standingAt(road, 3000), time, flags: n % 2 }
      if (!pace.due(state, 10, undefined, { cars, delay })) continue
      pace.told(state)
      sent.push(time)
      for (let to = 0; to < cars; to++) if (to !== who) travelling.push({ at: time + delay, to })
    }
  return Math.max(...sent.map((from) => sent.filter((at) => at >= from && at < from + 1).length))
}

test.each([0.02, 0.3, 0.6, 1])(
  'ten cars that hear each other %p s late stay within the limit of a second',
  (delay) => {
    expect(fullest(10, delay)).toBeLessThanOrEqual(85)
  },
)

test('a reset, a wide miss and a hard crash go out ahead of an empty budget', () => {
  const world = new World(settings)
  const goes = (change: Partial<CarState>) => {
    const pace = new FriendPace(world)
    const at = (time: number) => ({ ...standingAt(world, 3000), time })
    pace.due(at(0), 10)
    pace.told(at(0))
    for (let n = 0; n < 200; n++) pace.heard()
    return pace.due({ ...at(0.01), ...change }, 10)
  }
  const { x, s } = standingAt(world, 3000)
  const changes = [{ s: s + 30 }, { x: x + 2.5 }, { lateralSpeed: 5 }, { x: x + 1 }, { speed: 2 }]
  expect(changes.map(goes)).toEqual([true, true, true, false, false])
})

const thrown = [
  [0, -11.86, 11643.49, -0.867, 28.04, -7.16, -0.38],
  [0.017, -11.58, 11643.98, -0.917, 31.55, -12.7, -2.73],
  [0.033, -11.28, 11644.45, -0.952, 31.08, -12.42, -1.92],
  [0.05, -10.97, 11644.91, -0.977, 30.7, -11.82, -1.34],
  [0.067, -10.64, 11645.34, -0.994, 30.43, -11.06, -0.91],
  [0.084, -10.31, 11645.76, -1.005, 30.23, -10.19, -0.63],
  [0.1, -9.97, 11646.16, -1.013, 30.08, -9.31, -0.41],
  [0.117, -9.57, 11646.66, -0.923, 37.34, -8.96, 4.94],
  [0.134, -9.16, 11647.15, -0.858, 37.59, -5.74, 3.6],
  [0.151, -8.74, 11647.62, -0.81, 37.27, -4.32, 2.63],
  [0.168, -8.34, 11648.1, -0.775, 37.22, -2.8, 1.96],
  [0.184, -7.94, 11648.57, -0.749, 37.21, -1.82, 1.45],
  [0.202, -7.54, 11649.05, -0.73, 37.07, -1.16, 1.03],
  [0.218, -7.15, 11649.52, -0.716, 36.96, -0.7, 0.76],
  [0.235, -6.76, 11649.99, -0.707, 36.73, -0.49, 0.47],
  [0.251, -6.43, 11650.42, -0.621, 27.26, -2.19, 2.95],
  [0.269, -6.22, 11650.81, -0.5, 27.24, -1.81, 1.82],
  [0.285, -6.03, 11651.23, -0.421, 27.23, -1.53, 1.15],
  [0.301, -5.88, 11651.66, -0.368, 27.23, -1.14, 0.84],
  [0.318, -5.73, 11652.09, -0.332, 27.24, -0.82, 0.65],
  [0.334, -5.6, 11652.52, -0.306, 27.24, -0.58, 0.5],
  [0.351, -5.48, 11652.96, -0.287, 27.23, -0.35, 0.5],
  [0.367, -5.35, 11653.4, -0.272, 27.23, -0.12, 0.5],
  [0.384, -5.23, 11653.83, -0.259, 27.22, 0.11, 0.5],
  [0.401, -5.12, 11654.27, -0.247, 27.21, 0.34, 0.5],
  [0.418, -5, 11654.71, -0.237, 27.2, 0.57, 0.5],
  [0.435, -4.88, 11655.15, -0.227, 27.19, 0.8, 0.5],
] as const

test('after a hard hit the news go on within a tenth of a second, whatever is left of the share', () => {
  const world = new World({ ...settings, roadMode: 'winding' })
  const pace = new FriendPace(world)
  const company = { cars: 10, delay: 0.3 }
  const states = thrown.map(([time, x, s, yaw, speed, lateralSpeed, yawRate]) => ({
    ...standingAt(world, s),
    ...{ time, x, yaw, speed, lateralSpeed, yawRate },
  }))
  const [first] = states as [CarState]
  for (const time of [-0.13, -0.07]) {
    pace.due({ ...first, time }, 5, undefined, company)
    pace.told({ ...first, time })
  }
  const told: number[] = []
  for (const state of states) {
    if (!pace.due(state, 5, undefined, company)) continue
    pace.told(state)
    told.push(state.time)
  }
  const hits = states.filter(({ speed, lateralSpeed }, n) => {
    const before = states[n - 1]
    return before && Math.hypot(speed - before.speed, lateralSpeed - before.lateralSpeed) > 4
  })
  expect(hits.length).toBe(3)
  const waits = hits.map(({ time }) => (told.find((at) => at > time) ?? 9) - time)
  expect(hits.every(({ time }) => told.includes(time))).toBe(true)
  expect(Math.max(...waits)).toBeLessThanOrEqual(0.1)
})

const pileUp = (struck: number, delay: number, seed: number) => {
  const world = new World({ ...settings, roadMode: 'winding' })
  const course = { ...settings, roadMode: 'winding' } as const
  let dice = seed * 7919 + 13
  const roll = () => {
    dice = (dice * 1664525 + 1013904223) >>> 0
    return dice / 2 ** 32
  }
  const cars = Array.from({ length: 10 }, (_, who) => {
    const lane = who % 2 ? 2 : -2
    const body = new CarPhysics(world, 3000)
    body.reset(3000 + who * 12, lane)
    body.speed = 25
    const hitAt = (who * struck) % 10 < struck ? 4 + roll() * 0.1 : Number.POSITIVE_INFINITY
    const [angle, size] = [roll() * Math.PI * 2, 4.5 + roll() * 5.5]
    const spin = (roll() < 0.5 ? -1 : 1) * (2 + roll() * 3)
    return {
      ...{ body, lane, hitAt },
      ...{ shock: { x: Math.sin(angle) * size, s: Math.cos(angle) * size, spin } },
      ...{ pace: new FriendPace(world), motion: new FriendMotion(world), hit: false },
      mail: [] as CarState[],
    }
  })
  const travelling: { at: number; from: number }[] = []
  const sent: number[] = []
  const misses: number[] = []
  for (let n = 0; n < 420; n++)
    for (const [who, car] of cars.entries()) {
      const { body, pace, motion, mail } = car
      const time = (n + who / 10) * frame
      for (let half = 0; half < 2; half++)
        body.update(frame / 2, body.autoInput(25, car.lane), course)
      if (!car.hit && time >= car.hitAt) {
        car.hit = true
        push(body, car.shock)
      }
      while (travelling[0] && travelling[0].at <= time) {
        const from = travelling.shift()?.from
        for (const [other, { pace }] of cars.entries()) if (other !== from) pace.heard()
      }
      const { x, s, y, yaw, pitch, roll: lean, speed, lateralSpeed, yawRate } = body
      const busy = time > 2 && time < Math.min(car.hitAt, 4.1)
      const state = {
        ...standingAt(world, 3000),
        ...{ x, s, y, yaw, pitch, roll: lean, speed, lateralSpeed, yawRate, time },
        flags: busy ? n % 2 : 0,
      }
      if (pace.due(state, 12, undefined, { cars: 10, delay })) {
        pace.told(state)
        sent.push(time)
        mail.push(state)
        travelling.push({ at: time + delay, from: who })
      }
      while (mail[0] && mail[0].time + delay <= time) motion.receive(mail.shift() as CarState, time)
      if (!motion.known) continue
      motion.step(frame, time)
      if (car.hit) misses.push(Math.hypot(motion.shown.x - x, motion.shown.s - s))
    }
  const fullest = sent.map((from) => sent.filter((at) => at >= from && at < from + 1).length)
  return { most: Math.max(...fullest), misses }
}

test.each([
  [2, 0.002, 0.49],
  [4, 0.002, 0.49],
  [10, 0.002, 0.49],
  [2, 0.3, 2.68],
  [4, 0.3, 2.68],
  [10, 0.3, 2.68],
])(
  'in a busy room %p cars hit at once, heard %p s late, are shown within %p m of their place',
  (struck, delay, far) => {
    const runs = [3, 5, 8].map((seed) => pileUp(struck, delay, seed))
    const misses = runs.flatMap(({ misses }) => misses).sort((one, other) => one - other)
    expect(misses[Math.floor(misses.length * 0.999)]).toBeLessThan(far)
    expect(Math.max(...runs.map(({ most }) => most))).toBeLessThanOrEqual(98)
  },
)

test('the last place of the own share is for a large miss', () => {
  const world = new World(settings)
  const company = { cars: 10, delay: 0.3 }
  const miss = (off: number) => {
    const pace = new FriendPace(world)
    const at = (time: number, distance = 2) => ({ ...standingAt(world, 3000, distance), time })
    for (const time of [0, 0.01]) {
      pace.due(at(time), 10, undefined, company)
      pace.told(at(time))
    }
    return pace.due(at(0.1, 2 + off), 10, undefined, company)
  }
  expect([0.2, 0.5].map(miss)).toEqual([false, true])
})

test.each([false, true])('the guess follows the bend and the hill, turned round: %p', (back) => {
  const world = new World(settings)
  for (let s = 2000; s < 6000; s += 237) {
    const guess = new FriendGuess(world)
    const from = standingAt(world, s, back ? -2 : 2, back)
    const bend = (world.road(s + 2).yaw - world.road(s - 2).yaw) / 4
    const yawRate = (bend * 27 * (back ? -1 : 1)) / Math.hypot(1, world.road(s).dx)
    guess.set({ ...from, speed: 27, yawRate })
    guess.advance(1)
    const along = s + (back ? -1 : 1) * 24
    const near = Array.from({ length: 160 }, (_, n) => world.road(along + (n - 80) / 10))
    const off = Math.min(
      ...near.map((road, n) => {
        const place = roadPoint(road, along + (n - 80) / 10, back ? -2 : 2)
        return Math.hypot(place.x - guess.pose.x, place.s - guess.pose.s)
      }),
    )
    expect(off).toBeLessThan(0.3)
    expect(Math.abs(guess.pose.y - from.y)).toBeLessThan(6)
  }
})

const spun = [
  [0, 8.21, 11781.4, 0.167, 31.79, 10.06, 1.62],
  [0.098, 8.64, 11784.67, 0.343, 29.21, 14.73, 1.87],
  [0.198, 9.02, 11787.89, 0.542, 25.51, 19.45, 2.08],
  [0.298, 9.34, 11791.04, 0.758, 20.59, 23.71, 2.23],
  [0.397, 9.63, 11794.13, 0.947, 15.67, 26.37, 1.52],
  [0.496, 9.88, 11797.15, 1.053, 12.68, 27.08, 0.67],
  [0.598, 10.11, 11800.09, 1.068, 12.1, 26.57, -0.29],
] as const

test('a car that spins on the handbrake is guessed along the way it slides, not along its nose', () => {
  const world = new World({ ...settings, roadMode: 'winding' })
  const misses = spun.slice(0, -2).map(([time, x, s, yaw, speed, lateralSpeed, yawRate], n) => {
    const [later, toX, toS] = spun[n + 2] as (typeof spun)[number]
    const guess = new FriendGuess(world)
    guess.set({ ...standingAt(world, s), x, s, yaw, speed, lateralSpeed, yawRate, time })
    guess.advance(later - time)
    return Math.hypot(guess.pose.x - toX, guess.pose.s - toS)
  })
  expect(Math.max(...misses)).toBeLessThan(0.35)
})

test('a car heard no more stands still after the reach of the guess', () => {
  const world = new World(settings)
  const guess = new FriendGuess(world)
  guess.set({ ...standingAt(world, 3000), speed: 27 })
  guess.advance(guessLaw.reach + 1)
  const { x, s } = guess.pose
  guess.advance(1)
  expect([guess.pose.x, guess.pose.s, guess.pose.speed]).toEqual([x, s, 0])
})

function page(
  offset: number,
  phase: number,
  trusting: boolean,
  world = new World(settings),
  start = 3000,
) {
  const physics = new CarPhysics(world, start)
  physics.reset(start, offset)
  const engine = {
    ...{ world, settings, physics, software: true, disposed: false, moving: true },
    canvas: { ...element(), clientWidth: 1600, clientHeight: 900, height: 900 },
    camera: new THREE.PerspectiveCamera(),
    scene: new THREE.Scene(),
    lamps: { level: 0 },
    skids: { trace() {} },
    reflect() {},
    shadedPaint: () => 1,
    coveredHaze: () => 0,
  }
  const turn = { now: 0 }
  const friends = new Friends(engine as unknown as RoadEngine, (at) =>
    at === undefined ? turn.now : at / 1000,
  )
  friends.look(1, 'Ben', settings, true)
  friends.trust(trusting)
  const out: Uint8Array<ArrayBuffer>[] = []
  friends.onFrame = (bytes) => {
    if (bytes.byteLength === carFrameBytes) out.push(bytes)
    return true
  }
  return Object.assign(turn, {
    ...{ physics, friends, out, simulation: new SimulationClock(), phase, last: 0 },
  })
}

test.each([0, 5])(
  'a page hidden from second %p on costs the others no more messages and is in place soon after it shows',
  (hides) => {
    const drivers = 10
    const hidden = 0
    const shows = hides + 60
    const delay = 0.15
    const world = new World(settings)
    const place = (who: number) => (who === hidden ? 3300 : 3000 + who * 12)
    const pages = Array.from({ length: drivers }, (_, who) => page(2, 0, true, world, place(who)))
    for (const [who, { friends }] of pages.entries()) {
      friends.leave(who)
      for (let seat = 0; seat < drivers; seat++)
        if (seat !== who) friends.look(seat, `Ben ${seat}`, settings, true)
    }
    const line: { at: number; from: number; state: CarState }[] = []
    const told: { at: number; from: number }[] = []
    const seen = (by: number, who: number) => {
      const { friends } = pages[by] as (typeof pages)[number]
      const { cars } = friends as unknown as { cars: Map<number, { motion: FriendMotion }> }
      return cars.get(who)?.motion
    }
    const far = (by: number, who: number) => {
      const motion = seen(by, who)
      const car = pages[who]?.physics
      if (!motion?.known || !car) return Number.POSITIVE_INFINITY
      return Math.hypot(motion.shown.x - car.x, motion.shown.s - car.s)
    }
    for (let n = 1; n <= (shows + 1) * 60; n++) {
      const now = n * frame
      for (const one of pages) one.now = now
      while (line[0] && line[0].at <= now) {
        const { from, state } = line.shift() as (typeof line)[number]
        for (const [who, { friends }] of pages.entries())
          if (who !== from) friends.receive(from, state)
      }
      for (const [who, { friends, physics, out }] of pages.entries()) {
        if (who === hidden && now >= hides && now < shows) continue
        physics.update(frame, physics.autoInput(5, 2), settings)
        friends.frame(frame, now, 0, now)
        for (const bytes of out.splice(0)) {
          const state = readPassedFrame(passFrame(who, bytes).buffer)?.state
          if (!state) continue
          told.push({ at: now, from: who })
          line.push({ at: now + delay, from: who, state })
        }
      }
      if (n === shows * 60 - 1) expect(seen(1, hidden)?.known).toBe(hides > 0)
    }
    const rate = (from: number, to: number) =>
      told.filter(({ at, from: who }) => who !== hidden && at >= from && at < to).length /
      (to - from) /
      (drivers - 1)
    expect(rate(0, shows)).toBeLessThan(5)
    expect(rate(hides + 6, shows)).toBeLessThan(3.5)
    for (let who = 1; who < drivers; who++) {
      expect(far(who, hidden)).toBeLessThan(0.5)
      expect(far(hidden, who)).toBeLessThan(0.5)
    }
    for (const { friends } of pages) friends.dispose()
  },
)

test.each([
  ['a moving host', true, 20, 2, 2.3],
  ['another moving car', false, 20, 0, 1.2],
  ['a standing host', true, 0, 0, 1.2],
])(
  'after the greeting %s tells an unheard friend its place at its own pace',
  (_, hosts, speed, least, most) => {
    const { friends, physics, out } = page(2, 0, true)
    friends.hosts = () => hosts
    for (let n = 1; n <= 30 * 60; n++) {
      if (speed) physics.update(frame, physics.autoInput(speed, 2), settings)
      friends.frame(frame, frame, 0, n * frame)
      if (n === 10 * 60) out.length = 0
    }
    expect(out.length / 20).toBeGreaterThanOrEqual(least * 0.95)
    expect(out.length / 20).toBeLessThan(most)
    friends.dispose()
  },
)

const keys = (car: CarPhysics, t: number): Input => {
  const easy = car.autoInput(25, 2)
  const beat = Math.floor(t * 8) % 5
  return {
    ...easy,
    steer: beat === 0 ? Math.sign(easy.steer) : beat === 3 ? easy.steer : 0,
    steeringSource: beat === 0 ? 'digital' : null,
    brake: t % 9 > 8.4 ? 1 : easy.brake,
    handbrake: t % 23 > 22.5,
    boost: t % 17 > 15,
  }
}

const bits = (car: CarPhysics) =>
  Buffer.from(
    Float64Array.from(
      Object.entries(car).flatMap(([, value]) => (typeof value === 'number' ? [value] : [])),
    ).buffer,
  ).toString('hex')

test.each([
  [true, 0],
  [false, 14],
])('a hit is no acceleration when friends guess: %p', (trusting, most) => {
  const { friends, physics, out } = page(2, 0, trusting)
  for (let n = 1; n <= 40; n++) {
    if (n === 30) physics.speed += 8
    friends.receive(1, { ...standingAt(new World(settings), 3040), time: n * frame })
    friends.frame(frame, frame, 0, n * frame)
  }
  const told = out.map((bytes) => readPassedFrame(passFrame(1, bytes).buffer)?.state.accel ?? 0)
  expect(Math.max(...told)).toBeCloseTo(most, 1)
  expect(out.length).toBeGreaterThan(1)
})

test('the own car and its steering are the same to the last bit, with and without the stamp', () => {
  const runs = [false, true].map((trusting) => page(2, 0, trusting))
  const alone = page(2, 0, true)
  const world = new World(settings)
  const own = bodyFootprint(settings)
  for (let n = 1; n < 60 * 60; n++) {
    const now = n / 57.3
    const elapsed = 1 / 57.3
    for (const run of runs) {
      run.friends.receive(1, { ...standingAt(world, 3600), time: now })
      run.simulation.advance(elapsed, (step) => {
        run.physics.update(step, keys(run.physics, now), settings)
        run.friends.collide(run.physics, own, step, now)
      })
      run.friends.frame(elapsed, elapsed, 0, now, run.simulation.accumulator)
    }
    alone.simulation.advance(elapsed, (step) =>
      alone.physics.update(step, keys(alone.physics, now), settings),
    )
    if (n % 60) continue
    const wanted = bits(alone.physics)
    expect(runs.map(({ physics }) => bits(physics))).toEqual([wanted, wanted])
  }
  expect(alone.physics.s).toBeGreaterThan(3600)
  expect(runs[1]?.out.length).toBeLessThan((runs[0]?.out.length ?? 0) / 2)
}, 60000)

function together(trusting: boolean) {
  const pages = [page(-2, 0, trusting), page(2, 0.0071, trusting)]
  const own = bodyFootprint(settings)
  const centre = (own.front - own.rear) / 2
  const trail = pages.map(() => new Map<number, number>())
  const seen = pages.map(() => new Map<number, number>())
  const moments = pages.map(() => 0)
  for (let n = 1; n < 30 * 60; n++) {
    for (const [index, one] of pages.entries()) {
      const now = n * frame * (index ? 1.0007 : 1) + one.phase
      const elapsed = now - one.last
      one.last = now
      const friend = [
        ...(one.friends as unknown as { cars: Map<number, FriendSeen> }).cars.values(),
      ][0]
      one.simulation.advance(elapsed, (step) => {
        one.physics.update(step, one.physics.autoInput(25, index ? 2 : -2), settings)
        one.friends.collide(one.physics, own, step, now)
        moments[index] = (moments[index] ?? 0) + step
        const { s, yaw } = one.physics
        const moment = Math.round((moments[index] ?? 0) * 1e6)
        trail[index]?.set(moment, s + Math.cos(yaw) * centre)
        if (friend?.present) seen[index]?.set(moment, friend.user.along)
      })
      one.friends.frame(elapsed, elapsed, 0, now, one.simulation.accumulator)
      const other = pages[1 - index]
      for (const bytes of one.out.splice(0)) {
        const passed = readPassedFrame(passFrame(1, bytes).buffer)
        if (passed) other?.friends.receive(1, passed.state)
      }
    }
  }
  return seen.map((marks, index) => {
    const truth = [...(trail[1 - index] ?? [])]
    const gaps: number[] = []
    let at = 0
    for (const [moment, along] of marks) {
      while (truth[at + 1] && (truth[at + 1]?.[0] ?? 0) <= moment) at++
      const [before, after] = [truth[at], truth[at + 1]]
      if (!before || !after || moment < before[0] || moment < 20e6) continue
      const share = (moment - before[0]) / (after[0] - before[0])
      gaps.push(along - (before[1] + (after[1] - before[1]) * share))
    }
    return gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length
  })
}

interface FriendSeen {
  present: boolean
  user: { along: number }
}

test('both sides judge a contact at the same moment', () => {
  for (const gap of together(true)) expect(Math.abs(gap)).toBeLessThan(0.05)
})
