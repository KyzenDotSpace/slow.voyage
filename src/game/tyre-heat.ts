import type { WheelState } from './suspension'
import type { Settings } from './world'

export const tyreHeat = {
  warm: 80,
  window: { from: 65, to: 100 },
  cold: 0.92,
  greasy: 0.84,
  scorch: 140,
  slip: 0.25,
  roll: 0.06,
  cool: 0.02,
  airflow: 30,
  wet: 1.8,
}

const landscapeWarmth: Partial<Record<Settings['landscape'], number>> = {
  desert: 12,
  jungle: 9,
  canyon: 10,
  alpine: -8,
  fjord: -6,
}

const seasonWarmth: Record<Settings['season'], number> = {
  summer: 6,
  autumn: -3,
  winter: -12,
}

export function ambientTemperature(
  settings: Pick<Settings, 'landscape' | 'season' | 'daylight' | 'weather'>,
) {
  const wet = settings.weather === 'rain' || settings.weather === 'storm' ? -5 : 0
  const night = settings.daylight === 'night' ? -6 : settings.daylight === 'day' ? 3 : 0
  return (
    16 +
    (landscapeWarmth[settings.landscape] ?? 0) +
    (seasonWarmth[settings.season] ?? 0) +
    wet +
    night
  )
}

function smooth(value: number, from: number, to: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export function tyreGrip(temperature: number) {
  const { window, cold, greasy, scorch } = tyreHeat
  const warmed = cold + (1 - cold) * smooth(temperature, 10, window.from)
  return warmed - (1 - greasy) * smooth(temperature, window.to, scorch)
}

export function rubberGrip(temperature: number, surface: number) {
  return 1 - (1 - tyreGrip(temperature)) * Math.min(1, Math.max(0, surface))
}

export function overheat(temperature: number) {
  return smooth(temperature, tyreHeat.window.to, tyreHeat.scorch)
}

export function warmTyres(
  wheels: readonly Pick<WheelState, 'heat' | 'slip' | 'load' | 'contact'>[],
  restingLoad: number,
  speed: number,
  ambient: number,
  wet: boolean,
  dt: number,
) {
  const pace = Math.abs(speed)
  const cooling = tyreHeat.cool * (1 + pace / tyreHeat.airflow) * (wet ? tyreHeat.wet : 1)
  for (const wheel of wheels) {
    const work = wheel.contact ? wheel.slip * (wheel.load / restingLoad) * pace : 0
    const flex = wheel.contact ? tyreHeat.roll * pace : 0
    const gain = tyreHeat.slip * work + flex
    wheel.heat += (gain - cooling * (wheel.heat - ambient)) * dt
  }
}
