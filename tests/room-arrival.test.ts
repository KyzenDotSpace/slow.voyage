import { afterAll, beforeAll, expect, test } from 'bun:test'
import { newRoomCode } from '../src/rooms/protocol'
import type { Race } from '../src/rooms/race'
import { borrowPage, Page } from './room-page'
import { roomServer } from './room-server'

const port = 8784
const road = { landscape: 'forest', seed: 918 } as const
const places = { host: 1172, own: 3204, beside: 40 } as const
const own = { every: 20, late: 300, turns: 3 } as const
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

interface Visit {
  welcome: number
  waited: number
  late: number
}

const told = ({ welcome, waited, late }: Visit) =>
  `welcome after ${welcome.toFixed(0)} ms, placed ${waited.toFixed(0)} ms after it, the test's own timer up to ${late.toFixed(0)} ms late`

function ownTimer() {
  let last = performance.now()
  let late = 0
  const look = () => {
    const now = performance.now()
    late = Math.max(late, now - last - own.every)
    last = now
  }
  const timer = setInterval(look, own.every)
  return () => {
    clearInterval(timer)
    look()
    return late
  }
}

const timed = (name: string, most: number, meet: () => Promise<Visit[]>) =>
  test.concurrent(name, async () => {
    for (let turn = 1; turn <= own.turns; turn++) {
      const visits = await meet()
      if (visits.some(({ late }) => late > own.late)) continue
      for (const visited of visits) expect(visited.waited, told(visited)).toBeLessThan(most)
      return
    }
    throw new Error(`NOT MEASURED: own timer over ${own.late} ms late in ${own.turns} meetings`)
  }, 60000)

function delay(page: Page, trip: number) {
  const socket = Reflect.get(page.session as object, 'socket') as { send: Send }
  const send = socket.send
  socket.send = (data) => {
    setTimeout(() => send.call(socket, data), trip)
  }
}

async function visit(code: string, page: Page, loading = 0, trip = 0): Promise<Visit> {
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
  let welcome = Number.NaN
  let lateness = () => 0
  const socket = Reflect.get(session, 'socket') as WebSocket
  socket.addEventListener('message', ({ data }) => {
    if (!Number.isNaN(welcome) || !String(data).includes('"type":"welcome"')) return
    welcome = performance.now() - asked
    lateness = ownTimer()
  })
  const arrival = await session.arrival
  const waited = performance.now() - asked - welcome
  const late = lateness()
  answers.set(page, arrival !== null)
  if (arrival && arrival.spot !== null) page.engine.travelTo(arrival.spot)
  if (loading) await Bun.sleep(loading)
  session.attach(page.engine)
  return { welcome, waited, late }
}

const drive = (pages: readonly Page[]) => {
  const timer = setInterval(() => {
    for (const page of pages) page.tick()
  }, 1000 / 60)
  return () => {
    clearInterval(timer)
    for (const page of pages) page.session?.close()
  }
}

