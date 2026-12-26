import { cycleStage } from './atmosphere'
import type { Landscape } from './landscapes'
import { clamp, type Settings, type TrafficLevel } from './world'

export type TrafficKind = 'hatch' | 'saloon' | 'estate' | 'suv' | 'van' | 'pickup' | 'sport'

export interface TrafficModel {
  id: string
  kind: TrafficKind
  weight: number
}

export const trafficModels: readonly TrafficModel[] = [
  { id: 'ford-fiesta-ecoboost', kind: 'hatch', weight: 1.4 },
  { id: 'volkswagen-golf-gti', kind: 'hatch', weight: 1.4 },
  { id: 'ford-focus-tdci', kind: 'hatch', weight: 1.3 },
  { id: 'skoda-octavia-rs', kind: 'estate', weight: 1.3 },
  { id: 'ford-mondeo-tdci', kind: 'saloon', weight: 1 },
  { id: 'audi-a6-3-0-tdi', kind: 'saloon', weight: 0.9 },
  { id: 'volkswagen-tiguan-2-0-tsi', kind: 'suv', weight: 1.5 },
  { id: 'ford-transit-connect', kind: 'van', weight: 0.8 },
  { id: 'ford-f-150-5-0', kind: 'pickup', weight: 0.5 },
  { id: 'porsche-911-gt3', kind: 'sport', weight: 0.15 },
]

export const trafficKindMix: Record<Landscape, Partial<Record<TrafficKind, number>>> = {
  highlands: { van: 1.3, suv: 1.1 },
  alpine: { hatch: 1.2, sport: 3, suv: 1.2 },
  desert: { pickup: 4, suv: 1.6, hatch: 0.6, sport: 0.5 },
  forest: { estate: 1.4, pickup: 1.6, van: 1.2 },
  canyon: { pickup: 3, suv: 1.5, sport: 2 },
  fjord: { estate: 1.5, suv: 1.3, sport: 0.5 },
  jungle: { pickup: 2.5, van: 1.6, sport: 0.3 },
}

export type PaintFinish = 'solid' | 'metallic'

export interface TrafficPaint {
  family: string
  share: number
  shades: readonly string[]
  finish: PaintFinish
}

export const trafficPaints: readonly TrafficPaint[] = [
  { family: 'white', share: 0.28, shades: ['#d9dad7', '#dedcd5', '#d2d5d5'], finish: 'solid' },
  { family: 'grey', share: 0.21, shades: ['#5a5f63', '#6d7276', '#43474a'], finish: 'metallic' },
  { family: 'black', share: 0.19, shades: ['#1d1f21', '#24262a', '#181b20'], finish: 'metallic' },
  { family: 'silver', share: 0.12, shades: ['#a9adb0', '#9b9fa3', '#b5b7b8'], finish: 'metallic' },
  { family: 'blue', share: 0.1, shades: ['#28374d', '#3b4d63', '#1b2536'], finish: 'metallic' },
  { family: 'red', share: 0.04, shades: ['#7a1a1c', '#5e1519', '#8f2420'], finish: 'solid' },
  { family: 'beige', share: 0.02, shades: ['#a39a86', '#8f8674'], finish: 'metallic' },
  { family: 'green', share: 0.02, shades: ['#2c3a32', '#3f4b3e'], finish: 'metallic' },
  { family: 'brown', share: 0.01, shades: ['#40332a', '#54443a'], finish: 'metallic' },
  { family: 'orange', share: 0.005, shades: ['#a84a1e'], finish: 'solid' },
  { family: 'yellow', share: 0.005, shades: ['#c09a24'], finish: 'solid' },
]

export interface TrafficDensity {
  oncoming: number
  same: number
  speed: number
}

export const trafficDensity: Record<Landscape, TrafficDensity> = {
  highlands: { oncoming: 2.5, same: 2, speed: 23 },
  alpine: { oncoming: 3, same: 2.2, speed: 19 },
  desert: { oncoming: 1.6, same: 0.8, speed: 28 },
  forest: { oncoming: 3, same: 1.4, speed: 22 },
  canyon: { oncoming: 2, same: 1, speed: 25 },
  fjord: { oncoming: 2.5, same: 1.6, speed: 21 },
  jungle: { oncoming: 3, same: 1.5, speed: 18 },
}

export const trafficLimits = { oncoming: [1, 6], same: [0.5, 3] } as const

export const trafficLevelShare: Record<TrafficLevel, number> = { off: 0, light: 0.45, normal: 1 }

export const trafficHours = { dawn: 0.55, day: 1, sunset: 0.85, dusk: 0.6, night: 0.3 } as const
export const trafficWeather = { clear: 1, overcast: 1, rain: 0.85, storm: 0.6, fog: 0.75 } as const
export const trafficPace = {
  weather: { clear: 1, overcast: 1, rain: 0.88, storm: 0.78, fog: 0.82 },
  winter: 0.9,
  night: 0.94,
  spread: [0.86, 1.12],
} as const

type TrafficChoice = Pick<Settings, 'landscape' | 'traffic' | 'daylight' | 'weather' | 'season'>

export function trafficHour(daylight: Settings['daylight'], clock: number) {
  if (daylight !== 'cycle') return trafficHours[daylight]
  const stage = cycleStage(clock)
  return (
    trafficHours[stage.from] + (trafficHours[stage.to] - trafficHours[stage.from]) * stage.blend
  )
}

export function trafficRates(settings: TrafficChoice, clock = 0) {
  const density = trafficDensity[settings.landscape]
  const level = trafficLevelShare[settings.traffic]
  const mood = trafficHour(settings.daylight, clock) * trafficWeather[settings.weather]
  const [fewest, most] = trafficLimits.oncoming
  const [rarest, busiest] = trafficLimits.same
  const dark = settings.daylight === 'night' ? trafficPace.night : 1
  const winter = settings.season === 'winter' ? trafficPace.winter : 1
  return {
    oncoming: level * clamp(density.oncoming * mood, fewest, most),
    same: level * clamp(density.same * mood, rarest, busiest),
    speed: density.speed * trafficPace.weather[settings.weather] * dark * winter,
  }
}

export function weightedPick<T>(items: readonly T[], weight: (item: T) => number, roll: number) {
  const total = items.reduce((sum, item) => sum + Math.max(0, weight(item)), 0)
  let left = roll * total
  for (const item of items) {
    left -= Math.max(0, weight(item))
    if (left < 0) return item
  }
  return items[items.length - 1] as T
}

export function pickModel(landscape: Landscape, roll: number) {
  const mix = trafficKindMix[landscape]
  const model = weightedPick(trafficModels, (item) => item.weight * (mix[item.kind] ?? 1), roll)
  return trafficModels.indexOf(model)
}

export function pickPaint(roll: number, shadeRoll: number) {
  const paint = weightedPick(trafficPaints, (item) => item.share, roll)
  const shade =
    paint.shades[Math.min(paint.shades.length - 1, Math.floor(shadeRoll * paint.shades.length))]
  return { color: shade ?? '#888888', finish: paint.finish, family: paint.family }
}
