import { describe, expect, test } from 'bun:test'
import { brushKept } from './terrain'
import { vehicleMetrics } from './vehicles'

const touring = vehicleMetrics.touring.mass

describe('ploughing through brush', () => {
  test('a roadside post barely slows a car', () => {
    expect(1 - brushKept({ kind: 'post', radius: 0.1 }, touring)).toBeLessThan(0.005)
  })

  test('a waist-high verge bush costs under one percent of the speed', () => {
    expect(1 - brushKept({ kind: 'bush', radius: 0.35 }, touring)).toBeLessThan(0.01)
  })

  test('a wide shrub costs more than a small one', () => {
    expect(brushKept({ kind: 'bush', radius: 1.2 }, touring)).toBeLessThan(
      brushKept({ kind: 'bush', radius: 0.4 }, touring),
    )
  })

  test('a dense verge of a dozen bushes leaves a car most of its speed', () => {
    let kept = 1
    for (const radius of [0.35, 0.5, 0.6, 0.4, 0.8, 0.35, 0.7, 0.5, 0.45, 0.9, 0.6, 0.4])
      kept *= brushKept({ kind: 'bush', radius }, touring)
    expect(kept).toBeGreaterThan(0.8)
    expect(kept).toBeLessThan(0.99)
  })

  test('a bus shrugs a bush off and a motorcycle feels it', () => {
    const shrub = { kind: 'bush' as const, radius: 0.8 }
    const lost = (mass: number) => 1 - brushKept(shrub, mass)
    expect(lost(vehicleMetrics.bus.mass)).toBeLessThan(lost(touring) / 4)
    expect(lost(vehicleMetrics.motorcycle.mass)).toBeGreaterThan(lost(touring) * 4)
  })
})
