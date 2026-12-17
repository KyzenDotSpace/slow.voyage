import { describe, expect, it } from 'bun:test'
import { impactMetrics } from '../../scripts/sound-analysis'
import { type ObstacleMaterial, obstacleMaterials } from './collision'
import { renderImpact } from './impact-sound'
import { impactVoice } from './sound-design'
import type { Vehicle } from './world'

const rate = 48000

function measure(
  material: ObstacleMaterial,
  strength: number,
  vehicle: Vehicle = 'touring',
  other = material === 'car' ? 1400 : 0,
  broke = false,
) {
  return impactMetrics(
    renderImpact(impactVoice(material, strength, vehicle, other, broke), rate, 5),
    rate,
  )
}

function apart(a: number, b: number) {
  return Math.max(a, b) / Math.max(1e-9, Math.min(a, b))
}

describe('rendered impact voices', () => {
  it('renders the same strike identically for the same seed and differently for another', () => {
    const voice = impactVoice('rock', 0.7, 'touring')
    const first = renderImpact(voice, rate, 3)
    expect(renderImpact(voice, rate, 3)).toEqual(first)
    expect(renderImpact(voice, rate, 4)).not.toEqual(first)
    for (const value of first) expect(Math.abs(value)).toBeLessThanOrEqual(1)
  })

  it('gives every pair of materials a clearly different centroid or decay', () => {
    for (const strength of [0.3, 0.6, 1]) {
      const metrics = obstacleMaterials.map((material) => ({
        material,
        ...measure(material, strength),
      }))
      for (const [index, a] of metrics.entries())
        for (const b of metrics.slice(index + 1)) {
          const distinct = apart(a.centroid, b.centroid) > 1.2 || apart(a.decay, b.decay) > 1.2
          if (!distinct) throw new Error(`${a.material} and ${b.material} sound alike`)
          expect(distinct).toBe(true)
        }
    }
  })

  it('rings metal long and bright, thuds masonry deep and short, cracks rock bright and short', () => {
    const metal = measure('metal', 0.6)
    const rail = measure('rail', 0.6)
    const masonry = measure('masonry', 0.6)
    const rock = measure('rock', 0.6)
    const pole = measure('pole', 0.6)
    const bale = measure('bale', 0.6)
    expect(metal.decay).toBeGreaterThan(1500)
    expect(rail.decay).toBeGreaterThan(1200)
    expect(masonry.decay).toBeLessThan(500)
    expect(rock.decay).toBeLessThan(400)
    expect(metal.centroid).toBeGreaterThan(masonry.centroid * 8)
    expect(rock.centroid).toBeGreaterThan(pole.centroid * 4)
    expect(rock.bands[3] ?? 0).toBeGreaterThan(0.1)
    expect(masonry.bands[0] ?? 0).toBeGreaterThan(0.8)
    expect(bale.peak).toBeLessThan(rock.peak - 3)
  })

  it('splinters a broken fence brighter and longer than a knock', () => {
    const knock = measure('fence', 1)
    const broke = measure('fence', 1, 'touring', 0, true)
    expect(broke.centroid).toBeGreaterThan(knock.centroid * 2)
    expect(broke.decay).toBeGreaterThan(knock.decay * 2)
    const wire = measure('wire', 1)
    const snapped = measure('wire', 1, 'touring', 0, true)
    expect(apart(wire.centroid, snapped.centroid)).toBeGreaterThan(2)
  })

  it('keeps small taps far quieter than crashes', () => {
    for (const material of obstacleMaterials) {
      const tap = measure(material, 0.1)
      const crash = measure(material, 1)
      expect(crash.rms - tap.rms).toBeGreaterThan(12)
      expect(tap.peak).toBeLessThan(-8)
    }
  })

  it('tinkles glass in a car crash only at high energy', () => {
    const glassShare = (strength: number) => measure('car', strength).bands[3] ?? 0
    expect(glassShare(1)).toBeGreaterThan(glassShare(0.5) * 1.5)
    expect(measure('car', 1).decay).toBeGreaterThan(measure('car', 0.5).decay)
  })

  it('sounds deeper for heavier vehicles and heavier partners', () => {
    expect(measure('masonry', 0.7, 'bus').centroid).toBeLessThan(
      measure('masonry', 0.7, 'touring').centroid * 0.85,
    )
    expect(measure('masonry', 0.7, 'motorcycle').centroid).toBeGreaterThan(
      measure('masonry', 0.7, 'touring').centroid * 1.15,
    )
    const light = renderImpact(impactVoice('car', 0.4, 'touring', 900), rate, 5)
    const heavy = renderImpact(impactVoice('car', 0.4, 'touring', 9000), rate, 5)
    const low = (signal: Float32Array) => impactMetrics(signal, rate).bands[0] ?? 0
    expect(low(heavy)).toBeGreaterThan(low(light))
  })
})
