import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roadHills } from './field'
import { returnSheet } from './ground'
import type { Landscape } from './landscapes'
import { wander } from './life'
import { LodField } from './lod-field'
import { nodeKey, type OpenNode, openLayout, selectNodes } from './open-grid'
import { openGeometry } from './open-ground'
import { reachOf } from './reach'
import { RoadFrame, RoadPose, roadCoordinates } from './road'
import { Draws, defaults, random, SurfaceSample, World } from './world'

const base = new THREE.Color('#53683c')
const light = new THREE.Color('#8a9a5b')

function worldOf(landscape: Landscape, seed = 42) {
  return new World({ ...defaults, landscape, seed })
}

function drain<T>(steps: Generator<undefined, T, undefined>) {
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

function numbersOf(geometry: THREE.BufferGeometry) {
  const kept: Record<string, number[]> = { index: Array.from(geometry.index?.array ?? []) }
  for (const name in geometry.attributes) kept[name] = Array.from(geometry.getAttribute(name).array)
  return kept
}

test('ground built into a returned sheet matches ground built into a fresh one', () => {
  for (const landscape of ['highlands', 'canyon', 'fjord'] as const) {
    const here: OpenNode = { level: 1, column: 0, row: 3 }
    const other: OpenNode = { level: 1, column: -1, row: 9 }
    const fresh = drain(openGeometry(worldOf(landscape), here, base, light, 8))
    const wanted = numbersOf(fresh)
    const spoiled = drain(openGeometry(worldOf(landscape, 7), other, base, light, 8))
    returnSheet(spoiled)
    const reused = drain(openGeometry(worldOf(landscape), here, base, light, 8))
    expect(numbersOf(reused)).toEqual(wanted)
  }
})

test('a reused sample holds exactly what a fresh one would', () => {
  for (const landscape of ['alpine', 'highlands', 'desert'] as const) {
    const world = worldOf(landscape)
    const pose = new RoadPose()
    const frame = new RoadFrame()
    const sample = new SurfaceSample()
    for (let s = -400; s < 3000; s += 37.3) {
      expect(world.road(s, pose)).toBe(pose)
      expect({ ...pose }).toEqual({ ...world.road(s) })
      for (const x of [-90, -4.2, 0.6, 14, 130]) {
        const at = pose.x + x
        const place = roadCoordinates(world, at, s, undefined, frame)
        const plain = roadCoordinates(world, at, s)
        expect([place.s, place.distance, { ...place.road }]).toEqual([
          plain.s,
          plain.distance,
          { ...plain.road },
        ])
        world.surface(at, s, undefined, sample)
        expect({ ...sample }).toEqual({ ...world.surface(at, s) })
      }
    }
  }
})

test('remembered hills and strolls do not depend on the order they are asked for', () => {
  const places = Array.from({ length: 400 }, (_, index) => index * 911 - 180000)
  const forward = places.map((s) => ({ ...roadHills(s, 5) }))
  const backward = [...places].reverse().map((s) => {
    roadHills(-s, 8)
    return { ...roadHills(s, 5) }
  })
  expect(backward.reverse()).toEqual(forward)
  const roamer = { phase: 0.37, roam: 4, heading: 1.2, pace: 0.8 }
  const times = Array.from({ length: 300 }, (_, index) => index * 1.7)
  const steps = times.map((time) => wander(roamer, time))
  const again = [...times].reverse().map((time) => wander({ ...roamer }, time))
  expect(again.reverse()).toEqual(steps)
})

test('restarted draws follow the plain generator', () => {
  const draws = new Draws()
  for (const seed of [0, 42, -7, 2 ** 31 - 1, Math.imul(94537, 62969)]) {
    const plain = random(seed)
    draws.restart(seed)
    for (let index = 0; index < 500; index++) expect(draws.next()).toBe(plain())
  }
})

test('the inline reach agrees with the library one', () => {
  expect(reachOf(0, 0)).toBe(0)
  expect(reachOf(0, -3)).toBe(3)
  expect(reachOf(5, 0)).toBe(5)
  const rng = random(3)
  for (let index = 0; index < 2000; index++) {
    const a = (rng() - 0.5) * 4000
    const b = (rng() - 0.5) * 10 ** (rng() * 6 - 2)
    expect(reachOf(a, b) / Math.hypot(a, b)).toBeCloseTo(1, 14)
  }
})

test('a settled field shows the same squares as a field that never remembers', () => {
  const shown = new Map<string, number>()
  const field = new LodField<string>(
    openLayout,
    function* (node) {
      yield
      return nodeKey(node)
    },
    (item, amount) => shown.set(item, amount),
    (item) => shown.delete(item),
  )
  field.fade = 0
  field.linger = 0
  let split: ReadonlySet<string> | undefined
  for (let s = 0; s < 6000; s += 23) {
    const x = Math.sin(s / 400) * 90
    for (let frame = 0; frame < 3; frame++) {
      field.update(x, s, s - 700)
      field.work(Number.POSITIVE_INFINITY)
    }
    field.update(x, s, s - 700)
    let wanted = selectNodes(x, s, openLayout, s - 700, 1, split)
    for (let frame = 0; frame < 3; frame++) {
      split = splitOf(wanted)
      wanted = selectNodes(x, s, openLayout, s - 700, 1, split)
    }
    split = splitOf(wanted)
    const drawn = [...shown].filter(([, amount]) => amount === 1).map(([key]) => key)
    expect(drawn.sort()).toEqual(wanted.map(nodeKey).sort())
    expect(field.pending).toBe(0)
  }
})

function splitOf(nodes: readonly OpenNode[]) {
  const keys = new Set<string>()
  for (const node of nodes)
    for (let level = node.level + 1; level < openLayout.levels; level++) {
      const shift = 2 ** (level - node.level)
      keys.add(`${level}/${Math.floor(node.column / shift)}/${Math.floor(node.row / shift)}`)
    }
  return keys
}
