import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import { crossingSteps } from './crossing-build'
import { crossingLayout, crossingOn, prepareCrossings } from './crossings'
import { farmsAskUntil, farmsteadsBetween, prepareFarmsteads } from './farmsteads'
import type { GarageMaterials } from './garage-building'
import { GarageSites, garageStreaming } from './garage-sites'
import { garagesNear, prepareGarages } from './garages'
import { landmarksBetween, prepareLandmarks } from './landmarks'
import { readyVillages, villageClearing } from './shores'
import { finished, normalSteps, remember } from './steps'
import { StreamPurse } from './stream-pace'
import { foresight } from './terrain'
import { prepareWaterfalls } from './waterfalls'
import { defaults, type Landscape, World } from './world'

const made: GarageSites[] = []

afterEach(() => {
  for (const sites of made.splice(0)) sites.refresh()
})

function probed(landscape: Landscape, seed = 42) {
  const world = new World({ ...defaults, landscape, seed })
  const reads = { count: 0 }
  for (const name of ['height', 'natural', 'wild'] as const) {
    const read = world[name].bind(world)
    world[name] = (x: number, s: number) => {
      reads.count++
      return read(x, s)
    }
  }
  return { world, reads }
}

function longest(reads: { count: number }, step: () => boolean) {
  let most = 0
  let steps = 0
  for (;;) {
    reads.count = 0
    const done = step()
    most = Math.max(most, reads.count)
    steps++
    if (done) return { most, steps }
  }
}

test.each(['fjord', 'jungle', 'alpine'] as const)(
  'no single step of the search ahead in %s reads the ground more than a hundred times',
  (landscape) => {
    const { world, reads } = probed(landscape)
    const crossings = longest(reads, () => prepareCrossings(world, 0, 24000, 0))
    const garages = longest(reads, () => prepareGarages(world, 0, 8000, 0))
    const falls = longest(reads, () => prepareWaterfalls(world, 0, 8000, 0))
    expect(crossings.steps).toBeGreaterThan(4)
    expect(garages.steps).toBeGreaterThan(20)
    expect(falls.steps).toBeGreaterThan(0)
    for (const { most } of [crossings, garages, falls]) expect(most).toBeLessThanOrEqual(100)
  },
)

test('crossings and farms planned ahead are the ones found by asking', () => {
  for (const landscape of ['fjord', 'alpine', 'canyon'] as const) {
    const plain = new World({ ...defaults, landscape, seed: 11 })
    const asked = [1, 2, 3, 4].map((stretch) => crossingOn(plain, stretch))
    const farms = farmsteadsBetween(plain, 0, 9000)
    const world = new World({ ...defaults, landscape, seed: 11 })
    while (!prepareCrossings(world, 0, crossingLayout.stretch * 4.5, 0));
    while (!prepareFarmsteads(world, 0, 9000, 0));
    expect([1, 2, 3, 4].map((stretch) => crossingOn(world, stretch))).toEqual(asked)
    expect(farmsteadsBetween(world, 0, 9000)).toEqual(farms)
  }
})

test('a crossing half planned in slices is finished when the ground asks for it', () => {
  const settings = { ...defaults, landscape: 'fjord' as const, seed: 5 }
  const expected = crossingOn(new World(settings), 2)
  const world = new World(settings)
  const from = crossingLayout.stretch * 2
  prepareCrossings(world, from, from, 0)
  prepareCrossings(world, from, from, 0)
  expect(crossingOn(world, 2)).toEqual(expected)
})

test('tunnels and bridges are built in many slices', () => {
  for (const landscape of ['fjord', 'jungle', 'highlands'] as const) {
    const world = new World({ ...defaults, landscape, seed: 42 })
    const site = [1, 2, 3, 4, 5, 6].map((stretch) => crossingOn(world, stretch)).find(Boolean)
    if (!site) throw new Error(`no crossing in ${landscape}`)
    const steps = crossingSteps(world, site, site.start - 5, 120)
    let slices = 0
    while (!steps.next().done) slices++
    expect(slices).toBeGreaterThan(20)
  }
})

test('sliced normals are bit for bit the normals of three', () => {
  const knot = new THREE.TorusKnotGeometry(3, 1, 400, 20)
  const crumpled = new THREE.SphereGeometry(5, 90, 70)
  for (const shape of [knot, crumpled, knot.toNonIndexed()]) {
    shape.deleteAttribute('normal')
    const plain = shape.clone()
    plain.computeVertexNormals()
    finished(normalSteps(shape))
    expect(shape.getAttribute('normal').array).toEqual(plain.getAttribute('normal').array)
  }
})

test.each([
  [3, 3],
  [3, 9],
  [6, 9],
  [10, 10],
])(
  'frames that draw reflections stream less, yet a need of %d and a budget of %d ms are paid in full',
  (needed, budget) => {
    const purse = new StreamPurse()
    const frames = 16
    let given = 0
    for (let frame = 0; frame < frames; frame++) {
      purse.reflecting = frame % 2 === 0
      const share = purse.open(needed, budget)
      if (purse.reflecting) expect(share).toBeLessThanOrEqual(Math.max(3.5, needed * 0.75) + 0.001)
      else expect(share).toBeLessThanOrEqual(Math.max(6, needed * 1.25) + 0.001)
      given += share
    }
    expect(given + purse.owed).toBeGreaterThanOrEqual(frames * budget - 0.001)
    expect(given).toBeGreaterThanOrEqual(frames * needed - 0.001)
    for (let frame = 0; purse.owed > 0; frame++) {
      expect(frame).toBeLessThan(120)
      purse.reflecting = frame % 2 === 0
      purse.open(3, 3)
    }
  },
)

