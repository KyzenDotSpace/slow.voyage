import { describe, expect, it } from 'bun:test'
import {
  animalCall,
  type Caller,
  callGap,
  callLength,
  callLoudness,
  callVoices,
  pickCaller,
  pickFlyer,
} from './life-sound'

describe('animal calls', () => {
  it('gives every kind a call that fits its voice', () => {
    for (const kind of Object.keys(callVoices) as (keyof typeof callVoices)[])
      for (const roll of [0, 0.37, 0.99]) {
        const shape = animalCall(kind, roll)
        const voice = callVoices[kind]
        expect(shape.notes.length).toBeGreaterThanOrEqual(voice.notes[0])
        expect(shape.notes.length).toBeLessThanOrEqual(voice.notes[1])
        for (const note of shape.notes) {
          expect(note.pitch).toBeGreaterThan(voice.pitch[0] * 0.96)
          expect(note.pitch).toBeLessThan(voice.pitch[1] * 1.04)
        }
        expect(callLength(shape)).toBeGreaterThan(0)
        expect(callLength(shape)).toBeLessThan(6)
      }
  })

  it('moos low and long, bleats high and wavering, and ends an owl hoot on a long note', () => {
    const cow = animalCall('cow', 0.5)
    const sheep = animalCall('sheep', 0.5)
    expect(cow.notes[0]?.pitch ?? 0).toBeLessThan((sheep.notes[0]?.pitch ?? 0) / 2)
    expect(callLength(cow)).toBeGreaterThan(sheep.notes[0]?.length ?? 0)
    expect(sheep.depth).toBeGreaterThan(cow.depth)
    const owl = animalCall('owl', 0.2)
    const [first, last] = owl.notes
    expect(owl.notes.length).toBe(2)
    expect(last?.length ?? 0).toBeGreaterThan((first?.length ?? 0) * 2)
    expect(owl.wave).toBe('sine')
  })

  it('carries far for big or high voices and fades with distance', () => {
    expect(callLoudness(0, 50)).toBe(1)
    expect(callLoudness(100, 50)).toBeCloseTo(0.2, 6)
    expect(callLoudness(200, callVoices.raptor.reach)).toBeGreaterThan(
      callLoudness(200, callVoices.sheep.reach) * 5,
    )
  })

  it('spaces calls out and stops calling when nothing is about', () => {
    expect(callGap(6, 0, 0.5)).toBe(Number.POSITIVE_INFINITY)
    expect(callGap(6, 1, 0)).toBeGreaterThan(2)
    expect(callGap(6, 0.25, 0.5)).toBeGreaterThan(callGap(6, 1, 0.5) * 2)
  })

  it('only lets nearby standing herd animals call', () => {
    const callers: Caller[] = [
      { kind: 'person', x: 2, s: 2 },
      { kind: 'cow', x: 40, s: 10 },
      { kind: 'sheep', x: 500, s: 10 },
      { kind: 'horse', x: -20, s: 5, mood: 2 },
      { kind: 'goat', x: 0, s: -60 },
    ]
    const picked = new Set<string>()
    for (let roll = 0; roll < 1; roll += 0.05)
      picked.add(pickCaller(callers, 0, 0, 120, roll)?.kind ?? 'none')
    expect([...picked].sort()).toEqual(['cow', 'goat'])
    expect(pickCaller(callers, 0, 0, 10, 0.5)).toBeNull()
  })

  it('finds the nearest raptor or flock in reach', () => {
    const flyers = [
      { raptor: true, x: 300, s: 0, ground: 0, altitude: 80 },
      { raptor: true, x: 100, s: 0, ground: 0, altitude: 80 },
      { raptor: false, x: 50, s: 0, ground: 0, altitude: 20 },
    ]
    expect(pickFlyer(flyers, true, 0, 0, 450)?.x).toBe(100)
    expect(pickFlyer(flyers, false, 0, 0, 450)?.x).toBe(50)
    expect(pickFlyer(flyers, true, 0, 0, 50)).toBeNull()
  })
})
