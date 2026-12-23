import type { FenceMaterial, FenceSpan, SignPlate, Trunk } from './collision'

export interface Strength {
  energy: number
  debris: number
  push: number
}

export const signStrength: Strength = { energy: 3000, debris: 12, push: 1800 }

export const fenceStrength: Record<FenceMaterial, Strength> = {
  fence: { energy: 48000, debris: 70, push: 6000 },
  wire: { energy: 36000, debris: 30, push: 4500 },
  gate: { energy: 60000, debris: 90, push: 8000 },
}

export function spanStrength(span: Pick<FenceSpan, 'material' | 'gate'>) {
  return fenceStrength[span.gate ? 'gate' : span.material]
}

export const fenceSpring = { restitution: 0.45, bounceLimit: 3.5 }

export const fenceFall = {
  knocked: 0.55,
  harder: 0.45,
  flattened: 1.3,
  far: 0.6,
  snapAt: 9,
  snapNear: 0.3,
  remembered: 4096,
}

export function fenceKey(side: number, bay: number) {
  return bay * 2 + (side > 0 ? 1 : 0)
}

export interface PostFall {
  snapped: boolean
  fallX: number
  fallS: number
  amount: number
}

export interface FenceBreak {
  span: FenceSpan
  x: number
  s: number
  vx: number
  vs: number
  into: number
  share: number
  snapped: number[]
}

export interface FallenSign extends SignPlate {
  x: number
  s: number
  fallX: number
  fallS: number
}

export function signKey(sign: { x: number; s: number }) {
  return `${Math.round(sign.x * 100)}/${Math.round(sign.s * 100)}`
}

export function remainingSpeed(into: number, mass: number, span: FenceSpan) {
  return speedAfter(into, mass, spanStrength(span))
}

export function speedAfter(into: number, mass: number, strength: Strength) {
  const left = into * into - (2 * strength.energy) / mass
  if (left <= 0) return null
  return (Math.sqrt(left) * mass) / (mass + strength.debris)
}

export class FenceDamage {
  private course = ''
  private spans = new Set<number>()
  private posts = new Map<number, PostFall>()
  signs = new Map<string, FallenSign>()
  revision = 0
  pending: FenceBreak[] = []

  sync(course: string) {
    if (course === this.course) return
    this.course = course
    this.clear()
  }

  clear() {
    this.spans.clear()
    this.posts.clear()
    this.signs.clear()
    this.pending.length = 0
    this.revision++
  }

  get size() {
    return this.spans.size
  }

  broken(key: number) {
    return this.spans.has(key)
  }

  post(side: number, bay: number) {
    return this.posts.get(fenceKey(side, bay))
  }

  signDown(trunk: Trunk) {
    return this.signs.size > 0 && this.signs.has(signKey(trunk))
  }

  fellSign(trunk: Trunk, vx: number, vs: number) {
    if (!trunk.sign) return
    const pace = Math.hypot(vx, vs) || 1
    this.signs.set(signKey(trunk), {
      ...trunk.sign,
      x: trunk.x,
      s: trunk.s,
      fallX: vx / pace,
      fallS: vs / pace,
    })
  }

  breakSpan(span: FenceSpan, x: number, s: number, vx: number, vs: number, into: number) {
    if (this.spans.has(span.key)) return null
    this.spans.add(span.key)
    if (this.spans.size > fenceFall.remembered) {
      const oldest = this.spans.values().next().value
      if (oldest !== undefined) this.spans.delete(oldest)
    }
    const unitX = (span.bx - span.ax) / span.length
    const unitS = (span.bs - span.as) / span.length
    const share = Math.max(
      0,
      Math.min(1, ((x - span.ax) * unitX + (s - span.as) * unitS) / span.length),
    )
    const pace = Math.hypot(vx, vs) || 1
    const fallX = vx / pace
    const fallS = vs / pace
    const wire = span.material === 'wire'
    if (wire && !span.gate)
      for (const bay of [span.bay - 1, span.bay + 1]) this.spans.add(fenceKey(span.side, bay))
    const amount = wire
      ? fenceFall.flattened
      : fenceFall.knocked + Math.min(fenceFall.harder, into / 40)
    const snapping = !wire && !span.gate && into > fenceFall.snapAt
    const snapped: number[] = []
    for (let end = 0; end < 2; end++) {
      const bay = span.bay + end
      const near = end ? share > 1 - fenceFall.snapNear : share < fenceFall.snapNear
      const key = fenceKey(span.side, bay)
      const known = this.posts.get(key)
      if (snapping && near) {
        if (!known?.snapped) snapped.push(bay)
        this.posts.set(key, { snapped: true, fallX, fallS, amount })
      } else if (!known) {
        this.posts.set(key, {
          snapped: false,
          fallX,
          fallS,
          amount: amount * (near ? 1 : fenceFall.far),
        })
      }
    }
    if (this.posts.size > fenceFall.remembered * 2) {
      const oldest = this.posts.keys().next().value
      if (oldest !== undefined) this.posts.delete(oldest)
    }
    const event: FenceBreak = { span, x, s, vx, vs, into, share, snapped }
    this.pending.push(event)
    if (this.pending.length > 64) this.pending.shift()
    this.revision++
    return event
  }
}
