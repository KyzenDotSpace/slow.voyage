import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { gradeColor, nightChunk, nightLook, nightWeight } from './grade'
import { dippedPattern, headBeam, highBeam, lowBeam } from './lamps'
import { landscapeIds } from './landscapes'
import { nightFilm, wetLook } from './road-surface'

const luma = ([red = 0, green = 0, blue = 0]: number[]) =>
  0.2126 * red + 0.7152 * green + 0.0722 * blue

const tone = (() => {
  const body = nightChunk
    .slice(nightChunk.indexOf('{') + 1, nightChunk.lastIndexOf('}'))
    .replaceAll('float ', 'let ')
  const run = new Function(
    'shown',
    'night',
    `const { max, min } = Math
    const vec3 = (...parts) => parts
    const mix = (from, to, share) => from + (to - from) * share
    const smoothstep = (from, to, value) => {
      const amount = min(1, max(0, (value - from) / (to - from)))
      return amount * amount * (3 - 2 * amount)
    }
    ${body}`,
  ) as (shown: { r: number; g: number; b: number }, night: number) => number[]
  return ([r = 0, g = 0, b = 0]: number[], night = 1) => run({ r, g, b }, night)
})()

const chroma = (color: number[]) => Math.max(...color) - Math.min(...color)

function road(beam: typeof lowBeam, ahead: number, aside = 0) {
  const { height } = headBeam
  const reach = Math.hypot(ahead, aside, height)
  return beam(Math.atan(aside / ahead), Math.atan(-height / ahead), 1) / reach ** 2
}

describe('the night grade', () => {
  test('does nothing until the light has gone past dusk', () => {
    expect(nightWeight(0)).toBe(0)
    expect(nightWeight(nightLook.from)).toBe(0)
    expect(nightWeight(1)).toBe(1)
    const color = [0.4, 0.3, 0.25]
    for (const [index, value] of tone(color, 0).entries())
      expect(value).toBeCloseTo(color[index] ?? 0, 9)
  })

  test('deepens the lifted black without clipping it and keeps every darker step darker', () => {
    const black = gradeColor([0, 0, 0])
    const shown = tone(black)
    expect(luma(shown)).toBeLessThan(luma(black) * 0.7)
    for (const channel of shown) expect(channel).toBeGreaterThan(2 / 255)
    let last = -1
    for (let level = 0; level <= 1; level += 1 / 64) {
      const next = luma(tone(gradeColor([level, level, level])))
      expect(next).toBeGreaterThan(last)
      last = next
    }
  })

  test('cools and calms the unlit world more than what the lamps light', () => {
    const grass = [0.1, 0.15, 0.08]
    const shown = tone(grass)
    expect(chroma(shown) / luma(shown)).toBeLessThan((chroma(grass) / luma(grass)) * 0.75)
    const grey = tone([0.12, 0.12, 0.12])
    expect(grey[2]).toBeGreaterThan((grey[0] ?? 0) * 1.1)
    const lit = [0.7, 0.72, 0.6]
    const kept = tone(lit)
    expect(luma(kept)).toBeGreaterThan(luma(lit) * 0.9)
    expect(kept[1]).toBeGreaterThan(kept[2] ?? 1)
  })

  test('keeps tail lamps and their glow on the road red', () => {
    for (const red of [
      [0.9, 0.36, 0.3],
      [0.25, 0.06, 0.06],
    ]) {
      const shown = tone(red)
      expect((shown[0] ?? 0) / (shown[1] ?? 1)).toBeGreaterThan((red[0] ?? 0) / (red[1] ?? 1))
    }
  })
})

describe('headlamps on the road', () => {
  test('the dipped beam has one hot spot and falls away steadily beyond it', () => {
    const levels = Array.from({ length: 70 }, (_, index) => road(lowBeam, index + 3))
    const top = levels.indexOf(Math.max(...levels))
    for (let index = 1; index < levels.length; index++) {
      const [before = 0, after = 0] = [levels[index - 1], levels[index]]
      if (index <= top) expect(after).toBeGreaterThanOrEqual(before)
      else expect(after).toBeLessThanOrEqual(before)
    }
    const hot = levels[top] ?? 0
    expect(road(lowBeam, 40)).toBeLessThan(hot * 0.8)
    expect(road(lowBeam, 40)).toBeGreaterThan(hot * 0.4)
    expect(road(lowBeam, 60)).toBeLessThan(hot * 0.4)
  })

  test('the hot spot stands out from the light either side of it', () => {
    const { fade, core } = dippedPattern
    const at = fade[0]
    expect(core).toBeGreaterThan(0.5)
    for (const side of [-1, 1]) {
      expect(road(lowBeam, at, side * 6)).toBeLessThan(road(lowBeam, at) * 0.6)
      expect(road(lowBeam, at, side * 6)).toBeGreaterThan(road(lowBeam, at) * 0.3)
    }
  })

  test('main beam reaches well over twice as far as dipped without outshining the hot spot', () => {
    const reach = (beam: typeof lowBeam) => {
      const hot = Math.max(...Array.from({ length: 40 }, (_, index) => road(lowBeam, index + 5)))
      let ahead = 30
      while (road(beam, ahead) > hot * 0.2) ahead += 1
      return ahead
    }
    expect(reach(highBeam)).toBeGreaterThan(reach(lowBeam) * 2.5)
    for (let ahead = 60; ahead < 260; ahead += 10)
      expect(road(highBeam, ahead)).toBeLessThan(road(lowBeam, dippedPattern.fade[0]))
  })
})

test('the wet film mirrors more only once it is dark', () => {
  expect(nightFilm(0)).toBe(1)
  expect(nightFilm(-1)).toBe(1)
  expect(nightFilm(1)).toBeCloseTo(wetLook.filmNight, 9)
  expect(nightFilm(2)).toBeCloseTo(wetLook.filmNight, 9)
  expect(nightFilm(0.4)).toBeLessThan(1.15)
  let last = 0
  for (let dim = 0; dim <= 1; dim += 0.05) {
    expect(nightFilm(dim)).toBeGreaterThanOrEqual(last)
    last = nightFilm(dim)
  }
})

test('the clear night sky rises from a faint glow at the horizon to a deep blue overhead', () => {
  for (const landscape of landscapeIds) {
    const profile = atmosphereProfile({
      daylight: 'night',
      weather: 'clear',
      season: 'summer',
      landscape,
    })
    const sky = new THREE.Color(profile.sky)
    const horizon = new THREE.Color(profile.horizon)
    expect(luma(horizon.toArray())).toBeGreaterThan(luma(sky.toArray()) * 5)
    expect(luma(horizon.toArray())).toBeLessThan(0.08)
    expect(Math.min(...sky.toArray())).toBeGreaterThan(0)
    for (const tint of [sky, horizon]) expect(tint.b).toBeGreaterThan(tint.r)
  }
})
