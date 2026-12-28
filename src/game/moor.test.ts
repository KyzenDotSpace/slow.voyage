import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { planFlora } from './boulders'
import { groundGeometry } from './ground'
import { groundLayout } from './ground-grid'
import { landscapeIds } from './landscapes'
import { dressMoor, MoorField, moorKind, moorTones, moorUniforms, tintTuft } from './moor'
import type { MoorKind } from './scenes/scene'
import { defaults, World } from './world'

const base = new THREE.Color('#465e30')
const light = new THREE.Color('#7e9850')

function kinds(seed: number) {
  const world = new World({ ...defaults, landscape: 'highlands', seed })
  const found: { kind: MoorKind; height: number; hollow: number }[] = []
  for (let s = 300; s < 6300; s += 37)
    for (const offset of [-240, -170, -110, -60, -35, 35, 60, 110, 170, 240]) {
      const x = world.road(s).x + offset
      const surface = world.surface(x, s)
      if (surface.height < 0.6) continue
      found.push({
        kind: moorKind(world, x, s, surface),
        height: surface.height,
        hollow: MoorField.of(world).hollow(x, s, surface.height),
      })
    }
  return found
}

const samples = [42, 7].flatMap(kinds)
const of = (kind: MoorKind) => samples.filter((sample) => sample.kind === kind)
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

test('only the highlands grow moor patches, and never under winter snow', () => {
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const moor = moorTones({ ...defaults, landscape, season })
      expect(moor !== null).toBe(landscape === 'highlands' && season !== 'winter')
      const uniforms = moorUniforms()
      dressMoor(uniforms, { ...defaults, landscape, season })
      expect(uniforms.moorGrass.value.getHex() !== 0xffffff).toBe(moor !== null)
    }
})

test('every kind of moor is present and none takes over', () => {
  const share = (kind: MoorKind) => of(kind).length / samples.length
  expect(share('grass')).toBeGreaterThan(0.3)
  expect(share('grass')).toBeLessThan(0.6)
  expect(share('heather')).toBeGreaterThan(0.15)
  expect(share('heather')).toBeLessThan(0.4)
  expect(share('bracken')).toBeGreaterThan(0.08)
  expect(share('bracken')).toBeLessThan(0.28)
  expect(share('moss')).toBeGreaterThan(0.03)
  expect(share('moss')).toBeLessThan(0.16)
  expect(share('crag')).toBeGreaterThan(0.01)
  expect(share('crag')).toBeLessThan(0.1)
})

test('moss lies in hollows, rock breaks out on crests and bracken stays low', () => {
  const hollow = (kind: MoorKind) => mean(of(kind).map((sample) => sample.hollow))
  expect(hollow('moss')).toBeGreaterThan(mean(samples.map((sample) => sample.hollow)))
  expect(hollow('crag')).toBeLessThan(mean(samples.map((sample) => sample.hollow)))
  expect(Math.max(...of('bracken').map((sample) => sample.height))).toBeLessThan(150)
})

test('patches run between 5 and 60 m along a line over the hills', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const runs: number[] = []
  for (const offset of [-150, -90, 60, 130]) {
    let last = ''
    let run = 0
    for (let s = 300; s < 3300; s += 1) {
      const x = world.road(s).x + offset
      const surface = world.surface(x, s)
      const kind = moorKind(world, x, s, surface)
      if (kind === last) run++
      else {
        if (last) runs.push(run)
        last = kind
        run = 1
      }
    }
  }
  const covered = runs.reduce((sum, run) => sum + run, 0)
  const middling = runs.filter((run) => run >= 5 && run <= 60).reduce((sum, run) => sum + run, 0)
  expect(middling / covered).toBeGreaterThan(0.6)
})

test('patch weights change softly from one vertex to the next', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const field = MoorField.of(world)
  let steepest = 0
  for (let s = 400; s < 700; s += 0.5) {
    const x = world.road(s).x + 80
    const here = field.at(x, s, world.height(x, s), 1, 2).heather
    const next = field.at(x + 0.5, s, world.height(x + 0.5, s), 1, 2).heather
    steepest = Math.max(steepest, Math.abs(next - here))
  }
  expect(steepest).toBeLessThan(0.35)
})

test('the ground keeps its shape and only its colour channel carries the patches', () => {
  const summer = new World({ ...defaults, landscape: 'highlands' })
  const winter = new World({ ...defaults, landscape: 'highlands', season: 'winter' })
  const moor = groundGeometry(summer, 360, base, light)
  const plain = groundGeometry(winter, 360, base, light)
  for (const name of ['position', 'normal', 'uv', 'roadDistance', 'groveCover', 'bankHeight'])
    expect(Array.from(moor.getAttribute(name).array)).toEqual(
      Array.from(plain.getAttribute(name).array),
    )
  expect(Object.keys(moor.attributes)).toEqual(Object.keys(plain.attributes))
  const weights = Array.from(moor.getAttribute('color').array)
  expect(Math.min(...weights)).toBeGreaterThanOrEqual(-1)
  expect(Math.max(...weights)).toBeLessThanOrEqual(1)
})

