import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { createCarWheel } from './car-wheel'
import { DiscGlow, discGlow, discPlate, glowColor, glowLevel } from './disc-glow'

test('discs only glow after hard repeated braking and warm from cherry to orange', () => {
  expect(glowLevel(0)).toBe(0)
  expect(glowLevel(discGlow.from)).toBe(0)
  expect(glowLevel(discGlow.full)).toBe(1)
  const warm = glowColor(glowLevel(0.85), new THREE.Color())
  const hot = glowColor(1, new THREE.Color())
  expect(warm.r).toBeGreaterThan(warm.g * 4)
  expect(hot.r).toBeGreaterThan(warm.r)
  expect(hot.g / hot.r).toBeGreaterThan(warm.g / warm.r)
  expect(glowColor(0, new THREE.Color()).getHex()).toBe(0)
})

test('glow rings sit on the disc inside the rim and hide once the discs cool', () => {
  const metal = new THREE.MeshStandardMaterial()
  const tyre = new THREE.MeshStandardMaterial()
  tyre.name = 'tyre'
  const spins = [-1, 1, -1, 1].map((side, index) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.8, 0.3, index < 2 ? 1.3 : -1.3)
    const spin = createCarWheel('touring', tyre, metal, metal)
    pivot.add(spin)
    return spin
  })
  const outward = Math.sign(spins[1]?.parent?.position.x ?? 0)
  const plate = discPlate(spins[1] as THREE.Object3D, outward)
  expect(plate).not.toBeNull()
  expect(plate?.outer ?? 0).toBeGreaterThan(plate?.inner ?? 0)
  const fronts = [{ front: true }, { front: true }, { front: false }, { front: false }]
  const glow = new DiscGlow()
  const rings = () => spins.map((spin) => spin.children.find((child) => child.name === 'disc-glow'))
  glow.update(spins, fronts, 0.3, 'touring', () => 'vented')
  expect(rings().every((ring) => ring === undefined)).toBe(true)
  glow.update(spins, fronts, 1.2, 'touring', () => 'vented')
  expect(rings().every((ring) => ring?.visible)).toBe(true)
  expect(glow.front.color.r).toBeGreaterThan(glow.rear.color.r)
  glow.update(spins, fronts, 1.2, 'touring', () => 'drum')
  expect(rings()[2]?.visible).toBe(false)
  glow.update(spins, fronts, 0.2, 'touring', () => 'vented')
  expect(rings().every((ring) => !ring?.visible)).toBe(true)
  glow.update(spins, fronts, 1.2, 'motorcycle', () => 'sport')
  expect(rings().every((ring) => !ring?.visible)).toBe(true)
  glow.dispose()
})
