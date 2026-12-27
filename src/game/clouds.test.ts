import { expect, test } from 'bun:test'
import { atmosphereProfile } from './atmosphere'
import { landscapeIds } from './landscapes'
import { preprocessed, shaderProbe } from './shader-probe'
import { fairSky, ScenicSky, skyBreakShare, skyChunk, skyUniforms } from './sky'
import { type Daylight, defaults, type Landscape, type Weather } from './world'

const sky = new ScenicSky()

function tapped(defines: Record<string, number>) {
  const head = 'float skyNoise(vec2 p) {'
  const source = preprocessed(skyChunk, defines)
  expect(source.split(head)).toHaveLength(2)
  return `uniform sampler2D tap;\n${source.replace(head, `${head} float tapped = texture2D(tap, p).x;`)}`
}

const output = 'vec4 seen = vec4(skySample(ray, decor), 0.0);'
const inputs = '\nuniform vec3 ray; uniform float decor;'
const full = shaderProbe(tapped({}) + inputs, output, ['seen'])
const heaps = shaderProbe(
  `${tapped({})}${inputs}\nuniform float glow;`,
  'vec4 seen = skyHeaps(ray, ray.y, 0.0, vec3(glow));',
  ['seen'],
)
const lean = shaderProbe(tapped({ LEAN_SKY: 1 }) + inputs, output, ['seen'])

function look(landscape: Landscape, daylight: Daylight, weather: Weather) {
  sky.setAppearance(atmosphereProfile({ ...defaults, landscape, daylight, weather }, 0))
  return Object.fromEntries(
    Object.entries(skyUniforms).map(([name, { value }]) => [
      name,
      typeof value === 'number' ? value : value.toArray(),
    ]),
  )
}

const rays = Array.from({ length: 700 }, (_, index) => {
  const up = 0.06 + 0.92 * ((index * 0.618034) % 1)
  const level = Math.sqrt(1 - up * up)
  const turn = index * 2.399963
  return [level * Math.cos(turn), up, level * Math.sin(turn)]
})

const tap = { name: 'noise', read: () => [0, 0, 0, 0] }
const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length

const moments = [0, 2500, 5000, 7500]

function shown(probe: typeof full, uniforms: Record<string, unknown>, ray: number[], decor = 1) {
  const { values, machine } = probe.run({
    ...uniforms,
    ray,
    decor,
    tap,
  })
  const color = (values.seen as number[]).slice(0, 3)
  return { color, reads: machine.reads.noise ?? 0 }
}

function clouded(
  uniforms: Record<string, unknown>,
  ray: number[],
  color = shown(full, uniforms, ray).color,
) {
  const bare = shown(full, { ...uniforms, skyClouds: 0 }, ray).color
  const change = Math.max(...color.map((part, index) => Math.abs(part - (bare[index] ?? 0))))
  return change / Math.max(...(uniforms.skyCloudColor as number[]))
}

test('fair weather leaves most of the sky blue in every landscape and still has clouds', () => {
  for (const landscape of landscapeIds) {
    const uniforms = look(landscape, 'day', 'clear')
    let clear = 0
    for (const skyTime of moments)
      clear += rays.filter((ray) => clouded({ ...uniforms, skyTime }, ray) < 0.05).length
    const open = clear / rays.length / moments.length
    expect(open).toBeGreaterThan(0.65)
    expect(open).toBeLessThan(0.9)
  }
})

test('each landscape has a sky of its own only in fair weather', () => {
  const fair = new Set<number>()
  for (const landscape of landscapeIds) {
    look(landscape, 'day', 'clear')
    fair.add(Math.round(skyUniforms.skyBreaks.value * 1000))
    for (const phase of ['dawn', 'sunset', 'dusk'] as const) {
      const before = skyUniforms.skyBreaks.value
      look(landscape, phase, 'clear')
      expect(skyUniforms.skyBreaks.value).toBeCloseTo(before, 6)
    }
    look(landscape, 'day', 'overcast')
    expect(skyUniforms.skyBreaks.value).toBe(skyBreakShare.overcast)
  }
  expect(fair.size).toBeGreaterThanOrEqual(6)
})

