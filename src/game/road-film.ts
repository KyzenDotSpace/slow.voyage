import { puddleLevel } from './road-condition'
import { airTemperature, snowPack } from './snow'
import type { Settings } from './world'

type Climate = Pick<Settings, 'season' | 'weather' | 'landscape' | 'daylight'>

function rainLevel(settings: Climate) {
  return snowPack(settings) >= 0.35 ? 2 : puddleLevel(settings.weather)
}

export const filmLayout = { damp: 0.1 }

export class RoadFilm {
  wetness = 0
  level = 2
  private source = 2
  private loss = 0
  constructor(settings: Climate) {
    this.reset(settings)
  }
  reset(settings: Climate) {
    this.source = rainLevel(settings)
    this.level = this.source
    this.wetness = this.level < 1 ? 1 : 0
    this.loss = this.source === puddleLevel('storm') ? 0.38 : 0.28
  }
  advance(settings: Climate, dt: number) {
    const next = rainLevel(settings)
    if (next < 1) {
      this.reset(settings)
      return
    }
    if (!this.wetness) return
    const evaporation = Math.max(0.15, (airTemperature(settings) + 7) / 25)
    const sun = settings.weather === 'clear' && settings.daylight === 'day' ? 1 : 0.45
    this.wetness = Math.max(0, this.wetness - (dt * evaporation * sun) / 150)
    this.level = this.wetness ? this.source + (1 - this.wetness) * 0.82 : 2
  }
  get damp() {
    return this.wetness > filmLayout.damp
  }
  get residualGrip() {
    return 1 - this.loss * this.wetness
  }
  gripFactor(weather: Settings['weather']) {
    return weather === 'rain' || weather === 'storm' ? 1 : this.residualGrip
  }
}
