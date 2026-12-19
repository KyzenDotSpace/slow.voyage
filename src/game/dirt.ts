import { type Landscape, landscapeProfiles } from './landscapes'
import { snowLies } from './snow'
import type { WheelState } from './suspension'
import type { Settings, Vehicle } from './world'

export const dirtRates = {
  film: { perKm: 0.004, ceiling: 0.14 },
  salt: { perKm: 0.045, ceiling: 0.7, snowfall: 1.6 },
  loose: { perSecond: 0.038, ceiling: 0.62, fullPace: 24, slip: 0.6 },
  sticky: 5,
  mire: 0.45,
  roost: { perSecond: 0.05, slipFrom: 0.3, slipFull: 0.9, sticky: 1 },
  soak: { rain: 0.3, storm: 0.6, puddle: 1.5, wading: 3, splashPace: 30 },
  dry: {
    perSecond: 1 / 80,
    airflow: 14,
    weather: { clear: 1, overcast: 0.6, fog: 0.35, rain: 0.25, storm: 0.25 },
  },
  rinse: { rain: 0.01, storm: 0.016, airflow: 20, mud: 0.3, soften: 4, held: 0.4 },
  cure: { perSecond: 1 / 150, damp: 0.4 },
  shed: { perSecond: 0.004, from: 12, full: 30 },
  wade: { rinse: 0.22, reach: 0.5, puddle: 0.03 },
  tyres: { load: 1.5, rolling: 2, cling: 0.3, track: 22, wetTrack: 8 },
  spatterShare: 0.25,
} as const

export const groundCovers = {
  snow: 1,
  sand: 1.15,
  verge: 0.95,
  bare: 0.85,
  lush: 0.08,
  sparse: 2000,
  dense: 12000,
} as const

export interface GroundTone {
  plume: string
  film: string
  mud: string
}

export const winterTone: GroundTone = { plume: '#f3f6f8', film: '#b9b8b0', mud: '#8b8d88' }

const sceneTones = new Map<Landscape, GroundTone>()

export function dirtTone(settings: Pick<Settings, 'landscape' | 'season'>): GroundTone {
  if (settings.season === 'winter') return winterTone
  let tone = sceneTones.get(settings.landscape)
  if (!tone) {
    const scene = landscapeProfiles[settings.landscape]
    tone = { plume: scene.dust, film: scene.grime, mud: scene.mud }
    sceneTones.set(settings.landscape, tone)
  }
  return tone
}

