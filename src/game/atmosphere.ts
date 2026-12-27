import * as THREE from 'three'
import { landscapeProfiles } from './landscapes'
import type { Air } from './scenes/scene'
import { snowLies } from './snow'
import type { Daylight, Settings, Weather } from './world'

export const sunOffset = { x: -90, z: -80 }

export function sunDirection(height: number) {
  return new THREE.Vector3(sunOffset.x, height, sunOffset.z).normalize()
}

export type DayPhase = Exclude<Daylight, 'cycle'>

const clearSkies: Record<DayPhase, string> = {
  dawn: '#5285b6',
  day: '#4d86c8',
  sunset: '#4a80b4',
  dusk: '#253358',
  night: '#080f1b',
}
const clearHorizons: Record<DayPhase, string> = {
  dawn: '#e4cdb4',
  day: '#c6dbea',
  sunset: '#e0caa0',
  dusk: '#bd8c84',
  night: '#30435e',
}
const clearClouds: Record<DayPhase, string> = {
  dawn: '#f7d9c8',
  day: '#f6f7f7',
  sunset: '#f8dfc6',
  dusk: '#8d7f93',
  night: '#35465e',
}
const lowSuns: Partial<Record<DayPhase, string>> = {
  dawn: '#ffcf9f',
  sunset: '#ffcf99',
  dusk: '#ff9c7c',
  night: '#9db8e6',
}
const dimming: Record<DayPhase, number> = { dawn: 0.12, day: 0, sunset: 0, dusk: 0.6, night: 1 }
const sunHeights: Record<DayPhase, number> = {
  dawn: 26,
  day: 110,
  sunset: 24,
  dusk: 10,
  night: 80,
}
const clearSunlight: Record<DayPhase, number> = {
  dawn: 2.6,
  day: 4.7,
  sunset: 3.4,
  dusk: 0.6,
  night: 0.7,
}
export const daylight = { sun: clearSunlight.day, sky: 1.35 }
export const lightBalance = {
  zenithShare: 0.6,
  clearZenith: 0.8,
  lowSunZenith: 0.84,
  fillLevel: 0.6,
  fillWhitening: 0.25,
  lowSunFill: '#93a59c',
  lowSunNeutral: 0.45,
  goldenFill: '#86a0c2',
  goldenNeutral: 0.6,
  bounce: 0.5,
  environment: 0.16,
}
export const clearFill: Record<DayPhase, number> = {
  dawn: 0.88,
  day: 0.45,
  sunset: 0.86,
  dusk: 2.4,
  night: 0.6,
}
export const nightAir = { ambient: 0.22 }
export const veiledSun = { overcast: 0.34, rain: 0.3, storm: 0.2, fog: 0.1 }
export const sunVeil = { clear: 0, overcast: 0.9, rain: 1, storm: 1, fog: 1 } as const
export const nightFog = '#41494f'
export const rainAir = { haze: 0.0026, downpour: 0.0044, grey: 0.55 } as const
export const fogBank = 0.009
export const openAir = { density: 0.00035, falloff: 0.001538, valley: 0 } as const
export const mistBanks = {
  overcast: 0.75,
  rain: 1,
  storm: 0.45,
  fog: 0,
  dawn: 0.7,
  dusk: 0.5,
  sunset: 0.2,
  day: 0,
  night: 0.4,
  cycle: 0,
} as const
export const valleyDecks = {
  dawn: 1,
  sunset: 0.8,
  dusk: 0.6,
  day: 0,
  night: 0,
  cycle: 0,
  clear: 0,
  overcast: 0,
  fog: 0,
  rain: 0.9,
  storm: 0.5,
  nightShare: 0.4,
} as const
export const deckLifts: Record<DayPhase, number> = {
  dawn: 1,
  day: 0.85,
  sunset: 0.88,
  dusk: 0.92,
  night: 1,
}
const exposures: Record<DayPhase, number> = {
  dawn: 1.05,
  day: 1,
  sunset: 1.08,
  dusk: 1,
  night: 0.94,
}
const goldenExposures: Partial<Record<DayPhase, number>> = { dawn: 1.2, sunset: 1.32 }
const clearGlow: Record<DayPhase, number> = {
  dawn: 0.5,
  day: 0.8,
  sunset: 0.42,
  dusk: 0.9,
  night: 0.35,
}
const waters: Record<DayPhase, [deep: string, sky: string]> = {
  dawn: ['#5a7890', '#f0cdbd'],
  day: ['#4f8098', '#d8e8ea'],
  sunset: ['#53687a', '#e8bc98'],
  dusk: ['#2a3d58', '#8f7f95'],
  night: ['#132639', '#2b3f52'],
}
const scratch = new THREE.Color()
const scratchTarget = new THREE.Color()

