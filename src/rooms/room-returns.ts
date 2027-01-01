import { roomClosings } from './protocol'

const minute = 60000
const day = 24 * 60 * minute

export const returnTimes = {
  soon: [1000, 3000, 6900, 12000, 18600, 27100, 37100, 50000],
  later: [minute, 5 * minute, 11 * minute],
  refused: [5000, 15000, minute, 5 * minute, 10 * minute],
  gap: 100,
  roll: 300,
  spread: 0.3,
  renewed: 2 * minute,
  soonFor: minute,
  seen: 30000,
  steady: 5000,
  connect: 4000,
  greeting: 10000,
} as const

export interface Outage {
  tries: number
  lasted: number
  refused: boolean
}

export function pauseBefore(
  { tries, lasted, refused }: Outage,
  roll = Math.random(),
  now = Date.now(),
) {
  const { soon, later, gap, spread, renewed } = returnTimes
  const next = refused ? undefined : soon[tries]
  if (next !== undefined) return Math.max(gap, next - lasted + roll * returnTimes.roll)
  const pauses = refused ? returnTimes.refused : later
  const turn = Math.min(refused ? tries : tries - soon.length, pauses.length - 1)
  const pause = (pauses[turn] ?? minute) * (1 + roll * spread)
  return pause < minute ? pause : Math.min(pause, day - (now % day) + roll * renewed)
}

interface ReturnLinks {
  again: () => void
  silent: () => void
  hidden: () => boolean
}

export class RoomReturns {
  private since = performance.now()
  private greetedAt = Number.POSITIVE_INFINITY
  private triedAt = performance.now()
  private tries = 0
  private refused = false
  private due: number | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private greeting: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly links: ReturnLinks) {
    addEventListener('online', this.hurry)
  }

  private get lasted() {
    return performance.now() - this.since
  }

  opened() {
    clearTimeout(this.greeting)
    this.greeting = setTimeout(this.links.silent, returnTimes.greeting)
  }

  greeted() {
    clearTimeout(this.greeting)
    this.greetedAt = performance.now()
  }

  closed() {
    clearTimeout(this.greeting)
    const now = performance.now()
    if (now - this.greetedAt > returnTimes.steady) {
      this.since = now
      this.tries = 0
      this.refused = false
    }
    this.greetedAt = Number.POSITIVE_INFINITY
  }

  plan(code: number) {
    if (code === roomClosings.refused && !this.refused) {
      this.refused = true
      this.tries = 0
    }
    const { tries, lasted, refused } = this
    this.tries++
    this.returnIn(pauseBefore({ tries, lasted, refused }))
  }

  returnIn(pause: number) {
    clearTimeout(this.timer)
    this.due = performance.now() + pause
    this.timer = setTimeout(() => {
      if (this.links.hidden() && this.lasted > returnTimes.soonFor) return
      this.due = null
      this.triedAt = performance.now()
      this.links.again()
    }, pause)
  }

  readonly hurry = () => {
    if (this.due === null) return
    const { soon, seen, soonFor, gap, roll } = returnTimes
    const now = performance.now()
    const rest = this.lasted < soonFor && !this.refused ? soon[1] : seen
    const pause = Math.max(gap + Math.random() * roll, this.triedAt + rest - now)
    if (this.due < now || pause < this.due - now) this.returnIn(pause)
  }

  end() {
    removeEventListener('online', this.hurry)
    clearTimeout(this.greeting)
    clearTimeout(this.timer)
    this.due = null
  }
}
