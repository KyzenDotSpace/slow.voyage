import { expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import { BufferSwap, swapReach } from './buffer-swap'
import { tickingClock } from './clock-fixture'
import { grassGeometry, grassVertexBody, grassVertexHead } from './grass'
import { groundGeometry } from './ground'
import { groundLayout } from './ground-grid'
import { GroundSampler } from './ground-sample'
import { originLayout } from './origin'
import { RoamingMeadow, roamingLayout } from './roaming-meadow'
import { uploads } from './upload-desk'
import { defaults, World } from './world'

function fixture() {
  const world = new World({ ...defaults })
  const samplers = new Map<number, GroundSampler>()
  const geometries: THREE.BufferGeometry[] = []
  const sampler = (s: number) => {
    const id = Math.floor(s / groundLayout.tileLength)
    let found = samplers.get(id)
    if (!found) {
      const geometry = groundGeometry(
        world,
        id * groundLayout.tileLength,
        new THREE.Color(),
        new THREE.Color(),
      )
      geometries.push(geometry)
      found = new GroundSampler(geometry, id * groundLayout.tileLength, groundLayout.fullRows)
      samplers.set(id, found)
    }
    return found
  }
  const blade = grassGeometry()
  const material = new THREE.MeshBasicMaterial()
  const palette = { base: new THREE.Color('#7b9145'), light: new THREE.Color('#afbd70') }
  const clock = tickingClock(0.1)
  const meadow = new RoamingMeadow(blade, material, 6000, world, sampler, palette, clock)
  const settle = (x: number, s: number) => {
    for (let frame = 0; frame < 5000 && meadow.update(x, s); frame++);
  }
  const blades = () => {
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const result: THREE.Vector3[] = []
    for (let index = 0; index < meadow.mesh.count; index++) {
      meadow.mesh.getMatrixAt(index, matrix)
      if (matrix.elements[0] === 0 && matrix.elements[5] === 0) continue
      result.push(position.setFromMatrixPosition(matrix).clone())
    }
    return result
  }
  const dispose = () => {
    meadow.dispose()
    blade.dispose()
    material.dispose()
    for (const geometry of geometries) geometry.dispose()
  }
  return { world, meadow, sampler, settle, blades, dispose }
}

test('roaming meadow fills open country around the car and sits on the rendered ground', () => {
  const { world, sampler, settle, blades, dispose } = fixture()
  const s = 900
  const x = world.road(s).x - 220
  settle(x, s)
  const placed = blades()
  expect(placed.length).toBeGreaterThan(2000)
  const reach = (roamingLayout.span / 2 + 1) * roamingLayout.cell
  for (const blade of placed) {
    const bladeS = -blade.z
    expect(Math.abs(blade.x - x)).toBeLessThan(reach)
    expect(Math.abs(bladeS - s)).toBeLessThan(reach)
    const ground = sampler(bladeS)?.sample(blade.x, bladeS) ?? Number.NaN
    expect(blade.y).toBeCloseTo(ground - 0.025, 4)
  }
  dispose()
})

test('roaming meadow leaves the roadside band to the road tiles', () => {
  const { world, settle, blades, dispose } = fixture()
  for (const s of [0, 450, 900]) {
    settle(world.road(s).x, s)
    for (const blade of blades())
      expect(Math.abs(blade.x - world.road(-blade.z).x)).toBeGreaterThanOrEqual(
        roamingLayout.roadsideStart,
      )
  }
  dispose()
})

test('roaming meadow spreads a refill over frames within its time budget', () => {
  const { world, meadow, settle, blades, dispose } = fixture()
  const s = 905
  const x = world.road(s).x - 205
  settle(x, s)
  const whole = blades().length
  const budget = roamingLayout.budget
  roamingLayout.budget = 0
  const far = x + roamingLayout.cell * roamingLayout.span * 3
  let frames = 0
  while (meadow.update(far, s) && frames < 100_000) frames++
  roamingLayout.budget = budget
  const cells = roamingLayout.span * roamingLayout.span
  const perCell = Math.floor(6000 / cells)
  expect(frames).toBeGreaterThanOrEqual(cells * Math.floor(perCell / roamingLayout.check) - 1)
  settle(x, s)
  expect(blades().length).toBe(whole)
  dispose()
})

test('roaming meadow is deterministic and only rebuilds cells entering the window', () => {
  const { world, meadow, settle, blades, dispose } = fixture()
  const s = 905
  const x = world.road(s).x - 205
  settle(x, s)
  const before = blades()
    .map((blade) => `${blade.x.toFixed(3)},${blade.z.toFixed(3)}`)
    .sort()
  const updates: number[] = []
  const original = meadow.mesh.setMatrixAt.bind(meadow.mesh)
  meadow.mesh.setMatrixAt = (index, matrix) => {
    updates.push(index)
    return original(index, matrix)
  }
  for (let frame = 0; frame < 5000 && meadow.update(x + roamingLayout.cell, s); frame++);
  const perCell = Math.floor(6000 / (roamingLayout.span * roamingLayout.span))
  expect(updates.length).toBe(perCell * roamingLayout.span)
  meadow.mesh.setMatrixAt = original
  settle(x, s)
  const after = blades()
    .map((blade) => `${blade.x.toFixed(3)},${blade.z.toFixed(3)}`)
    .sort()
  expect(after).toEqual(before)
  dispose()
})

test('roaming meadow sends only the cells it changed, and what was sent always matches', () => {
  const { world, meadow, dispose } = fixture()
  const attributes = [meadow.mesh.instanceMatrix, meadow.mesh.instanceColor].filter(
    (attribute): attribute is THREE.InstancedBufferAttribute => attribute !== null,
  )
  const sent = attributes.map((attribute) => ({
    copy: Float32Array.from(attribute.array),
    version: -1,
  }))
  let bytes = 0
  let whole = 0
  const upload = () => {
    let uploaded = false
    attributes.forEach((attribute, index) => {
      const known = sent[index]
      if (!known || known.version === attribute.version) return
      known.version = attribute.version
      uploaded = true
      whole += attribute.array.length * 4
      if (attribute.updateRanges.length === 0) {
        known.copy.set(attribute.array)
        bytes += attribute.array.length * 4
      }
      for (const { start, count } of attribute.updateRanges) {
        known.copy.set(attribute.array.subarray(start, start + count), start)
        bytes += count * 4
      }
      attribute.clearUpdateRanges()
    })
    if (uploaded) meadow.mesh.instanceMatrix.onUploadCallback()
  }
  const differs = (attribute: THREE.InstancedBufferAttribute, index: number) => {
    const copy = sent[index]?.copy
    return attribute.array.findIndex((value, at) => copy?.[at] !== value)
  }
  for (let frame = 0; frame < 500; frame++) {
    const s = 700 + frame * 2
    meadow.update(world.road(s).x - 205, s)
    upload()
    if (frame % 10 === 0)
      for (const [index, attribute] of attributes.entries())
        expect(differs(attribute, index)).toBe(-1)
  }
  for (const [index, attribute] of attributes.entries()) expect(differs(attribute, index)).toBe(-1)
  expect(meadow.anchor).toBeGreaterThan(0)
  expect(bytes).toBeLessThan(whole * 0.2)
  dispose()
})

test('no step of the origin sends the meadow whole while driving, and the card always matches', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const { world, meadow, sampler, blades, dispose } = fixture()
  const card = new Map<THREE.BufferAttribute, { version: number; copy: Float32Array }>()
  const upload = (attribute: THREE.BufferAttribute) => {
    const known = card.get(attribute)
    const { array, version, updateRanges } = attribute
    if (known?.version === version) return 0
    const held = known ?? { version, copy: new Float32Array(array.length) }
    card.set(attribute, held)
    held.version = version
    const ranges = updateRanges.length ? [...updateRanges] : [{ start: 0, count: array.length }]
    for (const { start, count } of ranges)
      held.copy.set(array.subarray(start, start + count) as Float32Array, start)
    if (known) attribute.clearUpdateRanges()
    attribute.onUploadCallback()
    return ranges.reduce((sum, { count }) => sum + count * 4, 0)
  }
  const buffers = new Set<THREE.BufferAttribute>()
  let most = 0
  let atSteps = 0
  let anchor = 0
  let steps = 0
  const swapped = spyOn(BufferSwap.prototype, 'swap')
  for (let frame = 0; frame < 1300; frame++) {
    const s = 600 + frame * 2
    meadow.update(world.road(s).x - 205, s)
    uploads.flush(160_000)
    const { instanceMatrix } = meadow.mesh
    let bytes = 0
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      bytes += upload(attribute as THREE.BufferAttribute)
    const own = upload(instanceMatrix)
    bytes += own
    if (frame > 60 && meadow.anchor !== anchor) {
      steps++
      atSteps = Math.max(atSteps, own)
      const standing = blades()
      expect(standing.length).toBeGreaterThan(2000)
      for (const { x, y, z } of standing) {
        const along = meadow.anchor - z
        const ground = sampler(along)?.sample(x, along) ?? Number.NaN
        expect(Math.abs(y - ground + 0.025)).toBeLessThan(1e-3)
      }
    }
    anchor = meadow.anchor
    if (frame > 60) most = Math.max(most, bytes)
    buffers.add(instanceMatrix)
    if (frame % 10 === 0)
      expect(card.get(instanceMatrix)?.copy).toEqual(instanceMatrix.array as never)
  }
  expect(meadow.anchor).toBe(3072)
  expect(steps).toBe(3)
  expect(swapped).not.toHaveBeenCalled()
  swapped.mockRestore()
  expect(buffers.size).toBe(2)
  expect(most).toBeLessThan(meadow.mesh.instanceMatrix.array.byteLength)
  expect(atSteps).toBeLessThan(meadow.mesh.instanceMatrix.array.byteLength / 8)
  dispose()
  uploads.clear()
})

