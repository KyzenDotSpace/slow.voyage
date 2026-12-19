import { expect, test } from 'bun:test'
import { calloutNotes, calloutVoice, tickPitch } from './callout-sound'
import { mixLevels } from './sound-design'

test('the tick climbs with the chain and stops climbing', () => {
  expect(tickPitch(1)).toBe(calloutVoice.tick)
  expect(tickPitch(2)).toBeGreaterThan(tickPitch(1))
  expect(tickPitch(5)).toBeGreaterThan(tickPitch(4))
  expect(tickPitch(40)).toBe(tickPitch(calloutVoice.highest + 1))
})

test('a bank is a low, longer chime and a lost chain a short falling note', () => {
  const bank = calloutNotes({ kind: 'bank', chain: 0 })
  const tick = calloutNotes({ kind: 'pass', chain: 1 })
  expect(Math.max(...bank.map((note) => note.pitch))).toBeLessThan(tick[0]?.pitch ?? 0)
  expect(Math.min(...bank.map((note) => note.decay))).toBeGreaterThan(tick[0]?.decay ?? 1)
  const [lost] = calloutNotes({ kind: 'lost', chain: 0 })
  expect(lost?.fall).toBeLessThan(1)
  expect(calloutNotes({ kind: 'thread', chain: 3 })).toHaveLength(2)
})

test('callouts sit far under the engine', () => {
  expect(mixLevels.callout).toBeLessThan(mixLevels.engine * 0.3)
})
