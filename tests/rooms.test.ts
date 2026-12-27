import { afterAll, beforeAll, expect, test } from 'bun:test'
import { basename, delimiter } from 'node:path'
import { type CarState, readPassedFrame, writeCarFrame } from '../src/rooms/car-frame'
import {
  type Choices,
  type FromRoom,
  newRoomCode,
  roomClosings,
  roomLimits,
  usualRules,
} from '../src/rooms/protocol'

const port = 8791
const site = `http://localhost:${port}`
const pathWithNode = (process.env.PATH ?? '')
  .split(delimiter)
  .filter((folder) => !basename(folder).startsWith('bun-node'))
  .join(delimiter)
let server: ReturnType<typeof Bun.spawn>

beforeAll(async () => {
  server = Bun.spawn(
    ['bun', 'run', 'rooms', '--port', String(port), '--persist-to', '.review/tmp/rooms-test'],
    {
      env: { ...process.env, PATH: pathWithNode },
      stdout: 'ignore',
      stderr: 'inherit',
    },
  )
  const deadline = Date.now() + 20000
  let last = 'nothing'
  while (Date.now() < deadline && server.exitCode === null) {
    const answer = await fetch(`${site}/rooms/room/nothing`).catch(() => null)
    if (answer?.status === 404) return
    if (answer) last = `${answer.status} ${await answer.text()}`
    await Bun.sleep(200)
  }
  throw new Error(`The room server did not start, last answer: ${last}`)
}, 25000)

afterAll(async () => {
  server.kill('SIGINT')
  await server.exited
})

type Heard = FromRoom | { type: 'car'; seat: number; state: CarState }

class Guest {
  readonly heard: Heard[] = []
  readonly closed: Promise<number>
  private constructor(readonly socket: WebSocket) {
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('message', ({ data }) => {
      const passed = typeof data === 'string' ? null : readPassedFrame(data as ArrayBuffer)
      this.heard.push(passed ? { type: 'car', ...passed } : JSON.parse(String(data)))
    })
    this.closed = new Promise((resolve) =>
      socket.addEventListener('close', (event) => resolve(event.code)),
    )
  }
  static async knock(code: string, name: string, world: Choices = {}) {
    const socket = new WebSocket(`ws://localhost:${port}/rooms/room/${code}?_pk=${name}`, {
      headers: { origin: site },
    } as never)
    const guest = new Guest(socket)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve)
      socket.addEventListener('error', reject)
    })
    guest.say({ type: 'hello', world, name, look: { vehicle: 'touring' } })
    return guest
  }
  static async enter(code: string, name: string, world?: Choices) {
    const guest = await Guest.knock(code, name, world)
    return { guest, welcome: await guest.hear('welcome') }
  }
  say(message: object) {
    this.socket.send(JSON.stringify(message))
  }
  drive(x: number) {
    this.socket.send(writeCarFrame(car(x)))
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

const car = (x: number): CarState => ({
  time: 1,
  x,
  s: 200,
  y: 5,
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 20,
  steering: 0,
  yawRate: 0,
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
  })
  const { guest: friend, welcome } = await Guest.enter(code, 'friend', { seed: 9 })
  expect(welcome).toMatchObject({ seat: 2, host: 1, world: { seed: 7 } })
  expect(welcome.players).toEqual([{ seat: 1, name: 'host', look: { vehicle: 'touring' } }])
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
  for (let index = 0; index < roomLimits.perSecond * 3; index++) friend.drive(index)
  expect(await friend.closed).toBe(roomClosings.flooding)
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