test('a block that changes its place or its blades in the last metres before an origin step is in the copy', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const { world, meadow, settle, dispose } = fixture()
  const card = new Map<THREE.BufferAttribute, Float32Array>()
  const upload = (attribute: THREE.BufferAttribute) => {
    const { array, updateRanges } = attribute
    const held = card.get(attribute) ?? new Float32Array(array.length)
    const ranges = updateRanges.length ? [...updateRanges] : [{ start: 0, count: array.length }]
    card.set(attribute, held)
    for (const { start, count } of ranges)
      held.set(array.subarray(start, start + count) as Float32Array, start)
    attribute.clearUpdateRanges()
    attribute.onUploadCallback()
  }
  const send = () => {
    uploads.flush(Number.POSITIVE_INFINITY)
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      upload(attribute as THREE.BufferAttribute)
    if (meadow.mesh.instanceMatrix.updateRanges.length) upload(meadow.mesh.instanceMatrix)
  }
  const step = originLayout.step
  const s = step - 3
  const x = world.road(s).x - 205
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
  const look = (yaw: number) => {
    camera.position.set(x, 40, -s)
    camera.rotation.set(-0.2, yaw, 0)
    camera.updateMatrixWorld()
    meadow.cull(camera)
  }
  settle(x, step - swapReach - 12)
  upload(meadow.mesh.instanceMatrix)
  meadow.update(x, step - swapReach + 1)
  send()
  const first = meadow.mesh.instanceMatrix
  const copy = [...card.keys()].find((attribute) => attribute !== first)
  if (!copy) throw new Error('No copy was made for the next origin')
  const matches = () => {
    const ahead = Float32Array.from(first.array)
    for (let at = 14; at < ahead.length; at += 16) ahead[at] = (ahead[at] as number) + step
    const held = card.get(copy) as Float32Array
    return ahead.findIndex((value, at) => value !== held[at])
  }
  expect(matches()).toBe(-1)
  const changes = [
    () => settle(x, s),
    () => look(0),
    () => look(Math.PI),
    () => settle(x + roamingLayout.cell, s),
    () => look(1.1),
  ]
  for (const change of changes) {
    const before = Float32Array.from(first.array)
    change()
    expect(first.array.some((value, at) => value !== before[at])).toBe(true)
    send()
    expect(matches()).toBe(-1)
  }
  expect(meadow.anchor).toBe(0)
  const last = s + 4
  expect(Math.floor(last / roamingLayout.cell)).toBe(Math.floor(s / roamingLayout.cell))
  meadow.update(x + roamingLayout.cell, last)
  expect(meadow.anchor).toBe(step)
  expect(meadow.mesh.instanceMatrix).toBe(copy as THREE.InstancedBufferAttribute)
  expect(copy.updateRanges).toEqual([])
  expect(card.get(copy)).toEqual(copy.array as Float32Array)
  dispose()
  uploads.clear()
})

