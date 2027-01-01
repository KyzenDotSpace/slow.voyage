import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import type { Settings } from '../src/game/world'
import { newRoomCode, roomClosings } from '../src/rooms/protocol'
import { type Refusal, refusingLink } from './refusing-link'
import { borrowPage, Page } from './room-page'
import { roomServer } from './room-server'

const port = 8867
const forest = { landscape: 'forest', seed: 918 } as const
const alpine = { landscape: 'alpine', seed: 42 } as const
const offline = 'Friends are out of reach. You keep driving alone.'

let server: Awaited<ReturnType<typeof roomServer>>
let link: Awaited<ReturnType<typeof refusingLink>>
let giveBack = () => {}
let timer: ReturnType<typeof setInterval>
const pages: Page[] = []

beforeAll(async () => {
  server = await roomServer(port, 'room-outage-test')
}, 25000)

afterAll(() => server.stop())

beforeEach(async () => {
  link = await refusingLink(port)
  timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
})

afterEach(() => {
  clearInterval(timer)
  for (const page of pages.splice(0)) page.session?.close()
  link.stop()
  giveBack()
})

async function until(what: string, holds: () => boolean, patience = 20000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(10)
  }
}

async function enter(
  code: string,
  name: string,
  site: string,
  settings: Partial<Settings>,
  s: number,
  mine = false,
) {
  const { RoomSession } = await import('../src/rooms/room-session')
  giveBack()
  giveBack = borrowPage(site)
  const page = new Page(name, settings, 200, s, pages.length % 2 ? 2 : -2)
  page.session = new RoomSession(
    code,
    name,
    page.settings,
    {
      onView: (view) => {
        page.view = view
      },
      onWorld: (world) => page.apply(world),
      onCar: (car) => page.apply(car),
      onNews: (words: string) => page.news.push(words),
      onEnd: (words: string) => page.endings.push(words),
      onCall: () => {},
    },
    mine,
  )
  const from = performance.now()
  const arrival = await page.session.arrival
  page.session.attach(page.engine)
  pages.push(page)
  return { page, arrival, waited: performance.now() - from }
}

const told = (page: Page, words: string) => page.news.filter((line) => line === words).length
const sees = (page: Page, other: Page) => () => {
  const seat = page.view?.drivers.find(({ name }) => name === other.name)?.seat
  return seat !== undefined && page.session?.standing(seat) != null
}

async function pair() {
  const code = newRoomCode()
  const { page: asha } = await enter(code, 'Asha', server.site, forest, 3000)
  const { page: ben } = await enter(code, 'Ben', link.site, forest, 2970)
  await until('both see each other', () => sees(asha, ben)() && sees(ben, asha)())
  return { asha, ben, code }
}

const refusals = [429, 500, 503, 'shut', 'refused', 'silent'] as const satisfies Refusal[]

async function joinsLater(how: Refusal) {
  const link = await refusingLink(port)
  try {
    const code = newRoomCode()
    const { page: asha } = await enter(code, 'Asha', server.site, forest, 3000)
    link.refuse(how)
    const { page: ben, arrival, waited } = await enter(code, 'Ben', link.site, alpine, 500)
    expect(arrival).toBeNull()
    expect(waited).toBeLessThan(how === 'refused' ? 1000 : 6500)
    expect(ben.view?.alone).toBe(true)
    await Bun.sleep(3000)
    expect(told(ben, offline)).toBe(1)
    expect(ben.physics.s).toBeGreaterThan(510)
    expect(ben.world.settings.landscape).toBe('alpine')
    link.accept()
    await until('Ben is there', () => sees(ben, asha)() && sees(asha, ben)(), 30000)
    await until('the road of the room', () => ben.world.settings.landscape === 'forest')
    await until('Ben drives on', () => ben.physics.speed > 3)
    expect(ben.road).toBe(asha.road)
    expect(asha.physics.s - ben.physics.s).toBeGreaterThan(5)
    expect(asha.physics.s - ben.physics.s).toBeLessThan(200)
    expect(asha.rebuilds).toBe(0)
    expect(ben.rebuilds).toBe(1)
    expect(told(ben, 'Friends are back. This is their road now')).toBe(1)
    expect(told(ben, offline)).toBe(1)
    expect(ben.endings).toEqual([])
  } catch (error) {
    throw new Error(`A guest met with ${how}: ${error}`)
  } finally {
    link.stop()
  }
}

