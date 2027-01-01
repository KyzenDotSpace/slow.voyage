import { afterEach, beforeEach, expect, test } from 'bun:test'
import { roomClosings } from './protocol'
import { pauseBefore, RoomReturns, returnTimes } from './room-returns'

const hour = 3600000
const day = 24 * hour

function triesInAnHour(refused: boolean, roll: number, from: number, asks = 0) {
  let tries = 0
  let at = 0
  for (;;) {
    at += pauseBefore({ tries, lasted: at, refused }, roll, from + at) + asks
    if (at >= hour) return tries
    tries++
  }
}

const rolls = [0, 0.25, 0.5, 0.75, 0.999]
const hours = Array.from({ length: 24 * 12 }, (_, index) => index * 5 * 60000 + 1234)

test('an hour without an answer costs at most 16 tries with the first one, an hour of refusal at most 10', () => {
  for (const roll of rolls)
    for (const from of hours) {
      for (const asks of [0, 50, returnTimes.connect])
        expect(triesInAnHour(false, roll, from, asks) + 1).toBeLessThanOrEqual(16)
      expect(triesInAnHour(true, roll, from)).toBeLessThanOrEqual(10)
    }
})

test('after a refusal the tries come after 5 s, 15 s, 1 min, 5 min and then every 10 min, and never at one moment', () => {
  const at = (tries: number, roll: number) =>
    pauseBefore({ tries, lasted: 0, refused: true }, roll, hour)
  expect([0, 1, 2, 3, 4, 5, 60].map((tries) => at(tries, 0) / 1000)).toEqual([
    5, 15, 60, 300, 600, 600, 600,
  ])
  expect(at(4, 0.999)).toBeGreaterThan(at(4, 0) * 1.25)
})

test('a long pause ends soon after midnight in Greenwich, when the limits start anew', () => {
  const outage = { tries: 4, lasted: hour, refused: true }
  expect(pauseBefore(outage, 0, day - 20000)).toBe(20000)
  expect(pauseBefore(outage, 0.5, day - 20000)).toBe(20000 + returnTimes.renewed / 2)
  expect(pauseBefore(outage, 0, day + 1000)).toBe(600000)
})

const earlier = (at: number, soon: (tries: number) => number, asks: number) => {
  let next = 0
  for (let tries = 0; ; tries++) {
    next += soon(tries)
    if (next + asks >= at) return Math.max(next, at)
    next += asks
  }
}

test('short outages end as early as with the pauses of 3 s that grow to 10 s', () => {
  const before = (tries: number) => Math.min(10000, 3000 * 1.3 ** tries)
  for (const asks of [0, returnTimes.connect])
    for (const roll of [0, 0.999])
      for (const outage of [0, 5000, 20000]) {
        let lasted = 0
        let now = Number.POSITIVE_INFINITY
        for (let tries = 0; now === Number.POSITIVE_INFINITY; tries++) {
          lasted += pauseBefore({ tries, lasted, refused: false }, roll, hour)
          if (lasted + asks >= outage) now = Math.max(lasted, outage)
          lasted += asks
        }
        expect(now).toBeLessThanOrEqual(earlier(outage, before, asks) + 500)
      }
})

let now = 0
let timers: { id: number; at: number; call: () => void }[] = []
let named = 0
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
}
const { now: realNow } = performance

function pass(time: number) {
  const until = now + time
  for (;;) {
    const [next] = timers.filter(({ at }) => at <= until).sort((one, other) => one.at - other.at)
    if (!next) break
    timers = timers.filter((timer) => timer !== next)
    now = Math.max(now, next.at)
    next.call()
  }
  now = until
}

beforeEach(() => {
  now = 0
  timers = []
  Object.assign(globalThis, {
    setTimeout: (call: () => void, wait = 0) => {
      timers.push({ id: ++named, at: now + wait, call })
      return named
    },
    clearTimeout: (id?: number) => {
      timers = timers.filter((timer) => timer.id !== id)
    },
  })
  performance.now = () => now
})

afterEach(() => {
  Object.assign(globalThis, real)
  performance.now = realNow
})

function planned() {
  const state = { hidden: false, tried: 0, silent: 0 }
  const returns = new RoomReturns({
    again: () => state.tried++,
    silent: () => state.silent++,
    hidden: () => state.hidden,
  })
  const lose = (code = 1006) => {
    returns.closed()
    returns.plan(code)
  }
  const waits = () => {
    const from = state.tried
    let waited = 0
    while (state.tried === from) {
      pass(100)
      waited += 100
    }
    return waited
  }
  return { returns, state, lose, waits }
}

test('a link that opens and gets no welcome is given up after a while, a welcomed one is not', () => {
  const { returns, state } = planned()
  returns.opened()
  pass(returnTimes.greeting - 1)
  expect(state.silent).toBe(0)
  pass(1)
  expect(state.silent).toBe(1)
  returns.opened()
  returns.greeted()
  pass(hour)
  expect(state.silent).toBe(1)
  returns.end()
})

test('one loss brings one try, also if the page is seen again or online in between', () => {
  const { returns, state, lose } = planned()
  returns.greeted()
  pass(20000)
  lose()
  for (let turn = 0; turn < 5; turn++) returns.hurry()
  pass(hour)
  expect(state.tried).toBe(1)
  returns.hurry()
  pass(hour)
  expect(state.tried).toBe(1)
  lose()
  returns.end()
  pass(hour)
  expect(state.tried).toBe(1)
})

test('a hidden page tries for a minute and then not until it is seen, at most every 30 s', () => {
  const { returns, state, lose } = planned()
  returns.greeted()
  pass(20000)
  state.hidden = true
  lose()
  let answered = 0
  const run = (seconds: number, seen = false) => {
    for (let second = 0; second < seconds; second++) {
      if (seen) returns.hurry()
      pass(1000)
      if (state.tried > answered) {
        answered = state.tried
        lose()
      }
    }
  }
  run(7200)
  const inTheMinute = state.tried
  expect(inTheMinute).toBeGreaterThan(6)
  expect(inTheMinute).toBeLessThanOrEqual(8)
  state.hidden = false
  run(1, true)
  expect(state.tried).toBe(inTheMinute + 1)
  run(28, true)
  expect(state.tried).toBe(inTheMinute + 1)
  run(4, true)
  expect(state.tried).toBe(inTheMinute + 2)
  returns.end()
})

test('a link that held for a while starts a new outage, one that breaks at once does not', () => {
  const { returns, lose, waits } = planned()
  const breaks = (held: number) => {
    returns.greeted()
    pass(held)
    lose(roomClosings.refused)
    return waits()
  }
  expect(breaks(20000)).toBeLessThan(7000)
  expect(breaks(1000)).toBeGreaterThan(14000)
  expect(breaks(1000)).toBeGreaterThan(59000)
  expect(breaks(20000)).toBeLessThan(7000)
  returns.end()
})
