import type { Place } from './game'

export const wayLength = 220

export const places = {
  'canyon-day': { land: 'canyon', at: 4220, offset: -9 },
  'canyon-sunset': { land: 'canyon', at: 4220, offset: -9, daylight: 'sunset' },
  'desert-day': { land: 'desert', at: 1160, offset: 26 },
  'forest-day': { land: 'forest', at: 4020, offset: -7 },
  'forest-dawn': { land: 'forest', at: 4020, offset: -7, daylight: 'dawn' },
  'forest-fog': { land: 'forest', at: 4020, offset: -7, weather: 'fog' },
  'canyon-rain': { land: 'canyon', at: 4220, offset: -9, weather: 'rain' },
  'canyon-night': { land: 'canyon', at: 4220, offset: -9, daylight: 'night' },
  'snow-day': { land: 'highlands', at: 600, offset: 14, season: 'winter' },
  'jungle-day': { land: 'jungle', at: 4505, offset: 7 },
  'jungle-dawn': { land: 'jungle', at: 4505, offset: 7, daylight: 'dawn' },
  'highlands-day': { land: 'highlands', at: 600, offset: 14 },
  'alpine-day': { land: 'alpine', at: 1200, offset: 9 },
  'fjord-day': { land: 'fjord', at: 1180, offset: 8 },
} satisfies Record<string, Place>

export type PlaceName = keyof typeof places

export const grassy = ['jungle-day', 'jungle-dawn', 'highlands-day', 'alpine-day', 'fjord-day']
