import { afterAll, beforeAll, expect, test } from 'bun:test'
import { newRoomCode } from '../src/rooms/protocol'
import type { Race } from '../src/rooms/race'
import { borrowPage, Page } from './room-page'
import { roomServer } from './room-server'

const port = 8784
const road = { landscape: 'forest', seed: 918 } as const
const places = { host: 1172, own: 3204, beside: 40 } as const
let server: Awaited<ReturnType<typeof roomServer>>
let giveBack = () => {}

beforeAll(async () => {
  server = await roomServer(port, 'room-arrival-test')
  giveBack = borrowPage(server.site)
}, 25000)

afterAll(async () => {
  giveBack()
  await server.stop()
})

type Send = WebSocket['send']
const answers = new WeakMap<Page, boolean>()

function delay(page: Page, trip: number) {
  const socket = Reflect.get(page.session as object, 'socket') as { send: Send }
  const send = socket.send
  socket.send = (data) => {
    setTimeout(() => send.call(socket, data), trip)
  }
}

async function visit(code: string, page: Page, loading = 0, trip = 0) {
  const { RoomSession } = await import('../src/rooms/room-session')
  const session = new RoomSession(code, page.name, page.settings, {
    onView: (view) => {
      page.view = view
    },
    onWorld: (world) => page.apply(world),
    onCar: () => {},
    onNews: () => {},
    onEnd: (words: string) => page.endings.push(words),
    onCall: () => {},
  })
  page.session = session
  if (trip) delay(page, trip)
  const asked = performance.now()
  const arrival = await session.arrival
  const took = performance.now() - asked
  answers.set(page, arrival !== null)
  if (arrival && arrival.spot !== null) page.engine.travelTo(arrival.spot)
  if (loading) await Bun.sleep(loading)
  session.attach(page.engine)
  return took
}

async function meeting(prepare: (host: Page) => void, started: boolean, pace = 0) {
  const code = newRoomCode()
  const host = new Page('Asha', road, 100, places.host, -2)
  const friend = new Page('Ben', road, 100, places.own, -2)
  const pages = [host]
  const timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
  await visit(code, host)
  await Bun.sleep(1500)
  prepare(host)
  friend.pace = pace
  Object.assign(friend.engine, { started, driven: pace > 0 })
  const took = await visit(code, friend)
  pages.push(friend)
  const close = () => {
    clearInterval(timer)
    for (const page of pages) page.session?.close()
  }
  return { host, friend, took, close }
}

const late = (seconds: number) => (host: Page) => {
  const socket = Reflect.get(host.session as object, 'socket') as { send: Send }
  const send = socket.send
  let from = Number.POSITIVE_INFINITY
  const friends = () => (host.view?.drivers.length ?? 0) > 0
  socket.send = (data) => {
    if (typeof data !== 'string') {
      if (friends()) from = Math.min(from, performance.now())
      if (performance.now() - from < seconds * 1000) return
    }
    send.call(socket, data)
  }
}

const apart = (one: Page, other: Page) => Math.abs(one.physics.s - other.physics.s)

for (const seconds of [0, 3, 6, 10])
  for (const started of [false, true])
    test.concurrent(`a friend ${started ? 'who pressed start' : 'at the start screen'} stands beside a host first heard after ${seconds} s`, async () => {
      const { host, friend, took, close } = await meeting(late(seconds), started)
      await Bun.sleep(Math.max(0, seconds * 1000 - took) + 1500)
      const gap = apart(host, friend)
      close()
      console.log(
        `${seconds} s, started ${started}: arrived after ${took.toFixed(0)} ms, ${gap.toFixed(0)} m apart`,
      )
      expect(took).toBeLessThan(5600)
      expect(gap).toBeLessThan(places.beside + 20 * 1.5)
    }, 30000)

test.concurrent('a host in the background tells the place at once', async () => {
  const { host, friend, took, close } = await meeting((page) => page.hide(true), false)
  const gap = apart(host, friend)
  close()
  console.log(`background: arrived after ${took.toFixed(0)} ms, ${gap.toFixed(0)} m apart`)
  expect(took).toBeLessThan(1500)
  expect(gap).toBeLessThan(places.beside)
}, 30000)

test.concurrent('a car that is already driven is never moved', async () => {
  const { host, friend, took, close } = await meeting(late(8), true, 25)
  let last = friend.physics.s
  let jump = 0
  const until = performance.now() + 10500 - took
  while (performance.now() < until) {
    await Bun.sleep(16)
    jump = Math.max(jump, Math.abs(friend.physics.s - last))
    last = friend.physics.s
  }
  const heard = friend.session?.standing(friend.view?.drivers[0]?.seat ?? -1)
  close()
  expect(heard).not.toBeNull()
  expect(apart(host, friend)).toBeGreaterThan(1000)
  expect(jump).toBeLessThan(5)
}, 30000)

const drive = (pages: readonly Page[]) => {
  const timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
  return () => {
    clearInterval(timer)
    for (const page of pages) page.session?.close()
  }
}

const parked = (name: string, s: number) => {
  const page = new Page(name, road, 100, s, -2)
  page.pace = 0
  return page
}

