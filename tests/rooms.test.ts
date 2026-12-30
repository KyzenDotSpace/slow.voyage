import { afterAll, beforeAll, expect, test } from 'bun:test'
import { type CarState, readPassedFrame, writeCarFrame } from '../src/rooms/car-frame'
import { readHitFrame, type Shock, writeHitFrame } from '../src/rooms/hit-frame'
import {
  type Choices,
  edition,
  type FromRoom,
  newRoomCode,
  roomClosings,
  roomLimits,
  usualRules,
} from '../src/rooms/protocol'
import { roomServer } from './room-server'

const port = 8791
const site = `http://localhost:${port}`
let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(port, 'rooms-test')
}, 25000)

afterAll(() => server.stop())

type Heard =
  | FromRoom
  | { type: 'car'; seat: number; state: CarState }
  | { type: 'hit'; seat: number; shock: Shock }

class Guest {
  readonly heard: Heard[] = []
  readonly closed: Promise<number>
  private constructor(readonly socket: WebSocket) {
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('message', ({ data }) => {
      if (typeof data === 'string') {
        this.heard.push(JSON.parse(data))
        return
      }
      const hit = readHitFrame(data as ArrayBuffer)
      if (hit) this.heard.push({ type: 'hit', ...hit })
      const passed = readPassedFrame(data as ArrayBuffer)
      if (passed) this.heard.push({ type: 'car', ...passed })
    })
    this.closed = new Promise((resolve) =>
      socket.addEventListener('close', (event) => resolve(event.code)),
    )
  }
  static async knock(code: string, name: string, world: Choices = {}, edition?: number) {
    const socket = new WebSocket(`ws://localhost:${port}/rooms/room/${code}?_pk=${name}`, {
      headers: { origin: site },
    } as never)
    const guest = new Guest(socket)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve)
      socket.addEventListener('error', reject)
    })
    guest.say({ type: 'hello', world, name, look: { vehicle: 'touring' }, edition })
    return guest
  }
  static async enter(code: string, name: string, world?: Choices, edition?: number) {
    const guest = await Guest.knock(code, name, world, edition)
    return { guest, welcome: await guest.hear('welcome') }
  }
  say(message: object) {
    this.socket.send(JSON.stringify(message))
  }
  drive(x: number, s = 200) {
    this.socket.send(writeCarFrame(car(x, s)))
  }
  async hear<T extends Heard['type']>(type: T) {
    const deadline = Date.now() + 5000
    while (Date.now() < deadline) {
      const index = this.heard.findIndex((message) => message.type === type)
      if (index >= 0) return this.heard.splice(index, 1)[0] as Extract<Heard, { type: T }>
      await Bun.sleep(5)
    }
    throw new Error(`Never heard ${type}`)
  }
}

const car = (x: number, s = 200): CarState => ({
  time: 1,
  x,
  s,
  y: 5,
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 20,
  accel: 0,
  lateralSpeed: 0,
  steering: 0,
  yawRate: 0,
  rpm: 0,
  slip: 0,
  flags: 0,
})

test.concurrent('a friend arrives in the world of the room and sees who is there', async () => {
  const code = newRoomCode()
  const { guest: host, welcome: first } = await Guest.enter(code, 'host', { seed: 7 })
  expect(first).toEqual({
    type: 'welcome',
    seat: 1,
    host: 1,
    world: { seed: 7 },
    rules: usualRules,
    players: [],
    turn: 0,
    lineUp: null,
  })
  const { guest: friend, welcome } = await Guest.enter(code, 'friend', { seed: 9 })
  expect(welcome).toMatchObject({ seat: 2, host: 1, world: { seed: 7 } })
  expect(welcome.players).toEqual([
    { seat: 1, name: 'host', look: { vehicle: 'touring' }, current: false },
  ])
  expect((await host.hear('joined')).player.seat).toBe(2)
  friend.drive(4)
  expect(await host.hear('car')).toEqual({ type: 'car', seat: 2, state: car(4) })
  friend.say({ type: 'world', world: { seed: 1 } })
  expect((await host.hear('world')).by).toBe(2)
  expect((await friend.hear('world')).world).toEqual({ seed: 1 })
  friend.socket.close()
  expect((await host.hear('left')).seat).toBe(2)
  host.socket.close()
}, 20000)

