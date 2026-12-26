import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  ClutterKit,
  fenceLayout,
  fenceLine,
  fencePost,
  fenceShare,
  noFence,
  noWires,
  roadsideClutter,
  signLayout,
  signSpots,
} from './fences'
import { groundLayout } from './ground-grid'
import { landscapeIds } from './landscapes'
import { utilityLine } from './utility'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'highlands' })

function postsAlong(target: World, length: number) {
  const posts = []
  for (const side of [-1, 1])
    for (let bay = 0; bay < length / fenceLayout.bay; bay++) {
      const post = fencePost(target, side, bay)
      if (post) posts.push(post)
    }
  return posts
}

test('roadside clutter is deterministic for a tile', () => {
  const first = roadsideClutter(world, 2400, groundLayout.tileLength)
  const again = roadsideClutter(world, 2400, groundLayout.tileLength)
  expect(again.posts).toBe(first.posts)
  expect(again.signs).toBe(first.signs)
  expect(again.feet).toEqual(first.feet)
  expect(Array.from(again.geometry?.getAttribute('position').array ?? [])).toEqual(
    Array.from(first.geometry?.getAttribute('position').array ?? []),
  )
})

test('fence posts are irregular, with only a few broken ones and a gate now and then', () => {
  const posts = postsAlong(world, 30000)
  expect(posts.length).toBeGreaterThan(1000)
  const leans = new Set(posts.map((post) => post.lean.toFixed(9)))
  const heights = new Set(posts.map((post) => post.height.toFixed(9)))
  expect(leans.size).toBeGreaterThan(posts.length * 0.9)
  expect(heights.size).toBeGreaterThan(posts.length * 0.9)
  const broken = posts.filter((post) => post.broken).length / posts.length
  expect(broken).toBeGreaterThan(0.02)
  expect(broken).toBeLessThan(0.07)
  for (const post of posts)
    if (!post.broken) expect(Math.abs(post.lean)).toBeLessThanOrEqual(fenceLayout.lean)
  expect(posts.some((post) => post.gate)).toBe(true)
  for (const post of posts) {
    const road = world.road(post.s)
    expect(Math.abs(post.x - road.x)).toBeGreaterThan(5)
    expect(post.y).toBeGreaterThan(road.y - fenceLayout.below - 0.5)
    expect(post.y).toBeLessThan(road.y + fenceLayout.above + 0.5)
  }
})

test('every landscape asks for fences at a share it can show', () => {
  for (const landscape of landscapeIds) {
    expect(fenceShare[landscape]).toBeGreaterThan(0)
    expect(fenceShare[landscape]).toBeLessThanOrEqual(1)
  }
})

test('signs stand on the verge and a few are old and leaning', () => {
  const spots = signSpots(world, 0, 60000)
  expect(spots.length).toBeGreaterThan(8)
  expect(new Set(spots.map((spot) => spot.kind))).toEqual(new Set(['limit', 'info']))
  const old = spots.filter((spot) => spot.old)
  for (const spot of spots) {
    if (!spot.old) expect(Math.abs(spot.lean)).toBeLessThanOrEqual(signLayout.lean)
    const road = world.road(spot.s)
    expect(spot.y).toBeGreaterThanOrEqual(road.y - 1.5)
  }
  expect(old.length).toBeLessThan(spots.length * 0.15)
})

test('clutter shares the pole batch layout so it merges without a new draw call', () => {
  for (let tile = 0; tile < 40; tile++) {
    const start = tile * groundLayout.tileLength
    const clutter = roadsideClutter(world, start, groundLayout.tileLength)
    if (!clutter.geometry) continue
    const line = utilityLine(world, start, groundLayout.tileLength)
    if (line.frames.length === 0) continue
    expect(mergeGeometries([...line.frames, clutter.geometry])).not.toBeNull()
    return
  }
  throw new Error('no tile carried both poles and clutter')
})

test('a cleared spot keeps fences and signs away', () => {
  const kit = new ClutterKit()
  expect(fenceLine(kit, world, 0, 4000, () => true).posts).toBe(0)
  expect(signSpots(world, 0, 4000, () => true)).toEqual([])
  expect(kit.geometry()).toBeNull()
  expect(new THREE.Box3().isEmpty()).toBe(true)
})

test('fence wires are drawn apart from the posts, with the power line wires', () => {
  const desert = new World({ ...defaults, landscape: 'desert' })
  let wired = 0
  for (let id = 0; id < 40; id++) {
    const clutter = roadsideClutter(desert, id * groundLayout.tileLength, groundLayout.tileLength)
    if (!clutter.wires) continue
    wired++
    expect(Object.keys(clutter.wires.attributes).sort()).toEqual(['normal', 'position'])
    expect(clutter.wires.getAttribute('position').count).toBeGreaterThan(0)
  }
  expect(wired).toBeGreaterThan(2)
})

test('a tile without fences or wires asks for the same shader programs as one with them', () => {
  const kit = new ClutterKit()
  kit.wires.push([new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 2)])
  const drawn = Object.keys(kit.wiring()?.attributes ?? {}).sort()
  expect(Object.keys(noWires().attributes).sort()).toEqual(drawn)
  expect(Object.keys(noFence().attributes).sort()).toEqual(['color', 'normal', 'position'])
  expect(noWires().getAttribute('position').count).toBe(0)
})