test.concurrent('a welcome after 3 s and a place after 5 more still count as an answer', async () => {
  const code = newRoomCode()
  const host = new Page('Asha', road, 100, places.host, -2)
  const friend = parked('Ben', places.own)
  const pages = [host]
  const close = drive(pages)
  await visit(code, host)
  await Bun.sleep(1500)
  late(8)(host)
  const took = await visit(code, friend, 0, 3000)
  pages.push(friend)
  await Bun.sleep(12500 - took)
  const gap = apart(host, friend)
  close()
  expect(took).toBeGreaterThan(6000)
  expect(answers.get(friend)).toBe(true)
  expect(gap).toBeLessThan(places.beside + 50)
}, 30000)

test.concurrent('a late place does not move a car that waits in a line-up or for a new road', async () => {
  const code = newRoomCode()
  const pages = [parked('Asha', places.host), parked('Ben', places.own)] as [Page, Page]
  const [host, friend] = pages
  const close = drive([host])
  await visit(code, host)
  await Bun.sleep(1200)
  late(7)(host)
  await visit(code, friend)
  const closeFriend = drive([friend])
  friend.apply({ landscape: 'alpine' })
  let moved = 0
  let last = friend.physics.s
  const until = performance.now() + 6000
  while (performance.now() < until) {
    await Bun.sleep(16)
    if (!friend.engine.gate?.waiting) moved = Math.max(moved, Math.abs(friend.physics.s - last))
    last = friend.physics.s
  }
  const heard = friend.session?.standing(friend.view?.drivers[0]?.seat ?? -1)
  close()
  closeFriend()
  expect(heard).not.toBeNull()
  expect(moved).toBeLessThan(3)
}, 30000)

test.concurrent('a late place does not move anybody during a race', async () => {
  const { host, friend, close } = await meeting(late(8), true)
  await Bun.sleep(500)
  const runners: unknown[] = []
  Reflect.set(friend.session as object, 'race', { phase: 'run', runners })
  await Bun.sleep(4500)
  const heard = friend.session?.standing(friend.view?.drivers[0]?.seat ?? -1)
  close()
  expect(heard).not.toBeNull()
  expect(apart(host, friend)).toBeGreaterThan(1000)
}, 40000)

test.concurrent('a car is fetched once and then left where its driver puts it', async () => {
  const { host, friend, close } = await meeting(late(6), true)
  await Bun.sleep(2500)
  expect(apart(host, friend)).toBeLessThan(places.beside + 50)
  friend.engine.travelTo(places.own)
  await Bun.sleep(1500)
  const left = friend.physics.s
  close()
  expect(Math.abs(left - places.own)).toBeLessThan(3)
}, 30000)

for (const loading of [0, 4000, 8000])
  test.concurrent(`three who come at the same moment stand together, the first one needs ${loading} ms to load`, async () => {
    const code = newRoomCode()
    const crew = [
      parked('Asha', places.host),
      parked('Ben', places.own),
      parked('Cara', places.own + 1500),
    ]
    for (const page of crew) Object.assign(page.engine, { started: false })
    const pages: Page[] = []
    const close = drive(pages)
    const times = await Promise.all(
      crew.map(async (page, index) => {
        await Bun.sleep(index * 150)
        const took = await visit(code, page, index ? 0 : loading)
        pages.push(page)
        return took
      }),
    )
    await Bun.sleep(Math.max(0, loading - 5000) + 3000)
    const spots = crew.map(({ physics }) => physics.s)
    const seen = crew.map((page) => page.friends?.roadUsers().length)
    close()
    console.log(`three at once, ${loading} ms: ${spots.map(Math.round)}, ${times.map(Math.round)}`)
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThan(places.beside)
    expect(seen).toEqual([2, 2, 2])
    expect(Math.max(...times)).toBeLessThan(5600)
  }, 30000)

test.concurrent('nobody waits for a driver who left before telling a place', async () => {
  const code = newRoomCode()
  const [host, friend] = [parked('Asha', places.host), parked('Ben', places.own)] as const
  const pages: Page[] = [host]
  const close = drive(pages)
  await visit(code, host)
  await Bun.sleep(1000)
  late(60)(host)
  setTimeout(() => host.session?.close(), 2000)
  const took = await visit(code, friend)
  close()
  friend.session?.close()
  expect(took).toBeLessThan(3500)
}, 30000)

test.concurrent('who joins between two races of a cup stands on the grid of the next one', async () => {
  const code = newRoomCode()
  const pages = [parked('Asha', places.host), parked('Cara', places.host)] as [Page, Page]
  const [host, other] = pages
  const friend = parked('Ben', places.own)
  const crew: Page[] = [host, other]
  const close = drive(crew)
  const race = () => Reflect.get(host.session as object, 'race') as Race | null
  const reach = async (phase: Race['phase'], patience: number) => {
    const deadline = performance.now() + patience
    while (race()?.phase !== phase) {
      if (performance.now() > deadline) throw new Error(`The race never got to ${phase}`)
      await Bun.sleep(20)
    }
  }
  await visit(code, host)
  await visit(code, other)
  await Bun.sleep(1500)
  host.session?.startRace({ goal: 'knockout', races: 3, sameCar: false })
  await reach('run', 15000)
  await reach('done', 45000)
  await visit(code, friend)
  crew.push(friend)
  await Bun.sleep(500)
  host.session?.raceAgain()
  await reach('run', 15000)
  const { race: number, runners = [], front = 0 } = race() ?? {}
  const spot = friend.physics.s
  const racing = friend.session?.racing
  close()
  expect(number).toBe(2)
  expect(runners.map(({ name }) => name).sort()).toEqual(['Asha', 'Ben', 'Cara'])
  expect(racing).toBe(true)
  expect(Math.abs(spot - front)).toBeLessThan(places.beside)
}, 90000)