test('heaped clouds stay out of covered weather and out of a clear night', () => {
  for (const landscape of landscapeIds)
    for (const phase of ['dawn', 'day', 'sunset', 'dusk', 'night'] as const) {
      for (const weather of ['overcast', 'rain', 'storm', 'fog'] as const) {
        look(landscape, phase, weather)
        expect(skyUniforms.skyClouds.value).toBeGreaterThanOrEqual(fairSky.until)
      }
      look(landscape, phase, 'clear')
      expect(skyUniforms.skyClouds.value).toBeLessThan(fairSky.until)
    }
  const night = look('alpine', 'night', 'clear')
  for (const ray of rays.slice(0, 80)) expect(shown(full, night, ray).reads).toBe(0)
})

test('a sky pixel samples no more noise than before, and none where clouds cannot be', () => {
  const uniforms = look('alpine', 'day', 'clear')
  const counts = rays.map((ray) => shown(full, uniforms, ray).reads)
  expect(Math.max(...counts)).toBeLessThanOrEqual(14)
  expect(Math.min(...counts)).toBeLessThanOrEqual(4)
  expect(counts.reduce((sum, count) => sum + count, 0) / counts.length).toBeLessThan(10)
  for (const ray of rays.slice(0, 120)) {
    expect(shown(lean, uniforms, ray).reads).toBeLessThanOrEqual(4)
    expect(shown(full, uniforms, ray, 0).reads).toBe(0)
    expect(shown(full, look('jungle', 'day', 'rain'), ray).reads).toBe(14)
  }
  expect(shown(full, uniforms, [1, 0.01, 0]).reads).toBe(0)
})

test('the bright side of a cloud follows the sun', () => {
  const uniforms = look('alpine', 'day', 'clear')
  const [x = 0, y = 0, z = 0] = uniforms.skySun as number[]
  const lit = rays.filter((ray) => clouded(uniforms, ray) > 0.12)
  expect(lit.length).toBeGreaterThan(40)
  let moved = 0
  for (const ray of lit) {
    const [red = 0] = shown(full, uniforms, ray).color
    const [turned = 0] = shown(full, { ...uniforms, skySunGlow: 0, skySun: [-x, y, -z] }, ray).color
    const [same = 0] = shown(full, { ...uniforms, skySunGlow: 0 }, ray).color
    expect(red).toBeGreaterThan(0)
    if (Math.abs(turned - same) > 0.03) moved++
  }
  expect(moved / lit.length).toBeGreaterThan(0.4)
})

test('seen from the side a cloud is brighter on top and flatter below', () => {
  const uniforms = { ...look('alpine', 'day', 'clear'), skySunGlow: 0 }
  const columns = Array.from({ length: 520 }, (_, column) => {
    const turn = column * 0.012
    const runs: { from: number; to: number; low: number; high: number }[] = []
    let open: (typeof runs)[number] | null = null
    for (let row = 0; row < 34; row++) {
      const up = 0.13 + row * 0.007
      const level = Math.sqrt(1 - up * up)
      const ray = [level * Math.cos(turn), up, level * Math.sin(turn)]
      const { color } = shown(full, uniforms, ray)
      const [red = 0] = color
      if (clouded(uniforms, ray, color) < 0.08) open = null
      else if (open) {
        open.to = row
        open.high = red
      } else {
        open = { from: row, to: row, low: red, high: red }
        runs.push(open)
      }
    }
    return runs.filter((run) => run.to - run.from >= 3)
  })
  const runs = columns.flat()
  expect(runs.length).toBeGreaterThan(60)
  expect(runs.filter((run) => run.high > run.low).length / runs.length).toBeGreaterThan(0.6)
  let base = 0
  let top = 0
  for (const [index, column] of columns.entries())
    for (const run of column)
      for (const next of columns[index + 1] ?? []) {
        if (next.from > run.to || next.to < run.from) continue
        base += Math.abs(next.from - run.from)
        top += Math.abs(next.to - run.to)
      }
  expect(base).toBeLessThan(top)
})

