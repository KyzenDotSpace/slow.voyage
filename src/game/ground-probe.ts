import * as THREE from 'three'
import { fieldNoiseLayout, fieldNoisePixels } from './field-noise'
import { groundSettle, MeadowMaterial } from './ground'
import { groundBlocks } from './ground-blocks'
import { type Landscape, landscapeProfiles } from './landscapes'
import { nodeSize, openLayout } from './open-grid'
import { packedLook } from './packed-ground'
import { chooseBlocks } from './shader-choice'
import { chunked, type Probe, preprocessed, type Sampler, shaderProbe } from './shader-probe'
import { snowCover } from './snow'
import { defaults, random, type Settings } from './world'

export const defines = {
  USE_MAP: '',
  USE_BUMPMAP: '',
  USE_NORMALMAP: '',
  USE_NORMALMAP_TANGENTSPACE: '',
}
export const outputs = ['diffuseColor', 'normal', 'rockBlend', 'fieldSwardFar']
export const wideNames = [
  'fieldWideNear',
  'fieldWideRock',
  'fieldWideBroad',
  'fieldWideCover',
  'fieldWideFace',
  'fieldWideSheer',
]
const vertexInputs =
  'uniform mat4 modelMatrix; uniform vec3 cameraPosition; attribute vec3 position; attribute vec3 normal;\n'
export const pixelInputs =
  'varying vec3 vViewPosition; varying vec3 vNormal; varying vec3 vColor; varying vec2 vMapUv; varying vec2 vBumpMapUv; varying vec2 vNormalMapUv; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec4 diffuseColor; uniform bool gl_FrontFacing; uniform vec4 terrainLightFrame; uniform mat4 viewMatrix;\n'
export const kept = [
  'map_fragment',
  'normal_fragment_begin',
  'bumpmap_pars_fragment',
  'slight_tilt',
  'normalmap_pars_fragment',
]