async function meeting(prepare: (host: Page) => void, started: boolean, pace = 0) {
  const code = newRoomCode()
  const host = new Page('Asha', road, 100, places.host, -2)
  const friend = new Page('Ben', road, 100, places.own, -2)
  const pages = [host]
  const close = drive(pages)
  await visit(code, host)
  await Bun.sleep(1500)
  prepare(host)
  friend.pace = pace
  Object.assign(friend.engine, { started, driven: pace > 0 })
  const visited = await visit(code, friend)
  pages.push(friend)
  return { host, friend, visited, close }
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
    timed(
      `a friend ${started ? 'who pressed start' : 'at the start screen'} stands beside a host first heard after ${seconds} s`,
      5600,
      async () => {
        const { host, friend, visited, close } = await meeting(late(seconds), started)
        await Bun.sleep(Math.max(0, seconds * 1000 - visited.waited) + 1500)
        const gap = apart(host, friend)
        close()
        console.log(`${seconds} s, started ${started}: ${told(visited)}, ${gap.toFixed(0)} m apart`)
        expect(gap).toBeLessThan(places.beside + 20 * 1.5)
        expect(visited.waited, told(visited)).toBeGreaterThan(Math.min(seconds * 1000, 5000) - 500)
        return [visited]
      },
    )

timed('a host in the background tells the place at once', 1500, async () => {
  const { host, friend, visited, close } = await meeting((page) => page.hide(true), false)
  const gap = apart(host, friend)
  close()
  console.log(`background: ${told(visited)}, ${gap.toFixed(0)} m apart`)
  expect(gap).toBeLessThan(places.beside)
  return [visited]
})

test.concurrent('a car that is already driven is never moved', async () => {
  const { host, friend, visited, close } = await meeting(late(8), true, 25)
  let last = friend.physics.s
  let jump = 0
  const until = performance.now() + 10500 - visited.waited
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
  const visited = await visit(code, friend, 0, 3000)
  pages.push(friend)
  await Bun.sleep(9500 - visited.waited)
  const gap = apart(host, friend)
  close()
  expect(visited.welcome + visited.waited, told(visited)).toBeGreaterThan(6000)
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
  timed(
    `three who come at the same moment stand together, the first one needs ${loading} ms to load`,
    5600,
    async () => {
      const code = newRoomCode()
      const crew = [
        parked('Asha', places.host),
        parked('Ben', places.own),
        parked('Cara', places.own + 1500),
      ]
      for (const page of crew) Object.assign(page.engine, { started: false })
      const pages: Page[] = []
      const close = drive(pages)
      const visits = await Promise.all(
        crew.map(async (page, index) => {
          await Bun.sleep(index * 150)
          const visited = await visit(code, page, index ? 0 : loading)
          pages.push(page)
          return visited
        }),
      )
      await Bun.sleep(Math.max(0, loading - 5000) + 3000)
      const spots = crew.map(({ physics }) => physics.s)
      const seen = crew.map((page) => page.friends?.roadUsers().length)
      close()
      console.log(
        `three at once, ${loading} ms: ${spots.map(Math.round)}, ${visits.map(told).join('; ')}`,
      )
      expect(Math.max(...spots) - Math.min(...spots)).toBeLessThan(places.beside)
      const [back = 0, middle = 0, front = 0] = [...spots].sort((one, other) => one - other)
      expect(Math.min(front - middle, middle - back)).toBeGreaterThan(10)
      expect(seen).toEqual([2, 2, 2])
      return visits
    },
  )

function drivingTime({ physics }: Page) {
  const update = physics.update.bind(physics)
  let seconds = 0
  physics.update = (step, ...rest) => {
    seconds += step
    update(step, ...rest)
  }
  return () => seconds
}

test.concurrent('nine who come at once stand in a row behind a host at 0 m, who drives off freely', async () => {
  const code = newRoomCode()
  const host = parked('Asha', 0)
  const guests = Array.from({ length: 9 }, (_, index) => parked(`Guest ${index + 1}`, places.own))
  const pages = [host]
  const close = drive(pages)
  await visit(code, host)
  host.session?.rule({ size: 10 })
  await Bun.sleep(1500)
  await Promise.all(
    guests.map(async (guest) => {
      await visit(code, guest)
      pages.push(guest)
    }),
  )
  await Bun.sleep(2000)
  const row = guests.map(({ physics }) => physics.s).sort((one, other) => other - one)
  const standsOnRoad = guests.map(
    ({ physics }) =>
      Math.abs(physics.y - physics.world.road(physics.s).y) < 1 &&
      physics.suspension.wheels.every((wheel) => wheel.contact && wheel.onRoad),
  )
  const behind = host.physics.s
  const driven = drivingTime(host)
  host.pace = 25
  const from = performance.now()
  while (driven() < 5 && performance.now() - from < 15000) await Bun.sleep(16)
  const clock = (performance.now() - from) / 1000
  const still = guests.map(({ physics }) => physics.s).sort((one, other) => other - one)
  const gone = host.physics.s - behind
  const hits = pages.map((page) => page.hits)
  close()
  console.log(
    `ten at 0 m: ${row.map(Math.round)}, the host drove ${gone.toFixed(0)} m in ${driven().toFixed(2)} s of driving, ${clock.toFixed(2)} s by the clock`,
  )
  expect(hits).toEqual(pages.map(() => 0))
  for (const [index, s] of row.entries()) expect(Math.abs(s + 14 * (index + 1))).toBeLessThan(2)
  for (const [index, s] of still.entries()) expect(Math.abs(s - (row[index] ?? 0))).toBeLessThan(1)
  expect(standsOnRoad).toEqual(guests.map(() => true))
  expect(gone).toBeGreaterThan(40)
}, 30000)

timed('nobody waits for a driver who left before telling a place', 3500, async () => {
  const code = newRoomCode()
  const [host, friend] = [parked('Asha', places.host), parked('Ben', places.own)] as const
  const pages: Page[] = [host]
  const close = drive(pages)
  await visit(code, host)
  await Bun.sleep(1000)
  late(60)(host)
  setTimeout(() => host.session?.close(), 2000)
  const visited = await visit(code, friend)
  close()
  friend.session?.close()
  console.log(`the host left: ${told(visited)}, friend at ${friend.physics.s.toFixed(0)} m`)
  return [visited]
})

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
