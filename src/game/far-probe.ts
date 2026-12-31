import * as THREE from 'three'
import { farSplit } from './far-shader'
import { FarMaterial, type FarView, farKey, farTraits } from './far-tiles'
import { fieldNoiseLayout, fieldNoisePixels } from './field-noise'
import { MeadowMaterial, nearGround } from './ground'
import type { Landscape } from './landscapes'
import { packedLook } from './packed-ground'
import { chunked, preprocessed, type Sampler, shaderProbe } from './shader-probe'
import { snowCover } from './snow'
import { defaults, type Settings } from './world'

const defines = { USE_MAP: '', USE_BUMPMAP: '', USE_NORMALMAP: '', USE_NORMALMAP_TANGENTSPACE: '' }
const inputs =
  'varying vec3 vViewPosition; varying vec3 vNormal; varying vec3 vColor; varying vec2 vMapUv; varying vec2 vBumpMapUv; varying vec2 vNormalMapUv; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec4 diffuseColor; uniform bool gl_FrontFacing; uniform vec4 terrainLightFrame; uniform mat4 viewMatrix; uniform vec4 gl_FragCoord;\n'
const kept = [
  'map_fragment',
  'normal_fragment_begin',
  'bumpmap_pars_fragment',
  'slight_tilt',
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

export function standInPage() {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
}

export function groundMaterials(settings: Settings) {
  const close = new MeadowMaterial(new THREE.Texture(), settings, false)
  return { close, open: new MeadowMaterial(new THREE.Texture(), settings, false, close) }
}

export function compiledText(material: THREE.Material) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

export function farMaterial(settings: Settings, view: FarView = 'far', whole = true) {
  const { open } = groundMaterials(settings)
  const traits = farTraits(settings, open.fieldUniforms)
  if (!traits) return null
  if (view === 'empty') traits.mountains = false
  return { open, traits, far: new FarMaterial(open, traits, farKey(settings, traits), whole) }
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

type Shader = FarView | 'near'

const outputs: Record<Shader, readonly string[]> = {
  near: ['diffuseColor', 'normal', 'fieldSwardFar', 'rockBlend'],
  empty: ['diffuseColor', 'normal', 'fieldSwardFar', 'rockBlend'],
  main: ['diffuseColor', 'normal'],
  far: ['diffuseColor', 'normal', 'fieldSwardFar', 'peakShare', 'peakSnow', 'peakNormal'],
}

const probes = new Map<string, { probe: ReturnType<typeof shaderProbe>; uniforms: object }>()

function probed(shader: Shader, landscape: Landscape, season: Settings['season']) {
  const key = `${shader}/${landscape}/${season}`
  const ready = probes.get(key)
  if (ready) return ready
  const settings = { ...defaults, landscape, season }
  const made = shader === 'near' ? null : farMaterial(settings, shader)
  const open = made?.open ?? groundMaterials(settings).open
  const text = compiledText(made?.far ?? open).fragmentShader
  const [head = '', rest = ''] = text.split('void main() {')
  const main = rest.slice(
    rest.indexOf('#include <map_fragment>'),
    rest.indexOf('#include <emissivemap_fragment>'),
  )
  const known = shader === 'near' ? { ...defines, FIELD_OPEN: '' } : {}
  const probe = shaderProbe(
    inputs + preprocessed(chunked(head, kept), known),
    preprocessed(chunked(main, kept), known),
    outputs[shader].filter((name) => text.includes(name)),
  )
  const uniforms: Record<string, unknown> = {}
  for (const [name, uniform] of Object.entries(open.fieldUniforms)) {
    const value: unknown = uniform.value
    uniforms[name] = value instanceof THREE.Color ? value.toArray() : value
  }
  uniforms.fieldFrost = snowCover(settings)
  const entry = { probe, uniforms }
  probes.set(key, entry)
  return entry
}

export interface Spot {
  shader?: Shader
  landscape?: Landscape
  season?: Settings['season']
  reach?: number
  angle?: number
  facing?: number
  x?: number
  z?: number
  height?: number
  steps?: number
  plane?: number
  road?: number
  whole?: number
  given?: Record<string, unknown>
}

const { grain } = farSplit
const samplers = {
  map: flat(grain),
  bumpMap: flat(grain),
  fieldNoiseMap: noise(defaults.seed),
  fieldDetailMap: { name: 'detail', read: () => [...packedLook.mean, 1] },
  fieldRockMap: { name: 'relief', read: () => [0.4998, 0.502, 0.9752, 1] },
  fieldRockColorMap: { name: 'rock', read: () => [0.2311, 0.147, 0.0838, 1] },
  fieldStoneMap: flat(0.25),
}

const octave = (sampler: Sampler, x: number, z: number, scale: number) => {
  const cos = Math.cos(fieldNoiseLayout.turn)
  const sin = Math.sin(fieldNoiseLayout.turn)
  const { size } = fieldNoiseLayout
  const [u, v] = [cos * x - sin * z, sin * x + cos * z]
  return sampler.read((u * scale + 0.5) / size, (v * scale + 0.5) / size)[0] ?? 0
}

function wide(x: number, z: number, height: number, reach: number, fine: boolean) {
  const { fieldNoiseMap: map } = samplers
  const [coarse, middle, small] = fieldNoiseLayout.octaves
  const at = (
    scale: number,
    right: number,
    down: number,
    parts: readonly (readonly [number, number])[],
  ) =>
    parts.reduce(
      (sum, [rate, weight]) =>
        sum + octave(map, x * scale + right, z * scale + down, rate) * weight,
      0,
    )
  const all = [coarse, middle, small]
  const close = fine ? 1 - THREE.MathUtils.smoothstep(reach, ...nearGround.handover) : 0
  return {
    fieldWideNear: [
      at(1, 0, 0, fine ? [coarse, middle] : [coarse]),
      at(0.35, 41.7, 93.2, [coarse, middle]) + at(0.35, 41.7, 93.2, [small]) * close,
      at(0.36, 63.1, 27.7, [coarse, middle]) + at(0.36, 63.1, 27.7, [small]) * close,
      at(0.83, 5.1, 33.7, fine ? [coarse, middle] : [coarse]),
    ],
    fieldWideRock: [
      octave(map, x * 0.052 + 17, z * 0.052 + 63, 1),
      octave(map, x * 0.036 + height * 0.004, z * 0.036 + 3.7, 1),
      at(11, 3.1, 8.7, [coarse]),
      at(4, 0, 0, [coarse, middle]),
    ],
    fieldWideBroad: [
      at(0.13, 17.3, 61.9, all),
      at(0.021, 140.2, 9.4, all),
      at(0.046, 71.3, 12.9, all),
      octave(map, x * 0.011, z * 0.011, 1),
    ],
  }
}

export function shaded(spot: Spot) {
  const {
    shader = 'far',
    landscape = 'alpine',
    season = 'summer',
    reach = 1000,
    angle = 40,
    facing = 0.7,
    x = 640,
    z = -2100,
    height = 300,
    steps = 0,
    plane = angle,
    road = 400,
    whole = 1,
    given = {},
  } = spot
  const { probe, uniforms } = probed(shader, landscape, season)
  const tilt = (angle * Math.PI) / 180
  const normal = [
    Math.sin(tilt) * Math.cos(facing),
    Math.cos(tilt),
    Math.sin(tilt) * Math.sin(facing),
  ]
  const pixel = reach / 1000
  const fall = Math.tan((plane * Math.PI) / 180)
  const { values, total } = probe.quad((across: number, down: number) => {
    const px = x + across * pixel
    const pz = z + down * pixel
    const py = height - (Math.cos(facing) * across + Math.sin(facing) * down) * pixel * fall
    return {
      ...uniforms,
      ...samplers,
      viewMatrix: upright,
      gl_FragCoord: [0, 0, 0, 1 / reach],
      originSteps: steps,
      corridorSpan: [1, 0],
      farWhole: whole,
      lodFade: 1,
      bumpScale: 0.02,
      terrainLightFrame: [0, 0, 0, 0],
      fieldPosition: [px, pz],
      fieldNormal: normal,
      fieldHeight: py,
      fieldRoad: [road, road],
      fieldBankHeight: 0,
      fieldRoadDistance: road,
      fieldCorridorOffset: road,
      fieldGroveCover: 0,
      fieldSlope: Math.min(1, (1 - Math.cos(tilt)) * 2),
      ...wide(px, pz, py, reach, shader === 'near' && reach < 400),
      fieldWideCover: [0.5, 0.5, 0.5, 0.5],
      fieldWideFace: [0, 0.5, 0.5, 0.5],
      fieldWideSheer: shader === 'near' ? [0.5, 0.5, 0.5, 0.44] : [0, 0.5, 0.5, 0.44],
      fieldWideChannel: 0.5,
      cameraPosition: [px, py + reach * 0.2, pz + reach],
      vViewPosition: [across * pixel, reach * 0.2, reach * 0.98 + down * pixel],
      vNormal: normal,
      vColor: [0.4, 0.2, 0.1],
      vMapUv: [px / 7, pz / 7],
      vBumpMapUv: [px / 7, pz / 7],
      vNormalMapUv: [px / 7, pz / 7],
      gl_FrontFacing: true,
      diffuseColor: [0.2, 0.24, 0.09, 1],
      ...given,
    }
  })
  return {
    colour: (values.diffuseColor as number[]).slice(0, 3),
    alpha: (values.diffuseColor as number[])[3] ?? 1,
    normal: values.normal as number[],
    sward: values.fieldSwardFar as number,
    share: (values.peakShare as number | undefined) ?? 0,
    snow: (values.peakSnow as number | undefined) ?? 0,
    turned: (values.peakNormal as number[] | undefined) ?? [0, 1, 0],
    reads: total,
  }
}
