import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Calipers, caliperLook, caliperPaint, caliperSeat } from './calipers'
import { createCarWheel } from './car-wheel'
import { measureTyre } from './rims'
import { styleSpin } from './wheel-styling'

function carWheels() {
  const metal = new THREE.MeshStandardMaterial()
  const tyre = new THREE.MeshStandardMaterial()
  tyre.name = 'tyre'
  return [-1, 1, -1, 1].map((side, index) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.8, 0.3, index < 2 ? 1.3 : -1.3)
    const spin = createCarWheel('touring', tyre, metal, metal)
    pivot.add(spin)
    return spin
  })
}

const fronts = [{ front: false }, { front: false }, { front: true }, { front: true }]

function caliperOf(spin: THREE.Object3D) {
  return spin.parent?.children.find((child) => child.name === 'caliper-body')
}

test('calipers sit on the steering hub inside the rim and do not turn with the wheel', () => {
  const spins = carWheels()
  const calipers = new Calipers()
  calipers.update(spins, fronts, true, () => 'sport', {})
  for (const spin of spins) {
    const caliper = caliperOf(spin)
    expect(caliper?.visible).toBe(true)
    expect(caliper?.parent).toBe(spin.parent)
    expect(spin.children).not.toContain(caliper)
    const outer = (caliper?.scale.y ?? 0) * caliperLook.outer
    const inner = measureTyre(spin, (mesh) =>
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(
        (material) => material.name === 'tyre',
      ),
    )
    expect(outer).toBeGreaterThan(0.05)
    expect(outer).toBeLessThan(inner?.inner ?? 0)
  }
  const before = caliperOf(spins[0] as THREE.Object3D)?.matrix.clone()
  for (const spin of spins) spin.rotation.x = 2.1
  calipers.update(spins, fronts, true, () => 'sport', {})
  expect(caliperOf(spins[0] as THREE.Object3D)?.matrix.equals(before as THREE.Matrix4)).toBe(true)
  const aim = new THREE.Vector3(0, 0, -1).applyEuler(
    (caliperOf(spins[0] as THREE.Object3D) as THREE.Object3D).rotation,
  )
  expect(aim.y).toBeGreaterThan(0.3)
  expect(aim.z).toBeGreaterThan(0.3)
  calipers.dispose()
})

test('caliper colour follows the brakes, and drums leave the rear hubs bare', () => {
  const spins = carWheels()
  const calipers = new Calipers()
  const sporty = {}
  calipers.update(spins, fronts, true, () => 'sport', sporty)
  expect(`#${calipers.material.color.getHexString()}`).toBe(caliperPaint.sport)
  let asked = 0
  calipers.update(
    spins,
    fronts,
    true,
    () => {
      asked++
      return 'ceramic'
    },
    sporty,
  )
  expect(asked).toBe(0)
  calipers.update(spins, fronts, true, () => 'drum', {})
  expect(`#${calipers.material.color.getHexString()}`).toBe(caliperPaint.drum)
  expect(spins.map((spin) => caliperOf(spin)?.visible)).toEqual([false, false, true, true])
  calipers.update(spins, fronts, false, () => 'drum', {})
  expect(spins.every((spin) => !caliperOf(spin)?.visible)).toBe(true)
  calipers.dispose()
})

test('a fitted rim moves the caliper onto its own disc', () => {
  const spins = carWheels()
  const calipers = new Calipers()
  calipers.update(spins, fronts, true, () => 'vented', {})
  const spin = spins[1] as THREE.Object3D
  const factory = caliperOf(spin)?.position.clone()
  styleSpin(spin, 1, 'mesh', 'silver')
  const seat = caliperSeat(spin, 1)
  calipers.update(spins, fronts, true, () => 'vented', {})
  const caliper = caliperOf(spin)
  expect(seat).not.toBeNull()
  expect(caliper?.position.equals(factory as THREE.Vector3)).toBe(false)
  expect(caliper?.position.x ?? 0).toBeGreaterThan((seat?.low ?? 0) - 0.03)
  expect(caliper?.position.x ?? 0).toBeLessThan((seat?.high ?? 0) + 0.03)
  expect(spin.parent?.children.filter((child) => child.name === 'caliper-body')).toHaveLength(1)
  calipers.dispose()
})