test.concurrent('rooms do not hear each other', async () => {
  const [{ guest: one }, { guest: other }] = await Promise.all([
    Guest.enter(newRoomCode(), 'one'),
    Guest.enter(newRoomCode(), 'other'),
  ])
  one.drive(1)
  await Bun.sleep(300)
  expect(other.heard).toEqual([])
  one.socket.close()
  other.socket.close()
}, 20000)

test.concurrent('the host sets how many drivers fit', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  host.say({ type: 'rules', rules: { ...usualRules, size: 2 } })
  await host.hear('rules')
  const { guest: friend } = await Guest.enter(code, 'friend')
  expect(await (await Guest.knock(code, 'late')).closed).toBe(roomClosings.full)
  host.say({ type: 'rules', rules: { ...usualRules, size: 4 } })
  expect((await friend.hear('rules')).rules.size).toBe(4)
  const { guest: late, welcome } = await Guest.enter(code, 'late')
  expect(welcome.seat).toBe(3)
  for (const guest of [host, friend, late]) guest.socket.close()
}, 20000)

test.concurrent('a closed room takes back its own drivers and nobody new', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  const { guest: friend } = await Guest.enter(code, 'friend')
  host.say({ type: 'rules', rules: { ...usualRules, open: false } })
  await friend.hear('rules')
  expect(await (await Guest.knock(code, 'stranger')).closed).toBe(roomClosings.closed)
  friend.socket.close()
  await host.hear('left')
  const { guest: back } = await Guest.enter(code, 'friend')
  host.socket.close()
  back.socket.close()
}, 20000)

test.concurrent('only the host rules, removes drivers and picks a kept journey', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host', { seed: 7 })
  const { guest: friend } = await Guest.enter(code, 'friend')
  await host.hear('joined')
  friend.say({ type: 'rules', rules: { ...usualRules, contact: false } })
  friend.say({ type: 'remove', seat: 1 })
  await Bun.sleep(200)
  expect(host.heard).toEqual([])
  host.say({ type: 'rules', rules: { ...usualRules, journey: 'host' } })
  await friend.hear('rules')
  friend.say({ type: 'world', world: { seed: 1 } })
  expect((await friend.hear('world')).world).toEqual({ seed: 7 })
  host.say({ type: 'remove', seat: 2 })
  expect(await friend.closed).toBe(roomClosings.removed)
  expect((await host.hear('left')).seat).toBe(2)
  expect(await (await Guest.knock(code, 'friend')).closed).toBe(roomClosings.removed)
  host.socket.close()
}, 20000)

test.concurrent('the host decides whether drivers can use autodrive', async () => {
  const code = newRoomCode()
  const { guest: host, welcome } = await Guest.enter(code, 'host')
  const { guest: friend } = await Guest.enter(code, 'friend')
  expect(welcome.rules.autodrive).toBe(false)
  host.say({ type: 'rules', rules: { ...usualRules, autodrive: true } })
  expect((await friend.hear('rules')).rules.autodrive).toBe(true)
  host.socket.close()
  friend.socket.close()
}, 20000)

test.concurrent('a hit reaches only the driver who was hit', async () => {
  const code = newRoomCode()
  const guests = []
  for (const name of ['host', 'friend', 'third']) guests.push((await Guest.enter(code, name)).guest)
  const [host, friend, third] = guests as [Guest, Guest, Guest]
  const shock = { x: 1.25, s: -9.5, spin: 0.4 }
  friend.socket.send(writeHitFrame(1, shock))
  expect(await host.hear('hit')).toEqual({ type: 'hit', seat: 2, shock })
  await Bun.sleep(200)
  for (const guest of [friend, third])
    expect(guest.heard.filter((message) => message.type === 'hit')).toEqual([])
  for (const guest of guests) guest.socket.close()
}, 20000)

test.concurrent('every driver can read the clock of the room', async () => {
  const { guest } = await Guest.enter(newRoomCode(), 'host')
  guest.say({ type: 'clock', asked: 12 })
  const first = await guest.hear('clock')
  expect(first.asked).toBe(12)
  await Bun.sleep(300)
  guest.say({ type: 'clock', asked: 13 })
  const later = (await guest.hear('clock')).room - first.room
  expect(later).toBeGreaterThan(250)
  expect(later).toBeLessThan(2000)
  guest.socket.close()
}, 20000)

