import { cycleStage, type DayPhase } from './atmosphere'
import { crossingAt, crossingWall, rainHeard, shelterAt } from './crossings'
import { Noise } from './dsp'
import { smoothStep } from './field'
import { iced, landscapeProfiles } from './landscapes'
import { guardrailAt, roadCoordinates } from './road'
import { insectWarmth } from './snow'
import { soundSpeed } from './sound-design'
import { waterfallsNear } from './waterfalls'
import { woodlandCoverage } from './woodland'
import { clamp, type Settings, shoreHeight, type World } from './world'

export interface Surroundings {
  left: number
  right: number
  enclosure: number
  wall: number
  forest: number
  water: number
  falls: number
  fallsPan: number
  railLeft: number
  railRight: number
  shelter: number
  rain: number
  bore: number
}

export const surveyLayout = {
  near: 12,
  far: 26,
  low: 1.5,
  high: 8.5,
  woods: 30,
  shore: [14, 34, 70],
  reach: 90,
  fallsReach: 45,
  open: 60,
} as const

export function freshSurroundings(): Surroundings {
  return {
    left: 0,
    right: 0,
    enclosure: 0,
    wall: surveyLayout.open,
    forest: 0,
    water: 0,
    falls: 0,
    fallsPan: 0,
    railLeft: 0,
    railRight: 0,
    shelter: 0,
    rain: 1,
    bore: 0,
  }
}

export function surveySurroundings(
  world: World,
  x: number,
  s: number,
  yaw: number,
  out: Surroundings,
  rise = 0,
) {
  const { near, far, low, high, woods, shore, reach, fallsReach, open } = surveyLayout
  const settings = world.settings
  const road = world.road(s)
  let wall: number = open
  let water = 0
  for (const side of [-1, 1]) {
    const close = world.height(road.x + side * near, s) - road.y
    const beyond = world.height(road.x + side * far, s) - road.y
    const rise = Math.max(close, beyond * 0.7)
    const face = smoothStep(clamp((rise - low) / (high - low), 0, 1))
    if (side < 0) out.left = face
    else out.right = face
    if (face > 0.2) wall = Math.min(wall, close > low ? near : far)
    for (const distance of shore) {
      if (world.height(x + side * distance, s) > shoreHeight * 0.4) continue
      water = Math.max(water, 1 - distance / reach)
      break
    }
  }
  out.railLeft = guardrailAt(world, s, -1) ? 1 : 0
  out.railRight = guardrailAt(world, s, 1) ? 1 : 0
  out.enclosure = clamp(
    0.65 * Math.max(out.left, out.right) + 0.6 * Math.min(out.left, out.right),
    0,
    1,
  )
  const across = roadCoordinates(world, x, s).distance
  const site = crossingAt(world, s, 0)
  out.shelter = shelterAt(world, s, across, rise)
  out.rain = rainHeard(world, s, across, rise)
  out.bore = site?.kind === 'tunnel' ? crossingWall(world, site).offset : 0
  if (out.shelter > 0) {
    out.left = out.right = Math.max(out.left, out.right, out.shelter)
    out.enclosure = Math.max(out.enclosure, out.shelter)
    wall = Math.min(wall, Math.max(near, out.bore * 2))
  }
  out.wall = wall
  out.water = water
  const profile = landscapeProfiles[settings.landscape]
  const cover =
    (woodlandCoverage(x - woods, s, settings.seed, settings.landscape) +
      woodlandCoverage(x + woods, s, settings.seed, settings.landscape)) /
    2
  out.forest = clamp(cover * 0.85 + Math.min(0.4, profile.roadside.trees / 120), 0, 1)
  out.falls = 0
  out.fallsPan = 0
  for (const fall of waterfallsNear(world, s)) {
    const ds = fall.foot.s - s
    if (Math.abs(ds) > 400) continue
    const dx = fall.foot.x - x
    const distance = Math.hypot(dx, ds)
    const level = clamp(fall.height / 14, 0.5, 1.4) / (1 + (distance / fallsReach) ** 2)
    if (level <= out.falls) continue
    out.falls = level
    out.fallsPan = clamp((Math.cos(yaw) * dx + Math.sin(yaw) * ds) / (distance + 6), -1, 1)
  }
  return out
}

const phases: Record<DayPhase, { birds: number; insects: number; owls: number; herds: number }> = {
  dawn: { birds: 1, insects: 0.15, owls: 0.25, herds: 0.9 },
  day: { birds: 0.6, insects: 0, owls: 0, herds: 1 },
  sunset: { birds: 0.5, insects: 0.4, owls: 0, herds: 0.8 },
  dusk: { birds: 0.12, insects: 1, owls: 0.55, herds: 0.5 },
  night: { birds: 0, insects: 0.7, owls: 1, herds: 0.25 },
}

