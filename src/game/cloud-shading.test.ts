import { expect, test } from 'bun:test'
import { atmosphereProfile } from './atmosphere'
import { cloudShading, skyAir } from './cinema'
import { defaults } from './world'

function shading(weather: 'clear' | 'overcast' | 'rain' | 'storm') {
  const profile = atmosphereProfile({ ...defaults, daylight: 'day', weather } as typeof defaults, 0)
  const air = skyAir()
  air.sunColor.setScalar(1)
  air.clouds = profile.clouds
  air.veil = profile.veil
  return cloudShading(air).clone()
}

test('cloud shadows follow the weather: sparse and light under a clear sky, faint and even under cloud', () => {
  const clear = shading('clear')
  const overcast = shading('overcast')
  expect(clear.x).toBe(0.5)
  expect(clear.y).toBeGreaterThan(0.3)
  expect(overcast.x).toBe(1)
  expect(overcast.y).toBeLessThan(clear.y * 0.2)
  expect(shading('rain').y).toBe(0)
  expect(shading('storm').y).toBe(0)
})
