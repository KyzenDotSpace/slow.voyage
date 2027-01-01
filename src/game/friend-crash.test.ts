import { expect, test } from 'bun:test'
import { readHitFrame, type Shock, writeHitFrame } from '../rooms/hit-frame'
import {
  type CrashCar,
  CrashLedger,
  clash,
  contactBetween,
  crashLaw,
  push,
  recoil,
  velocityOf,
} from './friend-crash'
import { FriendMotion } from './friend-motion'
import { FriendPace } from './friend-pace'
import { random } from './world'

const step = 1 / 120

interface Start {
  x?: number
  along: number
  yaw?: number
  speed: number
  mass?: number
  length?: number
  brakes?: number
}

class Driver {
  car: CrashCar
  readonly mass: number
  readonly brakes: number
  readonly motion = new FriendMotion()
  readonly ledger = new CrashLedger()
  readonly inbox: { at: number; read: () => void }[] = []
  felt = { x: 0, s: 0, spin: 0 }
  struck = false
  deepest = 0
  nearest = Number.POSITIVE_INFINITY
  private arrives = 0

  constructor({ x = 0, along, yaw = 0, speed, mass = 1500, length = 4.5, brakes = 0 }: Start) {
    this.mass = mass
    this.brakes = brakes
    this.car = {
      x,
      along,
      yaw,
      speed,
      lateralSpeed: 0,
      yawRate: 0,
      halfLength: length / 2,
      halfWidth: 0.95,
    }
  }

  feel(shock: Shock) {
    push(this.car, shock)
    this.struck = true
    this.felt = {
      x: this.felt.x + shock.x,
      s: this.felt.s + shock.s,
      spin: this.felt.spin + shock.spin,
    }
  }

  drive() {
    const { car } = this
    const [x, s] = velocityOf(car)
    car.x += x * step
    car.along += s * step
    const turn = car.yawRate * step
    const speed = car.speed * Math.cos(turn) + car.lateralSpeed * Math.sin(turn)
    car.lateralSpeed = car.lateralSpeed * Math.cos(turn) - car.speed * Math.sin(turn)
    car.speed = speed - Math.sign(speed) * Math.min(Math.abs(speed), this.brakes * step)
    car.yaw += turn
  }

  post(at: number, delay: number, read: () => void) {
    this.arrives = Math.max(this.arrives, at + delay)
    this.inbox.push({ at: this.arrives, read })
  }

  hear(now: number) {
    while (this.inbox[0] && this.inbox[0].at <= now) this.inbox.shift()?.read()
  }
}

function meet(
  one: Start,
  other: Start,
  delay = 0.15,
  jitter = 0.03,
  seconds = 4,
  luck = 1,
  late = 0,
  sparing = false,
) {
  const paces = [new FriendPace(null), new FriendPace(null)]
  const drivers = [new Driver(one), new Driver(other)] as const
  const roll = random(luck)
  const tell = [false, false]
  let sent = -1
  for (let turn = 0; turn < seconds / step; turn++) {
    const now = turn * step
    for (const driver of drivers) driver.drive()
    for (const [index, driver] of drivers.entries()) {
      const friend = drivers[1 - index] as Driver
      driver.hear(now)
      driver.motion.step(step, now)
      if (!driver.motion.known) continue
      const { shown } = driver.motion
      const ghost: CrashCar = { ...friend.car, ...shown, along: shown.s }
      const hit = clash(driver.car, ghost, driver.mass, friend.mass)
      if (hit) {
        const share = friend.mass / (friend.mass + driver.mass)
        driver.car.x += hit.normal[0] * hit.depth * share
        driver.car.along += hit.normal[1] * hit.depth * share
        shown.x -= hit.normal[0] * hit.depth * (1 - share)
        shown.s -= hit.normal[1] * hit.depth * (1 - share)
      }
      if (hit?.approach) {
        driver.feel(hit.mine)
        driver.motion.strike(hit.theirs, now)
        driver.ledger.struck(hit.mine, hit.theirs, now)
      }
      const due = driver.ledger.ready(now, sparing) && driver.ledger.take(now)
      if (due) {
        tell[index] = true
        const { shock } = readHitFrame(writeHitFrame(1, due).buffer) as { shock: Shock }
        friend.post(now, delay + roll() * jitter, () => {
          const heard = friend.inbox[0]?.at ?? now + delay
          const rest = friend.ledger.hear(shock, heard, sparing)
          if (!rest) return
          friend.feel(rest)
          friend.motion.strike(recoil(rest, friend.mass, driver.mass), heard)
        })
      }
    }
    const [first, second] = drivers
    const real = contactBetween(first.car, second.car)
    first.deepest = Math.max(first.deepest, real?.depth ?? 0)
    if (now - sent < 1 / (sparing ? 60 : 30)) continue
    sent = now
    for (const [index, { car }] of drivers.entries()) {
      const friend = drivers[1 - index] as Driver
      const state = {
        ...{
          time: now + (index ? 0 : late),
          x: car.x,
          s: car.along,
          y: 0,
          yaw: car.yaw,
          pitch: 0,
          roll: 0,
        },
        ...{ speed: car.speed, lateralSpeed: car.lateralSpeed, yawRate: car.yawRate },
        ...{ accel: 0, steering: 0, rpm: 0, slip: 0, flags: 0 },
      }
      const pace = paces[index] as FriendPace
      const gap = Math.hypot(friend.car.x - car.x, friend.car.along - car.along)
      const due = pace.due(state, gap)
      if (sparing && !due && !tell[index]) continue
      tell[index] = false
      pace.told(state)
      friend.post(now, delay + roll() * jitter, () =>
        friend.motion.receive(state, Math.max(now + delay, friend.inbox[0]?.at ?? 0)),
      )
    }
  }
  return drivers
}

