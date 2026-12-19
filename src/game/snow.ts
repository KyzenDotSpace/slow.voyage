import type { Landscape, Settings } from './world'

const winterAir: Record<Landscape, number> = {
  alpine: -3,
  highlands: 1,
  forest: -1,
  fjord: 0,
  desert: 9,
  canyon: 5,
  jungle: 19,
}

export function airTemperature(
  settings: Pick<Settings, 'landscape' | 'season' | 'daylight' | 'weather'>,
) {
  const season = settings.season === 'winter' ? 0 : settings.season === 'autumn' ? 9 : 17
  const sun =
    settings.daylight === 'night'
      ? -4
      : settings.daylight === 'dawn'
        ? -3
        : settings.daylight === 'dusk'
          ? -1
          : 0
  const cloud = settings.weather === 'storm' ? -3 : settings.weather === 'rain' ? -2 : 0
  return winterAir[settings.landscape] + season + sun + cloud
}

type Climate = Pick<Settings, 'landscape' | 'season' | 'daylight' | 'weather'>

export const snowGround = 0.35

export function snowPack(settings: Climate) {
  if (settings.season !== 'winter') return 0
  return Math.min(1, Math.max(0, (5 - airTemperature(settings)) / 10))
}

export function snowLies(settings: Climate) {
  return snowPack(settings) >= snowGround
}

export function snowCover(settings: Climate) {
  const pack = snowPack(settings)
  return pack >= snowGround ? pack : 0
}

export const insectAir = { cold: 5, warm: 15, most: 1.15 } as const

export function insectWarmth(settings: Climate) {
  const { cold, warm, most } = insectAir
  return Math.min(most, Math.max(0, (airTemperature(settings) - cold) / (warm - cold)))
}
