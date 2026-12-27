import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { farPeaks, peakLook, peakLooks, peakSpanStep } from './far-peaks'
import { fieldNoiseLayout, fieldNoisePixels } from './field-noise'
import { MeadowMaterial } from './ground'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { openLayout } from './open-grid'
import { openGeometry } from './open-ground'
import { originLayout } from './origin'
import { chunked, preprocessed, type Sampler, shaderProbe } from './shader-probe'
import { snowCover } from './snow'
import { finished } from './steps'
import { defaults, random, type Settings, World } from './world'

const peaked: Landscape[] = ['alpine', 'fjord', 'highlands', 'canyon', 'desert']
const defines = { USE_MAP: '', USE_BUMPMAP: '', USE_NORMALMAP: '', USE_NORMALMAP_TANGENTSPACE: '' }
const inputs =
  'varying vec3 vViewPosition; varying vec3 vNormal; varying vec2 vMapUv; varying vec2 vBumpMapUv; varying vec2 vNormalMapUv; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec4 diffuseColor; uniform bool gl_FrontFacing; uniform vec4 terrainLightFrame; uniform mat4 viewMatrix;\n'
const kept = [
  'map_fragment',
  'normal_fragment_begin',
  'bumpmap_pars_fragment',
  'normalmap_pars_fragment',
]
const upright = {
  columns: [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
}

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

function compiled(settings: Settings) {
  const material = new MeadowMaterial(new THREE.Texture(), settings, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return { material, source: shader.fragmentShader }
}

function flat(value: number): Sampler {
  return { name: `flat ${value}`, read: () => [value, value, value, 1] }
}

function noise(seed: number): Sampler {
  const { size } = fieldNoiseLayout
  const pixels = fieldNoisePixels(seed)
  const texel = (column: number, row: number) =>
    (pixels[(row & (size - 1)) * size + (column & (size - 1))] ?? 0) / 255
  return {
    name: 'noise',
    read(u, v) {
      const x = u * size - 0.5
      const y = v * size - 0.5
      const column = Math.floor(x)
      const row = Math.floor(y)
      const across = x - column
      const along = y - row
      const value =
        (texel(column, row) * (1 - across) + texel(column + 1, row) * across) * (1 - along) +
        (texel(column, row + 1) * (1 - across) + texel(column + 1, row + 1) * across) * along
      return [value, 0, 0, 1]
    },
  }
}

function program() {
  const { source } = compiled(defaults)
  const [head = '', rest = ''] = source.split('void main() {')
  const main = rest.slice(
    rest.indexOf('#include <map_fragment>'),
    rest.indexOf('#include <emissivemap_fragment>'),
  )
  return shaderProbe(
    inputs + preprocessed(chunked(head, kept), defines),
    preprocessed(chunked(main, kept), defines),
    ['diffuseColor', 'normal', 'peakShare', 'peakSnow', 'peakNormal'],
  )
}

let held: ReturnType<typeof program> | null = null

interface Spot {
  landscape?: Landscape
  season?: Settings['season']
  reach?: number
  angle?: number
  facing?: number
  x?: number
  z?: number
  height?: number
  steps?: number
  peaks?: boolean
  plane?: number
}

const samplers = {
  map: flat(0.86),
  bumpMap: flat(0.86),
  fieldNoiseMap: noise(defaults.seed),
  fieldDetailMap: flat(0.61),
  fieldRockMap: flat(0.5),
  fieldRockColorMap: flat(0.2),
  fieldStoneMap: flat(0.25),
}
const uniformSets = new Map<string, Record<string, unknown>>()

function uniformsFor(landscape: Landscape, season: Settings['season']) {
  const key = `${landscape}/${season}`
  const known = uniformSets.get(key)
  if (known) return known
  const settings = { ...defaults, landscape, season }
  const { material } = compiled(settings)
  const values: Record<string, unknown> = {}
  for (const [name, uniform] of Object.entries(material.fieldUniforms)) {
    const value: unknown = uniform.value
    values[name] =
      value instanceof THREE.Color || value instanceof THREE.Vector4 ? value.toArray() : value
  }
  values.fieldFrost = snowCover(settings)
  uniformSets.set(key, values)
  return values
}

function shaded(spot: Spot) {
  held ??= program()
  const {
    landscape = 'alpine',
    season = 'summer',
    reach = 1000,
    angle = 40,
    facing = 0.7,
    x = 640,
    z = -2100,
    height = 300,
    steps = 0,
    peaks = true,
    plane = angle,
  } = spot
  const tilt = (angle * Math.PI) / 180
  const normal = [
    Math.sin(tilt) * Math.cos(facing),
    Math.cos(tilt),
    Math.sin(tilt) * Math.sin(facing),
  ]
  const pixel = reach / 1000
  const fall = Math.tan((plane * Math.PI) / 180)
  const uniforms = uniformsFor(landscape, season)
  const { values, total } = held.quad((across: number, down: number) => {
    const px = x + across * pixel
    const pz = z + down * pixel
    const py = height - (Math.cos(facing) * across + Math.sin(facing) * down) * pixel * fall
    return {
      ...uniforms,
      ...samplers,
      ...(peaks ? {} : { fieldPeaks: [0, 0, 0, 0] }),
      viewMatrix: upright,
      originSteps: steps,
      bumpScale: 0.02,
      terrainLightFrame: [0, 0, 0, 0],
      fieldPosition: [px, pz],
      fieldNormal: normal,
      fieldHeight: py,
      fieldBankHeight: 0,
      fieldRoadDistance: 400,
      fieldGroveCover: 0,
      fieldSlope: Math.min(1, (1 - Math.cos(tilt)) * 2),
      fieldWideNear: [0.5, 0.44, 0.44, 0.44],
      fieldWideRock: [0.5, 0.5, 0.3, 0.44],
      fieldWideBroad: [0.5, 0.5, 0.5, 0.5],
      fieldWideCover: [0.5, 0.5, 0.5, 0.5],
      fieldWideFace: [0.5, 0.5, 0.5, 0.5],
      fieldWideSheer: [0.5, 0.5, 0.5, 0.5],
      fieldWideChannel: 0.5,
      cameraPosition: [px, py + reach * 0.2, pz + reach],
      vViewPosition: [across * pixel, reach * 0.2, reach * 0.98 + down * pixel],
      vNormal: normal,
      vMapUv: [px / 7, pz / 7],
      vBumpMapUv: [px / 7, pz / 7],
      vNormalMapUv: [px / 7, pz / 7],
      gl_FrontFacing: true,
      diffuseColor: [0.2, 0.24, 0.09, 1],
    }
  })
  return {
    colour: (values.diffuseColor as number[]).slice(0, 3),
    normal: values.normal as number[],
    share: values.peakShare as number,
    snow: values.peakSnow as number,
    turned: values.peakNormal as number[],
    reads: total,
  }
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const furthest = (from: number[], to: number[]) =>
  Math.max(...from.map((part, at) => Math.abs(part - (to[at] ?? 0))))

function scattered(count: number, spot: Spot) {
  const rng = random(77)
  return Array.from({ length: count }, () =>
    shaded({
      ...spot,
      x: (rng() - 0.5) * 3000,
      z: -rng() * 6000,
      facing: rng() * Math.PI * 2,
      height: spot.height ?? 200 + rng() * 300,
    }),
  )
}

test('the five mountain landscapes shape their far peaks and the forest and jungle keep theirs', () => {
  expect(Object.keys(peakLooks).sort()).toEqual([...peaked].sort())
  const { material } = compiled(defaults)
  for (const landscape of landscapeIds) {
    material.setAppearance({ ...defaults, landscape })
    const values = material.fieldUniforms.fieldPeaks.value.toArray()
    expect(values).toEqual(peakLook(landscape))
    expect(values[0] > 0).toBe(peaked.includes(landscape))
  }
  for (const landscape of ['forest', 'jungle'] as const)
    for (const reach of [100, 400, 900, 2000])
      for (const angle of [5, 35, 60]) {
        const spot = { landscape, reach, angle }
        const plain = shaded({ ...spot, peaks: false })
        const drawn = shaded(spot)
        expect(drawn.share).toBe(0)
        expect(drawn).toEqual(plain)
      }
})

test('ground near the car reads and shades exactly as before', () => {
  for (const landscape of peaked)
    for (const reach of [10, 80, 200, farPeaks.from - 10])
      for (const angle of [5, 35, 60]) {
        const drawn = shaded({ landscape, reach, angle })
        expect(drawn.share).toBe(0)
        expect(drawn.reads).toBe(shaded({ landscape, reach, angle, peaks: false }).reads)
      }
})

test('a far pixel never costs more than two extra texture reads', () => {
  for (const landscape of peaked)
    for (const reach of [320, 460, 640, 900, 1500, 2400]) {
      const before: number[] = []
      const after: number[] = []
      for (const angle of [8, 20, 32, 44, 56, 70])
        for (const facing of [0.1, 0.785, 1.4]) {
          const old = shaded({ landscape, reach, angle, facing, peaks: false }).reads
          const now = shaded({ landscape, reach, angle, facing }).reads
          before.push(old)
          after.push(now)
        }
      expect(mean(after)).toBeLessThanOrEqual(mean(before) + 2)
      expect(Math.max(...after)).toBeLessThanOrEqual(Math.max(...before) + 2)
      if (reach >= farPeaks.to) expect(mean(after)).toBeLessThan(mean(before) * 0.8)
    }
})

test('snow lies on gentle high ground, leaves steep faces and stays off the valley', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const lying = (angle: number, height: number) =>
    mean(scattered(60, { angle, height }).map((spot) => spot.snow))
  expect(lying(22, line + 220)).toBeGreaterThan(0.8)
  expect(lying(62, line + 220)).toBeLessThan(0.3)
  expect(lying(22, line - 100)).toBeLessThan(0.02)
  const mixed = scattered(120, { angle: 47, height: line + 220 }).map((spot) => spot.snow)
  expect(mixed.filter((snow) => snow > 0.7).length).toBeGreaterThan(10)
  expect(mixed.filter((snow) => snow < 0.3).length).toBeGreaterThan(10)
  for (const spot of scattered(20, { landscape: 'canyon', angle: 20, height: 400 }))
    expect(spot.snow).toBe(0)
})

test('gullies run down the slope: the light turns across the face far more than along it', () => {
  const spacing = originLayout.step / farPeaks.cells[1]
  const facing = 0.9
  const down = [Math.cos(facing), Math.sin(facing)] as const
  const side = [-down[1], down[0]] as const
  const across: number[] = []
  const along: number[] = []
  const rng = random(5)
  for (let index = 0; index < 60; index++) {
    const x = (rng() - 0.5) * 2000
    const z = -rng() * 4000
    const at = (way: readonly [number, number]) => {
      const { turned } = shaded({
        landscape: 'highlands',
        angle: 40,
        facing,
        x: x + (way[0] * spacing) / 3,
        z: z + (way[1] * spacing) / 3,
      })
      return (turned[0] ?? 0) * side[0] + (turned[2] ?? 0) * side[1]
    }
    const here = at([0, 0])
    across.push(Math.abs(at(side) - here))
    along.push(Math.abs(at(down) - here))
  }
  expect(mean(across)).toBeGreaterThan(mean(along) * 1.25)
})

test('the same rock keeps its look when the world origin moves with the car', () => {
  const rng = random(9)
  for (let index = 0; index < 40; index++) {
    const spot = {
      x: (rng() - 0.5) * 2000,
      z: -rng() * 900,
      angle: 25 + rng() * 45,
      facing: rng() * 6,
    }
    const here = shaded(spot)
    const moved = shaded({ ...spot, z: spot.z + originLayout.step * 3, steps: 3 })
    expect(furthest(here.turned, moved.turned)).toBeLessThan(0.01)
    expect(furthest(here.colour, moved.colour)).toBeLessThan(0.01)
  }
})

test('nothing pops as the car closes in five metres at a time', () => {
  for (const landscape of peaked)
    for (const angle of [25, 45, 65]) {
      let last = shaded({ landscape, angle, reach: 1400 })
      let lastPlain = shaded({ landscape, angle, reach: 1400, peaks: false })
      for (let reach = 1395; reach > 260; reach -= 5) {
        const next = shaded({ landscape, angle, reach })
        const plain = shaded({ landscape, angle, reach, peaks: false })
        const before = furthest(lastPlain.colour, plain.colour)
        expect(furthest(last.colour, next.colour)).toBeLessThan(before + 0.018)
        last = next
        lastPlain = plain
      }
    }
})

test('the two outermost ground levels agree on every normal they share, so no dark seam shows in the snow', () => {
  const tone = new THREE.Color()
  const top = openLayout.levels - 1
  const world = new World({ ...defaults, landscape: 'alpine' })
  const build = (level: number, column: number, row: number) =>
    finished(openGeometry(world, { level, column, row }, tone, tone, Number.POSITIVE_INFINITY))
  const coarse = build(top, 1, 1).getAttribute('normal')
  const fine = build(top - 1, 2, 2).getAttribute('normal')
  const line = openLayout.cells + 1
  let compared = 0
  for (let row = 0; row <= openLayout.cells / 2; row++)
    for (let column = 0; column <= openLayout.cells / 2; column++) {
      const far = row * line + column
      const near = row * 2 * line + column * 2
      for (let part = 0; part < 3; part++)
        expect(fine.array[near * 3 + part]).toBeCloseTo(coarse.array[far * 3 + part] ?? 0, 5)
      compared++
    }
  expect(compared).toBe(289)
  for (const landscape of ['forest', 'jungle'] as const)
    expect(peakSpanStep(landscape, top, openLayout.levels, 32)).toBe(32)
  for (let level = 0; level < top; level++)
    expect(peakSpanStep('alpine', level, openLayout.levels, 8)).toBe(8)
})

test('canyon walls show beds: tone changes with height more than along a bed', () => {
  const up: number[] = []
  const level: number[] = []
  const rng = random(12)
  for (let index = 0; index < 80; index++) {
    const spot = {
      landscape: 'canyon' as const,
      angle: 68,
      facing: 0,
      x: (rng() - 0.5) * 2000,
      z: -rng() * 4000,
      height: 120 + rng() * 120,
    }
    const here = shaded(spot).colour
    up.push(furthest(here, shaded({ ...spot, height: spot.height + 9 }).colour))
    level.push(furthest(here, shaded({ ...spot, z: spot.z + 9 }).colour))
  }
  expect(mean(up)).toBeGreaterThan(mean(level) * 1.2)
})

test('a finished far pixel stays inside its texture budget', () => {
  for (const landscape of peaked)
    for (const reach of [farPeaks.to, 900, 1500, 2400]) {
      const reads: number[] = []
      for (const angle of [8, 20, 32, 44, 56, 70])
        for (const facing of [0.1, 0.785, 1.4])
          reads.push(shaded({ landscape, reach, angle, facing }).reads)
      expect(mean(reads)).toBeLessThanOrEqual(17.5)
      expect(Math.max(...reads)).toBeLessThanOrEqual(22)
    }
})

test('snow on steep faces lies in lines along the beds, not in round patches', () => {
  const line = landscapeProfiles.fjord.snowLine ?? 0
  const up: number[] = []
  const level: number[] = []
  const rng = random(31)
  for (let index = 0; index < 220; index++) {
    const spot = {
      landscape: 'fjord' as const,
      angle: 60,
      facing: 0,
      x: (rng() - 0.5) * 2000,
      z: -rng() * 4000,
      height: line + 180 + rng() * 120,
    }
    const here = shaded(spot).snow
    const rise = 4
    const run = rise / Math.tan(Math.PI / 3)
    up.push(Math.abs(here - shaded({ ...spot, height: spot.height + rise, x: spot.x - run }).snow))
    level.push(Math.abs(here - shaded({ ...spot, z: spot.z + rise }).snow))
  }
  expect(mean(up)).toBeGreaterThan(mean(level) * 1.1)
})

test('steep snow has hard and soft edges and fine dust as well as full cover', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const snow = scattered(500, { angle: 52, height: line + 260 }).map((spot) => spot.snow)
  const share = (from: number, to: number) =>
    snow.filter((value) => value > from && value <= to).length / snow.length
  expect(share(0.95, 1)).toBeGreaterThan(0.05)
  expect(share(-1, 0.02)).toBeGreaterThan(0.1)
  expect(share(0.02, 0.35)).toBeGreaterThan(0.1)
  expect(share(0.35, 0.95)).toBeGreaterThan(0.03)
})

test('fine snow calms down with distance', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const flicker = (reach: number) => {
    const rng = random(8)
    return mean(
      Array.from({ length: 240 }, () => {
        const spot = {
          angle: 55,
          reach,
          facing: rng() * 6,
          x: (rng() - 0.5) * 2000,
          z: -rng() * 4000,
          height: line + 240,
        }
        return Math.abs(shaded(spot).snow - shaded({ ...spot, x: spot.x + 1.5 }).snow)
      }),
    )
  }
  expect(flicker(4000)).toBeLessThan(flicker(700) * 0.7)
})

