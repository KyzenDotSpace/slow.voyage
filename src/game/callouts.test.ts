import { describe, expect, test } from 'bun:test'
import {
  type Callout,
  type CalloutCar,
  CalloutQueue,
  calloutPoints,
  calloutRules,
  classifyPass,
  countedPoints,
  DrivingCallouts,
  holdFor,
  multiplier,
} from './callouts'

const kmh = (value: number) => value / 3.6
const half = { halfWidth: 0.9, front: 2.2, rear: 2.2 }
const step = 1 / 60

interface Mover {
  slot: number
  lateral: number
  start: number
  speed: number
  oncoming?: boolean
}

function drive(
  callouts: DrivingCallouts,
  movers: Mover[],
  speed: number,
  seconds: number,
  options: { manual?: boolean; contactAt?: number; offRoadAt?: number; from?: number } = {},
) {
  const heard: Callout[] = []
  callouts.onCallout = (callout) => heard.push(callout)
  let s = options.from ?? 0
  for (let time = 0; time < seconds; time += step) {
    s += speed * step
    const cars: CalloutCar[] = movers.map((mover) => ({
      slot: mover.slot,
      x: mover.lateral,
      along: mover.start + (mover.oncoming ? -1 : 1) * mover.speed * time,
      yaw: mover.oncoming ? Math.PI : 0,
      speed: mover.speed,
      halfWidth: 0.9,
      halfLength: 2.3,
    }))
    callouts.update({
      dt: step,
      player: { x: 0, s, yaw: 0, speed, ...half },
      cars,
      manual: options.manual ?? true,
      contact:
        options.contactAt !== undefined &&
        time >= options.contactAt &&
        time < options.contactAt + 0.1,
      offRoad: options.offRoadAt !== undefined && time >= options.offRoadAt,
    })
  }
  return { heard, s }
}

const gapFor = (clear: number) => clear + half.halfWidth + 0.9

describe('event thresholds', () => {
  test('a close pass needs under 1.2 m of side room and over 20 km/h of closing speed', () => {
    const base = { closing: kmh(40), oncoming: false, moving: true }
    expect(classifyPass({ ...base, clear: 1.25 }, kmh(90))).toBeNull()
    expect(classifyPass({ ...base, clear: 1.1 }, kmh(90))?.word).toBe('Close pass')
    expect(classifyPass({ ...base, clear: 0.6 }, kmh(90))?.word).toBe('Tight pass')
    expect(classifyPass({ ...base, clear: 0.3 }, kmh(90))?.word).toBe('Razor pass')
    expect(classifyPass({ ...base, clear: 0.3, closing: kmh(19) }, kmh(90))).toBeNull()
    expect(classifyPass({ ...base, clear: 0.3, moving: false }, kmh(90))).toBeNull()
  })

  test('an oncoming near miss counts inside 1.5 m', () => {
    const base = { closing: kmh(160), oncoming: true, moving: true }
    expect(classifyPass({ ...base, clear: 1.6 }, kmh(80))).toBeNull()
    expect(classifyPass({ ...base, clear: 1.4 }, kmh(80))?.word).toBe('Close shave')
    expect(classifyPass({ ...base, clear: 0.8 }, kmh(80))?.word).toBe('Hairline')
    expect(classifyPass({ ...base, clear: 0.4 }, kmh(80))?.word).toBe('Whisker')
  })

  test('a high speed pass counts above 130 km/h when not already close', () => {
    const base = { clear: 2.4, closing: kmh(30), oncoming: false, moving: true }
    expect(classifyPass(base, kmh(128))).toBeNull()
    expect(classifyPass(base, kmh(135))?.word).toBe('Swift pass')
    expect(classifyPass(base, kmh(165))?.word).toBe('Rapid pass')
    expect(classifyPass(base, kmh(195))?.word).toBe('Streak')
    expect(classifyPass({ ...base, clear: 3.2 }, kmh(195))).toBeNull()
    expect(classifyPass({ ...base, clear: 1 }, kmh(195))?.kind).toBe('pass')
  })

  test('overtaking a slower car close by is detected as it falls behind', () => {
    const callouts = new DrivingCallouts()
    const { heard } = drive(
      callouts,
      [{ slot: 1, lateral: gapFor(0.5), start: 30, speed: kmh(60) }],
      kmh(100),
      6,
    )
    expect(heard.map((callout) => callout.word)).toEqual(['Tight pass'])
    expect(heard[0]?.points).toBeGreaterThan(0)
  })

  test('an oncoming car close by is a near miss and a wide one is nothing', () => {
    const close = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: -gapFor(1), start: 60, speed: kmh(80), oncoming: true }],
      kmh(80),
      4,
    )
    expect(close.heard.map((callout) => callout.kind)).toEqual(['oncoming'])
    const wide = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: -gapFor(2.5), start: 60, speed: kmh(80), oncoming: true }],
      kmh(80),
      4,
    )
    expect(wide.heard).toEqual([])
  })

  test('threading between an overtaken car and an oncoming one upgrades to a thread', () => {
    const callouts = new DrivingCallouts()
    const { heard } = drive(
      callouts,
      [
        { slot: 1, lateral: gapFor(0.8), start: 20, speed: kmh(50) },
        { slot: 2, lateral: -gapFor(0.9), start: 60, speed: kmh(70), oncoming: true },
      ],
      kmh(100),
      2.2,
    )
    expect(heard.map((callout) => callout.kind).sort()).toEqual(['oncoming', 'pass', 'thread'])
    expect(heard.at(-1)?.word).toBe('Needle')
    expect(callouts.queue.current?.kind).toBe('thread')
    expect(callouts.queue.pending).toBe(0)
  })

  test('passes on the same side or too far apart in time never thread', () => {
    const sameSide = drive(
      new DrivingCallouts(),
      [
        { slot: 1, lateral: gapFor(0.8), start: 20, speed: kmh(50) },
        { slot: 2, lateral: gapFor(0.9), start: 22, speed: kmh(50) },
      ],
      kmh(100),
      4,
    )
    expect(sameSide.heard.map((callout) => callout.kind)).toEqual(['pass', 'pass'])
    const apart = drive(
      new DrivingCallouts(),
      [
        { slot: 1, lateral: gapFor(0.8), start: 20, speed: kmh(50) },
        { slot: 2, lateral: -gapFor(0.9), start: 140, speed: kmh(70), oncoming: true },
      ],
      kmh(100),
      4,
    )
    expect(apart.heard.map((callout) => callout.kind)).toEqual(['pass', 'oncoming'])
  })

  test('a car first seen alongside is not a pass', () => {
    const { heard } = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: gapFor(0.3), start: 1, speed: kmh(40) }],
      kmh(100),
      3,
    )
    expect(heard).toEqual([])
  })
})

