import { snowCover } from './snow'
import { vehicleMetrics } from './vehicles'
import type { Settings, Weather } from './world'

const weatherGrip: Record<Weather, number> = {
  clear: 1,
  overcast: 1,
  rain: 0.72,
  storm: 0.62,
  fog: 1,
}

export const groundGrip = { road: 1, gravel: 0.6, grass: 0.64, sand: 0.5 }

export function surfaceGrip(
  settings: Pick<Settings, 'grip' | 'season' | 'weather' | 'vehicle' | 'landscape' | 'daylight'>,
  onRoad: boolean,
  sand = false,
  shelter = 0,
  gravel = false,
) {
  const pack = snowCover(settings)
  const condition =
    pack > 0
      ? Math.min(
          weatherGrip[settings.weather],
          1 - Math.min(1, pack / 0.4) * 0.42 - (settings.weather === 'storm' ? 0.14 * pack : 0),
        )
      : weatherGrip[settings.weather]
  const covered = onRoad ? condition + (1 - condition) * shelter : condition
  const metrics = vehicleMetrics[settings.vehicle]
  return (
    settings.grip *
    covered *
    (onRoad
      ? groundGrip.road * metrics.roadGrip
      : (sand ? groundGrip.sand : gravel ? groundGrip.gravel : groundGrip.grass) *
        metrics.looseGrip)
  )
}