test('a large cloud overhead is darker inside, bright and thin at its border, and never one flat grey', () => {
  const up = rays.filter((ray) => (ray[1] ?? 0) > 0.5)
  for (const landscape of ['alpine', 'desert'] as const) {
    const uniforms = look(landscape, 'day', 'clear')
    const inside: number[] = []
    const border: number[] = []
    let crisp = 0
    for (let skyTime = 0; skyTime < 10000; skyTime += 1250)
      for (const ray of up) {
        const { values } = heaps.run({ ...uniforms, skyTime, ray, decor: 1, glow: 0, tap })
        const [red = 0, , , alpha = 0] = values.seen as number[]
        if (alpha > 0.95) inside.push(red)
        else if (alpha > 0.35 && alpha < 0.75) border.push(red)
        else if (alpha >= 0.75) crisp++
      }
    const middle = mean(inside)
    const spread = Math.sqrt(mean(inside.map((red) => (red - middle) ** 2)))
    const floor = Math.min(...inside)
    expect(inside.length).toBeGreaterThan(60)
    expect(mean(border)).toBeGreaterThan(middle * 1.4)
    expect((border.length + crisp) / (inside.length + border.length + crisp)).toBeGreaterThan(0.38)
    expect(spread / middle).toBeGreaterThan(0.1)
    expect(inside.filter((red) => red < floor * 1.02).length / inside.length).toBeLessThan(0.1)
  }
})

test('sunlight comes through the thin border of a cloud and not through its middle', () => {
  const uniforms = look('highlands', 'day', 'clear')
  const inside: number[] = []
  const border: number[] = []
  for (let skyTime = 0; skyTime < 10000; skyTime += 1250)
    for (const ray of rays.filter((ray) => (ray[1] ?? 0) > 0.5)) {
      const seen = [0, 1].map((glow) => {
        const { values } = heaps.run({ ...uniforms, skyTime, ray, decor: 1, glow, tap })
        return values.seen as number[]
      })
      const [dull = [], bright = []] = seen
      const alpha = dull[3] ?? 0
      const gain = (bright[0] ?? 0) - (dull[0] ?? 0)
      if (alpha > 0.98) inside.push(gain)
      else if (alpha > 0.35 && alpha < 0.75) border.push(gain)
    }
  inside.sort((one, other) => one - other)
  expect(inside.length).toBeGreaterThan(60)
  expect(inside[Math.floor(inside.length / 4)]).toBeLessThan(0.15)
  expect(mean(border)).toBeGreaterThan(0.9)
})

test('a large cloud overhead has no holes punched through it', () => {
  const uniforms = look('highlands', 'day', 'clear')
  const cells = 90
  let enclosed = 0
  let holes = 0
  for (const skyTime of [0, 1300, 2600]) {
    const solid = Array.from({ length: cells * cells }, (_, index) => {
      const x = ((index % cells) / cells - 0.5) * 1.1
      const z = (Math.floor(index / cells) / cells - 0.5) * 1.1
      const reach = Math.hypot(x, 1, z)
      const ray = [x / reach, 1 / reach, z / reach]
      const { values } = heaps.run({ ...uniforms, skyTime, ray, decor: 1, glow: 0, tap })
      return ((values.seen as number[])[3] ?? 0) > 0.5
    })
    const reach = [-5 * cells, 5 * cells, -5, 5]
    for (const [index, filled] of solid.entries()) {
      const column = index % cells
      if (column < 5 || column >= cells - 5 || !reach.every((step) => solid[index + step])) continue
      enclosed++
      if (!filled) holes++
    }
  }
  expect(enclosed).toBeGreaterThan(300)
  expect(holes / enclosed).toBeLessThan(0.02)
})

test('the sky keeps its uniforms and its two programs', () => {
  expect(Object.keys(skyUniforms)).toHaveLength(14)
  expect(skyChunk.match(/^uniform /gm)).toHaveLength(14)
  expect(new Set(skyChunk.match(/#ifn?def (\w+)/g)?.map((line) => line.split(' ')[1]))).toEqual(
    new Set(['LEAN_SKY']),
  )
  expect(skyChunk).not.toContain('texture')
})
