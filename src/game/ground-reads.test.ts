import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { fieldNoiseLayout, fieldNoisePixels, fieldVariation } from './field-noise'
import { cragDashes, cragStreaks, groundSettle, MeadowMaterial, nearGround } from './ground'
import { landscapeIds } from './landscapes'
import { nodeSize, openLayout } from './open-grid'
import { chunked, preprocessed, type Sampler, shaderProbe } from './shader-probe'
import { snowCover } from './snow'
import { defaults, random, type Settings } from './world'

const defines = { USE_MAP: '', USE_BUMPMAP: '', USE_NORMALMAP: '', USE_NORMALMAP_TANGENTSPACE: '' }
const outputs = ['diffuseColor', 'normal', 'rockBlend', 'fieldSwardFar']
const wideNames = [
  'fieldWideNear',
  'fieldWideRock',
  'fieldWideBroad',
  'fieldWideCover',
  'fieldWideFace',
  'fieldWideSheer',
]
const vertexInputs =
  'uniform mat4 modelMatrix; uniform vec3 cameraPosition; attribute vec3 position; attribute vec3 normal;\n'
const pixelInputs =
  'varying vec3 vViewPosition; varying vec3 vNormal; varying vec2 vMapUv; varying vec2 vBumpMapUv; varying vec2 vNormalMapUv; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec4 diffuseColor; uniform bool gl_FrontFacing; uniform vec4 terrainLightFrame;\n'
const kept = [
  'map_fragment',
  'normal_fragment_begin',
  'bumpmap_pars_fragment',
  'normalmap_pars_fragment',
]

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

function compiled(settings: Settings, software = false, corridor?: MeadowMaterial) {
  const material = new MeadowMaterial(new THREE.Texture(), settings, software, corridor)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return { material, shader }
}

function mapped(
  name: string,
  size: number,
  parts: number,
  first: ArrayLike<number>,
  sharpness: number,
): Sampler {
  const levels = [{ size, texels: Float32Array.from(first) }]
  for (let last = levels[0]; last && last.size > 1; last = levels[levels.length - 1]) {
    const { size: wide, texels } = last
    const half = wide / 2
    const next = new Float32Array(half * half * parts)
    for (let row = 0; row < half; row++)
      for (let column = 0; column < half; column++)
        for (let part = 0; part < parts; part++) {
          let sum = 0
          for (const [x, y] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ] as const)
            sum += texels[((row * 2 + y) * wide + column * 2 + x) * parts + part] ?? 0
          next[(row * half + column) * parts + part] = sum / 4
        }
    levels.push({ size: half, texels: next })
  }
  const flat = (at: number, u: number, v: number) => {
    const level = levels[Math.min(at, levels.length - 1)] ?? { size: 1, texels: [] }
    const x = u * level.size - 0.5
    const y = v * level.size - 0.5
    const column = Math.floor(x)
    const row = Math.floor(y)
    const texel = (right: number, below: number, part: number) =>
      level.texels[
        ((row + below) & (level.size - 1)) * level.size * parts +
          ((column + right) & (level.size - 1)) * parts +
          part
      ] ?? 0
    const across = x - column
    const along = y - row
    return Array.from(
      { length: parts },
      (_, part) =>
        (texel(0, 0, part) * (1 - across) + texel(1, 0, part) * across) * (1 - along) +
        (texel(0, 1, part) * (1 - across) + texel(1, 1, part) * across) * along,
    )
  }
  return {
    name,
    read(u, v, across = [0, 0], down = [0, 0]) {
      const spans = [across, down].map((way) => Math.hypot(...way) * size)
      const long = Math.max(...spans)
      const wide = Math.max(Math.min(...spans), long / sharpness, 1)
      const taps = sharpness > 1 ? 16 : 1
      const lod = Math.log2(wide)
      const [stepX = 0, stepY = 0] = spans[0] === long ? across : down
      const total = new Array<number>(parts).fill(0)
      for (let tap = 0; tap < taps; tap++) {
        const shift = (tap + 0.5) / taps - 0.5
        const place = [u + stepX * shift, v + stepY * shift] as const
        const level = Math.floor(lod)
        const near = flat(level, ...place)
        const far = lod > level ? flat(level + 1, ...place) : near
        for (let part = 0; part < parts; part++)
          total[part] =
            (total[part] ?? 0) +
            ((near[part] ?? 0) * (1 - lod + level) + (far[part] ?? 0) * (lod - level)) / taps
      }
      return parts === 1 ? [total[0] ?? 0, 0, 0, 1] : total
    },
  }
}