export function compiled(
  settings: Settings,
  software = false,
  corridor?: MeadowMaterial,
  whole = false,
  shared = false,
) {
  const material = new MeadowMaterial(new THREE.Texture(), settings, software, corridor)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  if (whole || shared) material.write(shader)
  if (shared && !whole)
    chooseBlocks(shader, groundBlocks(settings.landscape, software, settings.season))
  if (!whole && !shared) material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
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
export const samplers = {
  map: surface,
  bumpMap: surface,
  fieldNoiseMap: noise(defaults.seed),
  fieldDetailMap: grain(
    'detail',
    128,
    3,
    packedLook.mean.map((mean) => around(mean, 0.3)),
  ),
  fieldRockMap: grain('rock normal', 64, 5, relief),
  fieldRockColorMap: grain('rock colour', 64, 7, rockTones),
  fieldStoneMap: grain('stone', 64, 11, [[0.05, 0.45]]),
}

type Text = Pick<THREE.WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>

export function heldBy(body: string) {
  const names: string[] = []
  let depth = 0
  for (const line of body.split('\n')) {
    const name = /^\s*(?:float|bool|vec[234]) (\w+)(?: =|;)/.exec(line)?.[1]
    if (name && depth === 0) names.push(name)
    depth += line.split('{').length - line.split('}').length
  }
  return names
}

export function programsOf({ vertexShader: vertex, fragmentShader }: Text) {
  const [head = '', rest = ''] = fragmentShader.split('void main() {')
  const main = rest.slice(
    rest.indexOf('#include <map_fragment>'),
    rest.indexOf('#include <emissivemap_fragment>'),
  )
  const body = preprocessed(chunked(main, kept), defines)
  const near = shaderProbe(pixelInputs + preprocessed(chunked(head, kept), defines), body, [
    ...new Set(['diffuseColor', 'normal', ...heldBy(body)]),
  ])
  const from = vertex.search(/\bfieldPosition(?:Whole)? = \(modelMatrix/)
  const corner = preprocessed(vertex.slice(from, vertex.indexOf('#include <', from)), {})
  const passed = Array.from(vertex.matchAll(/varying \w+ (\w+);/g), ([, name = '']) => name)
  const wide = shaderProbe(
    vertexInputs +
      preprocessed(vertex.slice(0, vertex.indexOf('void main()')).replace(/#include.*/g, ''), {}),
    corner,
    passed.filter((name) => new RegExp(`\\b${name}(?:\\.\\w+)? = `).test(corner)),
  )
  return {
    near,
    wide,
    head: head,
    main: main,
    tail: rest.slice(rest.indexOf('#include <emissivemap_fragment>')),
  }
}

const made = new Map<string, ReturnType<typeof programsOf>>()

export const dressedLands: readonly Landscape[] = [
  'alpine',
  'canyon',
  'desert',
  'fjord',
  'highlands',
]

function textFor(
  landscape: Landscape,
  whole: boolean,
  season: Settings['season'],
  shared: boolean,
) {
  const settings = { ...defaults, landscape, season }
  const { material, shader } = compiled(settings, false, undefined, whole, shared)
  if (whole && !shared) material.dress(shader)
  return shader
}

export function programsFor(
  landscape: Landscape,
  whole = false,
  season: Settings['season'] = defaults.season,
  shared = false,
) {
  const land = whole && !(dressedLands.includes(landscape) && !shared) ? 'any' : landscape
  const key = [land, whole, land === 'any' || season, shared].join(' ')
  const programs = made.get(key) ?? programsOf(textFor(landscape, whole, season, shared))
  made.set(key, programs)
  return programs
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

export function cellAt(name: string, reach: number) {
  const roadside = name === 'verge' || name === 'cut'
  if (roadside && reach < 360) return [0.5, 1.25]
  if (roadside) return [0.5, 10]
  let level = 0
  while (level < openLayout.levels - 1 && reach >= nodeSize(level + 1) * openLayout.detail) level++
  const size = nodeSize(level) / openLayout.cells
  return [size, size]
}

export type SurfaceName = keyof typeof surfaces
export const surfaceNames = Object.keys(surfaces) as SurfaceName[]
export const identity = {
  columns: [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
}

export function display(value: number) {
  const light = Math.max(0, Math.min(1, value))
  return 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055)
}

type Varied = Record<string, unknown>
interface Spot {
  whole(across: number, down: number): Varied
  own(across: number, down: number): Varied
}

export function spotsOf(
  settings: Settings,
  name: SurfaceName,
  count: number,
  distances: readonly number[],
  changed: Varied = {},
  shared = false,
) {
  const whole = programsFor(settings.landscape, true, settings.season, shared)
  const own = programsFor(settings.landscape, false, settings.season, shared)
  const { material } = compiled(settings)
  const uniforms: Record<string, unknown> = {
    originSteps: 0,
    bumpScale: 0.02,
    terrainLightFrame: [0, 0, 0, 0],
    viewMatrix: identity,
  }
  for (const [key, uniform] of Object.entries(material.fieldUniforms)) {
    const value: unknown = uniform.value
    uniforms[key] = value instanceof THREE.Color ? value.toArray() : value
  }
  uniforms.fieldFrost = snowCover(settings)
  Object.assign(uniforms, samplers, changed)
  const place: Surface = surfaces[name]
  const seed = [...`${settings.landscape}${settings.season}${name}`].reduce(
    (sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0),
    7,
  )
  const rng = random(seed)
  const spots: Spot[] = []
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
      const corner = (wide: Probe, x: number, z: number) =>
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
          groveCover: landscapeProfiles[settings.landscape].woodland ? (place.grove ?? 0) : 0,
          bankHeight: place.bank ?? 0,
        }).values
      const cornersOf = ({ wide }: { wide: Probe }) => [
        corner(wide, 0, 0),
        corner(wide, cellX, 0),
        corner(wide, 0, cellZ),
      ]
      const [u, v] = [rng() * 0.5, rng() * 0.5]
      const pixel = reach / 1000
      const spot = (corners: Varied[]) => (across: number, down: number) => {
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
          vColor: [0.4, 0.2, 0.1],
          vMapUv: uv,
          vBumpMapUv: uv,
          vNormalMapUv: uv,
          gl_FrontFacing: true,
          diffuseColor: [0.2, 0.24, 0.09, 1],
        })
      }
      spots.push({ whole: spot(cornersOf(whole)), own: spot(cornersOf(own)) })
    }
  return spots
}
