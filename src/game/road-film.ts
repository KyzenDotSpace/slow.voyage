import { puddleLevel } from './road-condition'
import { snowLies } from './snow'
import type { Settings } from './world'

type Climate = Pick<Settings, 'season' | 'weather' | 'landscape' | 'daylight'>

function rainLevel(settings: Climate) {
  return snowLies(settings) ? 2 : puddleLevel(settings.weather)
}

export const filmLayout = {
  damp: 0.1,
  drain: 8,
  dry: { sun: 60, longest: 95, dim: 1.25, covered: 1.2, cold: 1.2 },
  pools: 1.3,
  dampLook: 0.5,
  dampGrip: 0.3,
  drip: 3.2,
  loss: { rain: 0.28, storm: 0.38 },
}

export const filmSoak = 16

export function rainFalling(weather: Settings['weather']) {
  return weather === 'rain' || weather === 'storm'
}

export function dryingTime(settings: Climate) {
  const { sun, longest, dim, covered, cold } = filmLayout.dry
  const lit = settings.daylight === 'day' || settings.daylight === 'cycle'
  const clear = settings.weather === 'clear'
  const time =
    sun * (lit ? 1 : dim) * (clear ? 1 : covered) * (settings.season === 'winter' ? cold : 1)
  return Math.min(longest, time)
}

function wetLoss(weather: Settings['weather']) {
  return weather === 'storm' ? filmLayout.loss.storm : filmLayout.loss.rain
}

export class RoadFilm {
  wetness = 0
  water = 0
  pools = 0
  cover = 0
  level = 2
  private dryTime: number = filmLayout.dry.sun
  private source = 2
  private loss = 0
  private target = 0
  private penalty = 0
  constructor(settings: Climate) {
    this.reset(settings)
  }
  reset(settings: Climate) {
    this.aim(settings)
    this.wetness = this.water = this.pools = this.target
    this.level = this.puddles()
  }
  advance(settings: Climate, dt: number) {
    this.aim(settings)
    const target = this.target
    const soak = dt / filmSoak
    const dry = dt / this.dryTime
    const step = (value: number, fall: number) =>
      target > value ? Math.min(target, value + soak) : Math.max(target, value - fall)
    this.wetness = step(this.wetness, dry)
    this.water = Math.min(this.wetness, step(this.water, dt / filmLayout.drain))
    this.pools = step(this.pools, dry / filmLayout.pools)
    this.level = this.puddles()
  }
  shelter(amount: number, dt: number) {
    this.cover = amount < this.cover ? amount : Math.min(amount, this.cover + dt / filmLayout.drip)
  }
  get here() {
    return this.wetness * (1 - this.cover)
  }
  get waterHere() {
    return this.water * (1 - this.cover)
  }
  get look() {
    return Math.max(this.water, this.wetness * filmLayout.dampLook)
  }
  get wet() {
    return this.water > filmLayout.damp
  }
  get dampHere() {
    return this.here > filmLayout.damp
  }
  get settled() {
    return this.wetness === this.target && this.water === this.target && this.pools === this.target
  }
  get damp() {
    return this.wetness > filmLayout.damp
  }
  get residualGrip() {
    const { dampGrip } = filmLayout
    return 1 - this.loss * (dampGrip * this.here + (1 - dampGrip) * this.waterHere)
  }
  gripFactor(weather: Settings['weather']) {
    return this.residualGrip / (rainFalling(weather) ? 1 - this.penalty * (1 - this.cover) : 1)
  }
  private aim(settings: Climate) {
    this.dryTime = dryingTime(settings)
    const next = rainLevel(settings)
    if (next < 1) {
      this.target = 1
      this.source = next
      this.loss = this.penalty = wetLoss(settings.weather)
    } else if (snowLies(settings)) {
      this.target = this.wetness = this.water = this.pools = this.penalty = 0
    } else this.target = this.penalty = 0
  }
  private puddles() {
    return this.pools > 0 ? this.source + (1 - this.pools) * (2 - this.source) : 2
  }
}