test('a car crossed between two samples still counts as a pass', () => {
  const callouts = new DrivingCallouts()
  const heard: Callout[] = []
  callouts.onCallout = (callout) => heard.push(callout)
  const car = {
    slot: 4,
    x: -gapFor(0.6),
    yaw: Math.PI,
    speed: kmh(90),
    halfWidth: 0.9,
    halfLength: 2.3,
  }
  const player = { x: 0, yaw: 0, speed: kmh(90), ...half }
  const frame = (s: number, along: number) =>
    callouts.update({
      dt: 0.1,
      player: { ...player, s },
      cars: [{ ...car, along }],
      manual: true,
      contact: false,
      offRoad: false,
    })
  frame(0, 8)
  frame(2.5, 2.5 - 6)
  frame(5, -10)
  for (let time = 0; time < 1; time += 0.1) frame(5, -10)
  expect(heard.map((callout) => callout.word)).toEqual(['Hairline'])
})

describe('player only', () => {
  test('autodrive never earns a callout', () => {
    const { heard } = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: gapFor(0.3), start: 30, speed: kmh(60) }],
      kmh(110),
      5,
      { manual: false },
    )
    expect(heard).toEqual([])
  })

  test('a brief bump while alongside earns nothing for that car', () => {
    const { heard } = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: gapFor(0.2), start: 30, speed: kmh(60) }],
      kmh(110),
      5,
      { contactAt: 1.9 },
    )
    expect(heard).toEqual([])
  })
})

