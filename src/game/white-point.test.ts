import { expect, test } from 'bun:test'
import { Color } from 'three'
import {
  atmosphereProfile,
  dayCycle,
  fillColor,
  lightBalance,
  noonWeight,
  sunElevation,
} from './atmosphere'
import { cinemaLook, noonGrade, skyAir } from './cinema'
import { filmDevelop, type Triple } from './film'
import { dayLook, gradeChunk, gradeColor } from './grade'
import { type Landscape, landscapeIds } from './landscapes'
import { defaults, type Settings } from './world'

type Hour = Pick<Settings, 'daylight' | 'weather'>

const luma = ([red, green, blue]: Triple) => 0.2126 * red + 0.7152 * green + 0.0722 * blue
const each = (color: Triple, change: (channel: number) => number) => color.map(change) as Triple
const bent = (color: Triple, amount: number) =>
  each(color, (channel) => channel + (channel * channel * (3 - 2 * channel) - channel) * amount)

function graded(color: Triple, white: number) {
  const shown = gradeColor(color)
  const level = luma(color)
  const tint = gradeColor([level, level, level])
  return shown.map(
    (channel, index) => channel + (luma(tint) - (tint[index] ?? 0)) * white,
  ) as Triple
}

function received(settings: Settings, clock = 0): Triple {
  const profile = atmosphereProfile(settings, clock)
  const sun = new Color(profile.sun).multiplyScalar(
    profile.sunlight * sunElevation(profile.sunHeight),
  )
  sun.add(fillColor(new Color(), profile.skyFill).multiplyScalar(profile.fill))
  return [sun.r, sun.g, sun.b]
}

function card(settings: Settings, reflectance: number, clock = 0): Triple {
  const profile = atmosphereProfile(settings, clock)
  const light = received(settings, clock)
  const film = filmDevelop(
    each(light, (channel) => (channel * reflectance) / Math.PI),
    profile.exposure,
  )
  const noon = noonWeight(profile)
  const display = bent(
    each(film, (channel) => channel ** 0.4545),
    cinemaLook.contrast + noon * noonGrade.contrast,
  )
  return bent(graded(display, profile.white), dayLook.contrast * (1 - profile.dim))
}

const smooth = (from: number, to: number, value: number) => {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

function hue([red, green, blue]: Triple) {
  const span = Math.max(red, green, blue) - Math.min(red, green, blue)
  return green >= red ? 120 + (60 * (blue - red)) / span : (60 * (green - blue)) / span
}

function leafHue(settings: Settings, leaf: Triple, sunny: boolean) {
  const profile = atmosphereProfile(settings)
  const fill = fillColor(new Color(), profile.skyFill).multiplyScalar(profile.fill)
  const light = sunny ? received(settings) : [fill.r, fill.g, fill.b]
  const film = filmDevelop(
    leaf.map((channel, index) => (channel * (light[index] ?? 0)) / Math.PI) as Triple,
    profile.exposure,
  )
  const noon = noonWeight(profile)
  const display = bent(
    each(film, (channel) => channel ** 0.4545),
    cinemaLook.contrast + noon * noonGrade.contrast,
  )
  const [red, green, blue] = display
  const { leafPale, leafFloor, leafEdge, leafLead, leafTint, leafSaturation } = noonGrade
  const share = smooth(...leafPale, green - blue) * smooth(...leafLead, green / red) * noon
  const tone = smooth(leafFloor, leafEdge, green - blue)
  const level = luma(display)
  const deep = display.map((channel, index) => {
    const tinted =
      level + (channel * (1 + ((leafTint[index] ?? 1) - 1) * tone) - level) * (1 + leafSaturation)
    return channel + (tinted - channel) * share
  }) as Triple
  return hue(bent(graded(deep, profile.white), dayLook.contrast * (1 - profile.dim)))
}

const settled = (landscape: Landscape, hour: Hour, season: Settings['season'] = 'summer') => ({
  ...defaults,
  landscape,
  season,
  ...hour,
})

const lean = ([red, green, blue]: Triple) => [
  Math.round((red - green) * 255),
  Math.round((blue - green) * 255),
]

test('white and grey cards read neutral under clear noon light in every landscape and season', () => {
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const settings = settled(landscape, { daylight: 'day', weather: 'clear' }, season)
      for (const reflectance of [0.1, 0.18, 0.35, 0.55, 0.75, 0.9])
        for (const gap of lean(card(settings, reflectance)))
          expect(Math.abs(gap)).toBeLessThanOrEqual(2)
    }
})

const leaves = {
  fresh: [0.1, 0.17, 0.04],
  dark: [0.035, 0.06, 0.022],
  dry: [0.17, 0.2, 0.07],
} as const satisfies Record<string, Triple>

const leafHues: Record<
  Landscape,
  Record<keyof typeof leaves, readonly [sun: number, shade: number]>
> = {
  highlands: { fresh: [91.5, 101.3], dark: [97.6, 124], dry: [83.2, 95.7] },
  alpine: { fresh: [91.3, 103.7], dark: [99.6, 129.6], dry: [83, 99.3] },
  desert: { fresh: [91.7, 99.6], dark: [99.5, 122.2], dry: [83.4, 93] },
  forest: { fresh: [91.9, 96.6], dark: [95.9, 113.7], dry: [83.3, 88.7] },
  canyon: { fresh: [91.4, 100.1], dark: [98.7, 123.9], dry: [83.1, 93.6] },
  fjord: { fresh: [91.6, 104.5], dark: [100.1, 129.8], dry: [83.4, 100.7] },
  jungle: { fresh: [91.5, 101], dark: [99.5, 123.7], dry: [83.2, 95.1] },
}