export function wildlifeHours(daylight: Settings['daylight'], clock: number) {
  if (daylight !== 'cycle') return phases[daylight]
  const stage = cycleStage(clock)
  const from = phases[stage.from]
  const to = phases[stage.to]
  const blend = (key: keyof typeof from) => from[key] + (to[key] - from[key]) * stage.blend
  return {
    birds: blend('birds'),
    insects: blend('insects'),
    owls: blend('owls'),
    herds: blend('herds'),
  }
}

const breezes: Record<Settings['weather'], number> = {
  clear: 0.12,
  overcast: 0.2,
  rain: 0.25,
  storm: 0.8,
  fog: 0.06,
}

export interface Ambience {
  birds: number
  insects: number
  cicadas: number
  breeze: number
  leaves: number
  water: number
  surf: number
  falls: number
  owls: number
  herds: number
}

export function ambienceLevels(
  settings: Pick<Settings, 'landscape' | 'season' | 'weather' | 'daylight'>,
  clock: number,
  around: Surroundings,
  out: Ambience,
) {
  const hours = wildlifeHours(settings.daylight, clock)
  const open = 1 - around.shelter
  const profile = landscapeProfiles[settings.landscape]
  const winter = settings.season === 'winter'
  const dry = settings.weather === 'clear' || settings.weather === 'overcast' ? 1 : 0
  const calm = settings.weather === 'storm' ? 0 : settings.weather === 'rain' ? 0.25 : 1
  const green = clamp(0.3 + around.forest + (profile.woodland ? 0.2 : 0), 0, 1)
  const hot = profile.sound.climate === 'hot'
  const lush = profile.sound.climate === 'lush'
  out.birds = hours.birds * calm * green * (winter ? 0.35 : 1) * (hot ? 0.4 : 1) * open
  const showery = settings.weather === 'rain' || settings.weather === 'storm'
  out.insects = showery
    ? 0
    : hours.insects * insectWarmth(settings) * (hot ? 0.6 : lush ? 1.3 : 1) * open
  out.cicadas =
    winter || !(hot || lush) ? 0 : dry * clamp(hours.birds * 1.4 - hours.insects, 0, 1) * 0.8 * open
  out.breeze = breezes[settings.weather] * (1 - 0.5 * around.enclosure) * open
  out.leaves = around.forest * (0.25 + breezes[settings.weather]) * (winter ? 0.4 : 1) * open
  const sea = profile.coast !== 'none'
  const frozen = iced(settings) ? 0.3 : 1
  const muffled = 1 - 0.85 * around.shelter
  out.water = (sea ? around.water * 0.35 * frozen : around.water * frozen) * muffled
  out.surf = (sea ? around.water * frozen : 0) * muffled
  out.falls = around.falls * frozen * muffled
  out.owls = hours.owls * calm * clamp(0.35 + around.forest, 0, 1) * (hot ? 0.5 : 1) * open
  out.herds = hours.herds * (settings.weather === 'storm' ? 0.2 : calm > 0.5 ? 1 : 0.6) * open
  return out
}

export function freshAmbience(): Ambience {
  return {
    birds: 0,
    insects: 0,
    cicadas: 0,
    breeze: 0,
    leaves: 0,
    water: 0,
    surf: 0,
    falls: 0,
    owls: 0,
    herds: 0,
  }
}

export type Space = 'open' | 'cut' | 'forest' | 'bore'
export const spaces = ['open', 'cut', 'forest', 'bore'] as const

export const spaceShapes: Record<
  Space,
  {
    seconds: number
    decay: number
    build: number
    bright: number
    dull: number
    tail: number
    echoes: readonly (readonly [seconds: number, level: number])[]
  }
> = {
  open: {
    seconds: 0.5,
    decay: 0.1,
    build: 0.004,
    bright: 5200,
    dull: 1400,
    tail: 0.35,
    echoes: [
      [0.007, 0.5],
      [0.21, 0.22],
    ],
  },
  cut: {
    seconds: 1.5,
    decay: 0.33,
    build: 0.012,
    bright: 6800,
    dull: 1500,
    tail: 0.45,
    echoes: [
      [0.071, 0.8],
      [0.113, 0.62],
      [0.162, 0.5],
      [0.234, 0.38],
      [0.317, 0.3],
      [0.46, 0.2],
    ],
  },
  forest: {
    seconds: 0.9,
    decay: 0.17,
    build: 0.035,
    bright: 3600,
    dull: 650,
    tail: 1,
    echoes: [],
  },
  bore: {
    seconds: 2.6,
    decay: 0.62,
    build: 0.006,
    bright: 2400,
    dull: 260,
    tail: 0.8,
    echoes: [
      [0.028, 0.9],
      [0.057, 0.78],
      [0.086, 0.66],
      [0.115, 0.56],
      [0.172, 0.44],
      [0.26, 0.32],
    ],
  },
}

