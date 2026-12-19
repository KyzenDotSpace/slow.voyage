const kmh = 1 / 3.6

export const calloutRules = {
  watch: 60,
  moving: 2,
  pass: { clear: 1.2, closing: 20 * kmh, tiers: [1.2, 0.7, 0.35] },
  oncoming: { clear: 1.5, tiers: [1.5, 0.9, 0.45] },
  speed: { over: 130 * kmh, clear: 3, tiers: [130 * kmh, 160 * kmh, 190 * kmh] },
  thread: { clear: 2, window: 0.6, tiers: [2, 1.2, 0.7] },
  chain: { calm: 4, most: 8 },
  show: 1.5,
  bank: 2.2,
  lost: 1.1,
  waiting: 3,
  countFrom: 0.6,
} as const

export type CalloutKind = 'pass' | 'oncoming' | 'speed' | 'thread'
type Tiers = readonly [string, string, string]

export const calloutWords: Record<CalloutKind, Tiers> = {
  pass: ['Close pass', 'Tight pass', 'Razor pass'],
  oncoming: ['Close shave', 'Hairline', 'Whisker'],
  speed: ['Swift pass', 'Rapid pass', 'Streak'],
  thread: ['Threaded', 'Needle', 'Eye of the needle'],
}

export const calloutPoints: Record<CalloutKind, readonly [number, number, number]> = {
  pass: [100, 200, 350],
  oncoming: [150, 300, 500],
  speed: [120, 200, 300],
  thread: [400, 600, 900],
}

export interface Callout {
  id: number
  kind: CalloutKind | 'bank' | 'lost'
  tier: Tier
  word: string
  points: number
  chain: number
}

export interface CalloutPlayer {
  x: number
  s: number
  yaw: number
  speed: number
  halfWidth: number
  front: number
  rear: number
}

export interface CalloutCar {
  slot: number
  x: number
  along: number
  yaw: number
  speed: number
  halfWidth: number
  halfLength: number
}

export interface CalloutFrame {
  dt: number
  player: CalloutPlayer
  cars: readonly CalloutCar[]
  manual: boolean
  contact: boolean
  offRoad: boolean
}

interface Track {
  eligible: boolean
  overlapped: boolean
  clear: number
  side: number
  closing: number
  oncoming: boolean
  moving: boolean
}

interface Recent {
  age: number
  side: number
  clear: number
  shown: number | null
}

type Scored = Omit<Callout, 'id' | 'chain'>

export type Tier = 0 | 1 | 2
type Bounds = readonly [number, number, number]

const descending = (value: number, tiers: Bounds): Tier =>
  value < tiers[2] ? 2 : value < tiers[1] ? 1 : 0
const ascending = (value: number, tiers: Bounds): Tier =>
  value >= tiers[2] ? 2 : value >= tiers[1] ? 1 : 0

export function scored(kind: CalloutKind, tier: Tier) {
  return { kind, tier, word: calloutWords[kind][tier], points: calloutPoints[kind][tier] }
}

export function classifyPass(
  track: Omit<Track, 'eligible' | 'overlapped' | 'side'>,
  speed: number,
) {
  const { pass, oncoming, speed: fast } = calloutRules
  if (track.oncoming)
    return track.clear < oncoming.clear
      ? scored('oncoming', descending(track.clear, oncoming.tiers))
      : null
  if (!track.moving) return null
  if (track.clear < pass.clear && track.closing > pass.closing)
    return scored('pass', descending(track.clear, pass.tiers))
  if (speed > fast.over && track.clear < fast.clear && track.closing > 0)
    return scored('speed', ascending(speed, fast.tiers))
  return null
}

export class CalloutQueue {
  current: Callout | null = null
  private waiting: Callout[] = []
  private shown = 0
  private listeners = new Set<() => void>()

  push(callout: Callout) {
    if (!this.current) return this.show(callout)
    this.waiting.push(callout)
    if (this.waiting.length > calloutRules.waiting) this.waiting.shift()
  }

  tick(dt: number) {
    if (!this.current) return
    this.shown += dt
    if (this.shown < holdFor(this.current)) return
    this.show(this.waiting.shift() ?? null)
  }

  upgrade(replaced: readonly (number | null)[], callout: Callout) {
    this.waiting = this.waiting.filter((waiting) => !replaced.includes(waiting.id))
    if (this.current && replaced.includes(this.current.id)) return this.show(callout)
    this.push(callout)
  }

  clear() {
    this.waiting.length = 0
    if (this.current) this.show(null)
  }

  get pending() {
    return this.waiting.length
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private show(callout: Callout | null) {
    this.current = callout
    this.shown = 0
    for (const listener of this.listeners) listener()
  }
}

export interface ChainState {
  count: number
  total: number
  mark: number
}

export class ChainView {
  state: ChainState = { count: 0, total: 0, mark: 0 }
  private listeners = new Set<() => void>()