test('a refused guest starts alone, hears it once and later joins behind the others on their road', async () => {
  await Promise.all(refusals.map(joinsLater))
}, 70000)

test('who opens a room that is refused keeps it and the road, and the first friend finds it later', async () => {
  const code = newRoomCode()
  link.refuse('refused')
  const { page: asha } = await enter(code, 'Asha', link.site, alpine, 500, true)
  expect(told(asha, offline)).toBe(1)
  expect(asha.session?.leaves(forest)).toBe(false)
  asha.apply(forest)
  link.accept()
  await until('the room is there', () => asha.view?.linked === true, 30000)
  await Bun.sleep(500)
  expect(asha.news).toEqual([offline])
  const { page: ben, arrival } = await enter(code, 'Ben', server.site, alpine, 100)
  expect(arrival?.spot).toBeGreaterThan(400)
  await until('both see each other', () => sees(asha, ben)() && sees(ben, asha)())
  expect(ben.settings.landscape).toBe('forest')
}, 60000)

test('a refusal on the way hides the friends, is told once, opens the journey and ends without a jump', async () => {
  const { asha, ben } = await pair()
  asha.session?.rule({ journey: 'host' })
  await until('the rule', () => ben.view?.rules.journey === 'host')
  expect(ben.session?.steers).toBe(false)
  link.refuse('refused')
  link.cut()
  await until('the line', () => told(ben, offline) === 1, 5000)
  expect(ben.view?.drivers).toEqual([])
  await until('the next frame', () => ben.friends?.roadUsers().length === 0, 100)
  expect(ben.session?.steers).toBe(true)
  expect(ben.session?.leaves({ weather: 'rain', daylight: 'night', vehicle: 'bus' })).toBe(false)
  expect(ben.session?.leaves({ landscape: 'desert' })).toBe(true)
  let jump = 0
  let last = ben.physics.s
  const from = last
  const watch = setInterval(() => {
    jump = Math.max(jump, Math.abs(ben.physics.s - last))
    last = ben.physics.s
  }, 16)
  await Bun.sleep(7000)
  link.accept()
  await until('Ben is back', () => sees(ben, asha)() && sees(asha, ben)(), 30000)
  await Bun.sleep(1000)
  clearInterval(watch)
  expect(jump).toBeLessThan(5)
  expect(last).toBeGreaterThan(from + 50)
  expect(ben.rebuilds).toBe(0)
  expect(ben.session?.steers).toBe(false)
  expect([told(ben, offline), told(ben, 'Friends are back')]).toEqual([1, 1])
  expect(told(ben, 'Connection is back')).toBe(0)
}, 60000)

test('an outage without a clear answer keeps the friends for a minute and tells it once after that', async () => {
  const { ben } = await pair()
  link.refuse(503)
  link.cut()
  await Bun.sleep(50000)
  expect(told(ben, offline)).toBe(0)
  expect(ben.view?.alone).toBe(false)
  await until('the line', () => told(ben, offline) > 0, 15000)
  await Bun.sleep(3000)
  expect(told(ben, offline)).toBe(1)
  const lost = ben.news.lastIndexOf('Connection lost, reconnecting')
  expect(lost).toBeLessThan(ben.news.indexOf(offline))
  expect(link.tries.filter(({ mode }) => mode === 503).length).toBeLessThanOrEqual(9)
}, 90000)

test('who drives alone in the room hears of the outage and gets no word about friends afterwards', async () => {
  const { page: ben } = await enter(newRoomCode(), 'Ben', link.site, forest, 500)
  link.refuse('refused')
  link.cut()
  await until('the line', () => told(ben, offline) === 1, 5000)
  link.accept()
  await until('the room is back', () => ben.view?.linked === true && !ben.view.alone)
  await Bun.sleep(500)
  expect(ben.news).toEqual([offline])
}, 40000)

test('a knockout ends at once without a place, and the locks open', async () => {
  const { asha, ben } = await pair()
  for (const page of [asha, ben]) Object.assign(page.engine, { audio: { chime: null } })
  asha.session?.startRace({ goal: 'knockout', races: 1, sameCar: false })
  await until('the race', () => ben.view?.race?.phase === 'run' && ben.view.racing)
  link.refuse('refused')
  link.cut()
  await until('the end', () => ben.view?.racing === false, 5000)
  expect(ben.news.at(-1)).toBe('Friends are out of reach. The race is over.')
  expect(ben.view?.result).toBe(false)
  expect(ben.session?.board()).toMatchObject({ alone: false, timeLeft: null })
  expect(ben.session?.steers).toBe(true)
}, 60000)

