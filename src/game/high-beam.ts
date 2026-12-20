export const autoBeam = {
  clear: 400,
  dip: 0.3,
  raise: 0.6,
  hold: 1.5,
  speed: 40 / 3.6,
  dark: 0.5,
}

export const trafficMainBeam = { halo: 0.8, road: 1 }

export interface Lane {
  s: number
  direction: 1 | -1
}

export function beamBlocked(own: Lane, others: Iterable<Lane>, skip?: Lane) {
  for (const other of others) {
    if (other === skip) continue
    const ahead = (other.s - own.s) * own.direction
    if (ahead > 0 && ahead <= autoBeam.clear) return true
  }
  return false
}

export class AutoBeam {
  share = 0
  private clear = 0

  reset() {
    this.share = this.clear = 0
  }

  update(wanted: boolean, dt: number) {
    if (!wanted) {
      this.clear = 0
      this.share = Math.max(0, this.share - dt / autoBeam.dip)
      return this.share
    }
    this.clear += dt
    if (this.clear >= autoBeam.hold) this.share = Math.min(1, this.share + dt / autoBeam.raise)
    return this.share
  }
}

export function beamWanted(dim: number, lit: number, speed: number, blocked: boolean) {
  return dim > autoBeam.dark && lit > autoBeam.dark && Math.abs(speed) > autoBeam.speed && !blocked
}
