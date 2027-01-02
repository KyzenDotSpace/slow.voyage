import { afterAll, beforeAll, expect, test } from 'bun:test'
import { friendLayout } from '../game/friends'
import { defaults } from '../game/world'
import { type CarState, passFrame, writeCarFrame } from './car-frame'
import { edition, type FromRoom, type LineUp, usualRules } from './protocol'
import { RoomSession } from './room-session'

const { gap } = friendLayout
const { WebSocket, location } = globalThis
const host = 1000

interface Room {
  seats: readonly number[]
  places: Readonly<Record<number, number>>
  lineUp?: LineUp
  leaves?: number
}

let room: Room = { seats: [], places: {} }

class RoomSocket extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readyState = RoomSocket.CONNECTING

  constructor() {
    super()
    setTimeout(() => {
      this.readyState = RoomSocket.OPEN
      this.dispatchEvent(new Event('open'))
    }, 0)
  }

  private hear(data: string | ArrayBuffer) {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }

  private say(message: FromRoom) {
    this.hear(JSON.stringify(message))
  }

  send(data: unknown) {
    if (typeof data !== 'string' || JSON.parse(data).type !== 'hello') return
    const { seats, places, lineUp = null, leaves } = room
    this.say({
      type: 'welcome',
      seat: 9,
      twin: 0,
      host: 1,
      world: {},
      rules: usualRules,
      players: seats.map((seat) => ({
        seat,
        name: `Driver ${seat}`,
        twin: 0,
        look: {},
        current: true,
        edition,
      })),
      turn: 0,
      lineUp,
      race: null,
      scores: [],
    })
    if (leaves) this.say({ type: 'left', host: 1, seat: leaves })
    for (const [seat, s] of Object.entries(places))
      this.hear(passFrame(Number(seat), writeCarFrame({ time: 1, s } as CarState)).buffer)
  }

  close() {}
}

beforeAll(() => {
  Object.assign(globalThis, { WebSocket: RoomSocket, location: new URL('http://localhost/') })
})

afterAll(() => {
  Object.assign(globalThis, { WebSocket, location })
})

async function spotIn(found: Room) {
  room = found
  const session = new RoomSession(
    'abcdefgh',
    'Guest',
    { ...defaults },
    {
      onView: () => {},
      onWorld: () => {},
      onCar: () => {},
      onNews: () => {},
      onEnd: () => {},
      onCall: () => {},
    },
  )
  const arrival = await session.arrival
  session.close()
  return arrival?.spot
}

test('who comes when everybody has told a place stands one gap behind the last', async () => {
  expect(await spotIn({ seats: [1], places: { 1: host } })).toBe(host - gap)
  expect(await spotIn({ seats: [1, 2, 3], places: { 1: host, 2: 600, 3: 900 } })).toBe(600 - gap)
})

test('every friend ahead who has not told a place yet gets a gap', async () => {
  const spots: unknown[] = []
  for (const seats of [[1], [1, 2], [1, 2, 3], [1, 2, 3, 4]])
    spots.push(await spotIn({ seats, places: { 1: host } }))
  expect(spots).toEqual([1, 2, 3, 4].map((gaps) => host - gaps * gap))
})

test('a silent friend who left again takes no gap', async () => {
  expect(await spotIn({ seats: [1, 2, 3], places: { 1: host }, leaves: 2 })).toBe(host - 2 * gap)
})

test('behind a line-up nobody has told a place for it stays one gap', async () => {
  const cars = [1, 2].map((seat) => ({ seat, s: host - (seat - 1) * gap, ready: false }))
  const lineUp = { grid: false, gap, cars, start: null }
  expect(await spotIn({ seats: [1, 2], places: {}, lineUp })).toBe(host - 2 * gap)
})

test('behind a host at the start of the road the row goes on below 0 m', async () => {
  expect(await spotIn({ seats: [1], places: { 1: 0 } })).toBe(-gap)
  expect(await spotIn({ seats: [1, 2, 3], places: { 1: 20 } })).toBe(20 - 3 * gap)
})

test('an empty room leaves the car where it is', async () => {
  expect(await spotIn({ seats: [], places: {} })).toBeNull()
})
