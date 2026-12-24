export const streamPace = {
  cost: 60,
  learn: 0.25,
  settle: 0.4,
  margin: 1.5,
  soonest: 0.2,
  ceiling: 10,
  longestFrame: 0.1,
  jump: 60,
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