const kmh = (speed: number) => speed / 3.6
const moved = ({ felt }: Driver) => Math.hypot(felt.x, felt.s)
const momentum = (drivers: readonly Driver[]) =>
  drivers.reduce(
    (total, { felt, mass }) => [total[0] + felt.x * mass, total[1] + felt.s * mass] as const,
    [0, 0] as readonly [number, number],
  )

const crashes: Record<string, [Start, Start]> = {
  'a gentle tap from behind': [
    { along: 0, speed: kmh(30) },
    { along: 12, speed: kmh(22) },
  ],
  'a rear end hit at motorway speed': [
    { along: 0, speed: kmh(160) },
    { along: 40, speed: kmh(90) },
  ],
  'a hit from behind at 350 km/h': [
    { along: 0, speed: kmh(350) },
    { along: 90, speed: kmh(120) },
  ],
  'a parked car': [
    { along: 0, speed: kmh(100) },
    { along: 45, speed: 0 },
  ],
  'a head-on at 100 km/h each': [
    { along: 0, speed: kmh(100) },
    { along: 90, speed: kmh(100), yaw: Math.PI },
  ],
  'a head-on at 250 km/h each': [
    { along: 0, speed: kmh(250) },
    { along: 200, speed: kmh(250), yaw: Math.PI },
  ],
  'an offset head-on': [
    { along: 0, speed: kmh(90) },
    { x: 1.1, along: 80, speed: kmh(90), yaw: Math.PI },
  ],
  'a side swipe': [
    { along: 0, speed: kmh(120), yaw: 0 },
    { x: 3, along: 1, speed: kmh(120), yaw: 0.09 },
  ],
  'a hit in the side at a crossing': [
    { along: 0, speed: kmh(70) },
    { x: -29, along: 30, speed: kmh(70), yaw: -Math.PI / 2 },
  ],
  'a bus into a small car': [
    { along: 0, speed: kmh(80), mass: 9400, length: 11 },
    { along: 30, speed: kmh(40), mass: 1250 },
  ],
  'a motorcycle into a pickup': [
    { along: 0, speed: kmh(110), mass: 275, length: 2.1 },
    { along: 30, speed: kmh(60), mass: 2100 },
  ],
}

for (const [name, [one, other]] of Object.entries(crashes))
  for (const [link, delay, jitter] of [
    ['a near', 0.04, 0.01],
    ['a far', 0.15, 0.04],
    ['a bad', 0.28, 0.12],
  ] as const)
    test.each([false, true])(
      `both drivers feel ${name} over ${link} link, sparing: %p`,
      (sparing) => {
        for (const luck of [1, 2, 3]) {
          const drivers = meet(one, other, delay, jitter, 4, luck, 0, sparing)
          const [first, second] = drivers
          expect(first.struck && second.struck).toBe(true)
          const total = momentum(drivers)
          const exchanged = Math.max(moved(first) * first.mass, moved(second) * second.mass)
          expect(Math.hypot(...total) / exchanged).toBeLessThan(0.3)
          expect(contactBetween(first.car, second.car)?.depth ?? 0).toBeLessThan(0.05)
        }
      },
    )

