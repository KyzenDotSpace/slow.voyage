import { expect, test } from 'bun:test'
import {
  airAloft,
  airChunk,
  airLook,
  dayToe,
  depthSpot,
  mistFor,
  mistLook,
  noonGrade,
} from './cinema'
import { adaptExposure, exposureMeter, exposureTarget } from './exposure'
import { dayChunk, gradeColor, gradeLutPixels } from './grade'
import {
  beamGloom,
  beamHaze,
  beamRim,
  dippedPattern,
  headBeam,
  highBeam,
  insideBeams,
  lampDemand,
  lampSwitch,
  lampThreshold,
  lampWarm,
  lowBeam,
  mainPattern,
  noseDive,
  spotBackscatter,
} from './lamps'

const saturation = ([red, green, blue]: number[]) => {
  const most = Math.max(red ?? 0, green ?? 0, blue ?? 0)
  return most > 0 ? (most - Math.min(red ?? 0, green ?? 0, blue ?? 0)) / most : 0
}

test('the grade calms lime greens toward olive and leaves neutral grey almost untouched', () => {
  const lime = gradeColor([0.35, 0.7, 0.2])
  expect(saturation(lime)).toBeLessThan(saturation([0.35, 0.7, 0.2]))
  expect(lime[0] / lime[1]).toBeGreaterThan(0.35 / 0.7)
  const grey = gradeColor([0.5, 0.5, 0.5])
  for (const channel of grey) expect(Math.abs(channel - 0.5)).toBeLessThan(0.04)
})

test('the grade warms highlights, keeps shadows olive rather than teal and lifts black', () => {
  const bright = gradeColor([0.9, 0.9, 0.9])
  expect(bright[0]).toBeGreaterThan(bright[2])
  const dark = gradeColor([0.08, 0.08, 0.08])
  expect(dark[0]).toBeGreaterThanOrEqual(dark[2])
  const teal: [number, number, number] = [0.06, 0.1, 0.095]
  expect(saturation(gradeColor(teal))).toBeLessThan(saturation(teal) * 0.6)
  expect(Math.min(...gradeColor([0, 0, 0]))).toBeGreaterThan(0.03)
  expect(gradeColor([0.06, 0.06, 0.06])[1]).toBeGreaterThan(0.06)
})

test('the grade mutes a bright blue sky toward a soft grey blue', () => {
  const sky: [number, number, number] = [0.45, 0.62, 0.85]
  const graded = gradeColor(sky)
  expect(saturation(graded)).toBeLessThan(saturation(sky) * 0.6)
  expect(graded[2]).toBeGreaterThan(graded[0])
})

test('the grade table is a full opaque cube', () => {
  const pixels = gradeLutPixels(4)
  expect(pixels.length).toBe(4 * 4 * 4 * 4)
  for (let index = 3; index < pixels.length; index += 4) expect(pixels[index]).toBe(255)
})

test('auto exposure stays within its range and adapts faster to darkness than to light', () => {
  expect(exposureTarget(-20, 20)).toBe(exposureMeter.lift)
  expect(exposureTarget(20, -20)).toBe(-exposureMeter.drop)
  const gloomy = exposureMeter.dimFloor + 0.1
  expect(exposureTarget(gloomy, gloomy - 1)).toBeGreaterThan(-0.05)
  expect(exposureTarget(gloomy, gloomy - 1)).toBeLessThanOrEqual(0)
  expect(exposureMeter.lift).toBeLessThan(exposureMeter.drop)
  const toDark = adaptExposure(0, -1, 0.25)
  const toLight = adaptExposure(0, 1, 0.25)
  expect(Math.abs(toDark)).toBeGreaterThan(Math.abs(toLight))
  expect(adaptExposure(0.3, 0.3, 1)).toBeCloseTo(0.3)
})

test('the low beam is dark above its cutoff and brightest just below it', () => {
  expect(lowBeam(0, 0.05, 1)).toBeLessThan(0.05)
  expect(lowBeam(0, headBeam.peak, 1)).toBeGreaterThan(0.6)
  expect(lowBeam(0.2, headBeam.cutoff + headBeam.kickTop * 0.6, 1)).toBeGreaterThan(
    lowBeam(-0.2, headBeam.cutoff + headBeam.kickTop * 0.6, 1),
  )
})

