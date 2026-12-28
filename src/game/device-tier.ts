import type { Level } from './quality-hold'
import type { Settings } from './world'

export type Tier = Settings['quality']

export interface DeviceTraits {
  renderer: string
  memory: number
  cores: number
  ratio: number
  pixels: number
  mobile: boolean
}

export interface TierMemory {
  version: number
  key: string
  tier: Tier
  score: number
  measured: number
  strained?: Tier
  full?: Tier
  dropped?: Tier
}

export const tierPlan = {
  version: 2,
  remembered: 12 * 60 * 60 * 1000,
  storageKey: 'slow-voyage-device',
  chosenKey: 'slow-voyage-quality-chosen',
  levelKey: 'slow-voyage-level',
  benchmarkUnits: 160,
  burstUnits: 32,
  benchmarkCap: 250,
  ultraScore: 9,
  highScore: 4.5,
  largeScreen: 3840 * 2160,
} as const

const tiers: Tier[] = ['low', 'high', 'ultra']

const softwareGpu = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i
const weakGpu =
  /mali-[24t]|mali-g(31|5[0-9]|6[0-9]|7[0-6])\b|adreno \(tm\) ?[1-5]\d\d|adreno \(tm\) 6[0-1]\d|powervr|sgx|intel\(r\) (hd|uhd) graphics( [2-6]\d\d)?\b|intel.*(gma|bay ?trail|atom)|videocore|tegra/i
const strongGpu =
  /geforce (rtx|gtx (9[5-8]0|10[6-8]0|16))|nvidia rtx|quadro rtx|radeon (rx|pro (5|w[5-9]))|apple m\d|arc a\d/i

export function weakerTier(tier: Tier): Tier {
  return tiers[Math.max(0, tiers.indexOf(tier) - 1)] ?? 'low'
}

function lowerOf(a: Tier, b: Tier): Tier {
  return tiers.indexOf(a) <= tiers.indexOf(b) ? a : b
}

function higherOf(a: Tier, b: Tier): Tier {
  return lowerOf(a, b) === a ? b : a
}

export function deviceCeiling(traits: DeviceTraits): Tier {
  if (softwareGpu.test(traits.renderer)) return 'low'
  let ceiling: Tier = 'ultra'
  if (weakGpu.test(traits.renderer)) ceiling = 'low'
  if ((traits.memory > 0 && traits.memory <= 2) || (traits.cores > 0 && traits.cores <= 2))
    ceiling = 'low'
  if ((traits.memory > 0 && traits.memory <= 4) || (traits.cores > 0 && traits.cores <= 4))
    ceiling = lowerOf(ceiling, 'high')
  if (traits.mobile && !strongGpu.test(traits.renderer)) ceiling = lowerOf(ceiling, 'high')
  if (
    traits.pixels * traits.ratio * traits.ratio > tierPlan.largeScreen * 2 &&
    !strongGpu.test(traits.renderer)
  )
    ceiling = lowerOf(ceiling, 'high')
  return ceiling
}

export function strongDesktop(traits: DeviceTraits) {
  return !traits.mobile && strongGpu.test(traits.renderer)
}

export function tierForScore(score: number, ceiling: Tier, strong = false): Tier {
  const ultra = strong ? tierPlan.highScore : tierPlan.ultraScore
  const measured: Tier = score >= ultra ? 'ultra' : score >= tierPlan.highScore ? 'high' : 'low'
  return lowerOf(strong ? higherOf(measured, 'high') : measured, ceiling)
}

export function deviceKey(traits: DeviceTraits) {
  return [
    traits.renderer,
    traits.memory,
    traits.cores,
    traits.ratio,
    traits.mobile ? 'mobile' : 'desk',
  ].join('|')
}

function kernelUnit(grid: Float32Array, unit: number) {
  let sum = 0
  for (let index = 0; index < grid.length; index++) {
    const x = (index & 63) * 0.37 + unit
    const y = (index >> 6) * 0.53
    const value = Math.sin(x * 1.7 + Math.cos(y * 0.9)) * Math.exp(-(index & 7) * 0.1)
    grid[index] = (grid[(index * 31) & (grid.length - 1)] ?? 0) * 0.5 + value
    sum += grid[index] ?? 0
  }
  const points: { x: number; y: number }[] = []
  for (let point = 0; point < 96; point++) points.push({ x: point * unit, y: sum % 7 })
  for (const point of points) sum += point.x * 1e-6 + point.y
  return sum
}

export function benchmarkCpu(now: () => number = () => performance.now()) {
  const grid = new Float32Array(4096)
  let sink = kernelUnit(grid, 0)
  const began = now()
  let units = 0
  let quickest = Number.POSITIVE_INFINITY
  while (units < tierPlan.benchmarkUnits) {
    const burst = now()
    for (let unit = 0; unit < tierPlan.burstUnits; unit++) sink += kernelUnit(grid, ++units)
    const ended = now()
    quickest = Math.min(quickest, Math.max(0.01, ended - burst))
    if (ended - began > tierPlan.benchmarkCap) break
  }
  return Number.isFinite(sink) ? tierPlan.burstUnits / quickest : 0
}

