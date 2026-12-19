import { puddleLevel } from './road-condition'
import { snowLies } from './snow'
import type { Settings } from './world'

type Climate = Pick<Settings, 'season' | 'weather' | 'landscape' | 'daylight'>

function rainLevel(settings: Climate) {
  return snowLies(settings) ? 2 : puddleLevel(settings.weather)
}

export const filmLayout = { damp: 0.1, fade: 4, loss: { rain: 0.28, storm: 0.38 } }

export const filmSoak = 16

export function rainFalling(weather: Settings['weather']) {
  return weather === 'rain' || weather === 'storm'
}

function wetLoss(weather: Settings['weather']) {
  return weather === 'storm' ? filmLayout.loss.storm : filmLayout.loss.rain
}

export class RoadFilm {
  wetness = 0
  level = 2
  private source = 2
  private loss = 0
  private target = 0
  private penalty = 0
  constructor(settings: Climate) {
    this.reset(settings)
  }
  reset(settings: Climate) {
    this.aim(settings)
    this.wetness = this.target
    this.level = this.puddles()
  }
  advance(settings: Climate, dt: number) {
    this.aim(settings)
    this.wetness =
      this.target > this.wetness
        ? Math.min(this.target, this.wetness + dt / filmSoak)
        : Math.max(this.target, this.wetness - dt / filmLayout.fade)
    this.level = this.puddles()
  }
  get settled() {
    return this.wetness === this.target
  }
  get damp() {
    return this.wetness > filmLayout.damp
  }
  get residualGrip() {
    return 1 - this.loss * this.wetness
  }
  gripFactor(weather: Settings['weather']) {
    return this.residualGrip / (rainFalling(weather) ? 1 - this.penalty : 1)
  }
  private aim(settings: Climate) {
    const next = rainLevel(settings)
    if (next < 1) {
      this.target = 1
      this.source = next
      this.loss = this.penalty = wetLoss(settings.weather)
    } else if (snowLies(settings)) {
      this.target = this.wetness = this.penalty = 0
    } else this.target = this.penalty = 0
  }
  private puddles() {
    return this.wetness > 0 ? this.source + (1 - this.wetness) * (2 - this.source) : 2
  }
}
