import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { beamGlow, beamLayout, insideHaze } from './lamps'

const translated = beamGlow
  .replace(/float beamGlow\(([^)]*)\)/, (_, names: string) => {
    return `function beamGlow(${names.replaceAll('float ', '')})`
  })
  .replace(/\b(float|int) (?=\w+ = )/g, 'let ')
  .replaceAll('float(index)', 'index')

const glow = new Function(
  `const { abs, min, max, pow, exp, sqrt } = Math
  const clamp = (value, low, high) => min(high, max(low, value))
  ${translated}
  return beamGlow`,
)() as (...values: number[]) => number

const lampHeight = 0.65
const degree = Math.PI / 180

function sweep(eye: THREE.Vector3, target: THREE.Vector3, down: number, step = 0.05) {
  const forward = target.clone().sub(eye).normalize()
  const across = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
  const above = new THREE.Vector3().crossVectors(across, forward)
  const values: number[] = []
  for (let turn = -60; turn <= 60; turn += step) {
    const ray = forward
      .clone()
      .addScaledVector(across, Math.tan(turn * degree))
      .addScaledVector(above, -Math.tan(down * degree))
      .normalize()
    values.push(glow(eye.x, eye.y, eye.z, eye.y + lampHeight, ray.x, ray.y, ray.z, ray.y))
  }
  return values
}

const lamp = new THREE.Vector3(0, 0, 0.5)
const views = {
  front: new THREE.Vector3(0.6, 1.35, 6),
  'three-quarter': new THREE.Vector3(4, 1.35, 5),
  side: new THREE.Vector3(6, 0.8, 5),
  behind: new THREE.Vector3(0.5, 1.6, -9),
  'inside the beam': new THREE.Vector3(0.3, 0.6, 15),
}

describe('lamp haze', () => {
  for (const [name, eye] of Object.entries(views))
    test(`fades out without an outline seen from the ${name}`, () => {
      const target = {
        side: new THREE.Vector3(0, 0, 5),
        behind: new THREE.Vector3(0, 0, 12),
      }[name]
      const sweeps = [0, 2, 4, 6, 8, 12, 16].map((down) => sweep(eye, target ?? lamp, down))
      const brightest = Math.max(...sweeps.flat())
      expect(brightest).toBeGreaterThan(0.2)
      for (const values of sweeps)
        for (let index = 1; index < values.length; index++) {
          const [before = 0, after = 0] = [values[index - 1], values[index]]
          expect(Math.abs(after - before)).toBeLessThan(brightest * 0.03)
          if ((before === 0) !== (after === 0))
            expect(Math.max(before, after)).toBeLessThan(brightest * 0.005)
        }
    })

  test('knows when the camera sits in the beam', () => {
    const spot = [0.5, lampHeight, -2] as const
    expect(insideHaze(new THREE.Vector3(0.5, 0.5, -14), spot)).toBe(true)
    expect(insideHaze(new THREE.Vector3(0.5, 2.5, -8), spot)).toBe(false)
    expect(insideHaze(new THREE.Vector3(0.5, 0.65, 2), spot)).toBe(false)
    expect(insideHaze(new THREE.Vector3(0.5, 0.65, -2 - beamLayout.reach - 1), spot)).toBe(false)
  })
})
