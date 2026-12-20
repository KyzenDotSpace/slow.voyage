import { atmosphereProfile } from './atmosphere'
import { neutralInput } from './controls'
import { headBeam } from './lamps'
import { CarPhysics } from './physics'
import { highBeam } from './signals'
import { type Settings, World } from './world'

export const sightLayout = {
  contrast: Math.sqrt(Math.log(20)),
  probe: 100 / 3.6,
  settle: 120,
  step: 1 / 120,
}

export function fogSight(density: number) {
  return density > 0 ? sightLayout.contrast / density : Number.POSITIVE_INFINITY
}

export function beamSight(high: number) {
  return headBeam.reach * (1 + (highBeam.reach - 1) * high)
}

export function sightDistance(fog: number, dark: boolean, high = 0) {
  return Math.min(fogSight(fog), dark ? beamSight(high) : Number.POSITIVE_INFINITY)
}

export function settingsSight(
  settings: Pick<Settings, 'daylight' | 'weather' | 'season' | 'landscape'>,
  clock = 0,
) {
  const profile = atmosphereProfile(settings, clock)
  return sightDistance(profile.fog, profile.night > 0)
}

class Level extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const braking = new Map<string, number>()

function brakingKey(settings: Settings) {
  const {
    vehicle,
    supercarModel,
    bike,
    engine,
    engineCar,
    grip,
    power,
    weather,
    season,
    landscape,
    antilock,
    brakeDistribution,
    driveMode,
    transmission,
  } = settings
  return JSON.stringify([
    vehicle,
    supercarModel,
    bike,
    engine,
    engineCar,
    grip,
    power,
    weather,
    season,
    landscape,
    antilock,
    brakeDistribution,
    driveMode,
    transmission,
  ])
}

export function stoppingDeceleration(settings: Settings) {
  const key = brakingKey(settings)
  const known = braking.get(key)
  if (known !== undefined) return known
  const { probe, settle, step } = sightLayout
  const car = new CarPhysics(new Level(settings))
  car.trunks = () => []
  car.reset(0)
  for (let frame = 0; frame < settle; frame++) {
    car.speed = probe
    car.update(step, neutralInput, settings)
  }
  car.speed = probe
  const from = car.s
  for (let frame = 0; car.speed > 0.05 && frame < 6000; frame++)
    car.update(step, { ...neutralInput, brake: 1 }, settings)
  const deceleration = (probe * probe) / (2 * Math.max(1, car.s - from))
  braking.set(key, deceleration)
  return deceleration
}

export function sightSpeed(settings: Settings, sight: number) {
  return Math.sqrt(2 * stoppingDeceleration(settings) * sight)
}
