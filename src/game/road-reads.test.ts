import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { fieldNoiseLayout, fieldNoisePixels } from './field-noise'
import { terrainColors } from './ground-tones'
import { type Landscape, landscapeIds } from './landscapes'
import { type RoadWidth, roadLayout, roadProfile, roadWidths, roadways } from './road'
import { levelBed, type RoadWear, roadConditionAt, roadWears } from './road-condition'
import {
  asphaltLook,
  crumbleBand,
  longestStep,
  markingWear,
  RoadSurface,
  roadWearLook,
} from './road-surface'
import { chunked, type Probe, type Sampler, shaderProbe } from './shader-probe'
import { defaults, random } from './world'

const water = ['roadPuddle', 'roadSheet', 'roadRun', 'roadDamp', 'roadStreakWet'] as const
const outputs = ['diffuseColor', 'roughnessFactor', 'roadRelief', ...water]
const kept = ['map_fragment']
const helpers = `float mod(float a, float b) { return a - b * floor(a / b); }
float radians(float angle) { return angle * 0.017453292; }
float tan(float angle) { return sin(angle) / cos(angle); }
vec4 textureLod(sampler2D held, vec2 place, float level) { return texture2D(held, place); }
float shelterAt(vec3 place) { return 0.0; }
float roadCells(vec2 p) { return abs(fract(p.x) - 0.5) + abs(fract(p.y) - 0.5); }
vec2 roadRipple(vec2 p, float time) { return vec2(sin(p.x), sin(p.y)); }
`

function closing(source: string, start: number) {
  let depth = 0
  for (let at = source.indexOf('{', start); at < source.length; at++) {
    if (source[at] === '{') depth++
    if (source[at] === '}' && --depth === 0) return at + 1
  }
  return source.length
}

function without(source: string, opening: string) {
  let text = source
  for (let at = text.indexOf(opening); at >= 0; at = text.indexOf(opening))
    text = text.slice(0, at) + text.slice(closing(text, at))
  return text
}

function unrolled(source: string) {
  const start = source.indexOf('for (int tap')
  if (start < 0) return source
  const end = closing(source, start)
  const count = Number(/tap < (\d+)/.exec(source.slice(start, end))?.[1])
  const body = source.slice(source.indexOf('{', start), end)
  const turns = Array.from({ length: count }, (_, tap) => body.replace(/\btap\b/g, tap.toFixed(1)))
  return source.slice(0, start) + turns.join('\n') + source.slice(end)
}

function compiled(landscape?: Landscape) {
  const flat = new THREE.Texture()
  const road = new RoadSurface(
    flat,
    { albedo: flat, normal: flat, orm: flat },
    { value: null },
    { value: 0 },
    false,
    roadways.normal,
    landscape,
  )
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  const marking = { ...shader }
  road.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  road.marking.material.onBeforeCompile(marking, {} as THREE.WebGLRenderer)
  const keys = [road.material, road.marking.material].map((held) => held.customProgramCacheKey())
  return { ...shader, marking, road, keys }
}

