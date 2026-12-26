import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { planFlora } from './boulders'
import { groundGeometry, MeadowMaterial } from './ground'
import { groundLayout } from './ground-grid'
import { landscapeIds, landscapeProfiles } from './landscapes'
import {
  dressMoor,
  MoorField,
  moorKind,
  moorShader,
  moorTones,
  moorUniforms,
  tintTuft,
} from './moor'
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
      expect(uniforms.fieldMoor.value).toBe(moor ? 1 : 0)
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

function sums(source: string) {
  const operators = source.match(/ [-+*/] | [-+*/]= |, -v|\?/g)?.length ?? 0
  const calls =
    source.match(/\b(mix|smoothstep|fract|abs|sin|clamp|fwidth|min|max)\(/g)?.length ?? 0
  return operators + calls
}

test('the moor asks each pixel for one read and at most twenty more sums', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  Reflect.deleteProperty(globalThis, 'document')
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const { fragmentShader } = shader
  const replaced = [moorShader.patches, moorShader.paths].map((part) => {
    const from = fragmentShader.indexOf(part)
    expect(from).toBeGreaterThan(-1)
    const rest = fragmentShader.slice(from + part.length)
    expect(rest.startsWith(' else ')).toBe(true)
    return rest.startsWith(' else {') ? rest.slice(0, rest.indexOf('\n}')) : rest.split('\n')[0]
  })
  const added = [moorShader.patches, moorShader.paths, moorShader.gloss].join('\n')
  expect(added.match(/texture2D|At\(/g)?.length).toBe(1)
  expect(replaced.join('\n')).not.toMatch(/texture2D|At\(/)
  const more = sums(added) - sums(replaced.join('\n'))
  expect(sums(added)).toBeGreaterThan(20)
  expect(more).toBeGreaterThan(0)
  expect(more).toBeLessThanOrEqual(20)
})

test('sunset over the highlands is warm at the horizon and lit by a low strong sun', () => {
  const profile = atmosphereProfile({ ...defaults, landscape: 'highlands', daylight: 'sunset' })
  const horizon = new THREE.Color(profile.horizon)
  const sky = new THREE.Color(profile.sky)
  expect(horizon.r).toBeGreaterThan(horizon.b * 1.4)
  expect(sky.b).toBeGreaterThan(sky.r * 1.8)
  expect(landscapeProfiles.highlands.air?.low?.sunlight).toBeGreaterThanOrEqual(1)
})