test('a canyon wall stays rock up to its corner, so no pale teeth stand along the terrace', () => {
  const tone = (spot: Spot) => mean(shaded({ landscape: 'canyon', facing: 0.3, ...spot }).colour)
  const gaps = { corner: [] as number[], open: [] as number[] }
  const rng = random(3)
  for (let index = 0; index < 60; index++) {
    const place = { x: (rng() - 0.5) * 2000, z: -rng() * 4000, height: 120 + rng() * 120 }
    const wall = tone({ ...place, angle: 70 })
    gaps.corner.push(Math.abs(tone({ ...place, angle: 20, plane: 70 }) - wall))
    gaps.open.push(Math.abs(tone({ ...place, angle: 20 }) - wall))
  }
  expect(mean(gaps.corner)).toBeLessThan(mean(gaps.open) * 0.6)
  for (const reach of [60, 200, farPeaks.from - 10]) {
    const near = { landscape: 'canyon' as const, reach, angle: 20, plane: 70 }
    expect(shaded(near)).toEqual(shaded({ ...near, peaks: false }))
  }
})

const desertBeds = (facing: number) => {
  const tones: number[] = []
  for (let height = 120; height < 260; height += 5)
    tones.push(mean(shaded({ landscape: 'desert', angle: 55, facing, height }).colour))
  tones.sort((left, right) => left - right)
  return mean(tones.slice(-7)) / mean(tones.slice(0, 7))
}

test('desert beds stay readable on the side turned away from the sky light', () => {
  const [east, , south] = farPeaks.sky.toward
  expect(desertBeds(Math.atan2(-south, -east))).toBeGreaterThan(6)
})

test('desert beds stay readable on the side that faces the sky light', () => {
  const [east, , south] = farPeaks.sky.toward
  expect(desertBeds(Math.atan2(south, east))).toBeGreaterThan(9)
})