test('field work in the same frame pushes streaming to later frames, but none of it is lost', () => {
  const purse = new StreamPurse()
  let given = 0
  for (let frame = 0; frame < 60; frame++) {
    purse.reflecting = frame % 2 === 0
    const spent = frame % 6 < 2 ? 2.5 : 0
    const share = purse.open(3, 3, spent)
    expect(share + spent).toBeLessThanOrEqual(6.001)
    expect(share).toBeGreaterThanOrEqual(1)
    given += share
  }
  expect(given + purse.owed).toBeGreaterThanOrEqual(179.999)
  expect(purse.owed).toBeLessThan(6)
})

function sitesOf(world: World) {
  const material = new THREE.MeshBasicMaterial()
  const materials = {
    body: new THREE.MeshStandardMaterial(),
    apron: new THREE.MeshStandardMaterial(),
    glass: new THREE.MeshStandardMaterial(),
    glow: new THREE.MeshStandardMaterial(),
    sign: new THREE.MeshStandardMaterial(),
    pool: material,
  } satisfies GarageMaterials
  const sites = new GarageSites(new THREE.Scene(), world, materials)
  made.push(sites)
  return sites
}

test('a garage is prepared out of sight and appears at the same distance as ever', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 42 })
  const garage = garagesNear(world, 4500, 4500).find((site) => site.s > 2000)
  if (!garage) throw new Error('no garage ahead')
  const sites = sitesOf(world)
  const stride = 200 / 3.6 / 60
  let s = garage.s - garageStreaming.reach - garageStreaming.lead - 20
  while (!sites.built.has(garage.id)) {
    s += stride
    sites.update(s, 0)
  }
  expect(garage.s - s).toBeLessThanOrEqual(garageStreaming.reach)
  expect(garage.s - s).toBeGreaterThan(garageStreaming.reach - stride)
})

test('a garage reached by a jump is there in the same frame', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 42 })
  const [garage] = garagesNear(world, 4500, 4500)
  if (!garage) throw new Error('no garage')
  const sites = sitesOf(world)
  sites.update(garage.s - 100, 0)
  expect(sites.built.has(garage.id)).toBe(true)
})

test.each(['canyon', 'highlands', 'jungle'] as const)(
  'while the road ahead of %s is searched at speed, no farm waits for a whole garage search',
  (landscape) => {
    const { world, reads } = probed(landscape)
    const most = { count: 0 }
    for (let s = 1200; s < 7200; s += 60) {
      const until = s + foresight.reach
      const asked = farmsAskUntil(until)
      while (!prepareCrossings(world, s, asked + 3000, Number.POSITIVE_INFINITY));
      while (!prepareGarages(world, s, asked, Number.POSITIVE_INFINITY));
      while (!prepareWaterfalls(world, s, asked, Number.POSITIVE_INFINITY));
      reads.count = 0
      prepareFarmsteads(world, s, until, 0)
      most.count = Math.max(most.count, reads.count)
    }
    expect(most.count).toBeLessThan(300)
  },
)

test('a full memory forgets its oldest entry and nothing else', () => {
  const memory = new Map<number, string>()
  for (let key = 0; key < 5; key++) remember(memory, key, `value ${key}`, 4)
  expect([...memory.keys()]).toEqual([1, 2, 3, 4])
  remember(memory, 2, 'again', 4)
  expect([...memory]).toEqual([
    [1, 'value 1'],
    [2, 'again'],
    [3, 'value 3'],
    [4, 'value 4'],
  ])
})

test('villages made ready for one grove are still known after its neighbours were made ready', () => {
  const { world, reads } = probed('fjord', 20240607)
  const leaf = 1024
  let most = 0
  for (let near = 0; near < leaf * 40; near += leaf) {
    const lefts = [-2, -1, 0, 1].map((column) => column * leaf)
    for (const left of lefts) finished(readyVillages(world, left, near, leaf))
    reads.count = 0
    for (const left of lefts)
      for (let x = left; x <= left + leaf; x += 128)
        for (let s = near; s <= near + leaf; s += 128) villageClearing(world, x, s)
    most = Math.max(most, reads.count)
  }
  expect(most).toBe(0)
})

test.each(['highlands', 'jungle', 'alpine'] as const)(
  'a landmark in %s is searched attempt by attempt and ends up in the same place',
  (landscape) => {
    const { world, reads } = probed(landscape)
    const ready = Number.POSITIVE_INFINITY
    while (!prepareCrossings(world, 0, 27000, ready));
    while (!prepareGarages(world, 0, 26000, ready));
    while (!prepareWaterfalls(world, 0, 26000, ready));
    const { most, steps } = longest(reads, () => prepareLandmarks(world, 0, 24000, 0))
    expect(steps).toBeGreaterThan(20)
    expect(most).toBeLessThanOrEqual(200)
    const prepared = landmarksBetween(world, 0, 24000)
    landmarksBetween(new World({ ...defaults, landscape, seed: 7 }), 0, 1)
    expect(landmarksBetween(probed(landscape).world, 0, 24000)).toEqual(prepared)
  },
)
