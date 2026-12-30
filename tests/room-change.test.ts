import { afterAll, beforeAll, expect, test } from 'bun:test'
import { linedUp } from '../src/game/line-up'
import type { Settings } from '../src/game/world'
import { type LineUp, newRoomCode, roomLimits } from '../src/rooms/protocol'
import { borrowPage, Page } from './room-page'
import { roomServer } from './room-server'

const port = 8792
let server: Awaited<ReturnType<typeof roomServer>>
let giveBack = () => {}

beforeAll(async () => {
  server = await roomServer(port, 'room-change-test')
  giveBack = borrowPage(server.site)
}, 25000)

afterAll(async () => {
  giveBack()
  await server.stop()
})

const forest = { landscape: 'forest', seed: 918 } as const
const lanes = [-2, 2] as const

async function until(what: string, holds: () => boolean, patience = 20000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(10)
  }
}

async function company(slowness: readonly number[], apart = 0) {
  const { RoomSession } = await import('../src/rooms/room-session')
  const code = newRoomCode()
  const pages: Page[] = []
  const timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
  for (const [index, slow] of slowness.entries()) {
    const row = Math.floor(index / 2)
    const page = new Page(
      ['Asha', 'Ben', 'Cara', 'Dev'][index] ?? 'Eli',
      forest,
      slow,
      3000 - row * 14 - index * apart,
      lanes[index % 2] ?? 0,
    )
    page.session = new RoomSession(code, page.name, page.settings, {
      onView: (view) => {
        page.view = view
      },
      onWorld: (world) => page.apply(world),
      onNews: (words: string) => page.news.push(words),
      onEnd: (words: string) => page.endings.push(words),
      onCall: () => {},
    })
    await page.session.arrival
    page.session.attach(page.engine)
    pages.push(page)
  }
  const close = () => {
    clearInterval(timer)
    for (const page of pages) page.session?.close()
  }
  await until('everybody sees everybody', () =>
    pages.every((page) =>
      pages.every((other) => {
        const seat = [...(page.view?.drivers ?? [])].find(({ name }) => name === other.name)?.seat
        return page === other || (seat !== undefined && page.session?.standing(seat))
      }),
    ),
  )
  return { pages, close }
}

async function watch(pages: readonly Page[], seconds: number, touching = false) {
  let inside = 0
  let jump = 0
  const hits = pages.reduce((sum, page) => sum + page.hits, 0)
  const before = pages.map(({ physics }) => ({ x: physics.x, y: physics.y, s: physics.s }))
  const deadline = Date.now() + seconds * 1000
  while (Date.now() < deadline) {
    await Bun.sleep(16)
    for (const [index, page] of pages.entries()) {
      const { x, y, s } = page.physics
      const was = before[index]
      if (was) jump = Math.max(jump, Math.abs(x - was.x), Math.abs(y - was.y), Math.abs(s - was.s))
      before[index] = { x, y, s }
      for (const other of pages.slice(index + 1))
        if (page.inside(other) && (!touching || page.touches(other) || other.touches(page)))
          inside++
    }
  }
  return { inside, jump, hits: pages.reduce((sum, page) => sum + page.hits, 0) - hits }
}

const arrived = (pages: readonly Page[], landscape: Settings['landscape']) => () =>
  pages.every((page) => page.world.settings.landscape === landscape)

const opened = (pages: readonly Page[]) => () =>
  pages.every((page) => page.rebuilds > 0 && page.drawn && !page.engine.gate?.waiting)

test('a new road for everybody makes no cars crash', async () => {
  const { pages, close } = await company([600, 900, 750])
  await Bun.sleep(1500)
  pages[0]?.apply({ landscape: 'alpine' })
  await until('the first new road', () => pages.some((page) => page.rebuilds > 0))
  const after = await watch(pages, 5)
  await until('the new road', arrived(pages, 'alpine'))
  console.log('after the change', after)
  expect(after).toMatchObject({ inside: 0, hits: 0 })
  await until('the common start', opened(pages))
  const driving = await watch(pages, 5)
  console.log('after the start', driving)
  close()
  expect(driving).toMatchObject({ inside: 0, hits: 0 })
  expect(driving.jump).toBeLessThan(2)
}, 60000)

