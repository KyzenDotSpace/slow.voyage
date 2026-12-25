import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { type Caster, spacedCasters, spacedSteps } from './far-shadows'
import { fenceSteps } from './fences'
import { groundGeometry, groundRows, returnSheet } from './ground'
import { groundLayout } from './ground-grid'
import { guardRailSteps } from './guard-rail'
import { landmarkSteps } from './landmarks'
import { crowding, crowdSteps } from './leafage'
import { openGeometry } from './open-ground'
import { boundSteps, finished, mergeSteps, type Steps, sift, sliceSize } from './steps'
import { hedgerowPlants, hedgerowSteps, woodlandTreeSteps, woodlandTrees } from './woodland'
import { defaults, random, World } from './world'

function interleaved<Result>(jobs: Steps<Result>[]) {
  const results: Result[] = []
  const open = new Map(jobs.entries())
  while (open.size)
    for (const [index, job] of open) {
      const step = job.next()
      if (!step.done) continue
      results[index] = step.value
      open.delete(index)
    }
  return results
}

function contents(geometry: THREE.BufferGeometry | null) {
  if (!geometry) return null
  return {
    index: geometry.index && [geometry.index.array.constructor.name, ...geometry.index.array],
    attributes: Object.entries(geometry.attributes).map(([name, attribute]) => [
      name,
      attribute.itemSize,
      attribute.normalized,
      attribute.array.constructor.name,
      ...attribute.array,
    ]),
  }
}

test('a sliced merge gives the same geometry as merging in one go', () => {
  const small = [new THREE.BoxGeometry(1, 2, 3), new THREE.SphereGeometry(2, 9, 7)]
  const many = Array.from(
    { length: sliceSize.parts * 3 },
    (_, index) => new THREE.PlaneGeometry(1, index + 1, 21, 21),
  )
  const plain = small.map((part) => part.toNonIndexed())
  for (const parts of [small, many, plain]) {
    const steps = mergeSteps(parts)
    expect(contents(finished(steps))).toEqual(contents(mergeGeometries(parts)))
  }
  let slices = 0
  for (const _ of mergeSteps(many)) slices++
  expect(slices).toBeGreaterThan(10)
  expect(finished(mergeSteps([]))).toBeNull()
})

test('a sliced bound matches the bound of the whole instanced mesh', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 3, 1), undefined, 2000)
  const matrix = new THREE.Matrix4()
  for (let index = 0; index < mesh.count; index++)
    mesh.setMatrixAt(
      index,
      matrix.makeScale(1 + (index % 5), 1, 1).setPosition(index % 90, Math.sin(index), -index / 9),
    )
  mesh.computeBoundingSphere()
  const whole = mesh.boundingSphere?.clone()
  mesh.boundingSphere = null
  finished(boundSteps(mesh))
  expect(mesh.boundingSphere).toEqual(whole as never)
})

test('sifting keeps order and pauses between batches', () => {
  const list = Array.from({ length: 20 }, (_, index) => index)
  const even = (value: number) => value % 2 === 0
  expect(finished(sift(list, even))).toEqual(list.filter(even))
  expect([...sift(list, even, 5)].length).toBe(3)
})

test('road sections built a slice at a time in turns match those built whole', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const base = new THREE.Color('#67823f')
  const light = new THREE.Color('#93a65a')
  const rows = groundLayout.distantRows
  const starts = [1200, 1320, 1440]
  const sliced = interleaved(
    starts.map((start) => groundRows(world, start, base, light, rows, 1, 32)),
  )
  const whole = starts.map((start) => groundGeometry(world, start, base, light, rows))
  expect(sliced.map(contents)).toEqual(whole.map(contents))
})

test('furniture built in turns matches furniture built one after another', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const starts = [0, 120, 240, 360, 480]
  const rails = () => starts.map((start) => guardRailSteps(world, start, 120))
  const whole = rails().map((job) => finished(job).map(contents))
  expect(interleaved(rails()).map((parts) => parts.map(contents))).toEqual(whole)
  const fences = () => starts.map((start) => fenceSteps(null, world, start, 120))
  const standing = fences().map((job) => finished(job))
  expect(interleaved(fences())).toEqual(standing)
  const kinds = ['lighthouse', 'barn', 'tower'] as const
  const landmarks = () =>
    kinds.map((kind, id) =>
      landmarkSteps({ id, kind, x: 40, s: 900, height: 12, yaw: 1, drop: 0 }, 900),
    )
  const built = landmarks().map((job) => contents(finished(job).body))
  expect(interleaved(landmarks()).map(({ body }) => contents(body))).toEqual(built)
})

test('open ground and woods built in turns match those built whole while spent sheets are used again', () => {
  const base = new THREE.Color('#77833f')
  const light = new THREE.Color('#9aa35c')
  for (const landscape of ['canyon', 'fjord', 'highlands'] as const) {
    const world = new World({ ...defaults, landscape })
    const nodes = [0, 1, 2].map((row) => ({ level: row % 2, column: 0, row: row + 2 }))
    const build = (batch: number, columns?: number) =>
      nodes.map((node) => openGeometry(world, node, base, light, batch, columns))
    const whole = build(4).map((steps) => {
      const geometry = finished(steps)
      const held = contents(geometry)
      returnSheet(geometry)
      return held
    })
    const starts = [120, 280]
    const plants = [
      ...starts.map((s) => woodlandTreeSteps(world, -200, s, 256, 32)),
      ...starts.map((s) => hedgerowSteps(world, -200, s, 256, 32)),
    ]
    const jobs = [...build(1, 16), ...plants] as Steps<unknown>[]
    const turned = interleaved(jobs)
    expect(turned.slice(0, 3).map((held) => contents(held as THREE.BufferGeometry))).toEqual(whole)
    expect(turned.slice(3)).toEqual([
      ...starts.map((s) => woodlandTrees(world, -200, s, 256, 32)),
      ...starts.map((s) => hedgerowPlants(world, -200, s, 256, 32)),
    ])
  }
})

test('crowding and shadow spacing worked out in turns match those worked out whole', () => {
  const rng = random(7)
  const stand = (count: number): Caster[] =>
    Array.from({ length: count }, () => ({
      x: rng() * 200,
      s: rng() * 200,
      ground: 0,
      slopeX: 0,
      slopeS: 0,
      width: 3 + rng() * 5,
      height: 8,
    }))
  const stands = [stand(700), stand(500)]
  const jobs = [...stands.map(crowdSteps), ...stands.map(spacedSteps)] as Steps<unknown>[]
  expect(jobs[0]?.next().done).toBe(false)
  expect(interleaved(jobs)).toEqual([...stands.map(crowding), ...stands.map(spacedCasters)])
})