function mixColor(from: string, to: string, amount: number) {
  if (amount <= 0) return from
  if (amount >= 1) return to
  return `#${scratch.set(from).lerp(scratchTarget.set(to), amount).getHexString()}`
}

function coolFill(color: string, zenithShare: number, golden: number) {
  const { zenithShare: usual, lowSunZenith, lowSunFill, lowSunNeutral } = lightBalance
  const { goldenFill, goldenNeutral } = lightBalance
  return mixColor(
    color,
    mixColor(lowSunFill, goldenFill, golden),
    ((zenithShare - usual) / (lowSunZenith - usual)) *
      (lowSunNeutral + (goldenNeutral - lowSunNeutral) * golden),
  )
}

function phaseProfile(phase: DayPhase, weather: Weather, season: Settings['season']) {
  const night = phase === 'night'
  const storm = weather === 'storm'
  const raining = weather === 'rain' || storm
  const covered = weather !== 'clear'
  const dim = dimming[phase]
  const shaded = (color: string, dark: string) => mixColor(color, dark, dim)
  const coveredLight = storm
    ? veiledSun.storm
    : weather === 'fog'
      ? veiledSun.fog
      : raining
        ? veiledSun.rain
        : veiledSun.overcast
  const coveredFill = storm ? 0.8 : raining || weather === 'fog' ? 0.9 : 0.95
  const zenithShare =
    covered || phase === 'night'
      ? lightBalance.zenithShare
      : lowSun.includes(phase)
        ? lightBalance.lowSunZenith
        : lightBalance.clearZenith
  const golden = phase === 'dawn' || phase === 'sunset' ? 1 : 0
  const twilight = phase === 'dawn' ? 0.8 : phase === 'dusk' ? 0.35 : 1
  const sky = covered
    ? shaded(storm ? '#5e6e78' : raining ? '#6f838e' : '#8c9da6', clearSkies.night)
    : clearSkies[phase]
  const horizon = covered
    ? shaded(
        weather === 'fog' ? '#ccd3d1' : storm ? '#9ba7ac' : raining ? '#b0bcc0' : '#c4cfce',
        weather === 'fog' ? nightFog : clearHorizons.night,
      )
    : clearHorizons[phase]
  const ambient = night
    ? nightAir.ambient
    : (covered ? 2.2 : daylight.sky) * (phase === 'dawn' ? 0.86 : phase === 'dusk' ? 0.5 : 1)
  const direct = night
    ? clearSunlight.night * (covered ? 0.3 : 1)
    : covered
      ? coveredLight * twilight
      : clearSunlight[phase]
  const veil = sunVeil[weather]
  return {
    sunHeight: sunHeights[phase],
    sunGlow: night ? 0.35 : covered ? 0.15 : clearGlow[phase],
    veil,
    white: phase === 'day' && !covered ? 1 : 0,
    shroud: weather === 'fog' ? 1 : 0,
    stars: covered ? 0 : night ? 1.8 : phase === 'dusk' ? 0.45 : 0,
    moon: night ? 1 : 0,
    sky,
    horizon,
    skyFill: coolFill(mixColor(horizon, sky, zenithShare), zenithShare, golden),
    zenithShare,
    golden,
    cloudColor: covered
      ? shaded(storm ? '#7c8b92' : raining ? '#9dafb4' : '#d0d9d7', clearClouds.night)
      : clearClouds[phase],
    sun: lowSuns[phase] ?? (covered ? '#d8e3e9' : '#ffefd2'),
    sunlight: direct * (1 - veil),
    ambient,
    fill:
      ambient * (covered && !night ? coveredFill : clearFill[phase]) +
      direct * veil * sunElevation(sunHeights[phase]),
    exposure: (covered ? undefined : goldenExposures[phase]) ?? exposures[phase],
    fog: Math.max(
      night ? 0.0018 : phase === 'dawn' ? 0.00102 : phase === 'dusk' ? 0.0012 : 0.0009,
      weather === 'fog' ? 0.008 : storm ? 0.004 : raining ? 0.0032 : covered ? 0.0018 : 0,
    ),
    clouds: night ? (covered ? 0.8 : 0.05) : covered ? 1 : phase === 'dusk' ? 0.4 : 0.5,
    mist: (covered ? mistBanks[weather] : mistBanks[phase]) * (night ? mistBanks.night : 1),
    deck: covered
      ? valleyDecks[weather] * (night ? valleyDecks.nightShare : 1)
      : valleyDecks[phase],
    deckRain: valleyDecks.rain * (night ? valleyDecks.nightShare : 1),
    deckTop: deckLifts[phase],
    deckFloor: 0,
    deckSwell: 0,
    wet: raining && season !== 'winter',
    snow: raining && season === 'winter',
    airDensity: openAir.density as number,
    airFalloff: openAir.falloff as number,
    valleyHaze: openAir.valley as number,
    downpour: storm ? 1 : 0,
    gloom: raining && season !== 'winter' ? 1 : 0,
    night: dim > 0.5 ? 1 : 0,
    dim,
    water: raining ? mixColor(waters[phase][0], '#27333a', 0.55) : waters[phase][0],
    waterSky: raining
      ? mixColor(waters[phase][1], storm ? '#4c5a62' : '#66767e', 0.8)
      : waters[phase][1],
    frozenWater: night ? '#4e647c' : shaded('#b7c8cd', '#4e647c'),
  }
}

