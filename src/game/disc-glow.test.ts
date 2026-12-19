import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { heatBrakes } from './brakes'
import { createCarWheel } from './car-wheel'
import { DiscGlow, discGlow, discPlate, glowColor, glowLevel } from './disc-glow'

function stopFrom(kmh: number, heat = 0) {
  let speed = kmh / 3.6
  const step = 1 / 60
  while (speed > 0) {
    heat = heatBrakes(heat, 9.5, speed, step)
    speed -= 9.5 * step
  }
  return heat
}

test('one hard stop from 160 km/h leaves a faint cherry glow and a second turns it orange', () => {
  expect(glowLevel(0)).toBe(0)
  expect(glowLevel(discGlow.from)).toBe(0)
  expect(glowLevel(discGlow.full)).toBe(1)
  expect(glowLevel(stopFrom(100))).toBe(0)
  const once = stopFrom(160)
  const faint = glowColor(glowLevel(once), new THREE.Color())
  expect(glowLevel(once)).toBeGreaterThan(0.2)
  expect(glowLevel(once)).toBeLessThan(0.6)
  expect(faint.r).toBeGreaterThan(faint.g * 4)
  const twice = glowColor(glowLevel(stopFrom(160, once)), new THREE.Color())
  expect(twice.r).toBeGreaterThan(faint.r * 2)
  expect(twice.g / twice.r).toBeGreaterThan(faint.g / faint.r)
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
  const pivot = spins[1]?.parent as THREE.Object3D
  pivot.updateMatrixWorld(true)
  const ring = rings()[1] as THREE.Mesh
  ring.visible = false
  const wheel = new THREE.Box3().setFromObject(spins[1] as THREE.Object3D)
  ring.visible = true
  const seat = ring.getWorldPosition(new THREE.Vector3()).x
  expect(seat).toBeLessThan(wheel.max.x - 0.03)
  expect(seat).toBeGreaterThan((wheel.max.x + wheel.min.x) / 2)
  const shades = ring.geometry.getAttribute('color').array
  expect(Array.from(shades).every((shade) => shade >= 0 && shade <= 1)).toBe(true)
  expect(glow.front.color.r).toBeGreaterThan(glow.rear.color.r)
  glow.update(spins, fronts, 1.2, 'touring', () => 'drum')
  expect(rings()[2]?.visible).toBe(false)
  glow.update(spins, fronts, 0.2, 'touring', () => 'vented')
  expect(rings().every((ring) => !ring?.visible)).toBe(true)
  glow.update(spins, fronts, 1.2, 'motorcycle', () => 'sport')
  expect(rings().every((ring) => !ring?.visible)).toBe(true)
  glow.dispose()
})