function grain(
  name: string,
  size: number,
  seed: number,
  ranges: readonly (readonly [number, number])[],
) {
  const rng = random(seed)
  const texels = Array.from({ length: size * size * 3 }, (_, index) => {
    const [low, high] = ranges[index % ranges.length] ?? [0, 1]
    return low + rng() * (high - low)
  })
  return mapped(name, size, 3, texels, 8)
}

function noise(seed: number) {
  const { size } = fieldNoiseLayout
  return mapped(
    'noise',
    size,
    1,
    Array.from(fieldNoisePixels(seed), (value) => value / 255),
    1,
  )
}

const around = (mean: number, spread: number) => [mean - spread, mean + spread] as const
const relief = [around(0.5, 0.25), around(0.5, 0.25), around(0.93, 0.05)]
const rockTones = groundSettle.rockMean.map((mean) => around(mean, mean * 0.75))

const surface = grain('ground', 256, 871, [[0.72, 1]])
const samplers = {
  map: surface,
  bumpMap: surface,
  fieldNoiseMap: noise(defaults.seed),
  fieldDetailMap: grain('detail', 128, 3, [around(groundSettle.detailMean, 0.3)]),
  fieldRockMap: grain('rock normal', 64, 5, relief),
  fieldRockColorMap: grain('rock colour', 64, 7, rockTones),
  fieldStoneMap: grain('stone', 64, 11, [[0.05, 0.45]]),
}

