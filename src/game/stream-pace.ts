export const streamPace = {
  cost: 60,
  learn: 0.25,
  settle: 0.4,
  margin: 1.5,
  soonest: 0.2,
  ceiling: 10,
  longestFrame: 0.1,
  jump: 60,
  under: 40,
}

export function tilesUnder(s: number, cameraS: number, length: number) {
  return {
    from: Math.floor((Math.min(s, cameraS) - streamPace.under) / length),
    to: Math.floor((Math.max(s, cameraS) + streamPace.under) / length),
  }
}

export function leapt(from: number, to: number) {
  return !(Math.abs(to - from) <= streamPace.jump)
}

export class StreamPace {
  speed = 0
  cost = streamPace.cost
  frame = 1 / 60
  private lastS = Number.NaN
  private lastTime = Number.NaN

  observe(s: number, time: number) {
    const elapsed = time - this.lastTime
    const moved = s - this.lastS
    this.lastS = s
    this.lastTime = time
    if (!(elapsed > 0) || elapsed > 1 || Math.abs(moved) > streamPace.jump) return
    const share = Math.min(1, elapsed / streamPace.settle)
    this.speed += (Math.max(0, moved / elapsed) - this.speed) * share
    this.frame += (Math.min(elapsed, streamPace.longestFrame) - this.frame) * share
  }

  built(milliseconds: number) {
    this.cost += (milliseconds - this.cost) * streamPace.learn
  }

  reset() {
    this.lastS = this.lastTime = Number.NaN
    this.speed = 0
  }

  budget(least: number, s: number, urgentAt: readonly number[]) {
    if (this.speed <= 0 || !urgentAt.length) return least
    let work = 0
    let rate = 0
    for (const at of urgentAt) {
      work += this.cost
      const time = Math.max(streamPace.soonest, (at - s) / this.speed)
      rate = Math.max(rate, work / time)
    }
    return Math.max(least, Math.min(streamPace.ceiling, rate * this.frame * streamPace.margin))
  }
}

export const streamPurse = {
  reflected: 0.7,
  calm: 3.5,
  busy: 6,
  extra: 0.4,
  urgent: 1.25,
  least: 1,
  owed: 80,
}

export class StreamPurse {
  reflecting = false
  owed = 0

  open(needed: number, budget: number, spent = 0) {
    const { reflected, calm, busy, extra, urgent, least, owed } = streamPurse
    const steady = needed > calm ? needed * (this.reflecting ? 2 - urgent : urgent) : 0
    const wanted = this.reflecting
      ? Math.max(steady, Math.min(calm, budget * reflected))
      : budget + this.owed + extra
    const room = (this.reflecting ? calm : busy) - spent
    const given = Math.min(wanted, Math.max(least, room, steady))
    this.owed = Math.min(owed, Math.max(0, this.owed + budget - given))
    return given
  }

  reset() {
    this.owed = 0
  }
}
