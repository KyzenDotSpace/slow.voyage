import { describe, expect, test } from 'bun:test'
import { surfaceGrip } from './grip'
import { RoadFilm } from './road-film'
import { defaults, type Settings } from './world'

function drive(film: RoadFilm, settings: Settings, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) film.advance(settings, 1 / 60)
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
    '%s to %s is dry within 5 s, fading rather than snapping, and grips like a dry road',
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
    },
  )

  test('clear to rain wets the road within a few seconds and grips like the rain once wet', () => {
    const film = new RoadFilm(defaults)
    const rain = { ...defaults, weather: 'rain' as const }
    film.advance(rain, 0)
    expect(film.wetness).toBe(0)
    expect(roadGrip(film, rain)).toBeCloseTo(surfaceGrip(defaults, true), 6)
    drive(film, rain, 1)
    expect(film.wetness).toBeGreaterThan(0)
    expect(film.wetness).toBeLessThan(0.5)
    drive(film, rain, 3.2)
    expect(film.wetness).toBe(1)
    expect(film.level).toBeLessThan(1)
    expect(roadGrip(film, rain)).toBeCloseTo(surfaceGrip(rain, true), 6)
  })

  test('snow on the ground leaves no film at all', () => {
    const film = new RoadFilm({ ...defaults, weather: 'rain' })
    film.advance({ ...defaults, landscape: 'alpine', season: 'winter', weather: 'storm' }, 1 / 60)
    expect(film.wetness).toBe(0)
    expect(film.level).toBe(2)
  })
})
