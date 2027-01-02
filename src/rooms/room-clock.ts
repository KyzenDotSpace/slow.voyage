export const clockPace = {
  burst: 6,
  gap: 120,
  every: 1000,
  rare: 8,
  kept: 8,
  young: 6,
  soon: 2,
} as const
export const clockSpan = 2 ** 31

export class RoomClock {
  private readonly samples: { trip: number; offset: number }[] = []
  private offset: number | null = null

  hear(asked: number, room: number, heard: number) {
    this.samples.push({ trip: heard - asked, offset: room - (asked + heard) / 2 })
    if (this.samples.length > clockPace.kept) this.samples.shift()
    this.offset = this.samples.reduce((best, sample) =>
      sample.trip < best.trip ? sample : best,
    ).offset
  }

  seconds(now = performance.now()) {
    return this.offset === null ? null : (now + this.offset) / 1000
  }
}