test('a race to the end of time goes on alone, without a place', async () => {
  const { asha, ben } = await pair()
  for (const page of [asha, ben]) Object.assign(page.engine, { audio: { chime: null } })
  asha.session?.startRace({ goal: 'farthest', races: 1, sameCar: false })
  await until('the race', () => ben.view?.race?.phase === 'run' && ben.view.racing)
  await Bun.sleep(5000)
  link.refuse('refused')
  link.cut()
  await until('the line', () => told(ben, offline) === 1, 5000)
  const board = ben.session?.board()
  expect(board?.alone).toBe(true)
  expect(board?.rows.map(({ name }) => name)).toEqual(['Ben'])
  expect(board?.timeLeft).toBeGreaterThan(100)
  expect(ben.session?.permit({ landscape: 'desert' })).toEqual({})
  expect(ben.session?.leaves({ landscape: 'desert' })).toBe(false)
}, 60000)

test('a room that was forgotten is founded anew on the same road, and the car stays where it is', async () => {
  const { asha, ben, code } = await pair()
  link.refuse('refused')
  link.cut()
  await until('the line', () => told(ben, offline) === 1, 5000)
  asha.session?.close()
  link.rename(code, newRoomCode())
  const { s } = ben.physics
  link.accept()
  await until('the new room', () => ben.view?.linked === true && !ben.view.alone, 30000)
  expect(ben.view?.host).toBe(true)
  expect(ben.rebuilds).toBe(0)
  expect(ben.physics.s).toBeGreaterThan(s)
  expect(ben.news.at(-1)).toBe(offline)
}, 60000)

test('a link that falls silent is replaced, with one try at a time', async () => {
  const { asha, ben } = await pair()
  await Bun.sleep(11000)
  const before = link.tries.length
  link.stall()
  await until('the old link is dropped', () => ben.view?.linked === false, 16000)
  link.flow()
  await until('Ben is back', () => sees(ben, asha)() && sees(asha, ben)(), 5000)
  await Bun.sleep(12000)
  expect(link.tries.length).toBe(before + 1)
  expect(ben.view?.linked).toBe(true)
}, 60000)

test('autodrive goes on after an outage in a room that forbids it, but not into a race', async () => {
  const { asha, ben, code } = await pair()
  const { page: cara } = await enter(code, 'Cara', server.site, forest, 2940)
  const locks: boolean[] = []
  const engine = Object.assign(ben.engine, {
    assistance: 'full',
    audio: { chime: null },
    setManualOnly: (locked: boolean) => locks.push(locked),
  })
  for (const page of [asha, cara]) Object.assign(page.engine, { audio: { chime: null } })
  const outages = () =>
    ben.news.filter((line) => line.startsWith('Friends are out of reach')).length
  const outage = async () => {
    const lines = outages()
    link.refuse('refused')
    link.cut()
    await until('the line', () => outages() > lines, 5000)
    expect(locks.at(-1)).toBe(false)
    link.accept()
    await until('Ben is back', () => ben.view?.linked === true && !ben.view.alone, 30000)
  }
  await outage()
  await Bun.sleep(1500)
  expect(locks.at(-1)).toBe(false)
  engine.assistance = 'off'
  await until('the lock', () => locks.at(-1) === true, 3000)
  engine.assistance = 'full'
  asha.session?.startRace({ goal: 'knockout', races: 1, sameCar: false })
  await until('the race', () => ben.view?.race?.phase === 'run' && ben.view.racing)
  await Bun.sleep(5000)
  await outage()
  expect(ben.view?.race?.phase).toBe('run')
  expect(locks.at(-1)).toBe(true)
}, 90000)

test('the entrance answers a failed call with its own code, and a passing fault with a plain refusal', async () => {
  const closed = await roomServer(port + 1, 'room-outage-closed', ['tests/worker/closed-rooms.ts'])
  try {
    const knock = (id: string) =>
      new Promise<number>((resolve) => {
        const socket = new WebSocket(
          `${closed.site.replace('http', 'ws')}/rooms/room/${newRoomCode()}?_pk=${id}`,
          { headers: { origin: closed.site } } as never,
        )
        socket.addEventListener('close', ({ code }) => resolve(code))
      })
    expect(await knock('over')).toBe(roomClosings.refused)
    expect(await knock('passing')).not.toBe(roomClosings.refused)
  } finally {
    await closed.stop()
  }
}, 40000)
