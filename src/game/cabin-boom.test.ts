import { describe, expect, it } from 'bun:test'
import {
  boomFrequency,
  boomLevel,
  CabinBoom,
  gearWhineLevel,
  gearWhinePitch,
  lowGear,
} from './cabin-boom'
import { listening } from './sound-design'

const rate = 48000

function loudness(rpm: number, load: number) {
  const boom = new CabinBoom(rate)
  boom.rpm = rpm
  boom.load = load
  boom.throttle = load
  boom.speed = 20
  const block = new Float32Array(128)
  let energy = 0
  let samples = 0
  for (let index = 0; index < rate / 128; index++) {
    boom.render(block, block.length)
    if (index < rate / 256) continue
    for (const value of block) energy += value * value
    samples += block.length
  }
  return Math.sqrt(energy / samples)
}

describe('cabin boom', () => {
  it('drums at the second engine order and swells with load', () => {
    expect(boomFrequency(1500)).toBe(50)
    expect(boomFrequency(900)).toBeCloseTo(30, 6)
    expect(boomLevel(1, 1)).toBeGreaterThan(boomLevel(0, 0) * 3)
    expect(loudness(1500, 1)).toBeGreaterThan(loudness(1500, 0) * 2)
  })

  it('booms hardest when the second order meets the body resonance and fades at high revs', () => {
    expect(loudness(1450, 1)).toBeGreaterThan(loudness(5500, 1) * 4)
  })

  it('whines between 3 and 5 kHz in low gears under load only', () => {
    expect(gearWhinePitch(900)).toBeGreaterThan(2800)
    expect(gearWhinePitch(6500)).toBeLessThan(5200)
    expect(lowGear(5000, 10)).toBeGreaterThan(0.8)
    expect(lowGear(2500, 33)).toBe(0)
    expect(lowGear(3000, 0)).toBe(0)
    expect(gearWhineLevel(5000, 10, 1)).toBeGreaterThan(0)
    expect(gearWhineLevel(5000, 10, 0)).toBe(0)
  })

  it('is felt from the seat and the bonnet but never from the chase camera', () => {
    expect(listening('chase', 'touring').boom).toBe(0)
    expect(listening('cinematic', 'touring').boom).toBe(0)
    expect(listening('cockpit', 'touring').boom).toBe(1)
    expect(listening('bonnet', 'touring').boom).toBeGreaterThan(0)
    expect(listening('cockpit', 'motorcycle').boom).toBe(0)
  })
})
