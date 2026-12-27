import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { liveSpans, spanGap } from './live-spans'
import { originLayout } from './origin'
import { Particles, particleBudget } from './particles'
import { SkidMarks, trailLayout } from './tyre-trail'

const tone = new THREE.Color()

test('spans hold every live slot and join over small gaps', () => {
  const live = new Set([0, 1, 5, 200, 201, 400])
  expect(liveSpans(500, (slot) => live.has(slot))).toEqual([
    [0, 6],
    [200, 2],
    [400, 1],
  ])
  expect(liveSpans(500, () => true)).toEqual([[0, 500]])
  expect(liveSpans(500, () => false)).toEqual([])
  expect(liveSpans(100, (slot) => slot === 0 || slot === spanGap)).toEqual([[0, spanGap + 1]])
})

test('an origin step sends only the particles that can still be seen', () => {
  const particles = new Particles({ value: null })
  particles.setLevel('ultra')
  const puff = (time: number, life: number) =>
    particles.emit(0, 1, 2, 3, 0, 0, 0, life, 1, 1, 0, tone, 1, time)
  for (let index = 0; index < 100; index++) puff(0, 1)
  particles.update(0)
  const { buffer } = particles as unknown as { buffer: THREE.InstancedInterleavedBuffer }
  buffer.onUploadCallback()
  for (let index = 0; index < 10; index++) puff(5, 4)
  particles.update(6)
  particles.rebase(originLayout.step)
  expect(buffer.updateRanges).toEqual([{ start: 100 * 16, count: 10 * 16 }])
  expect(buffer.array[2]).toBe(3 + originLayout.step)
  particles.dispose()
})

test('particles that wrap around send both ends of the pool', () => {
  const particles = new Particles({ value: null })
  particles.setLevel('high')
  const { capacity } = particleBudget.high
  const whole = { start: 0, count: capacity * 16 }
  const { buffer } = particles as unknown as { buffer: THREE.InstancedInterleavedBuffer }
  const puffs = (count: number) => {
    for (let index = 0; index < count; index++)
      particles.emit(0, 1, 2, 3, 0, 0, 0, 4, 1, 1, 0, tone, 1, 0)
  }
  puffs(capacity - 3)
  particles.update(0)
  expect(buffer.updateRanges).toEqual([])
  buffer.onUploadCallback()
  puffs(5)
  particles.update(0)
  expect(buffer.updateRanges).toEqual([
    { start: (capacity - 3) * 16, count: 3 * 16 },
    { start: 0, count: 2 * 16 },
  ])
  puffs(capacity + 7)
  particles.update(0)
  expect(buffer.updateRanges).toEqual([whole])
  puffs(capacity)
  particles.update(0)
  expect(buffer.updateRanges).toEqual([whole])
  particles.dispose()
})

test('an origin step sends only the marks that have not faded', () => {
  const marks = new SkidMarks()
  for (let step = 0; step <= 40; step++) marks.trace(0, true, 1, 0, step)
  marks.age(trailLayout.fadeTo + 1)
  for (let step = 41; step <= 43; step++) marks.trace(0, true, 1, 0, step)
  const position = marks.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const before = position.getZ(0)
  marks.rebase(originLayout.step)
  expect(position.updateRanges).toEqual([{ start: 40 * 12, count: 3 * 12 }])
  expect(position.getZ(0)).toBe(before + originLayout.step)
  marks.dispose()
})
