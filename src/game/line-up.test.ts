import { expect, test } from 'bun:test'
import type { LineUp } from '../rooms/protocol'
import { crossingsIn } from './crossings'
import type { RoadEngine } from './engine'
import { clearRoad, LineUpGate, linedUp, lineUpLook } from './line-up'
import { defaults, World } from './world'

const plan = (places: readonly number[], start: number | null = null): LineUp => ({
  grid: false,
  gap: 14,
  cars: places.map((s, index) => ({ seat: index + 1, s, ready: false })),
  start,
})

test('cars keep their order along the road with free space between them', () => {
  const world = new World({ ...defaults, seed: 918 })
  const spots = [...linedUp(world, plan([1000, 1000.5, 1003, 2400])).values()]
  for (const [index, s] of spots.entries())
    if (index) expect(s - (spots[index - 1] ?? 0)).toBeGreaterThanOrEqual(14)
  expect(spots[0]).toBe(clearRoad(world, 1000))
})

test('nobody is set down in a tunnel or on a bridge', () => {
  let tried = 0
  for (const seed of [918, 42, 77]) {
    const world = new World({ ...defaults, landscape: 'alpine', seed })
    const [site] = crossingsIn(world, 0, 30000)
    if (!site) continue
    tried++
    const middle = (site.start + site.end) / 2
    for (const s of linedUp(world, plan([middle - 20, middle, middle + 5])).values())
      expect(
        crossingsIn(world, s - lineUpLook.margin, lineUpLook.margin * 2).filter(
          (crossing) => s > crossing.start && s < crossing.end,
        ),
      ).toEqual([])
  }
  expect(tried).toBeGreaterThan(0)
})

function gated() {
  const log: string[] = []
  const state = { now: 100 as number | null, asking: false, settled: true, drawn: true, s: 1000 }
  const engine = {
    world: new World({ ...defaults, seed: 918 }),
    physics: { s: 1000 },
    workshop: { active: false },
    rendered: true,
    get roadDrawn() {
      return state.drawn
    },
    travelTo: () => log.push('placed'),
    crossfade: { capture: () => log.push('faded') },
  } as unknown as RoadEngine
  const gate = new LineUpGate(engine, {
    clock: () => state.now,
    asking: () => state.asking,
    settled: () => state.settled,
    ready: (turn) => log.push(`ready ${turn}`),
  })
  return { gate, state, log }
}

test('a car drives on the old road until the new one replaces it, then is held until its road is drawn and the common start has come', () => {
  const { gate, state, log } = gated()
  state.settled = false
  gate.take(1, 1, plan([1000, 1010]))
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  state.settled = true
  state.drawn = false
  expect(gate.open(0)).toBe(0)
  expect(log).toEqual(['faded', 'placed'])
  state.drawn = true
  expect(gate.open(0)).toBe(0)
  expect(log.at(-1)).toBe('ready 1')
  gate.take(1, 1, plan([1000, 1010], 102))
  expect(gate.open(0)).toBe(-2)
  state.now = 102.01
  expect(gate.open(0)).toBeCloseTo(0.01, 9)
  state.now = 104
  gate.open(0)
  expect(gate.waiting).toBe(false)
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  expect(log.filter((entry) => entry.startsWith('ready'))).toHaveLength(1)
})

test('a guest who joins late is set down behind the others under the cover and drives on once the road is drawn', () => {
  const { gate, state, log } = gated()
  gate.take(3, 1, null)
  gate.open(0)
  log.length = 0
  state.settled = state.drawn = false
  expect(gate.fetching).toBe(false)
  gate.fetch(1000)
  expect(gate.fetching).toBe(true)
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  expect(log).toEqual([])
  state.settled = true
  expect(gate.open(0)).toBe(0)
  expect(gate.waiting).toBe(true)
  expect(log).toEqual(['faded', 'placed'])
  expect(gate.open(0)).toBe(0)
  expect(gate.fetching).toBe(true)
  state.drawn = true
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  expect(gate.waiting).toBe(false)
  expect(gate.fetching).toBe(false)
  expect(log).toEqual(['faded', 'placed', 'ready 3'])
})

test('whoever changes the road is held from that moment until the room has answered', () => {
  const { gate, state, log } = gated()
  state.asking = true
  expect(gate.open(0)).toBe(0)
  expect(log).toEqual([])
  gate.take(1, 1, plan([1000, 1010]))
  state.asking = false
  expect(gate.open(0)).toBe(0)
  expect(log).toEqual(['faded', 'placed', 'ready 1'])
})

test('a page that does not know the time yet is not put back to a start that was given', () => {
  const { gate, state, log } = gated()
  state.now = null
  gate.take(1, 1, plan([1000, 1010], 40))
  expect(gate.waiting).toBe(false)
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  expect(log).toEqual(['ready 1'])
  gate.take(2, 1, plan([1000, 1010]))
  expect(gate.waiting).toBe(true)
})

test('a page that is not part of the line only says when its road is there', () => {
  const { gate, log } = gated()
  gate.take(3, 8, plan([1000, 1010]))
  expect(gate.open(0)).toBe(Number.POSITIVE_INFINITY)
  expect(log).toEqual(['ready 3'])
})
