import type { Trunk } from './collision'

interface Bin {
  trunks: Trunk[]
  x: number[]
  s: number[]
  reach: number[]
}

interface Bins {
  count: number
  first: number
  bins: (Bin | undefined)[]
}

export const trunkReach = { depth: 4, life: 2.5, car: 8 } as const

export function trunkSpan(trunk: Trunk) {
  return trunk.radius + (trunk.sign ? Math.hypot(trunk.sign.alongX, trunk.sign.alongS) : 0)
}

export class TrunkIndex {
  private held = new WeakMap<readonly Trunk[], Bins>()

  constructor(readonly margin: number) {}

  private sort(trunks: readonly Trunk[]) {
    const { depth } = trunkReach
    let first = Number.POSITIVE_INFINITY
    for (const trunk of trunks)
      first = Math.min(first, Math.floor((trunk.s - trunkSpan(trunk) - this.margin) / depth))
    const held: Bins = { count: trunks.length, first, bins: [] }
    for (const trunk of trunks) {
      const reach = trunkSpan(trunk) + this.margin
      const last = Math.floor((trunk.s + reach) / depth) - first
      for (let at = Math.floor((trunk.s - reach) / depth) - first; at <= last; at++) {
        let bin = held.bins[at]
        if (!bin) {
          bin = { trunks: [], x: [], s: [], reach: [] }
          held.bins[at] = bin
        }
        bin.trunks.push(trunk)
        bin.x.push(trunk.x)
        bin.s.push(trunk.s)
        bin.reach.push(reach)
      }
    }
    this.held.set(trunks, held)
    return held
  }

  collect(trunks: readonly Trunk[], x: number, s: number, out: Trunk[]) {
    if (!trunks.length) return
    let held = this.held.get(trunks)
    if (!held || held.count !== trunks.length) held = this.sort(trunks)
    const bin = held.bins[Math.floor(s / trunkReach.depth) - held.first]
    if (!bin) return
    for (let at = 0; at < bin.trunks.length; at++) {
      const reach = bin.reach[at] as number
      if (Math.abs((bin.x[at] as number) - x) > reach) continue
      if (Math.abs((bin.s[at] as number) - s) > reach) continue
      out.push(bin.trunks[at] as Trunk)
    }
  }
}