test('a host who leaves the panel open is no obstacle, and contact comes back afterwards', async () => {
  const { pages, close } = await company([600, 900, 750], 10)
  const [host, ...friends] = pages as [Page, Page, Page]
  for (const page of pages) page.lane = 0
  await Bun.sleep(1500)
  host.panel = true
  host.apply({ landscape: 'alpine' })
  for (const friend of friends) friend.pace = 45
  const hits = () => pages.reduce((sum, page) => sum + page.hits, 0)
  const before = hits()
  await Bun.sleep(10000)
  expect(pages.map((page) => page.world.settings.landscape)).toEqual(['alpine', 'alpine', 'alpine'])
  for (const friend of friends) expect(friend.physics.s).toBeGreaterThan(host.physics.s + 20)
  expect(hits() - before).toBe(0)
  host.panel = false
  let inside = 0
  const until5 = Date.now() + 5000
  while (Date.now() < until5) {
    await Bun.sleep(16)
    for (const friend of friends)
      if (host.inside(friend) && (host.touches(friend) || friend.touches(host))) inside++
  }
  const again = friends.map((friend) => [host.touches(friend), friend.touches(host)])
  close()
  expect(hits() - before).toBe(0)
  expect(inside).toBe(0)
  expect(again).toEqual([
    [true, true],
    [true, true],
  ])
}, 60000)

test('a panel closed inside another car makes no crash before the two came apart', async () => {
  const { pages, close } = await company([200, 200], 10)
  const [host, friend] = pages as [Page, Page]
  host.panel = true
  await Bun.sleep(400)
  friend.physics.reset(host.physics.s, 0)
  host.physics.reset(host.physics.s, 0)
  friend.pace = 0
  await Bun.sleep(600)
  expect(host.inside(friend)).toBe(true)
  host.panel = false
  host.pace = 15
  friend.lane = 0
  const before = host.hits + friend.hits
  await Bun.sleep(4000)
  expect(host.inside(friend)).toBe(false)
  expect(host.hits + friend.hits - before).toBe(0)
  expect(host.touches(friend) && friend.touches(host)).toBe(true)
  close()
}, 30000)

for (const when of ['at the change', 'before its road is there', 'once it is ready'] as const)
  test(`nobody waits for a page hidden ${when}, and it comes back without a crash`, async () => {
    const { pages, close } = await company([600, 750, 900])
    const [host, sleeper, last] = pages as [Page, Page, Page]
    const awake = [host, last]
    for (const page of pages) page.lane = 0
    await Bun.sleep(1500)
    if (when === 'at the change') sleeper.hide(true)
    host.apply({ landscape: 'alpine' })
    if (when !== 'at the change') {
      const ready = when === 'once it is ready'
      await until('its new road', () => sleeper.rebuilds > 0 && sleeper.drawn === ready)
      await Bun.sleep(50)
      expect(sleeper.engine.gate?.waiting).toBe(true)
      sleeper.hide(true)
    }
    await until('the new roads', () => awake.every((page) => page.rebuilds > 0 && page.drawn))
    const drawn = Date.now()
    await until('the start', () => awake.every(({ physics }) => physics.speed > 1))
    expect(Date.now() - drawn).toBeLessThan(2000)
    expect(await watch(awake, 5)).toMatchObject({ inside: 0, hits: 0 })
    const plan = Reflect.get(sleeper.engine.gate ?? {}, 'plan') as LineUp
    const spot = linedUp(host.world, plan).get(Reflect.get(sleeper.session ?? {}, 'seat')) ?? 0
    for (const [index, page] of awake.entries()) {
      page.physics.reset(spot + 1 + index * 20, 0)
      page.pace = 0
    }
    await Bun.sleep(600)
    for (const { physics } of awake) physics.speed = 18
    for (const page of awake) page.pace = 25
    sleeper.hide(false)
    const together = await watch(pages, 5, true)
    close()
    expect(together).toMatchObject({ inside: 0, hits: 0 })
    expect(sleeper.world.settings.landscape).toBe('alpine')
    expect(sleeper.physics.speed).toBeGreaterThan(5)
    expect(host.touches(sleeper) && sleeper.touches(host)).toBe(true)
  }, 60000)

test('three quick changes end in the last one', async () => {
  const { pages, close } = await company([1200, 800])
  for (const landscape of ['alpine', 'desert', 'canyon'] as const) {
    pages[0]?.apply({ landscape })
    await Bun.sleep(120)
  }
  await until('the common start', opened(pages))
  const driving = await watch(pages, 5)
  close()
  expect(pages.map((page) => page.world.settings.landscape)).toEqual(['canyon', 'canyon'])
  expect(driving).toMatchObject({ inside: 0, hits: 0 })
}, 60000)

