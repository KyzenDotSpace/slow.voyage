import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { edition, newRoomCode, roomClosings, roomLimits, usualRules } from '../src/rooms/protocol'
import { refusingLink } from './refusing-link'
import { Guest } from './room-guest'
import { borrowPage, Page } from './room-page'
import { roomServer } from './room-server'

const port = 8783
const size = 10
let server: Awaited<ReturnType<typeof roomServer>>
let endCompany = () => {}

beforeAll(async () => {
  server = await roomServer(port, 'full-room-test')
  Guest.site = server.site
}, 25000)

afterAll(() => server.stop())

afterEach(() => {
  endCompany()
  endCompany = () => {}
})

async function until(what: string, holds: () => boolean, patience = 20000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(20)
  }
}

async function fullRoom() {
  const room = newRoomCode()
  const { guest: host } = await Guest.enter(room, 'host', {}, edition)
  host.say({ type: 'rules', rules: { ...usualRules, size: 2 } })
  await host.hear('rules')
  const { guest: friend, welcome } = await Guest.enter(room, 'friend', {}, edition)
  return { room, friend, welcome }
}

const answer = (guest: Guest) =>
  Promise.race([guest.hear('welcome').then(({ seat }) => seat), guest.closed])

async function company() {
  const { RoomSession } = await import('../src/rooms/room-session')
  const link = await refusingLink(port)
  const giveBack = borrowPage(link.site)
  const code = newRoomCode()
  const pages: Page[] = []
  const timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
  endCompany = () => {
    clearInterval(timer)
    for (const page of pages) page.session?.close()
    link.stop()
    giveBack()
  }
  for (let index = 0; index < size; index++) {
    const page = new Page(
      `Driver ${index + 1}`,
      { landscape: 'forest', seed: 918 },
      100,
      3000 - Math.floor(index / 2) * 14,
      index % 2 ? 2 : -2,
    )
    page.session = new RoomSession(code, page.name, page.settings, {
      onView: (view) => {
        page.view = view
      },
      onWorld: (world) => page.apply(world),
      onCar: (car) => page.apply(car),
      onNews: (words) => page.news.push(words),
      onEnd: (words) => page.endings.push(words),
      onCall: () => {},
    })
    await page.session.arrival
    page.session.attach(page.engine)
    pages.push(page)
    if (!index) page.session.rule({ size })
  }
  const met = (page: Page) => page.engine.friends?.roadUsers().length ?? 0
  const complete = () => pages.every((page) => page.view?.linked && met(page) === size - 1)
  await until('everybody sees everybody', complete)
  return { pages, link, complete, code }
}

for (const [how, code] of [
  ['lost the line', undefined],
  ['reloads', roomClosings.away],
] as const)
  test(`a driver who ${how} finds the own seat in a full room`, async () => {
    const { room, friend, welcome } = await fullRoom()
    friend.socket.close(code)
    await Bun.sleep(500)
    const stranger = await answer(await Guest.knock(room, 'stranger', {}, edition))
    const back = await answer(await Guest.knock(room, 'friend', {}, edition))
    expect([stranger, back]).toEqual([roomClosings.full, welcome.seat])
  }, 20000)

test('a driver who leaves frees the seat at once, one who closes the tab after 10 s', async () => {
  const { room, friend, welcome } = await fullRoom()
  friend.socket.close(roomClosings.left)
  await Bun.sleep(300)
  const next = await Guest.knock(room, 'next', {}, edition)
  expect(await answer(next)).toBe(welcome.seat)
  next.socket.close(roomClosings.away)
  await Bun.sleep(roomLimits.heldSeconds.away * 1000 - 1000)
  const early = await Guest.knock(room, 'early', {}, edition)
  expect(await answer(early)).toBe(roomClosings.full)
  await Bun.sleep(1500)
  const late = await Guest.knock(room, 'late', {}, edition)
  expect(await answer(late)).toBe(welcome.seat)
}, 30000)

test('a full room that loses the line together comes back into the same seats', async () => {
  const { pages, link, complete } = await company()
  const seats = () => pages.map((page) => Reflect.get(page.session as object, 'seat') as number)
  const before = seats()
  const from = performance.now()
  link.cut()
  await until('everybody cut off', () => pages.every((page) => !page.view?.linked))
  await until('everybody back', complete, 25000)
  const took = performance.now() - from
  expect(seats()).toEqual(before)
  expect(new Set(before).size).toBe(pages.length)
  expect(pages.flatMap(({ endings }) => endings)).toEqual([])
  expect(took).toBeLessThan(10000)
}, 60000)

test('ten drivers whose room was forgotten meet again in a new one', async () => {
  const { pages, link, complete, code } = await company()
  link.rename(code, newRoomCode())
  link.cut()
  await until('everybody cut off', () => pages.every((page) => !page.view?.linked))
  await until('everybody back', complete, 25000)
  expect(pages.map(({ view }) => view?.rules.size)).toEqual(pages.map(() => size))
  expect(pages.flatMap(({ endings }) => endings)).toEqual([])
}, 60000)

test('the rules a driver brings along found a room, but never change one', async () => {
  const room = newRoomCode()
  const brought = { ...usualRules, size: 10, journey: 'host', open: false } as const
  const first = await Guest.knock(room, 'first', {}, edition, 'first', brought)
  expect((await first.hear('welcome')).rules).toEqual({ ...brought, open: true })
  first.say({ type: 'rules', rules: { ...usualRules, size: 8 } })
  expect((await first.hear('rules')).rules.size).toBe(8)
  const second = await Guest.knock(room, 'second', {}, edition, 'second', brought)
  expect((await second.hear('welcome')).rules).toEqual({ ...usualRules, size: 8 })
}, 20000)

test('nobody is thrown out of a full room when the server starts anew', async () => {
  const { pages, complete } = await company()
  await server.stop()
  await until('everybody cut off', () => pages.every((page) => !page.view?.linked))
  server = await roomServer(port, 'full-room-test')
  await until('everybody back', complete, 40000)
  expect(pages.flatMap(({ endings }) => endings)).toEqual([])
}, 120000)