test('lamp thresholds spread from early to late, the forgetful wait for full dark, and lamps warm up over a fifth of a second', () => {
  expect(lampThreshold(0, 0.5)).toBeCloseTo(lampSwitch.early)
  expect(lampThreshold(1, 0.5)).toBeCloseTo(lampSwitch.late)
  expect(lampThreshold(0.5, 0.05)).toBe(1)
  expect(lampSwitch.early).toBeLessThan(0.6)
  expect(lampWarm(0, 1, 0.1)).toBeCloseTo(0.5)
  expect(lampWarm(0.5, 1, 0.2)).toBe(1)
  expect(lampWarm(1, 0, 0.05)).toBeCloseTo(0.75)
  expect(lampWarm(-1, 1, 0.05)).toBe(1)
  expect(lampDemand({ dim: 0.6, wet: false, snow: false }, 'clear')).toBe(1)
  expect(lampDemand({ dim: 0.12, wet: false, snow: false }, 'clear')).toBe(0)
})

test('lamps burn in rain and at night, but the beam cone only shows in the dark', () => {
  expect(lampDemand({ dim: 0, wet: true, snow: false }, 'rain')).toBe(1)
  expect(lampDemand({ dim: 0, wet: false, snow: false }, 'clear')).toBe(0)
  expect(beamGloom(3, 2.2, false)).toBeLessThan(0.1)
  expect(beamGloom(0.9, 0.4, true)).toBe(1)
})

test('aerial haze stays thin over the near and middle ground and still veils distant ridges', () => {
  const { density, clear } = airLook
  const depth = (reach: number) => (density * reach * reach) / (reach + clear)
  expect(depth(100) / (density * 100)).toBeLessThan(0.3)
  expect(depth(500) / (density * 500)).toBeLessThan(0.7)
  expect(depth(5000) / (density * 5000)).toBeGreaterThan(0.9)
  expect(airChunk).toContain(`reach * reach / (reach + ${clear.toFixed(1)})`)
})

test('aerial haze keeps building past the first ridges so each farther range is paler', () => {
  const { density, clear, ceiling } = airLook
  const veil = (reach: number) =>
    Math.min(1 - Math.exp((-density * reach * reach) / (reach + clear)), ceiling)
  expect(veil(1500)).toBeLessThan(0.5)
  expect(veil(4000) - veil(1500)).toBeGreaterThan(0.2)
  expect(veil(8000)).toBeGreaterThan(veil(4000))
})

test('headlight beams fade out softly at the rim and their glare stays below the cutoff', () => {
  const edge = headBeam.angle
  expect(beamRim(0, 0)).toBe(1)
  expect(beamRim(edge, 0)).toBe(0)
  expect(lowBeam(edge * 0.98, headBeam.peak, 1)).toBe(0)
  expect(highBeam(edge * 0.98, 0, 1)).toBe(0)
  const steps = Array.from({ length: 20 }, (_, index) => (index / 19) * edge)
  const levels = steps.map((across) => highBeam(across, 0, 1))
  for (const [index, level] of levels.entries())
    if (index > 0) expect(level).toBeLessThanOrEqual((levels[index - 1] ?? 0) + 1e-9)
  expect(lowBeam(0, headBeam.cutoff + 0.2, 1)).toBeLessThan(headBeam.glare * 0.05)
})

test('a clear night shows no beam cone from inside the car and only a faint one outside', () => {
  expect(insideBeams).toContain('bonnet')
  expect(insideBeams).toContain('cockpit')
  expect(insideBeams).not.toContain('chase')
  expect(beamHaze(0.0012, false, true)).toBeLessThan(0.05)
  expect(beamHaze(0.008, false, true)).toBeGreaterThan(0.8)
})

test('the dipped beam spreads wider on the road near the car than at its far peak', () => {
  const share = (upward: number) => lowBeam(0.4, upward, 1) / lowBeam(0, upward, 1)
  expect(share(-0.2)).toBeGreaterThan(share(headBeam.peak) * 1.25)
  expect(lowBeam(0.7, headBeam.peak, 1)).toBeLessThan(lowBeam(0, headBeam.peak, 1) * 0.1)
})

function roadLight(beam: typeof lowBeam, ahead: number, aside: number) {
  const { height } = headBeam
  const reach = Math.hypot(ahead, aside, height)
  return beam(Math.atan(aside / ahead), Math.atan(-height / ahead), 1) / reach ** 2
}

const hotSpot = Math.max(
  ...Array.from({ length: 118 }, (_, index) => roadLight(lowBeam, index + 3, 0)),
)

test('the dipped beam is dim just ahead of the car and brightest 20 to 45 m out', () => {
  const brightest = Array.from({ length: 118 }, (_, index) => index + 3).find(
    (ahead) => roadLight(lowBeam, ahead, 0) === hotSpot,
  )
  expect(brightest).toBeGreaterThanOrEqual(20)
  expect(brightest).toBeLessThanOrEqual(45)
  expect(roadLight(lowBeam, 5, 0)).toBeLessThan(hotSpot * 0.8)
  expect(roadLight(lowBeam, 80, 0)).toBeLessThan(hotSpot * 0.1)
})