  set(state: ChainState) {
    if (
      state.count === this.state.count &&
      state.total === this.state.total &&
      state.mark === this.state.mark
    )
      return
    this.state = state
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export function countedPoints(award: number, progress: number) {
  if (award <= 0) return award
  const settled = Math.min(1, Math.max(0, progress))
  const eased = 1 - (1 - settled) ** 3
  const share = calloutRules.countFrom + (1 - calloutRules.countFrom) * eased
  return Math.max(1, Math.round(award * share))
}

export function holdFor(callout: Pick<Callout, 'kind'>) {
  if (callout.kind === 'bank') return calloutRules.bank
  if (callout.kind === 'lost') return calloutRules.lost
  return calloutRules.show
}

export class DrivingCallouts {
  readonly queue = new CalloutQueue()
  readonly view = new ChainView()
  chain = { count: 0, total: 0, calm: 0 }
  onCallout: ((callout: Callout) => void) | null = null
  private tracks = new Map<number, Track>()
  private recent: Recent[] = []
  private serial = 0
  private scored = 0

  update(frame: CalloutFrame) {
    const dt = Math.min(Math.max(frame.dt, 0), 0.25)
    this.queue.tick(dt)
    if (!frame.manual) this.reset(false)
    else if (frame.contact || frame.offRoad) this.reset(true)
    else {
      this.watch(frame)
      this.settle(dt)
    }
    this.view.set({ count: this.chain.count, total: this.chain.total, mark: this.scored })
  }

  reset(lost: boolean) {
    this.tracks.clear()
    this.recent.length = 0
    if (lost && this.chain.count > 1)
      this.emit({ kind: 'lost', tier: 0, word: 'Chain lost', points: 0 })
    this.chain = { count: 0, total: 0, calm: 0 }
  }

  private watch(frame: CalloutFrame) {
    const { player } = frame
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    const seen = new Set<number>()
    for (const car of frame.cars) {
      const dx = car.x - player.x
      const ds = car.along - player.s
      if (Math.hypot(dx, ds) > calloutRules.watch) continue
      seen.add(car.slot)
      const ahead = -sin * dx + cos * ds
      const aside = cos * dx + sin * ds
      const front = player.front + car.halfLength
      const back = player.rear + car.halfLength
      let track = this.tracks.get(car.slot)
      if (!track) {
        const facing = Math.cos(car.yaw - player.yaw)
        track = {
          eligible: ahead > front,
          overlapped: false,
          clear: Number.POSITIVE_INFINITY,
          side: 0,
          closing: 0,
          oncoming: facing < 0,
          moving: car.speed > calloutRules.moving,
        }
        this.tracks.set(car.slot, track)
      }
      if (!track.eligible) continue
      if (ahead <= front && (ahead >= -back || !track.overlapped)) {
        track.overlapped = true
        const clear = Math.abs(aside) - player.halfWidth - car.halfWidth
        if (clear < track.clear) {
          track.clear = clear
          track.side = Math.sign(aside)
        }
        track.closing = Math.max(
          track.closing,
          player.speed - car.speed * Math.cos(car.yaw - player.yaw),
        )
        track.moving ||= car.speed > calloutRules.moving
      }
      if (ahead < -back) {
        if (track.overlapped) this.passed(track, player.speed)
        track.eligible = false
      }
    }
    for (const slot of this.tracks.keys()) if (!seen.has(slot)) this.tracks.delete(slot)
  }

  private passed(track: Track, speed: number) {
    if (track.clear < 0) return
    const event = classifyPass(track, speed)
    const shown = event ? this.score(event).id : null
    const { thread } = calloutRules
    if (track.clear >= thread.clear) return
    const other = this.recent.find((entry) => entry.side === -track.side)
    if (!other) {
      this.recent.push({ age: 0, side: track.side, clear: track.clear, shown })
      return
    }
    this.recent.splice(this.recent.indexOf(other), 1)
    const tier = descending(Math.max(other.clear, track.clear), thread.tiers)
    this.score(scored('thread', tier), [other.shown, shown])
  }

  private settle(dt: number) {
    for (const entry of this.recent) entry.age += dt
    this.recent = this.recent.filter((entry) => entry.age < calloutRules.thread.window)
    if (!this.chain.count) return
    this.chain.calm += dt
    if (this.chain.calm < calloutRules.chain.calm) return
    const { count, total } = this.chain
    this.chain = { count: 0, total: 0, calm: 0 }
    if (count > 1)
      this.emit({
        kind: 'bank',
        tier: 0,
        word: 'Chain banked',
        points: total * multiplier(count),
      })
  }

  private score(event: Scored, replaced: readonly (number | null)[] = []) {
    this.chain.count += 1
    this.chain.total += event.points
    this.chain.calm = 0
    const callout = this.emit(event, replaced)
    this.scored = callout.id
    return callout
  }

  private emit(event: Scored, replaced: readonly (number | null)[] = []) {
    this.serial += 1
    const chain = event.kind === 'lost' || event.kind === 'bank' ? 0 : this.chain.count
    const callout = { ...event, id: this.serial, chain }
    if (replaced.length) this.queue.upgrade(replaced, callout)
    else this.queue.push(callout)
    this.onCallout?.(callout)
    return callout
  }
}

export function multiplier(count: number) {
  return Math.min(count, calloutRules.chain.most)
}
