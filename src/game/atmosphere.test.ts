import { expect, test } from 'bun:test'
import { Color, ShaderChunk, Vector3 } from 'three'
import {
  aired,
  airScatter,
  atmosphereProfile,
  bounceLevel,
  cycleStage,
  dayCycle,
  fillColor,
  fogCover,
  fogReach,
  lightBalance,
  mistBanks,
  noonWeight,
  overcastGrade,
  phaseAir,
  rainAir,
  reflectionLevel,
  reflectionSize,
  scatteredFog,
  scatterFor,
  sunElevation,
} from './atmosphere'
import { rainLook, rainShare } from './grade'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { defaults, type Settings } from './world'

const stock = { ...defaults, landscape: 'jungle' as const }

const level = (color: Color) => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b

function keyToFill(settings: typeof defaults) {
  const profile = atmosphereProfile(settings)
  const sun = new Color(profile.sun)
  const key = profile.sunlight * sunElevation(profile.sunHeight) * level(sun)
  return key / (profile.fill * lightBalance.fillLevel)
}

test('clear midday sun outweighs the sky fill five to fifteen times, so shadows read deep', () => {
  const ratio = keyToFill({ ...stock, daylight: 'day', weather: 'clear' })
  expect(ratio).toBeGreaterThan(5)
  expect(ratio).toBeLessThan(15)
})

test('cloud cover hands the lighting from the sun to the sky', () => {
  for (const weather of ['overcast', 'rain', 'storm', 'fog'] as const)
    expect(keyToFill({ ...stock, daylight: 'day', weather })).toBeLessThan(0.5)
})

test('moonlight is a cool key over a dimmer fill and stays far below daylight', () => {
  const night = atmosphereProfile({ ...stock, daylight: 'night' })
  const day = atmosphereProfile({ ...stock, daylight: 'day' })
  const moon = new Color(night.sun)
  expect(moon.b).toBeGreaterThan(moon.r)
  expect(night.moon).toBe(1)
  expect(day.moon).toBe(0)
  expect(night.sunlight).toBeLessThan(day.sunlight * 0.5)
  const ratio = keyToFill({ ...stock, daylight: 'night' })
  expect(ratio).toBeGreaterThan(1.2)
  expect(ratio).toBeLessThan(8)
})

test('a low sun is warmer and lower than the midday sun', () => {
  const day = atmosphereProfile({ ...stock, daylight: 'day' })
  for (const daylight of ['dawn', 'sunset', 'dusk'] as const) {
    const low = atmosphereProfile({ ...stock, daylight })
    const sun = new Color(low.sun)
    expect(sunElevation(low.sunHeight)).toBeLessThan(0.25)
    expect(sun.r / sun.b).toBeGreaterThan(new Color(day.sun).r / new Color(day.sun).b)
  }
})

test('sky fill keeps the hue of the sky at one brightness', () => {
  const tone = new Color()
  for (const daylight of ['dawn', 'day', 'sunset', 'dusk', 'night'] as const) {
    const profile = atmosphereProfile({ ...stock, daylight })
    fillColor(tone, profile.skyFill)
    expect(level(tone)).toBeCloseTo(lightBalance.fillLevel, 1)
  }
  fillColor(tone, atmosphereProfile({ ...stock, daylight: 'day' }).skyFill)
  expect(tone.b).toBeGreaterThan(tone.r)
})

test('sunlit ground throws more light back up than shaded ground', () => {
  const day = atmosphereProfile({ ...stock, daylight: 'day' })
  const overcast = atmosphereProfile({ ...stock, daylight: 'day', weather: 'overcast' })
  expect(bounceLevel(day)).toBeGreaterThan(bounceLevel(overcast) * 2)
  expect(bounceLevel(overcast)).toBeGreaterThan(lightBalance.bounce)
  expect(bounceLevel({ sunlight: 0, sunHeight: 100, fill: 1 })).toBeCloseTo(lightBalance.bounce, 9)
})

test('clear air scatters blue first and thick weather scatters every colour alike', () => {
  const clear = scatterFor(
    atmosphereProfile({ season: defaults.season, weather: defaults.weather, daylight: 'day' }).fog,
    new Vector3(),
  ).toArray()
  expect(clear).toEqual([...airScatter.clear])
  expect(clear[2]).toBeGreaterThan(clear[1])
  expect(clear[1]).toBeGreaterThan(clear[0])
  const stock = { season: defaults.season, daylight: defaults.daylight }
  const fog = scatterFor(atmosphereProfile({ ...stock, weather: 'fog' }).fog, new Vector3())
  expect(fog.toArray()).toEqual([1, 1, 1])
  const rain = scatterFor(atmosphereProfile({ ...stock, weather: 'rain' }).fog, new Vector3())
  expect(rain.toArray()).toEqual([1, 1, 1])
})