function programs() {
  const { shader } = compiled(defaults)
  const [head = '', rest = ''] = shader.fragmentShader.split('void main() {')
  const main = rest.slice(
    rest.indexOf('#include <map_fragment>'),
    rest.indexOf('#include <emissivemap_fragment>'),
  )
  const near = shaderProbe(
    pixelInputs + preprocessed(chunked(head, kept), defines),
    preprocessed(chunked(main, kept), defines),
    [...outputs, 'cutLayers'],
  )
  const vertex = shader.vertexShader
  const from = vertex.indexOf('fieldPosition = (modelMatrix')
  const wide = shaderProbe(
    vertexInputs +
      preprocessed(vertex.slice(0, vertex.indexOf('void main()')).replace(/#include.*/g, ''), {}),
    preprocessed(vertex.slice(from, vertex.indexOf('#include <', from)), {}),
    [
      'fieldPosition',
      'fieldNormal',
      'fieldHeight',
      'fieldBankHeight',
      'fieldRoadDistance',
      'fieldGroveCover',
      'fieldSlope',
      ...wideNames,
      'fieldWideChannel',
    ],
  )
  return { near, wide }
}

async function reference() {
  const source = await Bun.file(new URL('./ground-reference.glsl', import.meta.url)).text()
  const [head = '', rest = ''] = source.split('void main() {')
  return shaderProbe(
    pixelInputs + preprocessed(chunked(head, kept), defines),
    preprocessed(chunked(rest.slice(0, rest.lastIndexOf('}')), kept), defines),
    outputs,
  )
}

interface Surface {
  slope: number
  road: readonly [number, number]
  bank?: number
  height?: number
  grove?: number
}

const surfaces = {
  meadow: { slope: 4, road: [12, 24] },
  verge: { slope: 3, road: [0.2, 2.8] },
  cut: { slope: 52, road: [2, 5], bank: 2.5 },
  rock: { slope: 54, road: [30, 60] },
  cliff: { slope: 74, road: [30, 60] },
  shore: { slope: 3, road: [30, 60], height: 0.5 },
  grove: { slope: 4, road: [70, 90], grove: 1 },
} satisfies Record<string, Surface>

function cellAt(name: string, reach: number) {
  const roadside = name === 'verge' || name === 'cut'
  if (roadside && reach < 360) return [0.5, 1.25]
  if (roadside) return [0.5, 10]
  let level = 0
  while (level < openLayout.levels - 1 && reach >= nodeSize(level + 1) * openLayout.detail) level++
  const size = nodeSize(level) / openLayout.cells
  return [size, size]
}

type SurfaceName = keyof typeof surfaces
const surfaceNames = Object.keys(surfaces) as SurfaceName[]
const reaches = [10, 22, 45, 70] as const
const identity = {
  columns: [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
}

function display(value: number) {
  const light = Math.max(0, Math.min(1, value))
  return 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055)
}

interface Sample {
  before: number
  after: number
  colour: number
  turn: number
  sward: number
  layers: number
  shown: number[]
  shownBefore: number[]
}

type Programs = ReturnType<typeof programs> & { old: Awaited<ReturnType<typeof reference>> }
let ready: Promise<Programs> | null = null

function probes() {
  ready ??= reference().then((old) => ({ ...programs(), old }))
  return ready
}

async function sampled(
  settings: Settings,
  name: SurfaceName,
  count = 6,
  distances: readonly number[] = reaches,
) {
  const { near, wide, old } = await probes()
  const { material } = compiled(settings)
  const uniforms: Record<string, unknown> = {
    originSteps: 0,
    bumpScale: 0.02,
    terrainLightFrame: [0, 0, 0, 0],
  }
  for (const [key, uniform] of Object.entries(material.fieldUniforms)) {
    const value: unknown = uniform.value
    uniforms[key] = value instanceof THREE.Color ? value.toArray() : value
  }
  uniforms.fieldFrost = snowCover(settings)
  Object.assign(uniforms, samplers)
  const place: Surface = surfaces[name]
  const seed = [...`${settings.landscape}${settings.season}${name}`].reduce(
    (sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0),
    7,
  )
  const rng = random(seed)
  const samples: Sample[] = []
  for (const reach of distances)
    for (let index = 0; index < count; index++) {
      const facing = rng() * Math.PI * 2
      const tilt = (place.slope * Math.PI) / 180
      const normal = [
        Math.sin(tilt) * Math.cos(facing),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(facing),
      ]
      const [nx = 0, ny = 1, nz = 0] = normal
      const originX = (rng() - 0.5) * 900
      const originZ = -rng() * 9000
      const base = place.height ?? 40 + rng() * 30
      const road = place.road[0] + rng() * (place.road[1] - place.road[0])
      const cell = cellAt(name, reach)
      const [cellX = 2, cellZ = 2] = cell
      const lift = (x: number, z: number) => base - (nx * x + nz * z) / ny
      const eye = [0.35, 0.3, 0.89] as const
      const corner = (x: number, z: number) =>
        wide.run({
          ...uniforms,
          modelMatrix: identity,
          cameraPosition: [
            originX + eye[0] * reach,
            base + eye[1] * reach,
            originZ + eye[2] * reach,
          ],
          position: [originX + x, lift(x, z), originZ + z],
          normal,
          roadDistance: road + x,
          groveCover: place.grove ?? 0,
          bankHeight: place.bank ?? 0,
        }).values
      const corners = [corner(0, 0), corner(cellX, 0), corner(0, cellZ)]
      const [u, v] = [rng() * 0.5, rng() * 0.5]
      const pixel = reach / 1000
      const spot = (across: number, down: number) => {
        const x = u * cellX + across * pixel
        const z = v * cellZ + down * pixel * 3
        const shares = [1 - x / cellX - z / cellZ, x / cellX, z / cellZ]
        const inputs: Record<string, unknown> = { ...uniforms }
        for (const key of Object.keys(corners[0] ?? {})) {
          const parts = corners.map((held) => held[key]) as (number | number[])[]
          const blend = (pick: (part: number | number[]) => number) =>
            parts.reduce<number>((sum, part, at) => sum + pick(part) * (shares[at] ?? 0), 0)
          inputs[key] = Array.isArray(parts[0])
            ? parts[0].map((_, at) => blend((part) => (part as number[])[at] ?? 0))
            : blend(Number)
        }
        const y = lift(x, z)
        const away = [
          eye[0] * reach - (x - u * cellX),
          eye[1] * reach - (y - lift(u * cellX, v * cellZ)),
          eye[2] * reach - (z - v * cellZ),
        ]
        const uv = [(originX + x) / 7, -(originZ + z) / 7]
        return Object.assign(inputs, {
          cameraPosition: away.map((part, at) => part + ([originX + x, y, originZ + z][at] ?? 0)),
          vViewPosition: away,
          vNormal: normal,
          vMapUv: uv,
          vBumpMapUv: uv,
          vNormalMapUv: uv,
          gl_FrontFacing: true,
          diffuseColor: [0.2, 0.24, 0.09, 1],
        })
      }
      const previous = old.quad(spot)
      const current = near.quad(spot)
      const [was, now] = [previous, current].map(({ values }) => ({
        colour: values.diffuseColor as number[],
        normal: values.normal as number[],
        sward: values.fieldSwardFar as number,
      }))
      if (!was || !now) continue
      samples.push({
        before: previous.total,
        after: current.total,
        colour: Math.max(
          ...[0, 1, 2].map((part) =>
            Math.abs(display(was.colour[part] ?? 0) - display(now.colour[part] ?? 0)),
          ),
        ),
        turn: Math.hypot(...was.normal.map((part, at) => part - (now.normal[at] ?? 0))),
        sward: Math.abs(was.sward - now.sward),
        layers: Math.max(
          ...(current.values.cutLayers as number[]).map((part) => Math.abs(part - 1)),
        ),
        shown: now.colour.slice(0, 3).map(display),
        shownBefore: was.colour.slice(0, 3).map(display),
      })
    }
  return samples
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const most = (values: number[]) => Math.max(...values)

const ceilings: Record<SurfaceName, { before: number; after: number; worst: number }> = {
  meadow: { before: 38, after: 13, worst: 17 },
  verge: { before: 50, after: 20, worst: 28 },
  cut: { before: 85, after: 34, worst: 54 },
  rock: { before: 70, after: 23, worst: 50 },
  cliff: { before: 70, after: 20, worst: 42 },
  shore: { before: 40, after: 14, worst: 18 },
  grove: { before: 38, after: 14, worst: 18 },
}

const tolerances: Record<SurfaceName, { mean: number; worst: number; turn: number }> = {
  meadow: { mean: 0.1, worst: 1, turn: 0.001 },
  verge: { mean: 0.1, worst: 1, turn: 0.001 },
  cut: { mean: 1.2, worst: 12, turn: 0.03 },
  rock: { mean: 1.8, worst: 18, turn: 0.04 },
  cliff: { mean: 1.8, worst: 18, turn: 0.04 },
  shore: { mean: 0.1, worst: 1, turn: 0.001 },
  grove: { mean: 0.2, worst: 2, turn: 0.001 },
}

for (const name of surfaceNames)
  test(`near ${name} looks the same with far fewer texture reads in every landscape and season`, async () => {
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const all: Sample[] = []
      for (const landscape of landscapeIds)
        all.push(...(await sampled({ ...defaults, landscape, season }, name, 2)))
      const ceiling = ceilings[name]
      expect(mean(all.map((sample) => sample.before))).toBeGreaterThan(ceiling.before)
      expect(mean(all.map((sample) => sample.after))).toBeLessThan(ceiling.after)
      expect(most(all.map((sample) => sample.after))).toBeLessThanOrEqual(ceiling.worst)
      for (const sample of all) expect(sample.after).toBeLessThan(sample.before)
      const tolerance = tolerances[name]
      expect(mean(all.map((sample) => sample.colour))).toBeLessThan(tolerance.mean)
      expect(most(all.map((sample) => sample.colour))).toBeLessThan(tolerance.worst)
      expect(mean(all.map((sample) => sample.turn))).toBeLessThan(tolerance.turn)
      expect(most(all.map((sample) => sample.sward))).toBeLessThan(0.01)
    }
  })

const farReaches = [110, 180, 260, 400, 700, 1200, 2000] as const
const farCeilings: Record<SurfaceName, { before: number; after: number; worst: number }> = {
  meadow: { before: 37, after: 14, worst: 24 },
  verge: { before: 49, after: 18, worst: 28 },
  cut: { before: 78, after: 32, worst: 60 },
  rock: { before: 70, after: 26, worst: 54 },
  cliff: { before: 70, after: 23, worst: 52 },
  shore: { before: 40, after: 15, worst: 25 },
  grove: { before: 37, after: 15, worst: 24 },
}
const farTolerances: Record<SurfaceName, { mean: number; worst: number; turn: number }> = {
  meadow: { mean: 0.4, worst: 6, turn: 0.001 },
  verge: { mean: 0.7, worst: 10, turn: 0.001 },
  cut: { mean: 1.2, worst: 12, turn: 0.03 },
  rock: { mean: 1.2, worst: 12, turn: 0.03 },
  cliff: { mean: 1, worst: 12, turn: 0.02 },
  shore: { mean: 0.4, worst: 6, turn: 0.001 },
  grove: { mean: 0.4, worst: 10, turn: 0.001 },
}

for (const name of surfaceNames)
  test(`distant ${name} looks the same once detail smaller than a pixel is no longer read`, async () => {
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const all: Sample[] = []
      for (const landscape of landscapeIds)
        all.push(...(await sampled({ ...defaults, landscape, season }, name, 1, farReaches)))
      const ceiling = farCeilings[name]
      expect(mean(all.map((sample) => sample.before))).toBeGreaterThan(ceiling.before)
      expect(mean(all.map((sample) => sample.after))).toBeLessThan(ceiling.after)
      expect(most(all.map((sample) => sample.after))).toBeLessThanOrEqual(ceiling.worst)
      const tolerance = farTolerances[name]
      expect(mean(all.map((sample) => sample.colour))).toBeLessThan(tolerance.mean)
      expect(most(all.map((sample) => sample.colour))).toBeLessThan(tolerance.worst)
      expect(mean(all.map((sample) => sample.turn))).toBeLessThan(tolerance.turn)
      expect(most(all.map((sample) => sample.sward))).toBeLessThan(0.1)
    }
  })

test('no detail pops as the camera pulls away from one spot', async () => {
  for (const [landscape, name] of [
    ['highlands', 'meadow'],
    ['highlands', 'cliff'],
    ['fjord', 'cliff'],
    ['alpine', 'rock'],
    ['canyon', 'cut'],
  ] as const) {
    let last: Sample | undefined
    let mesh = ''
    for (let reach = 12; reach < 640; reach *= 1.012) {
      const [sample] = await sampled({ ...defaults, landscape }, name, 1, [reach])
      if (!sample) continue
      const same = mesh === cellAt(name, reach).join()
      mesh = cellAt(name, reach).join()
      if (last && same) {
        const step = (from: number[], to: number[]) =>
          Math.max(...from.map((part, at) => Math.abs(part - (to[at] ?? 0))))
        expect(step(last.shown, sample.shown)).toBeLessThan(
          step(last.shownBefore, sample.shownBefore) + 1.5,
        )
      }
      last = sample
    }
  }
})

test('a settled lookup returns the lookup up close and its own average far away', async () => {
  const { shader } = compiled(defaults)
  const [head = ''] = shader.fragmentShader.split('void main() {')
  const parts = ['Grain', 'Coarse', 'Middle', 'Fine']
  const probe = shaderProbe(
    `${pixelInputs}uniform float foot;\n${preprocessed(chunked(head, kept), defines)}`,
    `fieldFoot = foot;\nfieldSharp = foot;\n${parts
      .map((part) => `float settled${part} = field${part}Kept(fieldPosition, vec2(0.0), 1.0);`)
      .join('\n')}
float settledDetail = fieldDetailKept(fieldDetailMap, fieldPosition, 1.0, 0.6);
float readGrain = fieldGrainAt(fieldPosition, vec2(0.0));
float readFine = fieldFineAt(fieldPosition, vec2(0.0));`,
    [...parts.map((part) => `settled${part}`), 'settledDetail', 'readGrain', 'readFine'],
  )
  const at = (foot: number) =>
    probe.run({ ...samplers, originSteps: 0, fieldPosition: [12.3, 45.6], foot })
  const close = at(1).values
  expect(close.settledGrain).toBe(close.readGrain)
  expect(close.settledFine).toBe(close.readFine)
  const averages = [0.5, ...fieldNoiseLayout.octaves.map(([, weight]) => weight / 2), 0.6]
  for (const foot of [1.98, 2, 50]) {
    const { values } = at(foot)
    for (const [index, name] of [...parts, 'Detail'].entries())
      expect(values[`settled${name}`]).toBeCloseTo(averages[index] ?? 0, 3)
  }
  const reads = (foot: number) =>
    Object.values(at(foot).machine.reads).reduce((sum, count) => sum + count, 0)
  expect(reads(1) - reads(2)).toBe(parts.length + 1)
})

test('the averages match the textures they stand in for', async () => {
  const pixels = fieldNoisePixels(defaults.seed)
  expect(pixels.reduce((sum, value) => sum + value, 0) / pixels.length / 255).toBeCloseTo(0.5, 1)
  expect(groundSettle.rockMean).toEqual([0.2311, 0.147, 0.0838])
  for (const [index, mean] of [0.2314, 0.1465, 0.0838].entries())
    expect(groundSettle.rockMean[index]).toBeCloseTo(mean, 2)
})

test('snow that hides the grass also skips its close detail, speckle and gravel', async () => {
  for (const name of ['meadow', 'verge'] as const) {
    const summer = await sampled({ ...defaults, landscape: 'alpine' }, name, 4, [12])
    const winter = await sampled(
      { ...defaults, landscape: 'alpine', season: 'winter' },
      name,
      4,
      [12],
    )
    expect(mean(winter.map((sample) => sample.after))).toBeLessThan(
      mean(summer.map((sample) => sample.after)),
    )
    expect(most(winter.map((sample) => sample.colour))).toBeLessThan(1)
  }
})

test('past the handover the wide noise is read per pixel again, as before', async () => {
  const [from, to] = nearGround.handover
  expect(from).toBeGreaterThan(80)
  expect(to).toBeLessThanOrEqual(nodeSize(2) * openLayout.detail)
  for (const landscape of landscapeIds)
    for (const name of ['meadow', 'shore'] as const) {
      const all = await sampled({ ...defaults, landscape }, name, 3, [(from + to) / 2, to + 5])
      expect(most(all.map((sample) => sample.colour))).toBeLessThan(1)
      expect(most(all.map((sample) => sample.after))).toBeLessThan(
        most(all.map((sample) => sample.before)),
      )
    }
})

test('the ground stays within the fifteen interpolated rows every WebGL 2 device has', () => {
  const { shader } = compiled(defaults, false, compiled(defaults).material)
  const own = [...shader.fragmentShader.matchAll(/varying (vec[234]|float) (\w+);/g)].map(
    ([, type, name]) => ({ type, name }),
  )
  expect(own.filter(({ type }) => type === 'vec4').map(({ name }) => name)).toEqual(wideNames)
  const count = (kind: string) => own.filter(({ type }) => type === kind).length
  const colour = 1
  const shadow = 1
  const shelterPlace = 1
  const normal = 1
  const uvs = 3
  const fog = 1
  const full = count('vec4') + colour + shadow
  const triples = count('vec3') + normal + shelterPlace
  const pairs = Math.ceil((count('vec2') + uvs) / 2)
  const singles = Math.ceil(Math.max(0, count('float') + fog - triples) / 4)
  expect(full + triples + pairs + singles).toBeLessThanOrEqual(15)
})

test('moss and earth banks carry no rock layers at all while bare rock cuttings keep theirs', async () => {
  const layers = async (landscape: Settings['landscape'], name: SurfaceName) =>
    (await sampled({ ...defaults, landscape }, name, 6, [10, 22])).map((sample) => sample.layers)
  for (const landscape of ['forest', 'jungle'] as const)
    expect(await layers(landscape, 'cut')).toEqual(new Array(12).fill(0))
  for (const landscape of ['alpine', 'canyon', 'desert'] as const)
    expect(mean(await layers(landscape, 'cut'))).toBeGreaterThan(0.1)
})

test('the cheaper near ground adds no uniform, define or program', () => {
  const summer = compiled(defaults)
  const open = compiled(defaults, false, summer.material)
  const software = compiled(defaults, true)
  expect(open.shader.fragmentShader).toBe(summer.shader.fragmentShader)
  expect(software.shader.fragmentShader).toBe(summer.shader.fragmentShader)
  expect(Object.keys(summer.material.defines ?? {})).toEqual(['STANDARD'])
  expect(Object.keys(open.material.defines ?? {}).sort()).toEqual(['FIELD_OPEN', 'STANDARD'])
  expect(Object.keys(summer.shader.uniforms).some((name) => /wide|away|covered/i.test(name))).toBe(
    false,
  )
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'winter'] as const)
      expect(
        compiled({ ...defaults, landscape, season })
          .shader.fragmentShader.replace(cragStreaks.start, '')
          .replace(cragStreaks.line, cragDashes.line)
          .replace(cragStreaks.snow, cragDashes.snow),
      ).toBe(summer.shader.fragmentShader)
})

