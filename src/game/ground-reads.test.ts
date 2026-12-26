import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { fieldNoiseLayout, fieldNoisePixels, fieldVariation } from './field-noise'
import { MeadowMaterial, nearGround } from './ground'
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
]
const vertexInputs = 'uniform mat4 modelMatrix; attribute vec3 position; attribute vec3 normal;\n'
const pixelInputs =
  'varying vec3 vViewPosition; varying vec3 vNormal; varying vec3 vColor; varying vec2 vMapUv; varying vec2 vBumpMapUv; varying vec2 vNormalMapUv; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec4 diffuseColor; uniform bool gl_FrontFacing; uniform vec4 terrainLightFrame;\n'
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

function grain(name: string, size: number, seed: number, low: number, high: number): Sampler {
  const rng = random(seed)
  const texels = Array.from({ length: size * size * 3 }, () => low + rng() * (high - low))
  const texel = (column: number, row: number, part: number) =>
    texels[
      ((((row % size) + size) % size) * size + (((column % size) + size) % size)) * 3 + part
    ] ?? 0
  return {
    name,
    read(u, v) {
      const x = u * size - 0.5
      const y = v * size - 0.5
      const column = Math.floor(x)
      const row = Math.floor(y)
      const across = x - column
      const along = y - row
      return [0, 1, 2].map(
        (part) =>
          (texel(column, row, part) * (1 - across) + texel(column + 1, row, part) * across) *
            (1 - along) +
          (texel(column, row + 1, part) * (1 - across) +
            texel(column + 1, row + 1, part) * across) *
            along,
      )
    },
  }
}

function upright(flat: Sampler): Sampler {
  return {
    name: flat.name,
    read(u, v) {
      const [x = 0, y = 0] = flat.read(u, v)
      return [x, y, 0.5 + 0.5 * Math.sqrt(1 - (x * 2 - 1) ** 2 - (y * 2 - 1) ** 2)]
    },
  }
}

function noise(seed: number): Sampler {
  const pixels = fieldNoisePixels(seed)
  const { size } = fieldNoiseLayout
  const texel = (column: number, row: number) =>
    (pixels[(((row % size) + size) % size) * size + (((column % size) + size) % size)] ?? 0) / 255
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

const surface = grain('ground', 256, 871, 0.72, 1)
const samplers = {
  map: surface,
  bumpMap: surface,
  fieldNoiseMap: noise(defaults.seed),
  fieldDetailMap: grain('detail', 128, 3, 0.3, 0.9),
  fieldRockMap: upright(grain('rock normal', 64, 5, 0.25, 0.75)),
  fieldRockColorMap: grain('rock colour', 64, 7, 0.05, 0.35),
  fieldStoneMap: grain('stone', 64, 11, 0.05, 0.45),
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
    outputs,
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
  uniforms.fieldMoor = 0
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
      const cell = name === 'verge' || name === 'cut' ? [0.5, 1.25] : [2, 2]
      const [cellX = 2, cellZ = 2] = cell
      const lift = (x: number, z: number) => base - (nx * x + nz * z) / ny
      const corner = (x: number, z: number) =>
        wide.run({
          ...uniforms,
          modelMatrix: identity,
          position: [originX + x, lift(x, z), originZ + z],
          normal,
          roadDistance: road + x,
          groveCover: place.grove ?? 0,
          bankHeight: place.bank ?? 0,
        }).values
      const corners = [corner(0, 0), corner(cellX, 0), corner(0, cellZ)]
      const [u, v] = [rng() * 0.5, rng() * 0.5]
      const eye = [0.35, 0.3, 0.89] as const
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
      })
    }
  return samples
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const most = (values: number[]) => Math.max(...values)

const ceilings: Record<SurfaceName, { before: number; after: number; worst: number }> = {
  meadow: { before: 38, after: 13, worst: 17 },
  verge: { before: 50, after: 20, worst: 28 },
  cut: { before: 85, after: 41, worst: 70 },
  rock: { before: 70, after: 27, worst: 62 },
  cliff: { before: 70, after: 25, worst: 56 },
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
      expect(compiled({ ...defaults, landscape, season }).shader.fragmentShader).toBe(
        summer.shader.fragmentShader,
      )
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
