import { afterAll, beforeAll, expect, test } from 'bun:test'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { carriedOn, courseOf, lineUpRules } from '../server/line-up'
import { linedUp } from '../src/game/line-up'
import type { Settings } from '../src/game/world'
import { edition, type LineUp, newRoomCode, roomLimits, usualRules } from '../src/rooms/protocol'
import { looseLink } from './loose-link'
import { Guest } from './room-guest'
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
const parkedFor = Number(process.env.PARKED_FOR ?? 15)

async function until(what: string, holds: () => boolean, patience = 20000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(10)
  }
}

function lendCanvasLoseFiles() {
  const { createElement } = document
  const { load } = GLTFLoader.prototype
  const pen = {
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
  }
  const context = new Proxy(pen, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    set: () => true,
  })
  const canvas = { getContext: () => context }
  Object.assign(document, {
    createElement: (tag: string) => (tag === 'canvas' ? canvas : createElement(tag)),
  })
  GLTFLoader.prototype.load = (_url, _onLoad, _progress, onError) =>
    queueMicrotask(() => onError?.(new Error('lost')))
  return () => {
    Object.assign(document, { createElement })
    GLTFLoader.prototype.load = load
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
      ['Asha', 'Ben', 'Cara', 'Dev', 'Eli'][index] ?? 'Fay',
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
      onCar: (car) => page.apply(car),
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
  return { pages, close, code }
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
  const after = await watch(pages, 5, true)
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

function mute(page: Page) {
  const socket = Reflect.get(page.session as object, 'socket') as WebSocket
  const send = socket.send
  socket.send = (data) => {
    if (typeof data === 'string') send.call(socket, data)
  }
  return () => {
    socket.send = send
  }
}

function cut(page: Page) {
  const speak = mute(page)
  Reflect.set(page.session as object, 'follow', () => {})
  return () => {
    Reflect.deleteProperty(page.session as object, 'follow')
    speak()
  }
}

test('a new car is on the road before the mirror has met it, and only then in the mirror', async () => {
  const giveBackAll = lendCanvasLoseFiles()
  const { pages, close } = await company([100, 100])
  try {
    const [, page] = pages as [Page, Page]
    const friends = page.friends as NonNullable<Page['friends']>
    const seat = page.view?.drivers.find(({ name }) => name === 'Asha')?.seat ?? -1
    const cars = Reflect.get(friends, 'cars') as Map<number, { model: { group: object } | null }>
    const model = () => cars.get(seat)?.model
    await until('the first car', () => Boolean(model()))
    const first = model()
    const shown = friends.group.children.length
    const turns: { main: boolean; mirrored: boolean; done: (kept: boolean) => void }[] = []
    Object.assign(page.engine, {
      software: false,
      compileAside: async () => true,
      compileShadows: async () => {},
      drawInSlices: (_: unknown, main = true, mirrored = true) =>
        new Promise<boolean>((done) => turns.push({ main, mirrored, done })),
    })
    friends.look(seat, 'Asha', { ...page.settings, vehicle: 'supercar' }, true)
    await until('the turns for the road', () => turns.length === 1)
    expect(turns[0]).toMatchObject({ main: true, mirrored: false })
    expect(model()).toBe(first)
    turns[0]?.done(true)
    await until('the turns for the mirror', () => turns.length === 2)
    expect(turns[1]).toMatchObject({ main: false, mirrored: true })
    expect(model()).not.toBe(first)
    expect(friends.group.children).toHaveLength(shown)
    expect([...friends.unmirrored]).toEqual([model()?.group] as never)
    turns[1]?.done(true)
    await until('the mirror', () => !friends.unmirrored.size)
  } finally {
    close()
    giveBackAll()
  }
}, 60000)

test('an old page in the room gets every frame as before, and the others save theirs without one', async () => {
  const { pages, close, code } = await company([100, 100])
  const [one, other] = pages as [Page, Page]
  const sent = pages.map((page) => {
    const socket = Reflect.get(page.session as object, 'socket') as WebSocket
    const send = socket.send
    const count = { cars: 0 }
    socket.send = (data) => {
      if (typeof data !== 'string') count.cars++
      send.call(socket, data)
    }
    return count
  })
  let before: number | null = null
  let jump = 0
  const watching = setInterval(() => {
    const shown = other.session?.standing(1)
    if (!shown) return
    const off = shown.ahead - (one.physics.s - other.physics.s)
    if (before !== null) jump = Math.max(jump, Math.abs(off - before))
    before = off
  }, 1000 / 60)
  const rates = async () => {
    for (const count of sent) count.cars = 0
    await Bun.sleep(4000)
    return sent.map(({ cars }) => cars / 4)
  }
  await Bun.sleep(4000)
  jump = 0
  const saving = await rates()
  Guest.site = server.site
  const { guest, welcome } = await Guest.enter(code, 'old', forest, 3)
  await Bun.sleep(500)
  const asBefore = await rates()
  guest.socket.close()
  await Bun.sleep(500)
  const again = await rates()
  clearInterval(watching)
  close()
  expect(welcome.players.map(({ edition }) => edition)).toEqual([edition, edition])
  for (const rate of [...saving, ...again]) expect(rate).toBeLessThan(6)
  for (const rate of asBefore) expect(rate).toBeGreaterThan(18)
  expect(jump).toBeLessThan(1)
}, 60000)

test('a friend who falls silent while driving is no wall where they were last seen', async () => {
  const { pages, close } = await company([100, 100], 40)
  const [ahead, behind] = pages as [Page, Page]
  for (const page of pages) page.lane = 0
  await Bun.sleep(3000)
  expect(behind.touches(ahead)).toBe(true)
  const hits = behind.hits
  mute(ahead)
  const met = () => behind.engine.friends?.roadUsers().length
  expect(met()).toBe(1)
  await Bun.sleep(5000)
  const left = met()
  close()
  expect(ahead.physics.s).toBeGreaterThan(behind.physics.s + 20)
  expect(behind.hits - hits).toBe(0)
  expect(left).toBe(0)
}, 30000)

test('a silent friend keeps the place in the standings, on a free drive and in a knockout', async () => {
  const { pages, close } = await company([100, 100], 40)
  const [ahead, behind] = pages as [Page, Page]
  await Bun.sleep(3000)
  const rows = () =>
    behind.session?.board().rows.map(({ name, away, out }) => ({ name, away, out })) ?? []
  const both = ['Asha', 'Ben'].map((name) => ({ name, away: false, out: null }))
  expect(rows()).toEqual(both)
  mute(ahead)
  behind.pace = 0
  await Bun.sleep(2500)
  expect(behind.engine.friends?.roadUsers()).toHaveLength(0)
  expect(rows()).toEqual(both)
  const runners = [1, 2].map((seat, index) => ({
    seat,
    name: ['Asha', 'Ben'][index],
    twin: 0,
    s: 0,
    time: null,
    out: null,
    place: null,
    points: 0,
    cup: 0,
  }))
  Reflect.set(behind.session as object, 'race', {
    phase: 'run',
    goal: 'knockout',
    race: 1,
    races: 1,
    car: null,
    front: 0,
    start: 0,
    runners,
  })
  const racing = rows()
  close()
  expect(racing).toEqual(both)
}, 30000)

test('two cars that overlap when the line comes back get no push and turn solid once they are apart', async () => {
  const { pages, close } = await company([100, 100], 20)
  const [ahead, behind] = pages as [Page, Page]
  for (const page of pages) page.lane = 0
  await Bun.sleep(1500)
  for (const page of pages) page.pace = 0
  await Bun.sleep(8000)
  const solid = () => [ahead.touches(behind), behind.touches(ahead)]
  expect(solid()).toEqual([true, true])
  const heal = cut(ahead)
  await Bun.sleep(2500)
  expect(solid()).toEqual([false, false])
  behind.physics.reset(ahead.physics.s - 1, ahead.physics.drivingOffset)
  await Bun.sleep(1000)
  const stand = () => pages.flatMap(({ physics }) => [physics.x, physics.s])
  const [before, hits] = [stand(), pages.map((page) => page.hits)]
  heal()
  let touched = false
  for (let turn = 0; turn < 120; turn++) {
    await Bun.sleep(16)
    touched ||= solid().includes(true)
  }
  const shoved = Math.max(...stand().map((place, index) => Math.abs(place - (before[index] ?? 0))))
  behind.physics.reset(ahead.physics.s - 20, ahead.physics.drivingOffset)
  await Bun.sleep(1500)
  const apart = solid()
  close()
  expect(touched).toBe(false)
  expect(shoved).toBeLessThan(0.05)
  expect(pages.map((page) => page.hits)).toEqual(hits)
  expect(apart).toEqual([true, true])
}, 40000)

test('cars parked side by side stay solid through the gaps of a phone line', async () => {
  const { pages, close } = await company([100, 100])
  const [one, other] = pages as [Page, Page]
  await Bun.sleep(1500)
  for (const page of pages) page.pace = 0
  await Bun.sleep(6000)
  for (const page of pages) {
    const socket = Reflect.get(page.session as object, 'socket') as WebSocket
    const send = socket.send
    const line: Parameters<WebSocket['send']>[0][] = []
    let due = 0
    socket.send = (data) => {
      const now = performance.now()
      due = Math.max(due, now + 250 + Math.random() * 450)
      line.push(data)
      setTimeout(() => {
        const next = line.shift()
        if (next) send.call(socket, next)
      }, due - now)
    }
  }
  let loose = 0
  const until = Date.now() + parkedFor * 1000
  while (Date.now() < until) {
    await Bun.sleep(8)
    if (!one.touches(other) || !other.touches(one)) loose++
  }
  close()
  expect(Math.abs(one.physics.s - other.physics.s)).toBeLessThan(3)
  expect(loose).toBe(0)
}, 90000)

test('a full room of parked cars stays far below the message limit', async () => {
  const { pages, close } = await company(Array.from({ length: usualRules.size }, () => 100))
  for (const page of pages) page.pace = 0
  await Bun.sleep(8000)
  const sent = pages.map((page) => {
    const socket = Reflect.get(page.session as object, 'socket') as WebSocket
    const send = socket.send
    const count = { all: 0 }
    socket.send = (data) => {
      count.all++
      send.call(socket, data)
    }
    return count
  })
  await Bun.sleep(5000)
  close()
  for (const { all } of sent) {
    expect(all / 5).toBeGreaterThan(0.7)
    expect(all / 5).toBeLessThan(roomLimits.perSecond / 20)
  }
}, 40000)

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

test('the room carries a car on by its last speed, but only so far', () => {
  const now = 5 * 2 ** 31 + 400
  const state = { time: 0.4, s: 1000, speed: 40, yaw: 0 }
  const along = (change: Partial<typeof state>, later: number) =>
    carriedOn(courseOf({ ...state, ...change }, now), now + later) - state.s
  expect(along({}, 2000)).toBeCloseTo(80)
  expect(along({ time: (2 ** 31 - 600) / 1000 }, 0)).toBeCloseTo(40)
  expect(along({ yaw: Math.PI }, 1000)).toBeCloseTo(-40)
  expect(along({ speed: 0 }, 4000)).toBe(0)
  expect(along({ time: 9 }, 0)).toBe(0)
  const most = (40 * lineUpRules.carry) / 1000
  expect(along({}, 60000)).toBeCloseTo(most)
  expect(along({ time: 100000 }, 60000)).toBeCloseTo(most)
})

test('a car the room has not heard for 5 s keeps its place on a new road, also on a second one right after', async () => {
  const { pages, close } = await company([600, 100, 750], 60)
  const [host, silent] = pages as [Page, Page]
  await until('a steady speed', () => silent.physics.speed > 19.5)
  const socket = Reflect.get(silent.session as object, 'socket') as WebSocket
  const send = socket.send
  socket.send = (data) => {
    if (typeof data === 'string') send.call(socket, data)
  }
  await Bun.sleep(5000)
  const before = silent.physics.s
  host.apply({ landscape: 'alpine' })
  await until('the first new road', () => silent.rebuilds > 0)
  await Bun.sleep(1500)
  const first = silent.physics.s
  host.apply({ landscape: 'desert' })
  await until('the second new road', arrived(pages, 'desert'))
  await until('the common start', opened(pages))
  const second = silent.physics.s
  close()
  expect(Math.abs(first - before)).toBeLessThan(15)
  expect(Math.abs(second - before)).toBeLessThan(25)
}, 60000)

test('a dead line is told in the notice, a short gap is not', async () => {
  giveBack()
  const link = await looseLink(port + 1, port)
  giveBack = borrowPage(link.site)
  const { pages, close } = await company([100, 100])
  const told = (words: string) => pages.map(({ news }) => news.some((line) => line.includes(words)))
  link.stall()
  await Bun.sleep(3000)
  link.flow()
  await Bun.sleep(2000)
  expect(told('Connection')).toEqual([false, false])
  link.stall()
  await Bun.sleep(8000)
  expect(told('Connection lost')).toEqual([true, true])
  expect(told('Connection is back')).toEqual([false, false])
  link.flow()
  await Bun.sleep(1500)
  const back = told('Connection is back')
  const lost = pages.map(({ news }) => news.length)
  await Bun.sleep(3000)
  const after = pages.map(({ news }) => news.length)
  close()
  link.stop()
  giveBack()
  giveBack = borrowPage(server.site)
  expect(back).toEqual([true, true])
  expect(after).toEqual(lost)
}, 40000)