test('a host whose room does not answer drives on after 2 s', async () => {
  const { pages, close } = await company([200, 200])
  const [host, friend] = pages as [Page, Page]
  await until('driving speed', () => host.physics.speed > 12)
  const socket = Reflect.get(host.session ?? {}, 'socket')
  Object.assign(socket, { send() {} })
  host.apply({ landscape: 'alpine' })
  await Bun.sleep(300)
  const held = host.physics.s
  await Bun.sleep(1200)
  expect(host.world.settings.landscape).toBe('alpine')
  expect(Math.abs(host.physics.s - held)).toBeLessThan(0.01)
  await Bun.sleep(2000)
  close()
  expect(host.physics.s - held).toBeGreaterThan(10)
  expect(host.hits + friend.hits).toBe(0)
}, 30000)

test('a host whose link breaks right after a change is not held any longer', async () => {
  const { pages, close } = await company([200, 200])
  const [host] = pages as [Page]
  await until('driving speed', () => host.physics.speed > 12)
  const socket = Reflect.get(host.session ?? {}, 'socket')
  Object.assign(socket, { send() {} })
  host.apply({ landscape: 'alpine' })
  await Bun.sleep(100)
  const held = host.physics.s
  socket.close()
  await Bun.sleep(1000)
  close()
  expect(host.physics.s - held).toBeGreaterThan(5)
}, 30000)

test('the weather changes while everybody drives on', async () => {
  const { pages, close } = await company([200, 800])
  await until('driving speed', () => pages.every(({ physics }) => physics.speed > 12))
  const from = pages.map(({ physics }) => physics.s)
  pages[1]?.apply({ weather: 'rain' })
  await Bun.sleep(1500)
  close()
  for (const [index, page] of pages.entries()) {
    expect(page.world.settings.weather).toBe('rain')
    expect(page.rebuilds).toBe(0)
    expect(page.physics.s - (from[index] ?? 0)).toBeGreaterThan(10)
  }
}, 30000)

test('alone in a room a new road comes at once', async () => {
  const { pages, close } = await company([100])
  await Bun.sleep(500)
  const [page] = pages
  page?.apply({ landscape: 'alpine' })
  await Bun.sleep(300)
  close()
  expect(page?.rebuilds).toBe(1)
  expect(page?.engine.gate?.waiting).not.toBe(true)
  expect(page?.physics.speed).toBeGreaterThan(1)
}, 30000)

const flood = (page: Page) => {
  const socket = Reflect.get(page.session as object, 'socket') as WebSocket
  for (let index = 0; index < roomLimits.atOnce * 4; index++) socket.send(new Uint8Array(1))
}

test('a page put out for too many messages comes back into its place, but not for ever', async () => {
  const { comebacks } = await import('../src/rooms/room-session')
  const { pages, close } = await company([600, 600])
  const [asha, ben] = pages as [Page, Page]
  const seat = () => asha.view?.drivers[0]?.seat
  const first = seat()
  expect(first).toBeNumber()
  const s = ben.physics.s
  const alone = () => asha.view?.drivers.length === 0
  for (const pause of comebacks.pauses) {
    flood(ben)
    await until('Ben is out', alone)
    const out = performance.now()
    await until('Ben is back', () => !alone() && ben.view?.linked === true)
    expect(performance.now() - out).toBeGreaterThan(pause * 0.8)
    expect(seat()).toBe(first)
    expect(ben.physics.s).toBeGreaterThanOrEqual(s)
    expect(ben.endings).toEqual([])
  }
  flood(ben)
  await until('the end for Ben', () => ben.endings.length > 0)
  await Bun.sleep(3000)
  expect(alone()).toBe(true)
  close()
}, 60000)

test('a page removed by the host or left does not come back', async () => {
  const { pages, close } = await company([600, 600, 600])
  const [asha, ben, cara] = pages as [Page, Page, Page]
  const seat = asha.view?.drivers.find(({ name }) => name === ben.name)?.seat
  asha.session?.remove(seat as number)
  await until('Ben is out', () => ben.endings.length > 0)
  flood(cara)
  await until('Cara is out', () => asha.view?.drivers.length === 0)
  cara.session?.close()
  await Bun.sleep(4000)
  expect(asha.view?.drivers).toEqual([])
  close()
}, 60000)
