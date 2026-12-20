import { describe, expect, test } from 'bun:test'
import { stillPlume, wheelPlume } from './effects'
import { surfaceGrip } from './grip'
import { dryingTime, filmLayout, filmSoak, RoadFilm, rainFalling } from './road-film'
import { wakeStrength } from './wake'
import { defaults, type Settings } from './world'

function drive(film: RoadFilm, settings: Settings, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) film.advance(settings, 1 / 60)
}

function spray(film: RoadFilm, settings: Settings, puddle = film.level < 1 ? 1 - film.level : 0) {
  const wake = wakeStrength(30, film.waterHere, true, puddle, rainFalling(settings.weather))
  const plume = wheelPlume(
    stillPlume(),
    { onRoad: true, sand: false, slip: 0, locked: false, puddle, contact: true },
    30,
    {
      wet: film.wet,
      snowy: false,
      wading: false,
      cover: 0,
      tyres: 0,
      damp: film.waterHere,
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
    '%s to %s loses its spray and sheen within 10 s, then dries over a minute or so',
    (from, to) => {
      const film = new RoadFilm({ ...defaults, weather: from })
      const wet = { ...defaults, weather: from }
      const dry = { ...defaults, weather: to }
      expect(film.wetness).toBe(1)
      expect(film.look).toBe(1)
      expect(film.level).toBeLessThan(1)
      const soaked = roadGrip(film, wet)
      drive(film, dry, 1.5)
      expect(film.look).toBeLessThan(0.9)
      expect(film.look).toBeGreaterThan(0.6)
      expect(roadGrip(film, dry)).toBeGreaterThan(soaked)
      drive(film, dry, 8.5)
      expect(film.water).toBe(0)
      expect(spray(film, dry)).toBeLessThan(0.02)
      expect(film.look).toBeGreaterThan(0.3)
      expect(film.look).toBeLessThanOrEqual(filmLayout.dampLook)
      expect(film.damp).toBe(true)
      expect(film.level).toBeLessThan(2)
      const drying = dryingTime(dry)
      expect(drying).toBeGreaterThanOrEqual(60)
      expect(drying).toBeLessThanOrEqual(95)
      drive(film, dry, drying - 9.9)
      expect(film.wetness).toBe(0)
      expect(film.look).toBe(0)
      expect(film.level).toBeLessThan(2)
      drive(film, dry, drying * (filmLayout.pools - 1) + 0.1)
      expect(film.level).toBe(2)
      expect(film.settled).toBe(true)
      expect(roadGrip(film, dry)).toBeCloseTo(surfaceGrip(dry, true), 6)
    },
  )

  test('a road dries fastest in sun and slowest at night, under cloud and in the cold', () => {
    const sunny = dryingTime({ ...defaults, weather: 'clear', daylight: 'day', season: 'summer' })
    const night = dryingTime({ ...defaults, weather: 'clear', daylight: 'night', season: 'summer' })
    const dull = dryingTime({ ...defaults, weather: 'overcast', daylight: 'day', season: 'summer' })
    const bleak = dryingTime({
      ...defaults,
      weather: 'overcast',
      daylight: 'night',
      season: 'winter',
    })
    expect(sunny).toBe(60)
    expect(night).toBeGreaterThan(sunny)
    expect(dull).toBeGreaterThan(sunny)
    expect(bleak).toBeGreaterThan(Math.max(night, dull))
    expect(bleak).toBeLessThanOrEqual(95)
  })

  test('a damp road after rain grips nearly like a dry one once the water has gone', () => {
    const film = new RoadFilm({ ...defaults, weather: 'rain' })
    const dry = { ...defaults, weather: 'clear' as const }
    drive(film, dry, 10)
    expect(film.wetness).toBeGreaterThan(0.8)
    const lost = 1 - roadGrip(film, dry) / surfaceGrip(dry, true)
    expect(lost).toBeGreaterThan(0)
    expect(lost).toBeLessThan(filmLayout.loss.rain * 0.35)
  })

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
    expect(film.level).toBeLessThan(1)
    expect(spray(film, defaults, 0)).toBeLessThan(raining * 0.2)
  })

  test('snow on the ground leaves no film at all', () => {
    const film = new RoadFilm({ ...defaults, weather: 'rain' })
    film.advance({ ...defaults, landscape: 'alpine', season: 'winter', weather: 'storm' }, 1 / 60)
    expect(film.wetness).toBe(0)
    expect(film.level).toBe(2)
  })
})

test('spray drains faster than a shower soaks the road, which dries slower still', () => {
  expect(filmSoak).toBeGreaterThan(filmLayout.drain)
  expect(filmLayout.dry.sun).toBeGreaterThan(filmSoak * 3)
})