function clamp01(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

function finite(value: number) {
  return Number.isFinite(value) ? value : 0
}

export function steadyDirt(state: DirtState) {
  for (const layer of dirtLayers) state[layer] = clamp01(state[layer])
  return state
}

export function groundCover(snowy: boolean, sand: boolean, verge: boolean, grass: number) {
  if (snowy) return groundCovers.snow
  if (sand) return groundCovers.sand
  if (verge) return groundCovers.verge
  const lush = clamp01((grass - groundCovers.sparse) / (groundCovers.dense - groundCovers.sparse))
  return groundCovers.bare + (groundCovers.lush - groundCovers.bare) * lush
}

export const dirtLayers = ['dust', 'spatter', 'mud', 'crust', 'wet', 'tyres'] as const
export type DirtLayer = (typeof dirtLayers)[number]
export type DirtState = Record<DirtLayer, number>

export function cleanDirt(): DirtState {
  return { dust: 0, spatter: 0, mud: 0, crust: 0, wet: 0, tyres: 0 }
}

export const roadWorn = { dust: 0.2, spatter: 0.06 } as const

export function wornDirt(): DirtState {
  return { ...cleanDirt(), ...roadWorn }
}

export function washDirt(state: DirtState) {
  for (const layer of dirtLayers) state[layer] = 0
  return state
}

export function dirtLevel(state: DirtState) {
  return Math.min(1, state.dust + state.mud + state.crust + state.spatter * dirtRates.spatterShare)
}

export interface DirtConditions {
  speed: number
  tarmac: number
  offroad: number
  slip: number
  cover: number
  puddle: number
  wading: number
  damp: number
  weather: Settings['weather']
  snow: boolean
}

export function stillConditions(): DirtConditions {
  return {
    speed: 0,
    tarmac: 1,
    offroad: 0,
    slip: 0,
    cover: 0,
    puddle: 0,
    wading: 0,
    damp: 0,
    weather: 'clear',
    snow: false,
  }
}

type DirtWheel = Pick<WheelState, 'contact' | 'onRoad' | 'sand' | 'slip' | 'puddle'>

export function surveyGround(
  out: DirtConditions,
  wheels: readonly DirtWheel[],
  speed: number,
  wading: number,
  grass: number,
  damp: number,
  settings: Pick<Settings, 'weather' | 'season' | 'landscape' | 'daylight'>,
) {
  const snowy = snowLies(settings)
  let tarmac = 0
  let offroad = 0
  let slip = 0
  let cover = 0
  let puddle = 0
  for (let index = 0; index < wheels.length; index++) {
    const wheel = wheels[index]
    if (!wheel?.contact) continue
    if (wheel.onRoad) {
      tarmac++
      puddle = Math.max(puddle, wheel.puddle)
      continue
    }
    offroad++
    slip = Math.max(slip, wheel.slip)
    cover += groundCover(snowy, wheel.sand, false, grass)
  }
  const count = Math.max(1, wheels.length)
  out.speed = Math.abs(speed)
  out.tarmac = tarmac / count
  out.offroad = offroad / count
  out.slip = slip
  out.cover = offroad ? cover / offroad : 0
  out.puddle = puddle
  out.wading = Math.max(0, wading)
  out.damp = snowy ? 0 : clamp01(damp)
  out.weather = settings.weather
  out.snow = snowy
  return out
}

function gather(level: number, gain: number, ceiling: number) {
  if (gain <= 0 || level >= ceiling) return level
  return Math.min(ceiling, level + gain * (0.3 + 0.7 * (1 - level / ceiling)))
}

export function airing(speed: number, weather: Settings['weather']) {
  return (1 + Math.abs(speed) / dirtRates.dry.airflow) * dirtRates.dry.weather[weather]
}

export function stepDirt(state: DirtState, conditions: DirtConditions, dt: number) {
  if (!(dt > 0) || !Number.isFinite(dt)) return steadyDirt(state)
  const { film, salt, loose, roost, soak, rinse, cure, shed, wade, tyres } = dirtRates
  const speed = Math.abs(finite(conditions.speed))
  const winter = conditions.snow
  const falling =
    conditions.weather === 'storm' ? 'storm' : conditions.weather === 'rain' ? 'rain' : null
  const rain = winter ? null : falling
  const wading = finite(conditions.wading) > 0
  const offroad = wading ? 0 : clamp01(conditions.offroad)
  const tarmac = wading ? 0 : clamp01(conditions.tarmac)
  const splash = clamp01(conditions.puddle) * Math.min(1, speed / soak.splashPace)
  const air = airing(speed, conditions.weather)

  const soaking = (rain ? soak[rain] : 0) + splash * soak.puddle + (wading ? soak.wading : 0)
  if (soaking > 0) state.wet = Math.min(1, state.wet + soaking * dt)
  else state.wet = Math.max(0, state.wet - dirtRates.dry.perSecond * air * dt)

  const cover = Math.max(0, finite(conditions.cover))
  const soggy = rain ? 1 : clamp01(conditions.damp)
  const mired = dirtRates.mire + (1 - dirtRates.mire) * Math.min(1, cover)
  const ground = cover + (mired - cover) * soggy
  const stuck = Math.max(rain ? 1 : state.wet, soggy)
  const slip = clamp01(conditions.slip)
  const pace = clamp01(speed / loose.fullPace)
  const pickup = loose.perSecond * offroad * ground * pace * (1 + loose.slip * slip) * dt
  const spin = clamp01((slip - roost.slipFrom) / (roost.slipFull - roost.slipFrom))
  const thrown = roost.perSecond * offroad * ground * spin * dt
  state.dust = gather(state.dust, pickup * (1 - stuck), loose.ceiling)
  state.spatter = gather(state.spatter, thrown * (1 - stuck), 1)
  state.mud = gather(
    state.mud,
    (pickup * dirtRates.sticky + thrown * roost.sticky) * stuck,
    (rain ? rinse.held : 1) - state.crust,
  )

  const km = (speed * dt) / 1000
  if (winter)
    state.dust = gather(
      state.dust,
      salt.perKm * km * tarmac * (falling ? salt.snowfall : 1),
      salt.ceiling,
    )
  else if (!rain) state.dust = gather(state.dust, film.perKm * km * tarmac, film.ceiling)

  if (rain) {
    const flow = rinse[rain] * (1 + speed / rinse.airflow) * dt
    const softened = Math.min(state.crust, flow * rinse.soften)
    state.dust = Math.max(0, state.dust - flow)
    state.spatter = Math.max(0, state.spatter - flow)
    state.crust -= softened
    state.mud = Math.max(0, state.mud + softened - flow * rinse.mud)
  }

  const wash =
    ((wading ? wade.rinse * clamp01(conditions.wading / wade.reach) : 0) + wade.puddle * splash) *
    dt
  if (wash > 0) {
    state.dust = Math.max(0, state.dust - wash)
    state.spatter = Math.max(0, state.spatter - wash)
    state.mud = Math.max(0, state.mud - wash)
    state.crust = Math.max(0, state.crust - wash)
  }

  if (soaking <= 0) {
    const cured = Math.min(
      state.mud,
      cure.perSecond * clamp01(1 - state.wet / cure.damp) * air * dt,
    )
    state.mud -= cured
    state.crust += cured
    const blast = clamp01((speed - shed.from) / (shed.full - shed.from))
    state.crust -= state.crust * shed.perSecond * blast * tarmac * (1 - state.wet) * dt
  }

  if (wading) state.tyres = Math.max(0, state.tyres - tyres.load * dt)
  else {
    const rolling = Math.min(1, speed / tyres.rolling)
    const carried = tyres.cling + (1 - tyres.cling) * Math.min(1, ground)
    state.tyres += (carried - state.tyres) * Math.min(1, tyres.load * offroad * rolling * dt)
    state.tyres *= Math.exp((-speed * dt * tarmac) / (rain ? tyres.wetTrack : tyres.track))
  }
  return steadyDirt(state)
}

const storageKey = 'slow-voyage-grime'

export function loadDirt(
  storage: Pick<Storage, 'getItem'> | null,
): Partial<Record<Vehicle, DirtState>> {
  try {
    const stored = JSON.parse(storage?.getItem(storageKey) ?? 'null') as unknown
    if (!stored || typeof stored !== 'object') return {}
    const kept: Partial<Record<Vehicle, DirtState>> = {}
    for (const [vehicle, value] of Object.entries(stored)) {
      if (!value || typeof value !== 'object') continue
      const state = cleanDirt()
      for (const layer of dirtLayers) {
        const level = (value as Record<string, unknown>)[layer]
        if (typeof level === 'number' && Number.isFinite(level)) state[layer] = clamp01(level)
      }
      kept[vehicle as Vehicle] = state
    }
    return kept
  } catch {
    return {}
  }
}

export function keepDirt(
  storage: Pick<Storage, 'setItem'> | null,
  kept: Partial<Record<Vehicle, DirtState>>,
) {
  try {
    storage?.setItem(storageKey, JSON.stringify(kept))
  } catch {}
}
