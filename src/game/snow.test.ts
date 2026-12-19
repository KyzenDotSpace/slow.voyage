import { expect, test } from 'bun:test'
import { atmosphereProfile } from './atmosphere'
import { cleanDirt, stepDirt, stillConditions, surveyGround } from './dirt'
import { surfaceGrip } from './grip'
import { landscapeProfiles } from './landscapes'
import { RoadFilm } from './road-film'
import { insectWarmth, snowCover, snowLies, snowPack } from './snow'
import { defaults, type Settings } from './world'

test('winter storms are liquid in the jungle and deposit snow on the alpine pass', () => {
  const alpine: Settings = { ...defaults, landscape: 'alpine', season: 'winter', weather: 'storm' }
  const jungle: Settings = { ...alpine, landscape: 'jungle' }
  expect(atmosphereProfile(jungle)).toMatchObject({ snow: false, wet: true })
  expect(atmosphereProfile(alpine)).toMatchObject({ snow: true, wet: false })
  expect(snowPack(jungle)).toBe(0)
  expect(surfaceGrip(alpine, true)).toBeLessThan(surfaceGrip(jungle, true))
  expect(surfaceGrip(alpine, true)).toBeLessThan(surfaceGrip({ ...alpine, weather: 'clear' }, true))
})

test('every system agrees on one rule for whether rain falls as snow and snow lies', () => {
  const daylights = ['dawn', 'day', 'sunset', 'dusk', 'night'] as const
  const weathers = ['clear', 'overcast', 'rain', 'storm', 'fog'] as const
  for (const landscape of Object.keys(landscapeProfiles) as Settings['landscape'][])
    for (const season of ['summer', 'autumn', 'winter'] as const)
      for (const daylight of daylights)
        for (const weather of weathers) {
          const settings: Settings = { ...defaults, landscape, season, daylight, weather }
          const snowy = snowLies(settings)
          const raining = weather === 'rain' || weather === 'storm'
          expect(atmosphereProfile(settings)).toMatchObject({
            snow: raining && snowy,
            wet: raining && !snowy,
          })
          expect(new RoadFilm(settings).wetness).toBe(raining && !snowy ? 1 : 0)
          expect(snowCover(settings) > 0).toBe(snowy)
          const plain = { ...settings, season: 'summer' as const }
          if (!snowy) expect(surfaceGrip(settings, true)).toBe(surfaceGrip(plain, true))
          const wheels = [{ contact: true, onRoad: true, sand: false, slip: 0, puddle: 0 }]
          expect(surveyGround(stillConditions(), wheels, 20, 0, 0, 0, settings).snow).toBe(snowy)
        }
})

test('a warm winter rain in the jungle or canyon rinses the car and keeps the insects singing', () => {
  for (const landscape of ['jungle', 'canyon'] as const) {
    const settings: Settings = { ...defaults, landscape, season: 'winter', weather: 'rain' }
    expect(snowLies(settings)).toBe(false)
    const wheels = [{ contact: true, onRoad: true, sand: false, slip: 0, puddle: 0 }]
    const conditions = surveyGround(stillConditions(), wheels, 20, 0, 0, 0, settings)
    const state = { ...cleanDirt(), dust: 0.6, spatter: 0.4 }
    for (let step = 0; step < 300; step++) stepDirt(state, conditions, 1 / 30)
    expect(state.dust).toBeLessThan(0.6)
  }
  const jungle: Settings = { ...defaults, landscape: 'jungle', season: 'winter', daylight: 'dusk' }
  expect(insectWarmth(jungle)).toBeGreaterThan(0.8)
  expect(insectWarmth({ ...jungle, landscape: 'alpine' })).toBe(0)
})
