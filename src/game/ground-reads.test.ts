import { afterAll, beforeAll, expect, test } from 'bun:test'
import { canyonGround } from './canyon-rock'
import { fieldNoiseLayout, fieldNoisePixels, fieldVariation } from './field-noise'
import { groundSettle, type MeadowMaterial, nearGround } from './ground'
import {
  cellAt,
  compiled,
  defines,
  display,
  dressedLands,
  identity,
  kept,
  outputs,
  pixelInputs,
  programsFor,
  type SurfaceName,
  samplers,
  spotsOf,
  surfaceNames,
  wideNames,
} from './ground-probe'
import { landscapeIds } from './landscapes'
import { nodeSize, openLayout } from './open-grid'
import { chunked, preprocessed, shaderProbe } from './shader-probe'
import { defaults, type Settings } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

async function reference(canyon: boolean) {
  const kind = await Bun.file(new URL('./ground-reference.glsl', import.meta.url)).text()
  const source = canyon ? canyonGround(kind) : kind
  const [head = '', rest = ''] = source.split('void main() {')
  return shaderProbe(
    pixelInputs + preprocessed(chunked(head, kept), defines),
    preprocessed(chunked(rest.slice(0, rest.lastIndexOf('}')), kept), defines),
    outputs,
  )
}

const reaches = [10, 22, 45, 70] as const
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

const ready = new Map<boolean, ReturnType<typeof reference>>()

function probes(landscape: Settings['landscape']) {
  const canyon = landscape === 'canyon'
  const known = ready.get(canyon) ?? reference(canyon)
  ready.set(canyon, known)
  return known
}

async function sampled(
  settings: Settings,
  name: SurfaceName,
  count = 6,
  distances: readonly number[] = reaches,
) {
  const old = await probes(settings.landscape)
  const shared = settings.landscape !== 'canyon' && dressedLands.includes(settings.landscape)
  const { near } = programsFor(settings.landscape, false, settings.season, shared)
  const samples: Sample[] = []
  for (const spot of spotsOf(settings, name, count, distances, {}, shared)) {
    const previous = old.quad(spot.whole)
    const current = near.quad(spot.own)
    const [was, now] = [previous, current].map(({ values }) => ({
      colour: values.diffuseColor as number[],
      normal: values.normal as number[],
      sward: Number(values.fieldSwardFar ?? 0),
    }))
    const cutLayers = current.values.cutLayers as number[]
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
      layers: Math.max(...cutLayers.map((part) => Math.abs(part - 1))),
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
  const { shader } = compiled(defaults, false, undefined, true)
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
  const { shader } = compiled(defaults, false, compiled(defaults).material, true)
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
  const written = (settings: Settings, software = false, corridor?: MeadowMaterial) =>
    compiled(settings, software, corridor, true)
  const summer = written(defaults)
  const open = written(defaults, false, summer.material)
  const software = written(defaults, true)
  expect(open.shader.fragmentShader).toBe(summer.shader.fragmentShader)
  expect(software.shader.fragmentShader).toBe(summer.shader.fragmentShader)
  expect(Object.keys(summer.material.defines ?? {})).toEqual(['STANDARD'])
  expect(Object.keys(open.material.defines ?? {}).sort()).toEqual(['FIELD_OPEN', 'STANDARD'])
  expect(Object.keys(summer.shader.uniforms).some((name) => /wide|away|covered/i.test(name))).toBe(
    false,
  )
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'winter'] as const)
      expect(written({ ...defaults, landscape, season }).shader.fragmentShader).toBe(
        summer.shader.fragmentShader,
      )
})

test('vertices close to the camera carry the same noise the reference reads', async () => {
  const { wide } = programsFor(defaults.landscape, true)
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