export function impulseResponse(space: Space, rate: number): [Float32Array, Float32Array] {
  const shape = spaceShapes[space]
  const length = Math.round(shape.seconds * rate)
  const sides: [Float32Array, Float32Array] = [new Float32Array(length), new Float32Array(length)]
  for (let side = 0; side < 2; side++) {
    const data = sides[side as 0 | 1]
    const noise = new Noise(4099 * (side + 1) + space.length * 131)
    let held = 0
    for (let index = 0; index < length; index++) {
      const time = index / rate
      const fade = Math.exp(-time / shape.decay)
      const cutoff = shape.dull + (shape.bright - shape.dull) * fade
      held += (noise.next() - held) * (1 - Math.exp((-2 * Math.PI * cutoff) / rate))
      data[index] = held * fade * (1 - Math.exp(-time / shape.build)) * shape.tail
    }
    for (const [seconds, level] of shape.echoes) {
      const start = Math.round(seconds * (side ? 1.09 : 1) * rate)
      const smear = Math.round(0.006 * rate)
      let soft = 0
      for (let index = 0; index < smear && start + index < length; index++) {
        const window = Math.sin((Math.PI * index) / smear)
        soft += (noise.next() - soft) * 0.5
        data[start + index] = (data[start + index] as number) + soft * window * level * 3
      }
    }
    let mean = 0
    for (let index = 0; index < length; index++) mean += data[index] as number
    mean /= length
    let energy = 0
    for (let index = 0; index < length; index++) {
      const value = (data[index] as number) - mean
      data[index] = value
      energy += value * value
    }
    const scale = 1 / Math.sqrt(Math.max(energy, 1e-9))
    const close = Math.round(0.01 * rate)
    for (let index = 0; index < length; index++) {
      const closing = Math.min(1, (length - index) / close)
      data[index] = (data[index] as number) * scale * closing
    }
  }
  return sides
}

export function spaceMix(around: Surroundings, out: Record<Space, number>) {
  const open = 1 - around.shelter
  out.bore = around.shelter * 1.1
  out.cut = around.enclosure * open
  out.forest = around.forest * (1 - 0.6 * around.enclosure) * open
  out.open = clamp(1 - out.cut - out.forest, 0.2, 1) * 0.6 * open
  return out
}

export const reflectionLayout = {
  rail: { level: 0.7, bright: 7000 },
  bore: { level: 0.95, bright: 3200 },
  cliff: { level: 0.55, bright: 4200 },
  trees: { level: 0.5, bright: 2200, gap: 7, scatter: 0.42 },
  reach: 6,
  least: 0.6,
  shortest: 0.002,
  longest: 0.08,
  spread: 0.6,
} as const

export interface Reflection {
  delay: number
  level: number
  pan: number
  bright: number
  scatter: number
}

export function freshReflection(): Reflection {
  return { delay: reflectionLayout.longest, level: 0, pan: 0, bright: 4000, scatter: 0 }
}

export function reflection(
  around: Surroundings,
  offset: number,
  railOffset: number,
  facing: number,
  out: Reflection,
  only?: -1 | 1,
) {
  const { rail, cliff, trees, bore, reach, least, shortest, longest, spread } = reflectionLayout
  out.level = 0
  out.scatter = 0
  const consider = (side: number, gap: number, level: number, bright: number, scatter = 0) => {
    const distance = Math.max(least, gap)
    const strength = level / (1 + (distance / reach) ** 2)
    if (strength <= out.level) return
    out.level = strength
    out.delay = clamp((2 * distance) / soundSpeed, shortest, longest)
    out.pan = side * Math.sign(facing || 1) * spread
    out.bright = bright
    out.scatter = scatter
  }
  for (const side of only ? [only] : [-1, 1]) {
    const across = railOffset - side * offset
    if ((side < 0 ? around.railLeft : around.railRight) > 0)
      consider(side, across, rail.level, rail.bright)
    if (around.shelter > 0)
      consider(side, around.bore - side * offset, bore.level * around.shelter, bore.bright)
    const face = side < 0 ? around.left : around.right
    if (face > 0.2)
      consider(side, surveyLayout.near - side * offset, cliff.level * face, cliff.bright)
    if (around.forest > 0)
      consider(
        side,
        trees.gap - side * offset,
        trees.level * around.forest,
        trees.bright,
        trees.scatter * around.forest,
      )
  }
  return out
}

export function echoDelay(around: Surroundings) {
  return clamp((2 * around.wall) / 343, 0.04, 0.45)
}
