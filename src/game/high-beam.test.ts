import { describe, expect, test } from 'bun:test'
import { AutoBeam, autoBeam, beamBlocked, beamWanted } from './high-beam'
import { highBeam, lowBeam, mainBeam } from './lamps'
import { Signals } from './signals'

const step = 1 / 60

function run(beam: AutoBeam, wanted: boolean, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += step) beam.update(wanted, step)
  return beam.share
}

describe('automatic main beam', () => {
  test('rises to full main beam once the road ahead has stayed clear', () => {
    const beam = new AutoBeam()
    expect(run(beam, true, autoBeam.hold - 0.1)).toBe(0)
    expect(run(beam, true, 0.1 + autoBeam.raise)).toBeCloseTo(1, 6)
  })

  test('dips fully within 0.3 s when a vehicle appears', () => {
    const beam = new AutoBeam()
    run(beam, true, 4)
    expect(run(beam, false, 0.15)).toBeCloseTo(0.5, 1)
    expect(run(beam, false, 0.15)).toBe(0)
  })

  test('a vehicle within 400 m ahead, oncoming or not, keeps the beam dipped', () => {
    const own = { s: 1000, direction: 1 as const }
    expect(beamBlocked(own, [{ s: 1390, direction: -1 }])).toBe(true)
    expect(beamBlocked(own, [{ s: 1200, direction: 1 }])).toBe(true)
    expect(beamBlocked(own, [{ s: 1450, direction: -1 }])).toBe(false)
    expect(beamBlocked(own, [{ s: 900, direction: -1 }])).toBe(false)
    expect(beamBlocked({ s: 1000, direction: -1 }, [{ s: 700, direction: 1 }])).toBe(true)
    expect(beamBlocked(own, [own], own)).toBe(false)
  })

  test('only in the dark, with the lamps lit and on the move', () => {
    expect(beamWanted(1, 1, 20, false)).toBe(true)
    expect(beamWanted(0.2, 1, 20, false)).toBe(false)
    expect(beamWanted(1, 0, 20, false)).toBe(false)
    expect(beamWanted(1, 1, 5, false)).toBe(false)
    expect(beamWanted(1, 1, 20, true)).toBe(false)
  })

  test('automatic headlights follow it, dipped and manual modes ignore it', () => {
    const signals = new Signals()
    run(signals.mainBeam, true, 3)
    expect(signals.beam(1).high).toBeCloseTo(1, 6)
    expect(signals.beam(0).high).toBe(0)
    signals.cycleHeadlights()
    signals.cycleHeadlights()
    expect(signals.headlights).toBe('low')
    expect(signals.beam(1).high).toBe(0)
  })

  test('main beam lights the verges brighter and wider than the dipped beam', () => {
    const upward = mainBeam.peak
    for (const [across, least] of [
      [0.3, 0.45],
      [0.45, 0.22],
    ] as const) {
      expect(highBeam(across, upward, 1)).toBeGreaterThan(least)
      expect(highBeam(-across, upward, 1)).toBeGreaterThan(least)
      expect(highBeam(across, upward, 1)).toBeGreaterThan(lowBeam(across, upward, 1) * 3)
    }
  })
})