describe('chains', () => {
  const pair: Mover[] = [
    { slot: 1, lateral: gapFor(0.5), start: 25, speed: kmh(60) },
    { slot: 2, lateral: -gapFor(1), start: 220, speed: kmh(80), oncoming: true },
  ]

  test('events inside a few seconds chain and bank after about four calm seconds', () => {
    const { heard } = drive(new DrivingCallouts(), pair, kmh(100), 12)
    expect(heard.map((callout) => [callout.kind, callout.chain])).toEqual([
      ['pass', 1],
      ['oncoming', 2],
      ['bank', 0],
    ])
    const [first, second, bank] = heard.map((callout) => callout.points)
    expect(bank).toBe(((first ?? 0) + (second ?? 0)) * multiplier(2))
  })

  test('contact loses the chain', () => {
    const callouts = new DrivingCallouts()
    const first = drive(callouts, pair, kmh(100), 5.6)
    expect(first.heard.map((callout) => callout.kind)).toEqual(['pass', 'oncoming'])
    const after = drive(callouts, [], kmh(100), 6, { contactAt: 0.2, from: first.s })
    expect(after.heard.map((callout) => callout.word)).toEqual(['Chain lost'])
    expect(callouts.chain.count).toBe(0)
  })

  test('leaving the road loses the chain too', () => {
    const callouts = new DrivingCallouts()
    const first = drive(callouts, pair, kmh(100), 5.6)
    const after = drive(callouts, [], kmh(100), 6, { offRoadAt: 0.5, from: first.s })
    expect(after.heard.map((callout) => callout.kind)).toEqual(['lost'])
  })

  test('the chain view follows the chain for the HUD timer and pill', () => {
    const callouts = new DrivingCallouts()
    const counts: number[] = []
    callouts.view.subscribe(() => counts.push(callouts.view.state.count))
    const { heard } = drive(callouts, pair, kmh(100), 12)
    expect(counts).toEqual([1, 2, 0])
    expect(heard.map((callout) => callout.tier)).toEqual([1, 0, 0])
  })

  test('a banked chain holds a little longer and a lost one leaves quickly', () => {
    expect(holdFor({ kind: 'bank' })).toBeGreaterThan(holdFor({ kind: 'pass' }))
    expect(holdFor({ kind: 'lost' })).toBeLessThan(holdFor({ kind: 'pass' }))
  })

  test('a single event does not bank', () => {
    const { heard } = drive(
      new DrivingCallouts(),
      [{ slot: 1, lateral: gapFor(0.5), start: 25, speed: kmh(60) }],
      kmh(100),
      10,
    )
    expect(heard.map((callout) => callout.kind)).toEqual(['pass'])
  })
})

describe('queue', () => {
  const callout = (id: number): Callout => ({
    id,
    kind: 'pass',
    tier: 0,
    word: 'Close pass',
    points: 100,
    chain: id,
  })

  test('one callout on screen at a time, each for about a second and a half', () => {
    const queue = new CalloutQueue()
    queue.push(callout(1))
    queue.push(callout(2))
    expect(queue.current?.id).toBe(1)
    expect(queue.pending).toBe(1)
    queue.tick(calloutRules.show - 0.01)
    expect(queue.current?.id).toBe(1)
    queue.tick(0.02)
    expect(queue.current?.id).toBe(2)
    queue.tick(calloutRules.show)
    expect(queue.current).toBeNull()
  })

  test('a long burst keeps only the latest few waiting', () => {
    const queue = new CalloutQueue()
    for (let id = 1; id <= 8; id += 1) queue.push(callout(id))
    expect(queue.pending).toBe(calloutRules.waiting)
    const order: number[] = []
    while (queue.current) {
      order.push(queue.current.id)
      queue.tick(calloutRules.show)
    }
    expect(order).toEqual([1, 6, 7, 8])
  })

  test('a thread replaces the callout it grew from instead of waiting behind it', () => {
    const queue = new CalloutQueue()
    queue.push(callout(1))
    queue.push(callout(2))
    queue.upgrade([1, 2], { ...callout(3), kind: 'thread', word: 'Threaded' })
    expect(queue.current?.id).toBe(3)
    expect(queue.pending).toBe(0)
    queue.push(callout(4))
    queue.upgrade([9], callout(5))
    expect(queue.current?.id).toBe(3)
    expect(queue.pending).toBe(2)
  })

  test('listeners hear each change', () => {
    const queue = new CalloutQueue()
    let heard = 0
    queue.subscribe(() => {
      heard += 1
    })
    queue.push(callout(1))
    queue.tick(calloutRules.show)
    expect(heard).toBe(2)
  })
})

describe('counted points', () => {
  const awards = [...Object.values(calloutPoints).flat(), ...[1, 2, 3, 120, 500, 1350, 9990]]
  const steps = Array.from({ length: 61 }, (_, index) => index / 60)

  test('a non-zero award never shows zero while counting', () => {
    for (const award of awards) {
      for (const progress of [-0.5, ...steps, 1.5]) {
        const shown = countedPoints(award, progress)
        expect(shown).toBeGreaterThan(0)
        expect(shown).toBeLessThanOrEqual(award)
      }
    }
  })

  test('counting opens near the award, climbs and lands on it', () => {
    for (const award of awards) {
      const shown = steps.map((progress) => countedPoints(award, progress))
      expect(shown[0]).toBeGreaterThanOrEqual(Math.floor(award * calloutRules.countFrom))
      expect(shown.at(-1)).toBe(award)
      for (let index = 1; index < shown.length; index++) {
        expect(shown[index]).toBeGreaterThanOrEqual(shown[index - 1] ?? 0)
      }
    }
  })

  test('nothing to count stays as it is', () => {
    expect(countedPoints(0, 0)).toBe(0)
    expect(countedPoints(0, 1)).toBe(0)
  })
})