test('the dipped beam lights the verges softly out to 10 to 15 m and not like a floodlight', () => {
  for (const side of [-1, 1]) {
    expect(roadLight(lowBeam, 20, side * 10)).toBeGreaterThan(hotSpot * 0.25)
    expect(roadLight(lowBeam, 20, side * 15)).toBeGreaterThan(hotSpot * 0.05)
    expect(roadLight(lowBeam, 20, side * 22)).toBeLessThan(hotSpot * 0.03)
    expect(roadLight(lowBeam, 6, side * 8)).toBeLessThan(hotSpot * 0.05)
  }
  for (const across of [0.2, 0.6])
    expect(lowBeam(across, headBeam.cutoff + headBeam.kickTop + 0.03, 1)).toBeLessThan(0.02)
  expect(headBeam.angle * (1 - headBeam.penumbra)).toBeGreaterThan(0.85)
})

test('ground near the car returns more of the headlamps and distant ground does not burn out', () => {
  const { near, far, from, to } = headBeam.groundReturn
  expect(near).toBeGreaterThan(1.4)
  expect(near).toBeLessThan(2.2)
  expect(far * headBeam.backscatter).toBeLessThan(0.6)
  expect(to).toBeLessThanOrEqual(mainPattern.from)
  expect(from).toBeLessThan(dippedPattern.hot)
  expect(spotBackscatter('#include <lights_fragment_begin>')).toContain(
    'dot( beamBent, directLight.direction ) ) * beamReturn - beamFlat',
  )
})

test('mist lies low in valleys past a clear near zone and never in dry landscapes', () => {
  expect(mistLook.near).toBeGreaterThanOrEqual(100)
  expect(mistLook.top).toBeLessThan(60)
  expect(mistLook.ceiling).toBeLessThan(1)
  expect(mistFor(0.8, 'canyon')).toBe(0)
  expect(mistFor(0.8, 'desert')).toBe(0)
  expect(mistFor(0.8, 'fjord')).toBe(0.8)
  expect(airChunk).toContain('uniform float mistBank;')
  expect(airChunk).toContain('if (mistBank <= 0.0 || amount <= 0.0) return color;')
})

test('under cloud far air thins aloft so peaks keep dark faces while mist still swallows their bases and the sky line', () => {
  expect(airAloft.near).toBeLessThan(airAloft.far)
  expect(airAloft.from).toBeGreaterThan(0)
  expect(airAloft.sky).toBeGreaterThan(2000)
  expect(airChunk).toContain('uniform float airAloft;')
  expect(airChunk).toContain('color = mistLight(color, world, eye, reach, airColor, solid, sea);')
  expect(airChunk).toContain('vec3 skyMist(vec3 color, vec3 view)')
})

test('the ultra pipeline thins far air aloft and mists the sky line like the standard one', async () => {
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  expect(ultra).toContain('lens.airAloft.value = this.air.aloft')
  expect(ultra).toContain('skyMist(color, view.xyz / view.w)')
})

test('mist over the open sky leaves dust and spray in front of it alone', async () => {
  for (const name of ['cinema', 'ultra']) {
    const source = await Bun.file(new URL(`./${name}.ts`, import.meta.url)).text()
    expect(source).toMatch(
      /mix\(color, skyMist\(color, (seat|view\.xyz \/ view\.w)\), .*1\.0 - solid\)/,
    )
  }
})

test('mist over open water is thinner and no brighter than the air, so the sea keeps a horizon line', () => {
  expect(mistLook.seaCeiling).toBeLessThan(mistLook.ceiling)
  expect(mistLook.seaLift).toBeLessThan(mistLook.lift)
  expect(mistLook.seaLift).toBeLessThanOrEqual(1)
  expect(mistLook.seaLevel[1]).toBeLessThan(mistLook.top)
  expect(airChunk).toContain('float sea = step(1.001, mirrored)')
})

test('the beam pattern covers the road from where the lamp cone first touches it, so no raw strip shows in front of the car', () => {
  const lowestLamp = 0.3
  expect(headBeam.near).toBeLessThan(lowestLamp / Math.tan(headBeam.angle) / 2)
})