test('vertices close to the camera carry the same noise the reference reads', async () => {
  const { wide } = await probes()
  const { material } = compiled(defaults)
  const pixels = fieldNoisePixels(defaults.seed)
  const uniforms = Object.fromEntries(
    Object.entries(material.fieldUniforms).map(([key, uniform]) => [key, uniform.value]),
  )
  for (const [x, z] of [
    [12.5, -340],
    [-410, -8123.25],
  ] as const) {
    const { values } = wide.run({
      ...uniforms,
      ...samplers,
      originSteps: 0,
      modelMatrix: identity,
      cameraPosition: [x, 7, z + 10],
      position: [x, 5, z],
      normal: [0, 1, 0],
      roadDistance: 12,
      groveCover: 0,
      bankHeight: 0,
    })
    const near = values.fieldWideNear as number[]
    const broad = values.fieldWideBroad as number[]
    expect(near[1]).toBeCloseTo(fieldVariation(pixels, x * 0.35 + 41.7, z * 0.35 + 93.2), 4)
    expect(broad[0]).toBeCloseTo(fieldVariation(pixels, x * 0.13 + 17.3, z * 0.13 + 61.9), 4)
    expect(broad[2]).toBeCloseTo(fieldVariation(pixels, x * 0.046 + 71.3, z * 0.046 + 12.9), 4)
  }
})