test('plants stand where their own patch is', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const home: Record<string, MoorKind> = {
    heather: 'heather',
    bracken: 'bracken',
  }
  let checked = 0
  for (let tile = 3; tile < 23; tile++)
    for (const plant of planFlora(
      world,
      tile * groundLayout.tileLength,
      groundLayout.tileLength,
      tile,
    )) {
      const patch = home[plant.kind]
      if (!patch) continue
      checked++
      expect(moorKind(world, plant.x, plant.s, world.surface(plant.x, plant.s))).toBe(patch)
    }
  expect(checked).toBeGreaterThan(300)
})

test('the moor plants at most five percent more than the hills held before', () => {
  for (const [seed, before] of [
    [42, 13813],
    [7, 13753],
  ] as const) {
    const world = new World({ ...defaults, landscape: 'highlands', seed })
    let planted = 0
    for (let tile = 2; tile < 40; tile++)
      planted += planFlora(
        world,
        tile * groundLayout.tileLength,
        groundLayout.tileLength,
        tile,
      ).length
    expect(planted).toBeLessThanOrEqual(before * 1.05)
    expect(planted).toBeGreaterThan(before * 0.8)
  }
})

test('tufts take the tone of their patch and other landscapes keep theirs', () => {
  const highlands = new World({ ...defaults, landscape: 'highlands' })
  const alpine = new World({ ...defaults, landscape: 'alpine' })
  expect(tintTuft(base.clone(), alpine, 40, 500, 20, 1).equals(base)).toBe(true)
  expect(tintTuft(base.clone(), highlands, 40, 500, 20, 1).equals(base)).toBe(false)
})

function lie(world: World, x: number, s: number) {
  const reach = 0.4
  const height = world.height(x, s)
  const across = (world.height(x + reach, s) - world.height(x - reach, s)) / (2 * reach)
  const onward = (world.height(x, s + reach) - world.height(x, s - reach)) / (2 * reach)
  return { height, normal: new THREE.Vector3(-across, 1, onward).normalize() }
}

test('bracken on the banks beside the road stands in tongues, never in a long band', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  let longest = 0
  let covered = 0
  let banks = 0
  for (const side of [-1, 1])
    for (let away = 6; away <= 13; away += 1) {
      let run = 0
      for (let s = 200; s < 12000; s += 1) {
        const road = world.road(s)
        const x = road.x + side * away
        const { height, normal } = lie(world, x, s)
        if (height - road.y < 1) {
          run = 0
          continue
        }
        banks++
        const { bracken } = MoorField.of(world).at(x, s, height, normal.y, 0.5, road)
        run = bracken > 0.5 ? run + 1 : 0
        if (run) covered++
        longest = Math.max(longest, run)
      }
    }
  expect(banks).toBeGreaterThan(5000)
  expect(covered / banks).toBeGreaterThan(0.02)
  expect(covered / banks).toBeLessThan(0.3)
  expect(longest).toBeLessThan(28)
})

test('heather on a slope runs further down the hill than along it', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const field = MoorField.of(world)
  let down = 0
  let along = 0
  for (let s = 300; s < 12000; s += 23)
    for (const offset of [-160, -110, 110, 160]) {
      const x = world.road(s).x + offset
      const here = lie(world, x, s)
      const steep = Math.hypot(here.normal.x, here.normal.z)
      if (steep < 0.24 || here.height < 8) continue
      const [dx, ds] = [here.normal.x / steep, -here.normal.z / steep]
      const share = (px: number, ps: number) => {
        const there = lie(world, px, ps)
        return field.at(px, ps, there.height, there.normal.y, 1).heather
      }
      const own = share(x, s)
      down += Math.abs(share(x + dx * 5, s + ds * 5) - own)
      along += Math.abs(share(x - ds * 5, s + dx * 5) - own)
    }
  expect(along).toBeGreaterThan(20)
  expect(down).toBeLessThan(along * 0.85)
})

test('moss is dull and dark, not a bright yellow green', () => {
  for (const season of ['summer', 'autumn'] as const) {
    const tones = moorTones({ ...defaults, landscape: 'highlands', season })
    const { h, s, l } = new THREE.Color(tones?.moss).getHSL(
      { h: 0, s: 0, l: 0 },
      THREE.SRGBColorSpace,
    )
    expect(h * 360).toBeLessThan(95)
    expect(s).toBeLessThan(0.36)
    expect(l).toBeLessThan(0.3)
  }
})
