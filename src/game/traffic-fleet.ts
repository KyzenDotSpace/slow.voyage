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
  { family: 'white', share: 0.25, shades: ['#ecedeb', '#f2f1ec', '#e3e5e4'], finish: 'solid' },
  { family: 'grey', share: 0.18, shades: ['#5d6266', '#73787b', '#46494c'], finish: 'metallic' },
  { family: 'black', share: 0.18, shades: ['#121314', '#1b1c1f', '#0d0f12'], finish: 'metallic' },
  { family: 'silver', share: 0.12, shades: ['#b4b8bb', '#a5aaae', '#c3c5c6'], finish: 'metallic' },
  { family: 'blue', share: 0.09, shades: ['#1f3a66', '#2c4f86', '#16294a'], finish: 'metallic' },
  { family: 'red', share: 0.07, shades: ['#9d1a1c', '#7e1418', '#b42620'], finish: 'solid' },
  { family: 'beige', share: 0.03, shades: ['#b9a989', '#a39274'], finish: 'metallic' },
  { family: 'green', share: 0.03, shades: ['#2b4434', '#3d5a3a'], finish: 'metallic' },
  { family: 'brown', share: 0.02, shades: ['#4a3426', '#5e4433'], finish: 'metallic' },
  { family: 'orange', share: 0.015, shades: ['#c8561c'], finish: 'solid' },
  { family: 'yellow', share: 0.015, shades: ['#d9ad1a'], finish: 'solid' },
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
