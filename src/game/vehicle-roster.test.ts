import { expect, test } from 'bun:test'
import { carBodies } from './car-bodies'
import { bikeIds } from './motorcycles'
import { supercarModels } from './supercars'
import {
  randomEntry,
  rosterEntry,
  rosterKey,
  rosterMemory,
  VehicleHistory,
  vehicleRoster,
} from './vehicle-roster'
import { defaults } from './world'

function rolls(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

test('the roster offers every plain class, supercar trim, bike and car body once', () => {
  const keys = vehicleRoster.map((entry) => entry.key)
  expect(new Set(keys).size).toBe(keys.length)
  expect(vehicleRoster.length).toBe(5 + supercarModels.length + bikeIds.length + carBodies.length)
  expect(vehicleRoster.length).toBeGreaterThan(80)
})

test('every entry maps back to its own key once applied', () => {
  for (const entry of vehicleRoster)
    expect(rosterKey({ ...defaults, ...entry.patch })).toBe(entry.key)
})

test('random picks spread across the whole roster and skip recent ones', () => {
  const roll = rolls(7)
  const seen = new Set<string>()
  const trail: string[] = []
  for (let pick = 0; pick < 2000; pick++) {
    const entry = randomEntry(vehicleRoster, trail, roll())
    if (!entry) throw new Error('no pick')
    expect(trail.slice(-rosterMemory)).not.toContain(entry.key)
    trail.push(entry.key)
    seen.add(entry.key)
  }
  expect(seen.size).toBe(vehicleRoster.length)
  const kinds = new Set([...seen].map((key) => rosterEntry(key)?.patch.vehicle))
  expect(kinds.has('motorcycle')).toBe(true)
  expect(kinds.has('bus')).toBe(true)
  expect(kinds.has('supercar')).toBe(true)
})

test('shift steps back through the trail and forward replays it before new picks', () => {
  const roll = rolls(3)
  const history = new VehicleHistory()
  history.settle(rosterKey(defaults))
  const first = history.forward(vehicleRoster, roll())
  const second = history.forward(vehicleRoster, roll())
  const third = history.forward(vehicleRoster, roll())
  if (!first || !second || !third) throw new Error('no pick')
  expect(new Set([rosterKey(defaults), first.key, second.key, third.key]).size).toBe(4)
  expect(history.back()?.key).toBe(second.key)
  expect(history.back()?.key).toBe(first.key)
  expect(history.back()?.key).toBe(rosterKey(defaults))
  expect(history.back()).toBeNull()
  expect(history.forward(vehicleRoster, roll())?.key).toBe(first.key)
  expect(history.forward(vehicleRoster, roll())?.key).toBe(second.key)
  history.settle(second.key)
  const fresh = history.forward(vehicleRoster, roll())
  expect(fresh?.key).toBe(third.key)
  const beyond = history.forward(vehicleRoster, roll())
  expect(beyond && history.trail.slice(0, -1)).not.toContain(beyond?.key)
})

test('choosing a vehicle by hand after going back starts a new branch', () => {
  const roll = rolls(11)
  const history = new VehicleHistory()
  history.settle('class:touring')
  const first = history.forward(vehicleRoster, roll())
  history.forward(vehicleRoster, roll())
  history.back()
  history.settle('class:bus')
  expect(history.trail).toEqual(['class:touring', first?.key ?? '', 'class:bus'])
  expect(history.back()?.key).toBe(first?.key)
})