test('the noon light keeps the green of leaves in sun and in shade', () => {
  for (const landscape of landscapeIds) {
    const settings = settled(landscape, { daylight: 'day', weather: 'clear' })
    const loved = landscape === 'jungle' || landscape === 'forest'
    for (const kind of ['fresh', 'dark', 'dry'] as const)
      for (const [index, sunny] of [true, false].entries())
        expect(
          Math.abs(
            leafHue(settings, leaves[kind], sunny) - (leafHues[landscape][kind][index] ?? 0),
          ),
        ).toBeLessThan(loved ? 2 : 3)
  }
})

test('the clear noon sun and sky add up to white light while shade stays cool', () => {
  for (const landscape of landscapeIds) {
    const settings = settled(landscape, { daylight: 'day', weather: 'clear' })
    const [red, green, blue] = received(settings)
    expect(red / green).toBeCloseTo(1, 1)
    expect(blue / green).toBeCloseTo(1, 1)
    const profile = atmosphereProfile(settings)
    const sun = new Color(profile.sun)
    const shade = fillColor(new Color(), profile.skyFill)
    expect(sun.r).toBeGreaterThan(sun.b)
    expect(shade.b).toBeGreaterThan(shade.r)
    expect(shade.g).toBeLessThan(lightBalance.fillLevel * 1.1)
  }
})

const hours = {
  dawn: { daylight: 'dawn', weather: 'clear' },
  sunset: { daylight: 'sunset', weather: 'clear' },
  dusk: { daylight: 'dusk', weather: 'clear' },
  night: { daylight: 'night', weather: 'clear' },
  overcast: { daylight: 'day', weather: 'overcast' },
  rain: { daylight: 'day', weather: 'rain' },
  storm: { daylight: 'day', weather: 'storm' },
  fog: { daylight: 'day', weather: 'fog' },
} as const satisfies Record<string, Hour>

const leans: Record<
  Landscape,
  Record<keyof typeof hours, readonly [redOverGreen: number, blueOverGreen: number]>
> = {
  highlands: {
    dawn: [3, -9],
    sunset: [10, -17],
    dusk: [-1, -12],
    night: [-9, 12],
    overcast: [-3, -9],
    rain: [-5, -7],
    storm: [-5, -7],
    fog: [-3, -8],
  },
  alpine: {
    dawn: [13, -9],
    sunset: [24, -21],
    dusk: [0, -6],
    night: [-5, 7],
    overcast: [-3, -5],
    rain: [-4, -6],
    storm: [-5, -4],
    fog: [-3, -4],
  },
  desert: {
    dawn: [14, -11],
    sunset: [25, -21],
    dusk: [1, -8],
    night: [-3, 2],
    overcast: [0, -12],
    rain: [-1, -9],
    storm: [-2, -8],
    fog: [0, -12],
  },
  forest: {
    dawn: [7, -11],
    sunset: [15, -20],
    dusk: [2, -12],
    night: [-5, 6],
    overcast: [2, -15],
    rain: [-2, -10],
    storm: [-3, -9],
    fog: [2, -16],
  },
  canyon: {
    dawn: [15, -10],
    sunset: [26, -20],
    dusk: [1, -7],
    night: [-4, 3],
    overcast: [1, -9],
    rain: [-2, -8],
    storm: [-1, -7],
    fog: [1, -8],
  },
  fjord: {
    dawn: [14, -10],
    sunset: [24, -20],
    dusk: [0, -7],
    night: [-5, 8],
    overcast: [-5, -6],
    rain: [-5, -6],
    storm: [-5, -3],
    fog: [-4, -5],
  },
  jungle: {
    dawn: [10, -10],
    sunset: [20, -22],
    dusk: [0, -7],
    night: [-6, 8],
    overcast: [-2, -10],
    rain: [-3, -8],
    storm: [-3, -6],
    fog: [-1, -9],
  },
}

test('every other hour and weather keeps the warmth or coolness it is meant to have', () => {
  for (const landscape of landscapeIds)
    for (const hour of Object.keys(hours) as (keyof typeof hours)[]) {
      const settings = settled(landscape, hours[hour])
      expect(atmosphereProfile(settings).white).toBe(0)
      const shown = lean(card(settings, 0.75))
      for (const [index, pinned] of leans[landscape][hour].entries())
        expect(Math.abs((shown[index] ?? 0) - pinned)).toBeLessThanOrEqual(1)
    }
})

test('the white balance fades in and out of clear noon without a jump', () => {
  for (const landscape of landscapeIds) {
    const settings = { ...defaults, landscape, daylight: 'cycle' as const }
    const seen = new Set<number>()
    let before = card(settings, 0.75, 0)
    for (let clock = 0.5; clock <= dayCycle.seconds; clock += 0.5) {
      const shown = card(settings, 0.75, clock)
      for (const [index, channel] of shown.entries())
        expect(Math.abs(channel - (before[index] ?? 0))).toBeLessThan(0.02)
      seen.add(atmosphereProfile(settings, clock).white)
      before = shown
    }
    expect(Math.min(...seen)).toBe(0)
    expect(Math.max(...seen)).toBe(1)
  }
})

test('the picture shader takes the tint of the grade out by one uniform that starts at zero', () => {
  expect(skyAir().white).toBe(0)
  expect(gradeChunk).toContain('if (white <= 0.0) return shown;')
  expect(gradeChunk).toContain('return shown + (dot(tint, weights) - tint) * white;')
  expect(gradeChunk).not.toMatch(/#if|#define|\bcast\b/)
})