test('only the cells of the roaming meadow in the picture are drawn, and none of their blades is missing', () => {
  const { world, meadow, settle, blades, dispose } = fixture()
  const s = 900
  const x = world.road(s).x - 220
  settle(x, s)
  const capacity = meadow.mesh.count
  const key = ({ x, z }: THREE.Vector3) => `${x.toFixed(2)},${z.toFixed(2)}`
  const all = blades()
  const middle = all.reduce((sum, { y }) => sum + y, 0) / all.length
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
  const view = new THREE.Frustum()
  for (const yaw of [0, 1.1, 2.4, Math.PI, 4.2]) {
    camera.position.set(x, middle + 2, -s)
    camera.rotation.set(0, yaw, 0)
    camera.updateMatrixWorld()
    meadow.cull(camera)
    expect(meadow.mesh.count).toBeLessThan(capacity * 0.5)
    expect(meadow.mesh.count).toBeGreaterThan(0)
    view.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const drawn = new Set(blades().map(key))
    for (const blade of all) if (view.containsPoint(blade)) expect(drawn.has(key(blade))).toBe(true)
  }
  const versions = meadow.mesh.instanceMatrix.version
  meadow.cull(camera)
  expect(meadow.mesh.instanceMatrix.version).toBe(versions)
  meadow.mesh.count = capacity
  expect(blades().map(key).sort()).toEqual(all.map(key).sort())
  settle(x + 60, s + 40)
  meadow.mesh.count = capacity
  const moved = blades().map(key).sort()
  meadow.reset()
  settle(x + 60, s + 40)
  meadow.mesh.count = capacity
  expect(blades().map(key).sort()).toEqual(moved)
  dispose()
})

test('open country grass has shrunk away before the edge of the squares it is laid in', () => {
  const { cell, span, fade } = roamingLayout
  expect(fade.end).toBeLessThan(Math.floor(span / 2) * cell)
  expect(fade.end - fade.full).toBeGreaterThan(cell * 2)
  expect(grassVertexHead).toContain('uniform vec2 grassReach;')
  expect(grassVertexBody).toContain('smoothstep(grassReach.x, grassReach.y, grassDistance)')
})