test.concurrent('the next driver hosts while the host is away', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  const { guest: friend } = await Guest.enter(code, 'friend')
  host.socket.close()
  expect((await friend.hear('left')).host).toBe(2)
  const { guest: back, welcome } = await Guest.enter(code, 'host')
  expect(welcome.host).toBe(welcome.seat)
  expect((await friend.hear('joined')).host).toBe(welcome.seat)
  friend.socket.close()
  back.socket.close()
}, 20000)

test.concurrent('a driver whose link dropped keeps their seat', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  const { guest: before } = await Guest.enter(code, 'friend')
  const { guest: after, welcome } = await Guest.enter(code, 'friend')
  expect(welcome.seat).toBe(2)
  expect(welcome.players.map((player) => player.seat)).toEqual([1])
  expect(await before.closed).toBe(roomClosings.moved)
  await Bun.sleep(300)
  expect(host.heard.filter((message) => message.type === 'left')).toEqual([])
  host.socket.close()
  after.socket.close()
}, 20000)

test.concurrent('nonsense is ignored and flooding ends the visit', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  const { guest: friend } = await Guest.enter(code, 'friend')
  await host.hear('joined')
  friend.socket.send('not json')
  friend.socket.send(new Uint8Array(12))
  friend.say({ type: 'look', name: 'x'.repeat(99), look: {} })
  await Bun.sleep(200)
  expect(host.heard).toEqual([])
  for (let index = 0; index < roomLimits.atOnce * 4; index++) friend.drive(index)
  expect(await friend.closed).toBe(roomClosings.flooding)
  host.socket.close()
}, 20000)

const seen = (guest: Guest) => guest.heard.filter(({ type }) => type === 'car').length

test.concurrent('a stall that delivers 300 waiting messages at once keeps everybody in the room', async () => {
  const code = newRoomCode()
  const names = ['asha', 'ben', 'cara']
  const guests: Guest[] = []
  for (const name of names) guests.push((await Guest.enter(code, name)).guest)
  const closed: number[] = []
  for (const guest of guests) void guest.closed.then((reason) => closed.push(reason))
  for (const guest of guests) guest.drive(0)
  await Bun.sleep(4000)
  const waiting = 300
  for (let index = 1; index <= waiting; index++) for (const guest of guests) guest.drive(index)
  const all = (waiting + 1) * (names.length - 1)
  const deadline = Date.now() + 8000
  while (guests.some((guest) => seen(guest) < all) && !closed.length && Date.now() < deadline)
    await Bun.sleep(20)
  expect(closed).toEqual([])
  expect(guests.map(seen)).toEqual(names.map(() => all))
  for (const guest of guests) guest.socket.close()
}, 20000)

test.concurrent('a page that steadily sends more than the room allows is closed', async () => {
  const code = newRoomCode()
  const { guest: host } = await Guest.enter(code, 'host')
  const { guest: friend } = await Guest.enter(code, 'friend')
  let reason = 0
  void friend.closed.then((code) => {
    reason = code
  })
  const rate = roomLimits.perSecond * 2
  const start = Date.now()
  let sent = 0
  while (!reason && Date.now() < start + 12000) {
    const behind = Math.floor(((Date.now() - start) / 1000) * rate) - sent
    const due = Math.min(behind, roomLimits.perSecond)
    for (let index = 0; index < due; index++) friend.drive(sent++)
    await Bun.sleep(20)
  }
  expect(reason).toBe(roomClosings.flooding)
  host.socket.close()
}, 20000)

test.concurrent('other sites and made up room names are refused', async () => {
  const ask = (path: string, origin: string) =>
    fetch(`${site}${path}`, {
      headers: {
        origin,
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      },
    }).then((answer) => answer.status)
  expect(await ask(`/rooms/room/${newRoomCode()}`, 'https://elsewhere.example')).toBe(403)
  expect(await ask('/rooms/room/nope', site)).toBe(404)
}, 20000)

async function steadyRoom(places: readonly number[]) {
  const code = newRoomCode()
  const guests: Guest[] = []
  for (const [index, s] of places.entries()) {
    const { guest } = await Guest.enter(code, `driver${index + 1}`, { seed: 1 }, edition)
    guest.say({ type: 'ready', turn: 0 })
    guest.drive(index, s)
    guests.push(guest)
  }
  const [first, second] = guests as [Guest, Guest]
  for (let index = 1; index < places.length; index++) await first.hear('car')
  return { code, guests, first, second }
}