test('distance fog is patched once and leaves linear fog a single shade', () => {
  const original = ShaderChunk.fog_fragment
  const scattered = scatteredFog(original)
  expect(scattered).not.toBe(original)
  expect(scattered).toContain('vec3 fogFactor = min( 1.0 - exp(')
  expect(scattered).toContain('* fogSpread )')
  expect(scattered).toContain('vec3 fogFactor = vec3( smoothstep( fogNear, fogFar, vFogDepth ) );')
  expect(scattered).not.toContain('float fogFactor')
  expect(scatteredFog(scattered)).toBe(scattered)
})

test('clear air leaves distant land part lit while thick weather may hide it fully', () => {
  const scattered = scatteredFog(ShaderChunk.fog_fragment)
  expect(airScatter.ceiling).toBeGreaterThan(0.2)
  expect(airScatter.ceiling).toBeLessThan(0.7)
  expect(scattered).toContain(`vec3( mix( ${airScatter.ceiling.toFixed(2)}, 1.0, smoothstep(`)
})

test('a clear dusk sky lights the land about as much as an overcast dusk while night stays far darker', () => {
  const stock = { season: defaults.season, daylight: 'dusk' as const }
  const clear = atmosphereProfile({ ...stock, weather: 'clear' }).fill
  const overcast = atmosphereProfile({ ...stock, weather: 'overcast' }).fill
  const night = atmosphereProfile({ ...stock, weather: 'clear', daylight: 'night' }).fill
  expect(clear).toBeGreaterThan(overcast * 0.9)
  expect(night).toBeLessThan(clear / 5)
})

test('weather changes visibility and direct light rather than only recoloring the sky', () => {
  const clear = atmosphereProfile(defaults)
  const fog = atmosphereProfile({ ...stock, weather: 'fog' })
  const rain = atmosphereProfile({ ...stock, weather: 'rain' })
  expect(fog.fog).toBeGreaterThan(clear.fog * 5)
  expect(rain.sunlight).toBeLessThan(clear.sunlight)
  expect(rain.wet).toBe(true)
  expect(fog.wet).toBe(false)
})

test('winter precipitation becomes snow and night preserves reduced exposure', () => {
  const snow = atmosphereProfile({
    ...defaults,
    landscape: 'alpine',
    season: 'winter',
    weather: 'rain',
  })
  expect(snow.snow).toBe(true)
  expect(snow.wet).toBe(false)
  expect(atmosphereProfile({ ...stock, daylight: 'night' }).exposure).toBeLessThan(
    atmosphereProfile(defaults).exposure,
  )
})

test('dawn and dusk sit between daylight and night', () => {
  const day = atmosphereProfile(defaults)
  const dawn = atmosphereProfile({ ...stock, daylight: 'dawn' })
  const dusk = atmosphereProfile({ ...stock, daylight: 'dusk' })
  const night = atmosphereProfile({ ...stock, daylight: 'night' })
  expect(dawn.sunlight).toBeLessThan(day.sunlight)
  expect(dawn.sunlight).toBeGreaterThan(dusk.sunlight)
  expect(dusk.ambient).toBeGreaterThan(night.ambient)
  expect(dusk.stars).toBeGreaterThan(0)
  expect(dusk.stars).toBeLessThan(night.stars)
  expect(dawn.night).toBe(0)
  expect(dusk.night).toBe(1)
  expect(dawn.sunHeight).toBeLessThan(day.sunHeight)
})

test('a storm is darker, wetter and foggier than rain', () => {
  const rain = atmosphereProfile({ ...stock, weather: 'rain' })
  const storm = atmosphereProfile({ ...stock, weather: 'storm' })
  expect(storm.fill).toBeLessThan(rain.fill)
  expect(storm.fog).toBeGreaterThan(rain.fog)
  expect(storm.wet).toBe(true)
  expect(storm.downpour).toBe(1)
  expect(rain.downpour).toBe(0)
  expect(atmosphereProfile({ ...defaults, weather: 'storm', season: 'winter' }).snow).toBe(true)
  expect(atmosphereProfile({ ...stock, weather: 'storm', season: 'winter' }).wet).toBe(true)
})

