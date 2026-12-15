import { expect, test } from 'bun:test'
import { RoadFilm } from './road-film'
import { defaults } from './world'

test('standing water drains before the remaining film evaporates and cold fog prolongs drying', () => {
  const dry = new RoadFilm({ ...defaults, weather: 'storm' })
  const fog = new RoadFilm({ ...defaults, weather: 'storm' })
  expect(dry.level).toBeLessThan(1)
  dry.advance(defaults, 120)
  fog.advance({ ...defaults, weather: 'fog' }, 120)
  expect(dry.level).toBeGreaterThan(1)
  expect(dry.wetness).toBeGreaterThan(0)
  expect(fog.wetness).toBeGreaterThan(dry.wetness)
  expect(fog.residualGrip).toBeLessThan(dry.residualGrip)
  dry.advance(defaults, 80)
  expect(dry.wetness).toBe(0)
  expect(dry.residualGrip).toBe(1)
  dry.advance({ ...defaults, weather: 'rain' }, 1)
  expect(dry.wetness).toBe(1)
  expect(dry.level).toBeLessThan(1)
})