export type AtmosphereProfile = ReturnType<typeof phaseProfile>

function tinted(color: string, tint: string | undefined) {
  return tint ? `#${scratch.set(color).multiply(scratchTarget.set(tint)).getHexString()}` : color
}

function balancedSun(
  profile: Pick<AtmosphereProfile, 'sun' | 'sunlight' | 'sunHeight' | 'fill' | 'skyFill'>,
) {
  const { r, g, b } = fillColor(scratchTarget, profile.skyFill).multiplyScalar(
    profile.fill / (profile.sunlight * sunElevation(profile.sunHeight)),
  )
  const white = luma(scratch.set(profile.sun)) + luma(scratchTarget)
  return `#${scratch.setRGB(...([r, g, b].map((channel) => Math.max(0, white - channel)) as [number, number, number])).getHexString()}`
}

function whitened(profile: AtmosphereProfile): AtmosphereProfile {
  if (profile.white <= 0 || profile.sunlight <= 0) return profile
  return { ...profile, sun: mixColor(profile.sun, balancedSun(profile), profile.white) }
}

export function aired(profile: AtmosphereProfile, air: Air | undefined): AtmosphereProfile {
  if (!air) return profile
  const own = 1 - rainAir.grey * profile.gloom
  const horizon = mixColor(profile.horizon, tinted(profile.horizon, air.haze), own)
  const sky = mixColor(profile.sky, tinted(profile.sky, air.sky), own)
  const drenched =
    profile.gloom * (rainAir.haze + (rainAir.downpour - rainAir.haze) * profile.downpour)
  const shade = 1 + ((air.clearShade ?? 1) - 1) * (1 - profile.veil)
  return whitened({
    ...profile,
    horizon,
    sky,
    skyFill: coolFill(
      mixColor(horizon, sky, profile.zenithShare),
      profile.zenithShare,
      profile.golden,
    ),
    sun: tinted(profile.sun, air.sun),
    sunlight: profile.sunlight * (air.sunlight ?? 1),
    ambient: profile.ambient * (air.ambient ?? 1),
    fill: profile.fill * (air.ambient ?? 1) * shade,
    fog: Math.max(
      profile.fog * (air.fog ?? 1),
      air.layers ?? 0,
      profile.shroud * fogBank,
      drenched,
    ),
    airDensity: profile.airDensity * (air.aerial ?? 1),
    airFalloff: air.falloff ? 1 / air.falloff : profile.airFalloff,
    valleyHaze: air.valley ?? profile.valleyHaze,
    deck: air.deck ? profile.deck * (1 - (1 - (air.deck.clear ?? 1)) * (1 - profile.veil)) : 0,
    deckRain: air.deck ? profile.deckRain : 0,
    deckTop: profile.deckTop * (air.deck?.top ?? 0),
    deckFloor: air.deck?.floor ?? 0,
    deckSwell: air.deck?.swell ?? 0,
  })
}