test('the lamps stay level with the road when braking pushes the nose down', () => {
  const height = 0.65
  const wheelbase = 2.5
  const dive = (1.5 * Math.PI) / 180
  const wheels = [true, true, false, false].map((front) => ({
    front,
    offset: ((front ? 1 : -1) * Math.tan(dive) * wheelbase) / 2,
  }))
  const light = (tilt: number) =>
    lowBeam(0, tilt - Math.atan(height / 15), 1) / (15 * 15 + height * height)
  const levelled = dive - Math.atan(noseDive(wheels, wheelbase))
  expect(light(dive)).toBeGreaterThan(light(0) * 4)
  expect(light(levelled)).toBeCloseTo(light(0), 6)
  expect(noseDive([], wheelbase)).toBe(0)
})

test('contact shading places each point at the depth pixel it read, so a flat road never stripes', () => {
  expect(depthSpot).toContain('floor(uv * size) + 0.5')
  const height = 1.5
  const focal = 1.4
  const rows = 540
  const centre = (row: number) => (row + 0.5) / rows
  const depthAt = (row: number) => (height * focal) / Math.abs(centre(row) * 2 - 1)
  const above = (at: number, row: number) => height - (depthAt(row) * Math.abs(at * 2 - 1)) / focal
  for (let half = 10; half < 120; half++) {
    const corner = (half * 2 + 1) / rows
    const row = Math.floor(corner * rows)
    expect(Math.abs(above(corner, row))).toBeGreaterThan(1e-4)
    expect(above(centre(row), row)).toBeCloseTo(0, 9)
  }
})

const punch = (() => {
  const body = dayChunk
    .slice(dayChunk.indexOf('{') + 1, dayChunk.lastIndexOf('}'))
    .replaceAll('float ', 'let ')
  const run = new Function(
    'shown',
    'day',
    'toe',
    `const { max, min } = Math
    const vec3 = (...parts) => parts
    const smoothstep = (from, to, value) => {
      const amount = min(1, max(0, (value - from) / (to - from)))
      return amount * amount * (3 - 2 * amount)
    }
    ${body}`,
  ) as (shown: { r: number; g: number; b: number }, day: number, toe: number) => number[]
  return ([r = 0, g = 0, b = 0]: number[], day: number, toe = 0) => run({ r, g, b }, day, toe)
})()

test('the daytime punch leaves night alone', () => {
  for (const color of [
    [0.1, 0.12, 0.11],
    [0.5, 0.3, 0.2],
  ])
    for (const [index, value] of punch(color, 0).entries())
      expect(value).toBeCloseTo(color[index] ?? 0, 9)
})

test('by day greens gain colour and greys stay grey', () => {
  const grass = [0.4, 0.48, 0.32]
  expect(saturation(punch(grass, 1))).toBeGreaterThan(saturation(grass) * 1.1)
  const road = [0.4, 0.4, 0.39]
  expect(saturation(punch(road, 1))).toBeLessThan(saturation(road) * 1.15)
})

test('day deepens shade most at noon, less at golden hour and never at night, without reaching black', () => {
  const noon = dayToe({ day: 1, veil: 0, noon: 1 })
  const golden = dayToe({ day: 1, veil: 0, noon: 0 })
  expect(noon).toBeGreaterThan(golden)
  expect(golden).toBeGreaterThan(0)
  expect(dayToe({ day: 0, veil: 0, noon: 1 })).toBe(0)
  const level = (color: number[]) => (color[0] ?? 0) + (color[1] ?? 0) + (color[2] ?? 0)
  const shade = [0.15, 0.15, 0.14]
  const sunlit = [0.4, 0.37, 0.28]
  expect(level(punch(shade, 1, noon))).toBeLessThan(level(punch(shade, 1)) * 0.85)
  expect(level(punch(sunlit, 1, noon))).toBeCloseTo(level(punch(sunlit, 1)), 9)
  expect(Math.min(...punch(gradeColor([0, 0, 0]), 1, noon))).toBeGreaterThan(6 / 255)
  const steps = Array.from({ length: 40 }, (_, step) =>
    level(punch(Array(3).fill(step / 100), 1, noon)),
  )
  for (const [step, value] of steps.entries())
    if (step) expect(value).toBeGreaterThan(steps[step - 1] ?? 0)
})

test('the midday leaf grade leaves warm white lines and pale asphalt alone', () => {
  const [from, to] = noonGrade.leafLead
  const share = (r: number, g: number) => Math.min(1, Math.max(0, (g / r - from) / (to - from)))
  expect(share(214 / 255, 202 / 255)).toBe(0)
  expect(share(175 / 255, 154 / 255)).toBe(0)
  expect(share(0.38, 0.5)).toBe(1)
  expect(share(0.29, 0.36)).toBe(1)
})