test.each([
  ['into a parked car', kmh(200), 0, 30, 0],
  ['head-on', kmh(200), kmh(200), 60, Math.PI],
  ['into a slower car', kmh(300), kmh(100), 60, 0],
] as const)('a crash %s counts once when one screen is behind', (_, mine, theirs, along, yaw) => {
  const closing = yaw ? mine + theirs : mine - theirs
  for (const late of [0.02, 0.05, 0.1])
    for (const luck of [1, 2, 3]) {
      const [first, second] = meet(
        { along: 0, speed: mine },
        { along, speed: theirs, yaw },
        0.02,
        0.02,
        3,
        luck,
        late,
      )
      const fair = ((1 + crashLaw.bounce) * closing) / 2
      expect(moved(first)).toBeLessThan(fair * 1.15)
      expect(moved(second)).toBeLessThan(fair * 1.15)
      expect(moved(second)).toBeGreaterThan(fair * 0.7)
    }
})

test('cars that never meet feel nothing', () => {
  const [first, second] = meet({ along: 0, speed: 60 }, { x: 2.4, along: 0, speed: 60 })
  expect(first.struck || second.struck).toBe(false)
})

test('a friend is drawn where they are now, not where they were', () => {
  const [first, second] = meet(
    { along: 0, speed: kmh(250) },
    { x: 4, along: 30, speed: kmh(250) },
    0.2,
    0.05,
  )
  expect(Math.abs(first.motion.shown.s - second.car.along)).toBeLessThan(0.6)
  expect(Math.abs(second.motion.shown.s - first.car.along)).toBeLessThan(0.6)
})

test('a crash keeps momentum and never adds energy', () => {
  const roll = random(11)
  for (let turn = 0; turn < 400; turn++) {
    const car = (along: number): CrashCar => ({
      x: roll() - 0.5,
      along: along + roll(),
      yaw: roll() * 6,
      speed: roll() * 80,
      lateralSpeed: (roll() - 0.5) * 10,
      yawRate: (roll() - 0.5) * 3,
      halfLength: 2.2,
      halfWidth: 0.95,
    })
    const [one, other] = [car(0), car(2.5)]
    const [mass, theirs] = [300 + roll() * 9000, 300 + roll() * 9000]
    const hit = clash(one, other, mass, theirs)
    if (!hit?.approach) continue
    const energy = () =>
      [
        [one, mass],
        [other, theirs],
      ].reduce((total, [body, weight]) => {
        const { speed, lateralSpeed, yawRate, halfLength, halfWidth } = body as CrashCar
        const turning = (4 * halfLength ** 2 + 4 * halfWidth ** 2) / 12
        return (
          total +
          ((weight as number) * (speed ** 2 + lateralSpeed ** 2 + turning * yawRate ** 2)) / 2
        )
      }, 0)
    const before = energy()
    push(one, hit.mine)
    push(other, hit.theirs)
    expect(energy()).toBeLessThanOrEqual(before * 1.0001)
    expect(hit.mine.x * mass + hit.theirs.x * theirs).toBeCloseTo(0, 5)
    expect(hit.mine.s * mass + hit.theirs.s * theirs).toBeCloseTo(0, 5)
  }
})

test('a hit on one corner turns the car', () => {
  const [, second] = meet({ x: -0.9, along: 0, speed: 40 }, { along: 25, speed: 10 })
  expect(Math.abs(second.felt.spin)).toBeGreaterThan(0.2)
})

test('a lasting touch is told at once, then seldom, and ends with the touch', () => {
  const told = (sparing: boolean) => {
    const ledger = new CrashLedger()
    const times: number[] = []
    for (let n = 0; n < 240; n++) {
      const now = n * step
      if (now < 1.3) ledger.struck({ x: 0, s: -0.012, spin: 0 }, { x: 0, s: 0.012, spin: 0 }, now)
      if (ledger.ready(now, sparing) && ledger.take(now)) times.push(now)
    }
    return times
  }
  const [dense, spare] = [told(false), told(true)]
  expect(dense.length).toBeGreaterThan(5)
  expect(spare.length).toBeLessThanOrEqual(3)
  expect(spare[0]).toBe(dense[0] as number)
  expect(spare.every((time) => time < 1.4)).toBe(true)
})

test('a hard blow never waits for a light one', () => {
  const ledger = new CrashLedger()
  const light = { x: 0, s: 0.3, spin: 0 }
  ledger.struck(light, light, 0)
  expect(ledger.ready(0, true) && ledger.take(0)).toBeTruthy()
  ledger.struck(light, light, 0.06)
  expect(ledger.ready(0.06, true)).toBe(false)
  ledger.struck({ x: 0, s: 9, spin: 0 }, { x: 0, s: 9, spin: 0 }, 0.07)
  expect(ledger.ready(0.07, true)).toBe(true)
})