export const airScatter = {
  clear: [0.86, 1, 1.24],
  from: 0.0012,
  to: 0.003,
  ceiling: 0.45,
} as const

export const fogCover = { least: 0.9, depth: 2.35 } as const

export function fogReach(density: number) {
  const { from, to, ceiling } = airScatter
  const amount = Math.min(1, Math.max(0, (density - from) / (to - from)))
  const most = ceiling + (1 - ceiling) * amount * amount * (3 - 2 * amount)
  return most < fogCover.least ? Number.POSITIVE_INFINITY : fogCover.depth / density
}

export function scatterFor(density: number, target: THREE.Vector3) {
  const amount = Math.min(
    1,
    Math.max(0, (density - airScatter.from) / (airScatter.to - airScatter.from)),
  )
  const eased = amount * amount * (3 - 2 * amount)
  const [red, green, blue] = airScatter.clear
  return target.set(red + (1 - red) * eased, green + (1 - green) * eased, blue + (1 - blue) * eased)
}

const stockFog = 'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );'
const stockLinearFog = 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );'

export function scatteredFog(chunk: string) {
  if (!chunk.includes(stockFog) || !chunk.includes(stockLinearFog)) return chunk
  const [red, green, blue] = airScatter.clear.map((share) => share.toFixed(2))
  return chunk
    .replace(
      stockFog,
      `vec3 fogSpread = mix( vec3( ${red}, ${green}, ${blue} ), vec3( 1.0 ), smoothstep( ${airScatter.from.toFixed(4)}, ${airScatter.to.toFixed(4)}, fogDensity ) );
		vec3 fogFactor = min( 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth * fogSpread ), vec3( mix( ${airScatter.ceiling.toFixed(2)}, 1.0, smoothstep( ${airScatter.from.toFixed(4)}, ${airScatter.to.toFixed(4)}, fogDensity ) ) ) );`,
    )
    .replace(stockLinearFog, 'vec3 fogFactor = vec3( smoothstep( fogNear, fogFar, vFogDepth ) );')
}

export function scatterAir() {
  THREE.ShaderChunk.fog_fragment = scatteredFog(THREE.ShaderChunk.fog_fragment)
}

