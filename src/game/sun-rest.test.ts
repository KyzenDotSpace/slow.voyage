import { expect, test } from 'bun:test'
import { Color, DirectionalLight, Vector3 } from 'three'
import { atmosphereProfile, lightSun } from './atmosphere'
import { shaftsGlow, skyAir } from './cinema'
import type { Daylight, Weather } from './world'

const lights: Daylight[] = ['dawn', 'day', 'sunset', 'dusk', 'night']
const profile = (weather: Weather, daylight: Daylight) =>
  atmosphereProfile({ season: 'summer', weather, daylight })

function airUnder(sun: DirectionalLight, height = 0.6) {
  const air = skyAir()
  air.sunColor.copy(sun.color).multiplyScalar(sun.intensity * 0.14)
  air.sunDirection.copy(new Vector3(0.5, height, 0.5).normalize())
  return air
}

test('the sun shadow map and the shafts rest in rain, storm and fog, at every hour', () => {
  for (const weather of ['rain', 'storm', 'fog'] as const)
    for (const daylight of lights) {
      const sun = new DirectionalLight()
      lightSun(sun, profile(weather, daylight))
      expect(sun.intensity).toBe(0)
      expect(sun.shadow.autoUpdate).toBe(false)
      expect(shaftsGlow(airUnder(sun))).toBe(false)
    }
})

test('they work under a clear or overcast sky, at every hour', () => {
  for (const weather of ['clear', 'overcast'] as const)
    for (const daylight of lights) {
      const sun = new DirectionalLight()
      lightSun(sun, profile(weather, daylight))
      expect(sun.shadow.autoUpdate).toBe(true)
      expect(shaftsGlow(airUnder(sun))).toBe(true)
    }
})

test('they come back in the same step as the faintest sun after rain', () => {
  const sun = new DirectionalLight()
  lightSun(sun, profile('rain', 'day'))
  expect(sun.shadow.autoUpdate).toBe(false)
  lightSun(sun, { sun: '#ffffff', sunlight: 0.001 })
  expect(sun.shadow.autoUpdate).toBe(true)
  expect(shaftsGlow(airUnder(sun))).toBe(true)
  lightSun(sun, profile('clear', 'day'))
  expect(sun.shadow.autoUpdate).toBe(true)
  expect(shaftsGlow(airUnder(sun))).toBe(true)
})

test('the sun keeps casting shadows while it rests, so no material has to be rebuilt', () => {
  const sun = new DirectionalLight()
  sun.castShadow = true
  lightSun(sun, profile('rain', 'night'))
  expect(sun.castShadow).toBe(true)
})

test('the shafts rest once the sun is below the horizon or fully covered by a roof', () => {
  const sun = new DirectionalLight()
  lightSun(sun, profile('clear', 'day'))
  expect(shaftsGlow(airUnder(sun, 0))).toBe(false)
  const roofed = airUnder(sun)
  roofed.sunColor.copy(new Color(0, 0, 0))
  expect(shaftsGlow(roofed)).toBe(false)
})