function pixelParts(fragment: string) {
  const [head = '', main = ''] = fragment.split('void main() {')
  const own = head.slice(head.indexOf('varying vec2 roadPosition;'))
  const plain = [
    'float shelterAt(',
    'float shelterPool(',
    'float dippedBeam(',
    'float roadCells(',
    'vec2 roadRipple(',
  ]
    .reduce(without, own)
    .replace(/#define .*/g, '')
    .replace(/uniform [^;]*\[[^;]*;/g, '')
    .replace(/#include.*/g, '')
  const macros = [...own.matchAll(/#define (\w+) (.*)/g)]
  const body = unrolled(
    main.slice(main.indexOf('#include <map_fragment>'), main.indexOf('vec2 roadTilt = ')),
  )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.98;')
    .replace('#include <normal_fragment_maps>', '')
  const spelled = macros.reduce(
    (text, [, name = '', value = '']) =>
      text.replace(new RegExp(`\\b${name}\\b`, 'g'), `(${value})`),
    body,
  )
  return { head: plain, body: spelled }
}

const inputs = `varying vec2 vMapUv; varying vec3 vViewPosition; uniform sampler2D map; uniform vec3 cameraPosition; uniform vec3 diffuse; uniform vec4 diffuseColor; uniform vec3 normal; uniform vec3 nonPerturbedNormal;
${helpers}`

function pixelProbe({ head, body }: { head: string; body: string }, wanted = outputs) {
  return shaderProbe(
    inputs + head,
    chunked(body, kept).replace(/#ifdef USE_MAP|#ifdef DECODE_VIDEO[\s\S]*?#endif|#endif/g, ''),
    wanted,
  )
}

function mapped(name: string, size: number, parts: number, texels: ArrayLike<number>): Sampler {
  const levels = [Array.from(texels)]
  for (let wide = size; wide > 1; wide /= 2) {
    const last = levels[levels.length - 1] ?? []
    const half = wide / 2
    levels.push(
      Array.from({ length: half * half * parts }, (_, at) => {
        const cell = Math.floor(at / parts)
        const row = Math.floor(cell / half) * 2
        const column = (cell % half) * 2
        const texel = (x: number, y: number) =>
          last[((row + y) * wide + column + x) * parts + (at % parts)] ?? 0
        return (texel(0, 0) + texel(1, 0) + texel(0, 1) + texel(1, 1)) / 4
      }),
    )
  }
  const flat = (level: number, u: number, v: number) => {
    const at = Math.min(level, levels.length - 1)
    const wide = size / 2 ** at
    const x = u * wide - 0.5
    const y = v * wide - 0.5
    const [column, row] = [Math.floor(x), Math.floor(y)]
    const wrap = (value: number) => ((value % wide) + wide) % wide
    const texel = (right: number, below: number, part: number) =>
      levels[at]?.[(wrap(row + below) * wide + wrap(column + right)) * parts + part] ?? 0
    return Array.from({ length: parts }, (_, part) => {
      const top = texel(0, 0, part) * (1 - x + column) + texel(1, 0, part) * (x - column)
      const bottom = texel(0, 1, part) * (1 - x + column) + texel(1, 1, part) * (x - column)
      return top * (1 - y + row) + bottom * (y - row)
    })
  }
  return {
    name,
    read(u, v, across = [0, 0], down = [0, 0]) {
      const lod = Math.log2(Math.max(1, Math.hypot(...across) * size, Math.hypot(...down) * size))
      const level = Math.floor(lod)
      const near = flat(level, u, v)
      const far = flat(level + 1, u, v)
      return near.map((value, part) => value * (1 - lod + level) + (far[part] ?? 0) * (lod - level))
    },
  }
}

function grain(name: string, size: number, seed: number, low: number, high: number) {
  const rng = random(seed)
  return mapped(
    name,
    size,
    4,
    Array.from({ length: size * size * 4 }, () => low + rng() * (high - low)),
  )
}

const noise = mapped(
  'noise',
  fieldNoiseLayout.size,
  1,
  Array.from(fieldNoisePixels(defaults.seed), (value) => value / 255),
)

function condition(depth: number, holes: number): Sampler {
  const slow = grain('condition', 16, 23, 0, 1)
  return {
    name: 'condition',
    read(u, v) {
      const [r = 0, g = 0, b = 0, a = 0] = slow.read(u * 0.4, v * 9)
      return [r * depth, g, b * holes, a * 0.62]
    },
  }
}

interface Case {
  wear: keyof typeof roadWearLook
  wet: number
  level: number
  snow?: number
  sand?: boolean
}

const cases = {
  dry: { wear: 'worn', wet: 0, level: 2 },
  fresh: { wear: 'fresh', wet: 0, level: 2 },
  broken: { wear: 'broken', wet: 0, level: 2 },
  rain: { wear: 'worn', wet: 1, level: 0.46 },
  snow: { wear: 'worn', wet: 0.4, level: 2, snow: 1 },
  sand: { wear: 'worn', wet: 0, level: 2, sand: true },
  wetSand: { wear: 'worn', wet: 1, level: 0.46, sand: true },
} satisfies Record<string, Case>

const reaches = [5, 9, 16, 30, 70, 160] as const

function display(value: number) {
  const light = Math.max(0, Math.min(1, value))
  return 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055)
}

function vertexProbe(landscape?: Landscape) {
  const { vertexShader } = compiled(landscape)
  const from = vertexShader.indexOf('roadPosition = (modelMatrix')
  const [head = ''] = vertexShader.split('void main() {')
  const own = [...head.matchAll(/varying \w+ (road\w+);/g)].map(([, name = '']) => name)
  return shaderProbe(
    `uniform mat4 modelMatrix; attribute vec3 position; attribute vec2 uv;\n${head.slice(head.indexOf('varying vec2 roadPosition;')).replace(/#include.*/g, '')}`,
    vertexShader.slice(from, vertexShader.indexOf('#include <', from)),
    own,
  )
}

async function probes() {
  const reference = await Bun.file(new URL('./road-reference.glsl', import.meta.url)).text()
  const [head = '', body = ''] = reference.split('void main() {')
  return {
    now: pixelProbe(pixelParts(compiled().fragmentShader)),
    was: pixelProbe({ head, body }),
    vertex: vertexProbe(),
  }
}

const owns = new Map<Landscape, { pixel: Probe; vertex: Probe }>()

function ownProbe(landscape: Landscape) {
  const known = owns.get(landscape)
  if (known) return known
  const made = {
    pixel: pixelProbe(pixelParts(compiled(landscape).fragmentShader)),
    vertex: vertexProbe(landscape),
  }
  owns.set(landscape, made)
  return made
}

let ready: ReturnType<typeof probes> | null = null
const width = roadways.normal.halfWidth * 2
const columns = [-width / 2, -2, -1, 0, 1, 2, width / 2].map((at) =>
  Math.abs(at) < width / 2 ? at * roadProfile.crest : at,
)
const identity = {
  columns: [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
}

async function sampled(name: keyof typeof cases, count: number, landscape?: Landscape) {
  ready ??= probes()
  const held = await ready
  const was = landscape ? held.now : held.was
  const now = landscape ? ownProbe(landscape).pixel : held.now
  const { wear, wet, level, snow = 0, sand = false }: Case = cases[name]
  const rng = random(name.length * 977 + count)
  const shared = {
    originSteps: 0,
    fieldNoiseMap: noise,
    map: grain('asphalt', 64, 5, 0.1, 0.4),
    roadOrmMap: grain('orm', 64, 9, 0.2, 0.9),
    roadPaths: grain('paths', 16, 3, 0, 0),
    roadConditionMap: condition(wet > 0 ? 1.1 : 0.4, 1),
    roadWetnessField: wet,
    roadPuddleLevelField: level,
    roadRainField: wet >= 1 ? 1 : 0,
    roadSnowField: snow,
    roadWear: roadWearLook[wear],
    roadDirtColor: [0.27, 0.21, 0.12],
    roadGravelColor: [0.27, 0.26, 0.22],
    roadVerge: sand ? [0.62, 0.4, 0.22] : [0.2, 0.28, 0.06],
    roadDryTint: [1, 1, 1],
    roadSpan: [width, roadways.normal.lane, crumbleBand(roadways.normal)],
    roadPathCenter: 1e6,
    roadProbeLive: 0,
    roadLamplight: 0,
    roadTime: 0,
    roadSandy: sand ? 1 : 0,
    diffuse: [0.55, 0.6, 0.63],
    diffuseColor: [0.55, 0.6, 0.63, 1],
    normal: [0, 1, 0],
    nonPerturbedNormal: [0, 1, 0],
  }
  const samples: { reach: number; before: number; after: number; colour: number; rough: number }[] =
    []
  for (const reach of reaches)
    for (let index = 0; index < count; index++) {
      const across = (rng() - 0.5) * width * 0.98
      const row = Math.floor(rng() * 6000) * 1.25
      const cell = Math.max(
        1,
        columns.findIndex((at) => at > across),
      )
      const [left = 0, right = 1] = columns.slice(cell - 1, cell + 1)
      const corner = (vertex: Probe, x: number, z: number) =>
        vertex.run({
          ...shared,
          modelMatrix: identity,
          position: [x, 20, z],
          uv: [x / width + 0.5, 0],
        }).values
      const cornersOf = (vertex: Probe) => [
        corner(vertex, left, -row),
        corner(vertex, right, -row),
        corner(vertex, left, -row - 1.25),
      ]
      const shares = [(across - left) / (right - left), rng()]
      const eye = [reach * 0.1, 2, reach]
      const pixel = reach / 1400
      const spot = (corners: Record<string, unknown>[]) => (dx: number, dy: number) => {
        const x = left + (shares[0] ?? 0) * (right - left) + dx * pixel
        const along = (shares[1] ?? 0) * 1.25 + (dy * pixel * reach) / 2
        const weights = [1 - (x - left) / (right - left) - along / 1.25, 0, along / 1.25]
        weights[1] = (x - left) / (right - left)
        const values: Record<string, unknown> = { ...shared }
        for (const key of Object.keys(corners[0] ?? {})) {
          const parts = corners.map((set) => [set[key]].flat() as number[])
          const mixed = (parts[0] ?? []).map((_, at) =>
            parts.reduce((sum, part, which) => sum + (part[at] ?? 0) * (weights[which] ?? 0), 0),
          )
          values[key] = mixed.length === 1 ? mixed[0] : mixed
        }
        return Object.assign(values, {
          vMapUv: [x / 3, (row + along) / 3],
          vViewPosition: eye,
          cameraPosition: [x + (eye[0] ?? 0), 22, -row - along + reach],
        })
      }
      const [old, lean] = [
        was.quad(spot(cornersOf(held.vertex))),
        now.quad(spot(cornersOf(landscape ? ownProbe(landscape).vertex : held.vertex))),
      ]
      const [from, to] = [old, lean].map(({ values }) => values.diffuseColor as number[])
      samples.push({
        reach,
        before: old.total,
        after: lean.total,
        colour: Math.max(
          ...[0, 1, 2].map((part) =>
            Math.abs(display(from?.[part] ?? 0) - display(to?.[part] ?? 0)),
          ),
        ),
        rough: Math.abs(Number(old.values.roughnessFactor) - Number(lean.values.roughnessFactor)),
      })
    }
  return samples
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

const roadCeilings: Record<keyof typeof cases, { before: number; after: number }> = {
  dry: { before: 50, after: 23 },
  fresh: { before: 50, after: 19 },
  broken: { before: 60, after: 31 },
  rain: { before: 57, after: 42 },
  snow: { before: 60, after: 38 },
  sand: { before: 50, after: 23 },
  wetSand: { before: 57, after: 42 },
}

for (const name of Object.keys(cases) as (keyof typeof cases)[])
  test(`the ${name} road looks the same with far fewer texture reads`, async () => {
    const samples = await sampled(name, 40)
    expect(mean(samples.map((sample) => sample.before))).toBeGreaterThan(roadCeilings[name].before)
    expect(mean(samples.map((sample) => sample.after))).toBeLessThan(roadCeilings[name].after)
    for (const sample of samples) expect(sample.after).toBeLessThanOrEqual(sample.before)
    expect(mean(samples.map((sample) => sample.colour))).toBeLessThan(0.15)
    expect(mean(samples.map((sample) => sample.rough))).toBeLessThan(0.002)
  })

const shared = {
  jungle: ['dry', 'fresh', 'broken', 'rain'],
  desert: ['sand', 'wetSand'],
  forest: ['dry', 'broken', 'rain', 'snow'],
} as const

for (const landscape of ['jungle', 'desert', 'forest'] as const)
  for (const name of shared[landscape])
    test(`the ${name} road of the ${landscape} is the same picture without what never lies there`, async () => {
      const samples = await sampled(name, 20, landscape)
      expect(samples.length).toBe(20 * reaches.length)
      for (const sample of samples) {
        expect(sample.after).toBeLessThanOrEqual(sample.before)
        expect(sample.colour).toBeLessThan(1e-4)
        expect(sample.rough).toBeLessThan(1e-6)
      }
    })

const twins: Record<Landscape, Landscape> = {
  highlands: 'forest',
  alpine: 'forest',
  forest: 'forest',
  fjord: 'forest',
  jungle: 'jungle',
  desert: 'desert',
  canyon: 'canyon',
}

test('road and paint leave out snow and sand only where they never lie', () => {
  const whole = compiled()
  for (const landscape of landscapeIds) {
    const own = compiled(landscape)
    const same = landscape === 'canyon' ? whole : compiled(twins[landscape])
    expect(own.fragmentShader, landscape).toBe(same.fragmentShader)
    expect(own.vertexShader, landscape).toBe(same.vertexShader)
    expect(own.marking.fragmentShader, landscape).toBe(same.marking.fragmentShader)
    expect(own.marking.vertexShader, landscape).toBe(same.marking.vertexShader)
    expect(own.keys).toEqual(same.keys)
    for (const text of [own.fragmentShader, own.marking.fragmentShader])
      if (landscape === 'jungle' || landscape === 'desert')
        expect(text).not.toMatch(/roadSnow|markSnow|markDrift|roadSlush|roadIce/)
    if (landscape !== 'desert' && landscape !== 'canyon')
      expect(own.fragmentShader).not.toMatch(/roadSandy|roadSettle|roadBetween|roadCreepBand/)
    else expect(own.fragmentShader).toContain('roadSettled')
  }
  const kinds = [whole, ...(['forest', 'jungle', 'desert'] as const).map((id) => compiled(id))]
  for (const part of [0, 1])
    expect(new Set(kinds.map(({ keys }) => keys[part])).size).toBe(kinds.length)
  expect(new Set(kinds.map(({ fragmentShader }) => fragmentShader)).size).toBe(kinds.length)
  expect(whole.fragmentShader).toContain('roadSnow')
  expect(whole.fragmentShader).toContain('roadSandy')
})

test('paint keeps its hold on lamp light in every landscape', () => {
  for (const landscape of landscapeIds) {
    const { fragmentShader } = compiled(landscape).marking
    expect(fragmentShader).toContain('float lampsHeld = min(1.0, markMost / max(')
    for (const name of ['markMost', 'markLit'])
      expect(fragmentShader, landscape).toContain(`float ${name} = `)
  }
})

test('the paint of a road without winter loses nothing but its snow test', () => {
  const lines = (text: string) =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /\bmark[A-Z]/.test(line) && !/^(?:uniform|varying)/.test(line))
  const whole = lines(compiled().marking.fragmentShader)
  const bare = lines(compiled('jungle').marking.fragmentShader)
  expect(whole.filter((line) => !bare.includes(line))).toEqual([
    'float markDrift = markSnow * (1.0 - shelterAt(markWorld));',
    'if (markDrift > 0.0 && markStretch*0.52+markCover*0.48 < markDrift*0.81) discard;',
  ])
  expect(bare.filter((line) => !whole.includes(line))).toEqual([])
})

test('road and paint are renewed when the landscape changes and left alone otherwise', () => {
  const { road } = compiled('alpine')
  const materials = [road.material, road.marking.material]
  const versions = () => materials.map((material) => material.version)
  const keys = () => materials.map((material) => material.customProgramCacheKey())
  const [first, before] = [versions(), keys()]
  road.dress('alpine')
  expect(versions()).toEqual(first)
  road.dress('desert')
  for (const [at, version] of versions().entries()) expect(version).toBeGreaterThan(first[at] ?? 0)
  for (const [at, key] of keys().entries()) expect(key).not.toBe(before[at] ?? '')
})

test('a pixel beside the horizon keeps finite lines, whatever the step to its neighbour', () => {
  const { fragmentShader, marking } = compiled()
  for (const text of [fragmentShader, marking.fragmentShader]) {
    const main = text.slice(text.indexOf('void main() {'))
    const steps = [...main.matchAll(/[\w(]*\((?:fwidth|dFdx|dFdy)\(\w+/g)].map(([step]) => step)
    expect(steps.length).toBeGreaterThan(1)
    for (const step of steps)
      expect(step).toMatch(/roadStep(?:Pair)?\((?:fwidth|dFdx|dFdy)\(|vec2\(dFdx\(roadRelief/)
  }
  const head = fragmentShader.slice(
    fragmentShader.indexOf('float roadStep('),
    fragmentShader.indexOf('float roadSurfaceNoise'),
  )
  const from = head.indexOf('float roadFoot')
  const lines = head.slice(from, closing(head, head.indexOf('float roadLine(')))
  const probe = shaderProbe(
    `varying vec2 place;\n${head.slice(0, from)}\n${lines}`,
    'mat2 steps = mat2(roadStepPair(dFdx(place)), roadStepPair(dFdy(place)));\nroadFoot = length(abs(steps[0]) + abs(steps[1]));\nfloat line = roadLine(place.x, 0.03);',
    ['line', 'roadFoot'],
  )
  const line = (far: number) =>
    probe.quad((x, y) => ({ place: y ? [far, far] : [0.4 + x * 0.02, 7] })).values
  for (const far of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e30]) {
    const { line: shown, roadFoot } = line(far)
    expect(Number(shown)).toBeGreaterThanOrEqual(0)
    expect(Number(shown)).toBeLessThan(1e-4)
    expect(Number.isFinite(Number(roadFoot))).toBe(true)
  }
  expect(Number(line(0.41).roadFoot)).toBeLessThan(longestStep)
})

function paintProbe(landscape: Landscape) {
  const { fragmentShader } = compiled(landscape).marking
  const [head = '', main = ''] = fragmentShader.split('void main() {')
  const own = ['float dippedBeam(', 'float mainBeam('].reduce(
    without,
    head.slice(head.indexOf('varying vec2 markPosition;')),
  )
  return shaderProbe(
    `varying vec3 vViewPosition;\n${own.replace(/#(?:include|define).*/g, '').replace(/uniform [^;]*\[[^;]*;/g, '')}`,
    main.slice(main.indexOf('float markFoot ='), main.indexOf('if (markKept <')),
    ['markKept'],
  )
}

const edges = new Map<Landscape, ReturnType<typeof newEdgeProbes>>()

function newEdgeProbes(landscape: Landscape) {
  const { road, fragmentShader } = compiled(landscape)
  road.verge(terrainColors({ ...defaults, landscape }).base)
  return {
    surface: pixelProbe(pixelParts(fragmentShader), ['roadCrumble', 'roadCreep']),
    vertex: vertexProbe(landscape),
    paint: paintProbe(landscape),
    sandy: road.uniforms.roadSandy.value,
  }
}

function edgeProbes(landscape: Landscape) {
  const made = edges.get(landscape) ?? newEdgeProbes(landscape)
  edges.set(landscape, made)
  return made
}

function edgeOf(landscape: Landscape, size: RoadWidth, wear: RoadWear, seed: number) {
  const roadway = roadways[size]
  const across = roadway.halfWidth * 2
  const { surface, vertex, paint, sandy } = edgeProbes(landscape)
  const bed = levelBed(seed, roadway)
  const held = {
    originSteps: 0,
    fieldNoiseMap: noise,
    map: grain('asphalt', 64, 5, 0.1, 0.4),
    roadOrmMap: grain('orm', 64, 9, 0.2, 0.9),
    roadPaths: grain('paths', 16, 3, 0, 0),
    roadWetnessField: 0,
    roadPuddleLevelField: 2,
    roadRainField: 0,
    roadSnowField: 0,
    roadWear: roadWearLook[wear],
    roadDirtColor: [0.27, 0.21, 0.12],
    roadGravelColor: [0.27, 0.26, 0.22],
    roadVerge: [0.2, 0.28, 0.06],
    roadDryTint: [1, 1, 1],
    roadSpan: [across, roadway.lane, crumbleBand(roadway)],
    roadPathCenter: 1e6,
    roadProbeLive: 0,
    roadLamplight: 0,
    roadTime: 0,
    roadSandy: sandy,
    diffuse: [0.55, 0.6, 0.63],
    diffuseColor: [0.55, 0.6, 0.63, 1],
    normal: [0, 1, 0],
    nonPerturbedNormal: [0, 1, 0],
    markWear: markingWear[wear],
    vViewPosition: [0, 2, 8],
  }
  const pixel = 0.005
  return {
    bare(x: number, s: number) {
      const { dirt, damage, water, patch } = roadConditionAt(bed, s, x)
      const spot = (dx: number, dy: number) => {
        const [px, pz] = [x + dx * pixel, -s - dy * pixel]
        const { values } = vertex.run({
          ...held,
          modelMatrix: identity,
          position: [px, 20, pz],
          uv: [px / across + 0.5, 0],
        })
        return {
          ...held,
          ...values,
          roadConditionMap: { name: 'condition', read: () => [water, dirt, damage, patch] },
          vMapUv: [px / 3, -pz / 3],
          cameraPosition: [x, 22, -s + 8],
        }
      }
      const { roadCrumble, roadCreep } = surface.quad(spot).values
      return 1 - Math.max(Number(roadCrumble), Number(roadCreep))
    },
    paint(share: number, side: number, s: number, reach: number) {
      const middle = side * (roadway.halfWidth - roadway.edgeInset)
      const step = [reach / 1400, (reach * reach) / 2.5 / 1400]
      const spot = (dx: number, dy: number) => ({
        ...held,
        vViewPosition: [0, 2.5, reach],
        markPosition: [
          middle + (share - 0.5) * roadLayout.edgeWidth + dx * (step[0] ?? 0),
          -s - dy * (step[1] ?? 0),
        ],
        markAcross: share + (dx * (step[0] ?? 0)) / roadLayout.edgeWidth,
      })
      return Number(paint.quad(spot).values.markKept)
    },
  }
}

for (const landscape of landscapeIds)
  test(`the edge line in the ${landscape} lies on whole asphalt, with asphalt on both sides`, () => {
    for (const size of roadWidths)
      for (const wear of roadWears) {
        const { halfWidth, edgeInset } = roadways[size]
        const middle = halfWidth - edgeInset
        const reach = roadLayout.edgeWidth / 2 + asphaltLook.whole - 0.002
        const edge = edgeOf(landscape, size, wear, defaults.seed)
        let broken = 0
        for (let s = 0; s < 600; s += 47.3)
          for (const side of [-1, 1]) {
            for (const aside of [-0.4, -reach, 0, reach])
              expect(edge.bare(side * (middle + aside), s), `${size} ${wear} ${s}`).toBeGreaterThan(
                0.99,
              )
            broken = Math.max(broken, 1 - edge.bare(side * (halfWidth - 0.002), s))
          }
        expect(broken, `${size} ${wear}`).toBeGreaterThan(0.5)
      }
  })

test('the edge line is whole at every distance and only broken roads wear it', () => {
  for (const landscape of landscapeIds)
    for (const wear of roadWears) {
      const edge = edgeOf(landscape, 'normal', wear, defaults.seed)
      for (const reach of [5, 10, 16, 22, 30, 45]) {
        const kept = Array.from({ length: 200 }, (_, index) =>
          edge.paint([0.15, 0.5, 0.85][index % 3] ?? 0.5, index % 2 ? 1 : -1, index * 7.3, reach),
        )
        const place = `${landscape} ${wear} ${reach}`
        if (wear !== 'broken') expect(Math.min(...kept), place).toBeGreaterThan(0.95)
        else expect(Math.min(...kept), place).toBeLessThan(0.5)
        expect(mean(kept), place).toBeGreaterThan(0.75)
      }
    }
})
