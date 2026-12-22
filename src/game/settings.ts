import { bikeExhausts } from './bike-exhausts'
import { decodeBindings } from './controller-bindings'
import { cruiseLimits } from './cruise'
import { playerChoseQuality, startingTier } from './device-tier'
import { driveModes } from './drive-modes'
import { engineCars } from './engine-catalog'
import { landscapeIds } from './landscapes'
import { bikeIds } from './motorcycles'
import { roadWidths } from './road'
import { roadWears } from './road-condition'
import { exhausts, rimFinishes, wheelStyles } from './styling'
import { supercarModels } from './supercars'
import {
  cameraMotions,
  defaults,
  engineIds,
  lifeLevels,
  roadModes,
  type Settings,
  steeringAssists,
  trafficLevels,
  transmissions,
  vehicles,
} from './world'

const numericRanges = {
  volume: [0, 1],
  grip: [0.2, 2],
  power: [0.5, 2],
  seed: [0, 99999],
  cruiseSpeed: [-cruiseLimits.reverse, cruiseLimits.forward],
  controllerDeadzone: [0.05, 0.4],
  mouseSensitivity: [0.5, 2],
} as const
export const cameras = ['chase', 'bonnet', 'door', 'cockpit', 'cinematic'] as const
const rebuilding = [
  'landscape',
  'seed',
  'roadMode',
  'roadWidth',
  'season',
  'units',
  'rocks',
  'quality',
] as const satisfies readonly (keyof Settings)[]

export function rebuildsScene(from: Settings, to: Settings) {
  return rebuilding.some((key) => from[key] !== to[key])
}
export function decodeSettings(stored: unknown): Settings {
  try {
    if (!stored || typeof stored !== 'object') return { ...defaults }
    const result = { ...defaults }
    const values = stored as Record<string, unknown>
    for (const key of [
      'landscape',
      'roadMode',
      'roadWidth',
      'season',
      'daylight',
      'weather',
      'roadWear',
      'life',
      'traffic',
      'vehicle',
      'supercarModel',
      'bike',
      'bikeExhaust',
      'wheelStyle',
      'rimFinish',
      'exhaust',
      'engine',
      'engineView',
      'camera',
      'motion',
      'transmission',
      'steeringAssist',
      'quality',
      'units',
      'autodriveMode',
      'controllerMode',
      'driveMode',
    ] as const) {
      const options: Record<typeof key, readonly string[]> = {
        landscape: landscapeIds,
        roadMode: roadModes,
        roadWidth: roadWidths,
        season: ['summer', 'autumn', 'winter'],
        daylight: ['dawn', 'day', 'sunset', 'dusk', 'night', 'cycle'],
        weather: ['clear', 'overcast', 'rain', 'storm', 'fog'],
        roadWear: roadWears,
        life: lifeLevels,
        traffic: trafficLevels,
        vehicle: vehicles,
        supercarModel: supercarModels,
        bike: bikeIds,
        bikeExhaust: bikeExhausts,
        wheelStyle: wheelStyles,
        rimFinish: rimFinishes,
        exhaust: exhausts,
        engine: engineIds,
        engineView: ['car', 'engine'],
        camera: cameras,
        motion: cameraMotions,
        transmission: transmissions,
        steeringAssist: steeringAssists,
        quality: ['ultra', 'high', 'low'],
        units: ['km', 'mi'],
        autodriveMode: ['full', 'steer', 'speed'],
        controllerMode: ['standard', 'custom'],
        driveMode: driveModes,
      }
      if (typeof values[key] === 'string' && options[key].includes(values[key]))
        Object.assign(result, { [key]: values[key] })
    }
    for (const [key, [minimum, maximum]] of Object.entries(numericRanges))
      if (typeof values[key] === 'number' && Number.isFinite(values[key])) {
        Object.assign(result, {
          [key]: Math.max(minimum, Math.min(maximum, values[key])),
        })
      }
    for (const key of [
      'onePedal',
      'laneCruise',
      'cinematicAutodrive',
      'antilock',
      'brakeDistribution',
      'tractionControl',
      'controllerEnabled',
      'mouseEnabled',
      'rightHandDrive',
      'blood',
      'rocks',
      'tachometer',
      'callouts',
    ] as const)
      if (typeof values[key] === 'boolean') result[key] = values[key]
    if (
      typeof values.engineCar === 'string' &&
      values.engineView !== 'engine' &&
      engineCars.some((car) => car.name === values.engineCar)
    )
      result.engineCar = values.engineCar
    if (typeof values.color === 'string' && /^#[0-9a-f]{6}$/i.test(values.color))
      result.color = values.color
    result.controllerBindings = decodeBindings(values.controllerBindings)
    return result
  } catch {
    return { ...defaults }
  }
}

export function freshSeed(roll = Math.random) {
  const [lowest, highest] = numericRanges.seed
  return lowest + Math.min(highest - lowest, Math.floor(roll() * (highest - lowest + 1)))
}

const rightHandZones = ['Asia/Kolkata', 'Asia/Calcutta']

export function drivesOnTheLeft(
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  languages: readonly string[] = globalThis.navigator?.languages ?? [],
) {
  return rightHandZones.includes(zone) || languages.some((language) => /-IN$/i.test(language))
}

const chosenByTheGame = [
  'season',
  'weather',
  'roadWidth',
  'roadWear',
  'life',
  'traffic',
  'grip',
  'power',
  'blood',
  'rocks',
  'tachometer',
  'callouts',
  'onePedal',
  'laneCruise',
  'antilock',
  'brakeDistribution',
  'tractionControl',
  'steeringAssist',
] as const satisfies readonly (keyof Settings)[]

function withoutRetired(settings: Settings): Settings {
  const kept = Object.fromEntries(chosenByTheGame.map((key) => [key, defaults[key]]))
  return { ...settings, ...kept }
}

interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadSettings(
  roll = Math.random,
  store: Store | null = storage(),
  tier: () => Settings['quality'] = () => startingTier(store),
): Settings {
  const fallback = { ...defaults, seed: freshSeed(roll) }
  try {
    const stored = JSON.parse(store?.getItem('slow-voyage-settings') ?? 'null')
    const settings = withoutRetired(decodeSettings(stored))
    if (typeof stored?.rightHandDrive !== 'boolean') settings.rightHandDrive = drivesOnTheLeft()
    const chosen = playerChoseQuality(store) && typeof stored?.quality === 'string'
    return { ...settings, quality: chosen ? settings.quality : tier(), seed: fallback.seed }
  } catch {
    return { ...fallback, quality: tier() }
  }
}
