import { crossingAt } from './crossings'
import { smoothStep } from './field'
import { woodlandCoverage } from './woodland'
import { clamp, random, type Settings, shoreHeight, type Vehicle, type World } from './world'

export const crosswind = {
  air: 1.225,
  side: 1.1,
  cornering: 9,
  slipMost: 0.008,
  fill: 0.82,
  profile: {
    hatchback: 1.48,
    touring: 1.44,
    roadster: 1.25,
    supercar: 1.15,
    pickup: 1.85,
    motorcycle: 0.6,
    bus: 3.1,
  } satisfies Record<Vehicle, number>,
  wind: { clear: 0, overcast: 4, rain: 5, storm: 9, fog: 0 } satisfies Record<
    Settings['weather'],
    number
  >,
  gust: { rise: 0.7, hold: 0.5, fall: 1.8, least: 3.5, most: 9, size: 0.75 },
  sway: { period: 40, swing: 0.5 },
  exposure: { base: 0.3, forest: 0.8, cut: 0.7, dropFrom: 3, dropTo: 18, near: 14, far: 32 },
  survey: { every: 0.25, moved: 8 },
  rolling: { from: 1, span: 6 },
  sound: 14,
}

export interface WindBody {
  length: number
  mass: number
}

export class Crosswind {
  push = 0
  drift = 0
  gust = 0
  exposure = 0
  private clock = 0
  private next = 0
  private started = Number.NEGATIVE_INFINITY
  private size = 0
  private roll: () => number = random(1)
  heading = 0
  private surveyed = Number.NEGATIVE_INFINITY
  private surveyedAt = Number.NaN

  reset(seed: number) {
    this.roll = random(seed * 4241 + 17)
    this.heading = this.roll() * Math.PI * 2
    this.clock = 0
    this.next = this.roll() * crosswind.gust.least
    this.started = Number.NEGATIVE_INFINITY
    this.size = 0
    this.push = this.drift = this.gust = this.exposure = 0
    this.surveyed = Number.NEGATIVE_INFINITY
    this.surveyedAt = Number.NaN
  }

  update(
    world: World,
    x: number,
    s: number,
    yaw: number,
    speed: number,
    shelter: number,
    body: WindBody,
    vehicle: Vehicle,
    dt: number,
  ) {
    const rules = crosswind.gust
    this.clock += dt
    if (this.clock >= this.next) {
      this.started = this.clock
      this.size = 0.55 + 0.45 * this.roll()
      this.next = this.clock + rules.least + (rules.most - rules.least) * this.roll()
    }
    if (
      this.clock - this.surveyed >= crosswind.survey.every ||
      !(Math.abs(s - this.surveyedAt) < crosswind.survey.moved)
    ) {
      this.surveyed = this.clock
      this.surveyedAt = s
      this.exposure = windExposure(world, x, s)
    }
    const open = this.exposure * (1 - clamp(shelter, 0, 1))
    const envelope = gustEnvelope(this.clock - this.started) * this.size
    const mean = crosswind.wind[world.settings.weather]
    const swing =
      Math.sin((this.clock / crosswind.sway.period) * Math.PI * 2) * crosswind.sway.swing
    const towards = this.heading + swing
    const area = body.length * crosswind.profile[vehicle] * crosswind.fill
    const { from, span } = crosswind.rolling
    const rolling = smoothStep(clamp((Math.abs(speed) - from) / span, 0, 1))
    const side = (strength: number) => {
      const across = strength * Math.sin(towards - yaw)
      const along = strength * Math.cos(towards - yaw)
      const apparent = Math.hypot(across, Math.abs(speed) + along)
      return (0.5 * crosswind.air * crosswind.side * area * across * apparent * rolling) / body.mass
    }
    const steady = side(mean * open)
    this.push = side(mean * open * (1 + rules.size * envelope))
    const slip = (this.push - steady) / (crosswind.cornering * 9.81)
    this.drift = clamp(slip, -crosswind.slipMost, crosswind.slipMost) * Math.abs(speed)
    this.gust = (mean * open * envelope) / crosswind.sound
    return this
  }
}

export function gustEnvelope(age: number) {
  const { rise, hold, fall } = crosswind.gust
  if (age < 0) return 0
  if (age < rise) return smoothStep(age / rise)
  if (age < rise + hold) return 1
  return Math.exp(-(age - rise - hold) / fall)
}

export function windExposure(world: World, x: number, s: number) {
  const rules = crosswind.exposure
  const road = world.road(s)
  const site = crossingAt(world, s, 0)
  if (site?.kind === 'tunnel') return 0
  const bridge = site?.kind === 'bridge' ? 1 : 0
  let lowest = Number.POSITIVE_INFINITY
  let rise = 0
  let coast = 0
  for (const side of [-1, 1]) {
    const near = world.height(road.x + side * rules.near, s) - road.y
    const far = world.height(road.x + side * rules.far, s) - road.y
    lowest = Math.min(lowest, -Math.min(near, far))
    rise = Math.max(rise, smoothStep(clamp((Math.max(near, far * 0.7) - 1.5) / 7, 0, 1)))
    if (world.height(x + side * rules.far, s) < shoreHeight * 0.4) coast = 1
  }
  const from = rules.dropFrom
  const to = rules.dropTo
  const ridge = smoothStep(clamp((lowest - from) / (to - from), 0, 1))
  const { seed, landscape } = world.settings
  const forest =
    bridge > 0
      ? 0
      : (woodlandCoverage(x - rules.far, s, seed, landscape) +
          woodlandCoverage(x + rules.far, s, seed, landscape)) /
        2
  const lift = Math.max(bridge, ridge, coast * 0.85)
  const reach = rules.base + (1 - rules.base) * lift
  return clamp(reach * (1 - rules.forest * forest) * (1 - rules.cut * rise * (1 - bridge)), 0, 1)
}