test('the live sky passes through every phase and never jumps', () => {
  const settings = { ...stock, daylight: 'cycle' as const }
  const seen = new Set<string>()
  let previous = atmosphereProfile(settings, 0)
  for (let clock = 0; clock <= dayCycle.seconds; clock += 0.5) {
    const stage = cycleStage(clock)
    seen.add(stage.from)
    expect(stage.blend).toBeGreaterThanOrEqual(0)
    expect(stage.blend).toBeLessThanOrEqual(1)
    const profile = atmosphereProfile(settings, clock)
    expect(Math.abs(profile.sunlight - previous.sunlight)).toBeLessThan(0.05)
    expect(Math.abs(profile.ambient - previous.ambient)).toBeLessThan(0.05)
    expect(Math.abs(profile.sunHeight - previous.sunHeight)).toBeLessThan(2.5)
    expect(profile.sky).toMatch(/^#[0-9a-f]{6}$/)
    previous = profile
  }
  expect([...seen].sort()).toEqual(['dawn', 'day', 'dusk', 'night', 'sunset'])
  const wrapped = atmosphereProfile(settings, dayCycle.seconds * 3 + 40)
  expect(wrapped).toEqual(atmosphereProfile(settings, 40))
})

test('a fixed time of day ignores the clock', () => {
  expect(atmosphereProfile(defaults, 500)).toEqual(atmosphereProfile(defaults, 0))
})

test('a software renderer keeps its first reflection map and only scales its brightness', () => {
  const day = atmosphereProfile({ ...stock, daylight: 'day' }).ambient
  const night = atmosphereProfile({ ...stock, daylight: 'night' }).ambient
  expect(reflectionLevel(day, day)).toBe(1)
  expect(reflectionLevel(night, day)).toBeCloseTo(night / day, 9)
  expect(reflectionLevel(night, day)).toBeLessThan(0.6)
  expect(reflectionLevel(day, night)).toBeGreaterThan(1.5)
  expect(reflectionLevel(1000, 1)).toBe(8)
  expect(reflectionLevel(0, 1)).toBe(0.05)
  expect(reflectionLevel(1, 0)).toBe(1)
  expect(reflectionSize.coarse * 4).toBeLessThanOrEqual(reflectionSize.full)
})

test('a landscape can soften its air while the sun is low and keeps it otherwise', () => {
  const { air } = landscapeProfiles.fjord
  expect(air?.low).toBeDefined()
  for (const phase of ['dawn', 'sunset', 'dusk'] as const)
    expect(phaseAir(air, phase)?.haze).toBe(air?.low?.haze)
  expect(phaseAir(air, 'day')).toBe(air)
  expect(air?.night).toEqual({ clearShade: 1 })
  for (const landscape of landscapeIds)
    if (!landscapeProfiles[landscape].air?.low)
      expect(phaseAir(landscapeProfiles[landscape].air, 'sunset')).toBe(
        landscapeProfiles[landscape].air,
      )
  const sunset = atmosphereProfile({ ...stock, landscape: 'fjord', daylight: 'sunset' })
  const day = atmosphereProfile({ ...stock, landscape: 'fjord', daylight: 'day' })
  const warm = (color: string) => new Color(color).r - new Color(color).b
  expect(warm(sunset.horizon)).toBeGreaterThan(warm(day.horizon))
  const cycling = { ...stock, landscape: 'fjord' as const, daylight: 'cycle' as const }
  let before = atmosphereProfile(cycling, 0)
  for (let clock = 0.5; clock <= dayCycle.seconds; clock += 0.5) {
    const next = atmosphereProfile(cycling, clock)
    expect(Math.abs(next.fog - before.fog)).toBeLessThan(0.00005)
    expect(Math.abs(next.sunlight - before.sunlight)).toBeLessThan(0.05)
    before = next
  }
})

test('a landscape can lift its air at night only, and the night cycles in smoothly', () => {
  const air = { ambient: 1.2, night: { ambient: 2, sunlight: 1.5 } }
  expect(phaseAir(air, 'night')?.ambient).toBe(2)
  for (const phase of ['dawn', 'day', 'sunset', 'dusk'] as const)
    expect(phaseAir(air, phase)).toBe(air)
  for (const landscape of landscapeIds)
    if (!landscapeProfiles[landscape].air?.night)
      expect(phaseAir(landscapeProfiles[landscape].air, 'night')).toBe(
        landscapeProfiles[landscape].air,
      )
  const asking = landscapeIds.filter((landscape) => landscapeProfiles[landscape].air?.night)
  expect([...asking].sort()).toEqual(['fjord', 'forest', 'highlands'])
  const night = atmosphereProfile({ ...stock, landscape: 'highlands', daylight: 'night' })
  const plain = atmosphereProfile({ ...stock, landscape: 'jungle', daylight: 'night' })
  expect(night.fill).toBeGreaterThan(plain.fill)
  const cycling = { ...stock, landscape: 'highlands' as const, daylight: 'cycle' as const }
  let before = atmosphereProfile(cycling, 0)
  for (let clock = 0.5; clock <= dayCycle.seconds; clock += 0.5) {
    const next = atmosphereProfile(cycling, clock)
    expect(Math.abs(next.fill - before.fill)).toBeLessThan(0.05)
    expect(Math.abs(next.ambient - before.ambient)).toBeLessThan(0.05)
    expect(Math.abs(next.sunlight - before.sunlight)).toBeLessThan(0.05)
    before = next
  }
})

test('the grade applies under a clear high sun and, at a share, under daytime cloud and rain, never at low sun, night or in fog', () => {
  const weight = (daylight: string, weather: string) =>
    noonWeight(atmosphereProfile({ ...defaults, daylight, weather } as typeof defaults, 0))
  expect(weight('day', 'clear')).toBe(1)
  for (const daylight of ['dawn', 'sunset', 'dusk', 'night'])
    expect(weight(daylight, 'clear')).toBe(0)
  for (const weather of ['overcast', 'rain', 'storm']) {
    expect(weight('day', weather)).toBeGreaterThanOrEqual(overcastGrade * 0.9)
    expect(weight('day', weather)).toBeLessThan(1)
    expect(weight('night', weather)).toBe(0)
  }
  expect(weight('day', 'fog')).toBe(0)
})

test('mist banks gather in damp and low-sun air and stay out of clear day and fog', () => {
  const mist = (daylight: Settings['daylight'], weather: Settings['weather']) =>
    atmosphereProfile({ ...defaults, daylight, weather }).mist
  expect(mist('day', 'clear')).toBe(0)
  expect(mist('day', 'fog')).toBe(0)
  expect(mist('day', 'overcast')).toBe(mistBanks.overcast)
  expect(mist('day', 'rain')).toBeGreaterThan(mist('day', 'overcast'))
  expect(mist('dawn', 'clear')).toBeGreaterThan(mist('dusk', 'clear'))
  expect(mist('dusk', 'clear')).toBeGreaterThan(mist('sunset', 'clear'))
  expect(mist('night', 'overcast')).toBeLessThan(mist('day', 'overcast'))
})

test('clear shade darkens only the shade under a clear sky, never the sun or a covered sky', () => {
  const clear = atmosphereProfile({ ...stock, daylight: 'day' })
  const bare = aired(clear, { ambient: 1.1 })
  const deep = aired(clear, { ambient: 1.1, clearShade: 0.5 })
  expect(deep.fill).toBeCloseTo(bare.fill * (1 - 0.5 * (1 - clear.veil)), 9)
  expect(deep.sunlight).toBe(bare.sunlight)
  const covered = { ...clear, veil: 1 as const }
  expect(aired(covered, { clearShade: 0.5 }).fill).toBe(covered.fill)
})

test('rain hides the distance in every landscape and a storm hides more, while snow keeps its own air', () => {
  for (const landscape of landscapeIds)
    for (const daylight of ['day', 'dusk'] as const) {
      const scene = { ...stock, landscape, daylight, season: 'summer' as const }
      const rain = atmosphereProfile({ ...scene, weather: 'rain' })
      const storm = atmosphereProfile({ ...scene, weather: 'storm' })
      expect(rain.gloom).toBe(1)
      expect(rain.fog).toBeGreaterThanOrEqual(rainAir.haze)
      expect(storm.fog).toBeGreaterThanOrEqual(rainAir.downpour)
      expect(atmosphereProfile({ ...scene, weather: 'clear' }).gloom).toBe(0)
      const cold = atmosphereProfile({ ...scene, season: 'winter', weather: 'rain' })
      expect(cold.gloom).toBe(cold.snow ? 0 : 1)
    }
})

test('rain softens the grade and dry weather leaves it alone', () => {
  for (const look of ['contrast', 'saturation', 'noon', 'toe', 'day'] as const) {
    expect(rainShare(look, 0)).toBe(1)
    expect(rainShare(look, 1)).toBeLessThan(1)
    expect(rainShare(look, 1)).toBeGreaterThan(0)
  }
  expect(rainShare('saturation', 1)).toBeCloseTo(rainLook.saturation, 6)
})

test('fog hides bushes only where the air grows thick enough to swallow them', () => {
  for (const density of [0, 0.0003, airScatter.from, 0.002])
    expect(fogReach(density)).toBe(Number.POSITIVE_INFINITY)
  for (const density of [0.0026, airScatter.to, 0.006]) {
    const reach = fogReach(density)
    expect(reach * density).toBeCloseTo(fogCover.depth, 9)
    expect(Math.exp(-((reach * density) ** 2))).toBeLessThan(0.005)
  }
})
