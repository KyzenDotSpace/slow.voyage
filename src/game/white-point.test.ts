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
    rain: [-5, -6],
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