test.concurrent('a new road waits for every page and starts them at one moment', async () => {
  const { guests, first, second } = await steadyRoom([320, 200, 260])
  first.say({ type: 'world', world: { seed: 2 } })
  const { turn, lineUp } = await second.hear('world')
  expect(turn).toBe(1)
  expect(lineUp?.cars.map(({ seat }) => seat)).toEqual([2, 3, 1])
  expect(lineUp?.start).toBeNull()
  second.heard.length = 0
  first.drive(9, 777)
  await Bun.sleep(200)
  expect(second.heard).toEqual([])
  for (const guest of guests) guest.say({ type: 'ready', turn })
  first.drive(9, 321)
  expect((await second.hear('car')).state.s).toBe(321)
  await Bun.sleep(200)
  const starts = guests.map((guest) => {
    const last = guest.heard.filter((message) => message.type === 'lineUp').at(-1)
    return last?.type === 'lineUp' ? last.lineUp.start : null
  })
  expect(starts[0]).toBeGreaterThan(0)
  expect(new Set(starts).size).toBe(1)
  for (const guest of guests) guest.socket.close()
}, 20000)

test.concurrent('a new weather keeps everybody driving', async () => {
  const { guests, first, second } = await steadyRoom([200, 300])
  first.say({ type: 'world', world: { seed: 1, weather: 'rain' } })
  expect(await second.hear('world')).toMatchObject({ turn: 0, lineUp: null })
  second.heard.length = 0
  first.drive(3)
  expect((await second.hear('car')).seat).toBe(1)
  for (const guest of guests) guest.socket.close()
}, 20000)

test.concurrent('a page that leaves holds nobody up and a silent one 12 s at most', async () => {
  const { guests, first, second } = await steadyRoom([200, 300, 400])
  first.say({ type: 'world', world: { seed: 2 } })
  const began = Date.now()
  first.say({ type: 'ready', turn: 1 })
  guests[2]?.socket.close()
  const asking = setInterval(() => first.say({ type: 'clock', asked: 1 }), 500)
  let start: number | null = null
  while (start === null && Date.now() - began < 14000) {
    await Bun.sleep(50)
    const last = second.heard.filter((message) => message.type === 'lineUp').at(-1)
    if (last?.type === 'lineUp') start = last.lineUp.start
  }
  clearInterval(asking)
  expect(start).not.toBeNull()
  expect(Date.now() - began).toBeGreaterThan(11000)
  expect(Date.now() - began).toBeLessThan(13500)
  for (const guest of guests) guest.socket.close()
}, 30000)

test.concurrent('a page from before the change of editions is heard and waited for by nobody', async () => {
  const { code, guests, first, second } = await steadyRoom([200, 300])
  const { guest: older } = await Guest.enter(code, 'older')
  older.drive(1, 500)
  await first.hear('car')
  first.say({ type: 'world', world: { seed: 2 } })
  const { lineUp } = await older.hear('world')
  expect(lineUp?.cars.map(({ seat }) => seat)).toEqual([1, 2])
  first.heard.length = 0
  older.drive(2, 510)
  expect((await first.hear('car')).seat).toBe(3)
  first.say({ type: 'ready', turn: 1 })
  second.say({ type: 'ready', turn: 1 })
  let started = false
  for (let turn = 0; turn < 40 && !started; turn++) {
    await Bun.sleep(25)
    started = first.heard.some(
      (message) => message.type === 'lineUp' && message.lineUp.start !== null,
    )
  }
  expect(started).toBe(true)
  for (const guest of [...guests, older]) guest.socket.close()
}, 20000)

test.concurrent('of several quick changes only the last one is waited for', async () => {
  const { guests, first, second } = await steadyRoom([200, 300])
  for (const seed of [2, 3, 4]) first.say({ type: 'world', world: { seed } })
  for (const turn of [1, 2, 3]) expect((await second.hear('world')).turn).toBe(turn)
  for (const guest of guests) for (const turn of [1, 2]) guest.say({ type: 'ready', turn })
  await Bun.sleep(300)
  expect(second.heard.filter((message) => message.type === 'lineUp')).toEqual([])
  for (const guest of guests) guest.say({ type: 'ready', turn: 3 })
  await second.hear('lineUp')
  expect((await second.hear('lineUp')).lineUp.start).toBeGreaterThan(0)
  for (const guest of guests) guest.socket.close()
}, 20000)
