import { describe, expect, test } from 'bun:test'
import { stillPlume, wheelPlume } from './effects'
import { surfaceGrip } from './grip'
import { filmLayout, filmSoak, RoadFilm, rainFalling } from './road-film'
import { wakeStrength } from './wake'
import { defaults, type Settings } from './world'

function drive(film: RoadFilm, settings: Settings, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) film.advance(settings, 1 / 60)
}

function spray(film: RoadFilm, settings: Settings) {
  const puddle = film.level < 1 ? 1 - film.level : 0
  const wake = wakeStrength(30, film.wetness, true, puddle, rainFalling(settings.weather))
  const plume = wheelPlume(
    stillPlume(),
    { onRoad: true, sand: false, slip: 0, locked: false, puddle, contact: true },
    30,
    {
      wet: film.damp,
      snowy: false,
      wading: false,
      cover: 0,
      tyres: 0,
      damp: film.wetness,
      raining: rainFalling(settings.weather),
    },
  )
  return Math.max(wake, plume.kind === 'spray' ? plume.strength : 0)
}

function roadGrip(film: RoadFilm, settings: Settings) {
  return surfaceGrip(settings, true) * film.gripFactor(settings.weather)
}

describe('road film after a weather change', () => {
  test.each([
    ['rain', 'overcast'],
    ['storm', 'clear'],
    ['rain', 'fog'],
  ] as const)(
    '%s to %s is dry within 5 s, fading rather than snapping, with no plume once dry',
    (from, to) => {
      const film = new RoadFilm({ ...defaults, weather: from })
      const wet = { ...defaults, weather: from }
      const dry = { ...defaults, weather: to }
      expect(film.wetness).toBe(1)
      expect(film.level).toBeLessThan(1)
      const soaked = roadGrip(film, wet)
      drive(film, dry, 1.5)
      expect(film.wetness).toBeGreaterThan(0.3)
      expect(film.wetness).toBeLessThan(0.9)
      expect(roadGrip(film, dry)).toBeGreaterThan(soaked)
      drive(film, dry, 3.5)
      expect(film.wetness).toBe(0)
      expect(film.level).toBe(2)
      expect(film.settled).toBe(true)
      expect(roadGrip(film, dry)).toBeCloseTo(surfaceGrip(dry, true), 6)
      expect(spray(film, dry)).toBeLessThan(0.02)
    },
  )

  test('clear to rain soaks the road over a shower rather than a frame and grips like the rain once wet', () => {
    const film = new RoadFilm(defaults)
    const rain = { ...defaults, weather: 'rain' as const }
    film.advance(rain, 0)
    expect(film.wetness).toBe(0)
    expect(roadGrip(film, rain)).toBeCloseTo(surfaceGrip(defaults, true), 6)
    drive(film, rain, 1)
    expect(film.wetness).toBeGreaterThan(0)
    expect(film.wetness).toBeLessThan(0.1)
    drive(film, rain, filmSoak * 0.4)
    expect(film.wetness).toBeGreaterThan(0.3)
    expect(film.wetness).toBeLessThan(0.6)
    drive(film, rain, filmSoak)
    expect(film.wetness).toBe(1)
    expect(film.level).toBeLessThan(1)
    expect(roadGrip(film, rain)).toBeCloseTo(surfaceGrip(rain, true), 6)
    expect(spray(film, rain)).toBeGreaterThan(0.5)
  })

  test('while drying without rain falling, a damp road gives only a faint mist', () => {
    const film = new RoadFilm({ ...defaults, weather: 'storm' })
    const raining = spray(film, { ...defaults, weather: 'storm' })
    drive(film, defaults, 2.4)
    expect(film.damp).toBe(true)
    const puddle = film.level < 1 ? 1 - film.level : 0
    expect(puddle).toBe(0)
    expect(spray(film, defaults)).toBeLessThan(raining * 0.2)
  })

  test('snow on the ground leaves no film at all', () => {
    const film = new RoadFilm({ ...defaults, weather: 'rain' })
    film.advance({ ...defaults, landscape: 'alpine', season: 'winter', weather: 'storm' }, 1 / 60)
    expect(film.wetness).toBe(0)
    expect(film.level).toBe(2)
  })
})

test('a road soaks slower than it dries', () => {
  expect(filmSoak).toBeGreaterThan(filmLayout.fade * 3)
})
