import { afterAll, beforeAll, expect, test } from 'bun:test'
import { car } from '../../tests/room-guest'
import { borrowPage, Page } from '../../tests/room-page'
import { passFrame, writeCarFrame } from './car-frame'
import { edition, type FromRoom, usualRules } from './protocol'
import type { RoomClock } from './room-clock'
import { RoomSession } from './room-session'

const ahead = 5000
const busy = { answers: 6, late: 80 } as const
const looks = { clock: 3500, questions: 7000 } as const
const near = 10
const rooms = { together: 'abcdefgh', alone: 'hgfedcba' } as const
const { WebSocket } = globalThis
const asked = new Map<string, number>()

let giveBack = () => {}

class BusyRoom extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readyState = BusyRoom.CONNECTING
  private readonly code: string
  private readonly friends: readonly number[]
  private driving: ReturnType<typeof setInterval> | undefined

  constructor(url: string | URL) {
    super()
    const alone = String(url).includes(rooms.alone)
    this.code = alone ? rooms.alone : rooms.together
    this.friends = alone ? [] : [1]
    setTimeout(() => {
      this.readyState = BusyRoom.OPEN
      this.dispatchEvent(new Event('open'))
    }, 0)
  }

  private hear(data: string | ArrayBuffer) {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }

  private say(message: FromRoom) {
    this.hear(JSON.stringify(message))
  }

  private tell(question: number) {
    const room = performance.now() + ahead
    const before = asked.get(this.code) ?? 0
    asked.set(this.code, before + 1)
    setTimeout(
      () => this.say({ type: 'clock', asked: question, room }),
      before < busy.answers ? busy.late : 0,
    )
  }

  send(data: unknown) {
    if (typeof data !== 'string') return
    const message = JSON.parse(data)
    if (message.type === 'clock') return this.tell(message.asked)
    if (message.type !== 'hello') return
    this.say({
      type: 'welcome',
      seat: 9,
      twin: 0,
      host: this.friends[0] ?? 9,
      world: {},
      rules: usualRules,
      players: this.friends.map((seat) => ({
        seat,
        name: `Driver ${seat}`,
        twin: 0,
        look: {},
        current: true,
        edition,
      })),
      turn: 0,
      lineUp: null,
      race: null,
      scores: [],
    })
    this.driving = setInterval(() => {
      for (const seat of this.friends) this.hear(passFrame(seat, writeCarFrame(car(0, 300))).buffer)
    }, 250)
  }

  close() {
    clearInterval(this.driving)
  }
}

async function visit(code: string) {
  const page = new Page('Guest', {}, 0, 200, 0)
  const session = new RoomSession(code, 'Guest', page.settings, {
    onView: () => {},
    onWorld: () => {},
    onCar: () => {},
    onNews: () => {},
    onEnd: () => {},
    onCall: () => {},
  })
  page.session = session
  await session.arrival
  session.attach(page.engine)
  page.tick()
  await Bun.sleep(looks.clock)
  const at = performance.now()
  const clock = Reflect.get(session, 'clock') as RoomClock
  const off = (clock.seconds(at) ?? 0) * 1000 - (at + ahead)
  await Bun.sleep(looks.questions - looks.clock)
  session.close()
  return { off, questions: asked.get(code) ?? 0 }
}

type Visit = Awaited<ReturnType<typeof visit>>
let together: Visit
let alone: Visit

beforeAll(async () => {
  Object.assign(globalThis, { WebSocket: BusyRoom })
  giveBack = borrowPage('http://localhost')
  const visits = await Promise.all([visit(rooms.together), visit(rooms.alone)])
  ;[together, alone] = visits
}, 30000)

afterAll(() => {
  giveBack()
  Object.assign(globalThis, { WebSocket })
})

test('a player who was busy while joining has the right time soon after', () => {
  expect(Math.abs(together.off)).toBeLessThan(near)
})

test('a player in company asks three times more after joining, and only then', () => {
  expect(together.questions).toBe(busy.answers + 3)
})

test('a player alone asks nothing more', () => {
  expect(alone.questions).toBe(busy.answers)
})