const luma = ({ r, g, b }: THREE.Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b

export function fillColor(target: THREE.Color, shown: string) {
  target.set(shown)
  target.multiplyScalar(lightBalance.fillLevel / Math.max(luma(target), 1e-4))
  return target.lerp(scratch.setScalar(lightBalance.fillLevel), lightBalance.fillWhitening)
}

export const groundBounce = { asphalt: '#6d6c68', winter: '#c8d1cc', field: '#556c3c' }

export function fieldBounce(settings: Pick<Settings, 'season' | 'landscape'>) {
  return settings.season === 'winter'
    ? groundBounce.winter
    : (landscapeProfiles[settings.landscape].reflection ?? groundBounce.field)
}

export function bounceTint(
  target: THREE.Color,
  field: THREE.Color,
  roadShare: number,
  level: number,
) {
  return target
    .copy(field)
    .lerp(scratchTarget.set(groundBounce.asphalt), Math.min(1, Math.max(0, roadShare)))
    .multiplyScalar(level)
}

export const noonSpan = { from: 0.3, to: 0.6 }
export const overcastGrade = 0.7

export function noonWeight(
  profile: Pick<AtmosphereProfile, 'sunHeight' | 'dim' | 'veil' | 'shroud'>,
) {
  const rise = Math.min(
    1,
    Math.max(0, (sunElevation(profile.sunHeight) - noonSpan.from) / (noonSpan.to - noonSpan.from)),
  )
  const clear = rise * rise * (3 - 2 * rise) * (1 - profile.veil)
  const covered = overcastGrade * profile.veil * (1 - profile.shroud)
  return (clear + covered) * (1 - profile.dim)
}

export function lightSun(
  sun: THREE.DirectionalLight,
  profile: Pick<AtmosphereProfile, 'sun' | 'sunlight'>,
) {
  sun.color.set(profile.sun)
  sun.intensity = profile.sunlight
  sun.shadow.autoUpdate = profile.sunlight > 0
}

export function sunElevation(height: number) {
  return height / Math.hypot(sunOffset.x, height, sunOffset.z)
}

export function bounceLevel(profile: Pick<AtmosphereProfile, 'sunlight' | 'sunHeight' | 'fill'>) {
  const received = profile.sunlight * sunElevation(profile.sunHeight) + profile.fill
  return (lightBalance.bounce * received) / Math.max(profile.fill, 1e-4)
}

export const dayCycle = {
  seconds: 720,
  start: 0.2,
  stages: [
    [0, 'dawn'],
    [0.04, 'dawn'],
    [0.14, 'day'],
    [0.46, 'day'],
    [0.56, 'sunset'],
    [0.6, 'sunset'],
    [0.66, 'dusk'],
    [0.72, 'night'],
    [0.94, 'night'],
    [1, 'dawn'],
  ] as const,
}

export function cycleStage(clock: number) {
  const fraction = (((clock / dayCycle.seconds + dayCycle.start) % 1) + 1) % 1
  for (let index = 1; index < dayCycle.stages.length; index++) {
    const previous = dayCycle.stages[index - 1]
    const next = dayCycle.stages[index]
    if (!previous || !next || fraction > next[0]) continue
    const span = next[0] - previous[0]
    return {
      from: previous[1],
      to: next[1],
      blend: previous[1] === next[1] || span <= 0 ? 0 : (fraction - previous[0]) / span,
    }
  }
  return { from: 'dawn' as DayPhase, to: 'dawn' as DayPhase, blend: 0 }
}

function mixProfiles(from: AtmosphereProfile, to: AtmosphereProfile, amount: number) {
  const eased = amount * amount * (3 - 2 * amount)
  const mixed = { ...from }
  for (const key of Object.keys(from) as (keyof AtmosphereProfile)[]) {
    const a = from[key]
    const b = to[key]
    if (typeof a === 'number' && typeof b === 'number')
      Object.assign(mixed, { [key]: a + (b - a) * eased })
    else if (typeof a === 'string' && typeof b === 'string')
      Object.assign(mixed, { [key]: mixColor(a, b, eased) })
  }
  return mixed
}

const lowSun: readonly DayPhase[] = ['dawn', 'sunset', 'dusk']

export function phaseAir(air: Air | undefined, phase: DayPhase) {
  if (air?.low && lowSun.includes(phase)) return { ...air, ...air.low }
  if (air?.night && phase === 'night') return { ...air, ...air.night }
  return air
}

export function atmosphereProfile(
  settings: Pick<Settings, 'daylight' | 'weather' | 'season'> &
    Partial<Pick<Settings, 'landscape'>>,
  clock = 0,
): AtmosphereProfile {
  const air = settings.landscape ? (landscapeProfiles[settings.landscape].air ?? {}) : undefined
  const season =
    settings.landscape && !snowLies({ ...settings, landscape: settings.landscape })
      ? 'summer'
      : settings.season
  if (settings.daylight !== 'cycle')
    return aired(
      phaseProfile(settings.daylight, settings.weather, season),
      phaseAir(air, settings.daylight),
    )
  const stage = cycleStage(clock)
  const from = phaseProfile(stage.from, settings.weather, season)
  if (air?.low || air?.night) {
    const lit = aired(from, phaseAir(air, stage.from))
    if (!stage.blend) return lit
    const next = phaseProfile(stage.to, settings.weather, season)
    return mixProfiles(lit, aired(next, phaseAir(air, stage.to)), stage.blend)
  }
  return aired(
    stage.blend
      ? mixProfiles(from, phaseProfile(stage.to, settings.weather, season), stage.blend)
      : from,
    air,
  )
}

export const reflectionSize = { full: 256, coarse: 64 }

export function reflectionLevel(ambient: number, built: number) {
  return built > 0 ? Math.min(8, Math.max(0.05, ambient / built)) : 1
}

export class Atmosphere {
  generator: THREE.PMREMGenerator
  reflection: THREE.WebGLRenderTarget | null = null
  key = ''
  width: number
  level = 1
  private built = 0
  constructor(
    renderer: THREE.WebGLRenderer,
    private coarse = false,
  ) {
    this.generator = new THREE.PMREMGenerator(renderer)
    this.width = coarse ? reflectionSize.coarse : reflectionSize.full
  }
  setAppearance(settings: Settings, profile: AtmosphereProfile) {
    const groundColor = fieldBounce(settings)
    const key = `${profile.sky}/${profile.horizon}/${profile.sun}/${profile.sunlight}/${profile.ambient}/${groundColor}/${profile.sunHeight}`
    if (key === this.key && this.reflection) return this.reflection.texture
    if (this.coarse && this.reflection) {
      this.level = reflectionLevel(profile.ambient, this.built)
      return this.reflection.texture
    }
    this.built = profile.ambient
    this.level = 1
    const sky = new THREE.Color(profile.sky)
    const horizon = new THREE.Color(profile.horizon)
    const ground = new THREE.Color(groundColor)
    const sun = new THREE.Color(profile.sun)
    const direction = sunDirection(profile.sunHeight)
    const color = new THREE.Color()
    const { width } = this
    const tall = width / 2
    const pixels = new Float32Array(width * tall * 4)
    for (let row = 0; row < tall; row++) {
      const elevation = (row / (tall - 1) - 0.5) * Math.PI
      const height = Math.sin(elevation)
      for (let column = 0; column < width; column++) {
        const angle = (column / (width - 1) - 0.5) * Math.PI * 2
        if (height >= 0) color.copy(horizon).lerp(sky, Math.sqrt(height))
        else color.copy(horizon).lerp(ground, Math.min(1, -height * 5))
        const facing = Math.max(
          0,
          Math.cos(elevation) * Math.cos(angle) * direction.x +
            height * direction.y +
            Math.cos(elevation) * Math.sin(angle) * direction.z,
        )
        const sunGlow = height > 0 ? facing ** 256 * profile.sunlight * 5 : 0
        const radiance = profile.ambient * (height > 0 ? 1.1 : 0.45)
        const index = (row * width + column) * 4
        pixels[index] = color.r * radiance + sun.r * sunGlow
        pixels[index + 1] = color.g * radiance + sun.g * sunGlow
        pixels[index + 2] = color.b * radiance + sun.b * sunGlow
        pixels[index + 3] = 1
      }
    }
    const texture = new THREE.DataTexture(pixels, width, tall, THREE.RGBAFormat, THREE.FloatType)
    texture.mapping = THREE.EquirectangularReflectionMapping
    texture.needsUpdate = true
    const reflection = this.generator.fromEquirectangular(texture)
    texture.dispose()
    this.reflection?.dispose()
    this.reflection = reflection
    this.key = key
    return reflection.texture
  }
  dispose() {
    this.reflection?.dispose()
    this.generator.dispose()
  }
}