export function readTraits(): DeviceTraits {
  const navigatorLike = globalThis.navigator as
    | (Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } })
    | undefined
  let renderer = ''
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    const debug = context?.getExtension('WEBGL_debug_renderer_info')
    if (context && debug) renderer = String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {}
  const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false
  return {
    renderer,
    memory: navigatorLike?.deviceMemory ?? 0,
    cores: navigatorLike?.hardwareConcurrency ?? 0,
    ratio: globalThis.devicePixelRatio ?? 1,
    pixels: (globalThis.screen?.width ?? 0) * (globalThis.screen?.height ?? 0),
    mobile:
      navigatorLike?.userAgentData?.mobile ?? (coarse && (navigatorLike?.maxTouchPoints ?? 0) > 0),
  }
}

interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function storedTier(store: Store | null, now: number): TierMemory | null {
  try {
    const memory = JSON.parse(store?.getItem(tierPlan.storageKey) ?? 'null') as TierMemory | null
    if (!memory || memory.version !== tierPlan.version) return null
    const age = now - memory.measured
    if (!(age >= 0 && age < tierPlan.remembered)) return null
    return tiers.includes(memory.tier) ? memory : null
  } catch {
    return null
  }
}

export function recallTier(store: Store | null, key: string, now = Date.now()): TierMemory | null {
  const memory = storedTier(store, now)
  return memory?.key === key ? memory : null
}

export function rememberTier(store: Store | null, memory: Omit<TierMemory, 'version'>) {
  try {
    store?.setItem(tierPlan.storageKey, JSON.stringify({ version: tierPlan.version, ...memory }))
  } catch {}
}

function flooredTier(tier: Tier, traits: DeviceTraits): Tier {
  return strongDesktop(traits) ? higherOf(tier, lowerOf('high', deviceCeiling(traits))) : tier
}

export function strainedTier(quality: Tier, traits = readTraits()): Tier {
  return lowerOf(quality, flooredTier(weakerTier(quality), traits))
}

export function lowerRememberedTier(
  store: Store | null,
  tier: Tier,
  traits = readTraits(),
  now = Date.now(),
) {
  const key = deviceKey(traits)
  const memory = recallTier(store, key, now)
  rememberTier(store, {
    key,
    tier: flooredTier(tier, traits),
    score: memory?.score ?? 0,
    measured: memory?.measured ?? now,
    strained: memory?.strained,
  })
}

export class StrainVisit {
  private busy = false
  private overloaded = false
  private earlier: Tier | null | undefined

  constructor(private store: Store | null) {}

  strained(quality: Tier, traits = readTraits(), now = Date.now()): Tier {
    this.busy = true
    const eased = flooredTier(weakerTier(quality), traits)
    const key = deviceKey(traits)
    const memory = recallTier(this.store, key, now)
    if (!memory) {
      this.earlier ??= null
      rememberTier(this.store, { key, tier: 'ultra', score: 0, measured: now, strained: eased })
    } else {
      const earlier = this.recallEarlier(memory)
      const tier = earlier ? lowerOf(memory.tier, higherOf(earlier, eased)) : memory.tier
      const full = memory.full ?? (tier === memory.tier ? undefined : memory.tier)
      rememberTier(this.store, { ...memory, tier, strained: eased, full })
    }
    return lowerOf(quality, eased)
  }

  dropped(tier: Tier, traits = readTraits(), now = Date.now()) {
    if (this.overloaded) return
    this.overloaded = true
    const key = deviceKey(traits)
    const memory = recallTier(this.store, key, now)
    if (memory?.dropped) return lowerRememberedTier(this.store, memory.dropped, traits, now)
    const fresh = { key, tier: 'ultra' as const, score: 0, measured: now }
    rememberTier(this.store, { ...(memory ?? fresh), dropped: flooredTier(tier, traits) })
  }

  calm(now = Date.now()) {
    this.recovered(now)
    if (this.busy || this.earlier !== undefined) return
    const memory = storedTier(this.store, now)
    if (!memory) return
    if (!this.recallEarlier(memory) && !memory.full) return
    rememberTier(this.store, {
      ...memory,
      tier: memory.full ?? memory.tier,
      strained: undefined,
      full: undefined,
    })
  }

  private recovered(now: number) {
    if (this.overloaded) return
    const memory = storedTier(this.store, now)
    if (memory?.dropped) rememberTier(this.store, { ...memory, dropped: undefined })
  }

  private recallEarlier(memory: TierMemory) {
    if (this.earlier === undefined) this.earlier = memory.strained ?? null
    return this.earlier
  }
}

export function playerChoseQuality(store: Store | null) {
  try {
    return store?.getItem(tierPlan.chosenKey) === 'yes'
  } catch {
    return false
  }
}

export function markQualityChosen(store: Store | null) {
  try {
    store?.setItem(tierPlan.chosenKey, 'yes')
  } catch {}
}

const levels: readonly string[] = ['low', 'plain', 'high', 'ultra'] satisfies Level[]

export function recallLevel(store: Store | null): Level | null {
  try {
    const level = store?.getItem(tierPlan.levelKey) ?? ''
    return levels.includes(level) ? (level as Level) : null
  } catch {
    return null
  }
}

export function rememberLevel(store: Store | null, level: Level) {
  try {
    store?.setItem(tierPlan.levelKey, level)
  } catch {}
}

export function startingTier(
  store: Store | null,
  traits: DeviceTraits = readTraits(),
  measure: () => number = benchmarkCpu,
  now = Date.now(),
) {
  const key = deviceKey(traits)
  const remembered = recallTier(store, key, now)
  const measured = tierForScore(measure(), deviceCeiling(traits), strongDesktop(traits))
  return remembered ? lowerOf(remembered.tier, measured) : measured
}
