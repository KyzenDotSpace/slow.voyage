import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Particles, particleBudget, particleKind, sprayNear } from './particles'

test('particles reuse their slots once the pool for the quality level is full', () => {
  const particles = new Particles({ value: null })
  const tone = new THREE.Color('#ffffff')
  const emit = () =>
    particles.emit(particleKind.smoke, 0, 0, 0, 0, 1, 0, 2, 0.5, 3, 0.2, tone, 0.4, 1)
  expect(emit()).toBe(-1)
  particles.setLevel('high')
  const slots = new Set<number>()
  for (let index = 0; index < particleBudget.high.capacity + 5; index++) slots.add(emit())
  expect(slots.size).toBe(particleBudget.high.capacity)
  expect(emit()).toBe(5)
  expect(particles.mesh.geometry.instanceCount).toBe(particleBudget.high.capacity)
  particles.setLevel('ultra')
  expect(particles.mesh.geometry.instanceCount).toBe(particleBudget.ultra.capacity)
  expect(particleBudget.ultra.capacity).toBeGreaterThan(particleBudget.high.capacity)
  particles.setLevel('off')
  expect(particles.mesh.visible).toBe(false)
  expect(emit()).toBe(-1)
  particles.dispose()
})

test('spray fades out close to the lens so a low camera never sits inside a white sheet', () => {
  const particles = new Particles({ value: null })
  expect(sprayNear[0]).toBeGreaterThan(0)
  expect(sprayNear[1]).toBeGreaterThan(sprayNear[0])
  expect(particles.mesh.material.fragmentShader).toContain(
    `smoothstep(${sprayNear[0].toFixed(1)}, ${sprayNear[1].toFixed(1)}, length(puffWorld - cameraPosition))`,
  )
})

test('a cleared pool is sent whole once and then only where particles are born', () => {
  const particles = new Particles({ value: null })
  particles.setLevel('ultra')
  const { buffer } = particles as unknown as { buffer: THREE.InstancedInterleavedBuffer }
  const born = () => particles.emit(0, 1, 2, 3, 0, 0, 0, 2, 1, 1, 0, new THREE.Color(), 1, 0)
  const sent = () => {
    const ranges = buffer.updateRanges.length
    buffer.onUploadCallback()
    buffer.clearUpdateRanges()
    return ranges
  }
  born()
  particles.update(0)
  expect(sent()).toBe(0)
  born()
  particles.update(0)
  expect(sent()).toBe(1)
  particles.clear()
  born()
  particles.update(0)
  born()
  particles.update(0)
  expect(sent()).toBe(0)
  born()
  particles.update(0)
  expect(sent()).toBe(1)
})
