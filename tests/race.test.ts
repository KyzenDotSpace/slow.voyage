import { afterAll, beforeAll, expect, test } from 'bun:test'
import { lineUpRules } from '../server/line-up'
import {
  addScores,
  finish,
  giveStart,
  leaveRace,
  newRace,
  type RaceRecord,
  raceRules,
  readyFor,
  settleRace,
} from '../server/race'
import { writeCarFrame } from '../src/rooms/car-frame'
import { edition, newRoomCode, roomClosings, roomLimits } from '../src/rooms/protocol'
import { leaderOf, type Race, type RacePlan, type Score } from '../src/rooms/race'
import { clockSpan } from '../src/rooms/room-clock'
import { car, Guest } from './room-guest'
import { roomServer } from './room-server'

let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(8794, 'race-test')
  Guest.site = server.site
}, 25000)

afterAll(() => server.stop())

const last = (guest: Guest) =>
  guest.heard.filter((message) => message.type === 'race').at(-1) as
    | { race: Race | null; scores: Score[]; off?: string }
    | undefined

async function until(what: string, holds: () => boolean, patience = 5000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(10)
  }
}

const seen = (watcher: Guest, seat: number, s: number) =>
  until(`the place of seat ${seat}`, () =>
    watcher.heard.some(
      (message) => message.type === 'car' && message.seat === seat && message.state.s === s,
    ),
  )

async function company(names: readonly string[]) {
  const code = newRoomCode()
  const guests: Guest[] = []
  for (const name of names) {
    const { guest } = await Guest.enter(code, name, { seed: 1 }, edition)
    guest.say({ type: 'ready', turn: 0 })
    guests.push(guest)
  }
  const place = (index: number) => 1000 + index * 50
  for (const [index, guest] of guests.entries()) guest.drive(0, place(index))
  await Promise.all(
    guests.map((_, index) => seen(guests[index ? 0 : 1] as Guest, index + 1, place(index))),
  )
  return { code, guests, host: guests[0] as Guest }
}

const plain = { type: 'race', plan: { goal: 2, races: 1, sameCar: false } }

const turnOf = (guest: Guest) => {
  const call = guest.heard.filter((message) => message.type === 'lineUp').at(-1)
  return call?.type === 'lineUp' ? call.turn : -1
}

async function started(guests: readonly Guest[], call: object = plain) {
  const host = guests[0] as Guest
  const before = turnOf(host)
  host.say(call)
  await until('the call to the grid', () => turnOf(host) > before)
  for (const guest of guests) guest.say({ type: 'ready', turn: turnOf(host) })
  await until('the start', () => last(host)?.race?.phase === 'run')
  await Bun.sleep(lineUpRules.lead.grid)
  return last(host)?.race as Race
}

const close = (guests: readonly Guest[]) => {
  for (const guest of guests) guest.socket.close()
}

test.concurrent('a race goes from the grid to the finish, with points and a turned grid', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  const race = await started(guests)
  expect(race.runners.map(({ name }) => name)).toEqual(['asha', 'ben', 'cara'])
  expect(race.front).toBe(1000)
  expect(race.start).toBeGreaterThan(0)
  await Bun.sleep(100)
  for (const [index, time] of [1.5, 1.2, 1.9].entries())
    guests[index]?.say({ type: 'finish', time })
  await until('the end', () => last(host)?.race?.phase === 'done')
  const seen = guests.map((guest) => last(guest)?.race)
  expect(seen[1]).toEqual(seen[0] as Race)
  expect(seen[2]).toEqual(seen[0] as Race)
  expect(
    seen[0]?.runners.map(({ name, place, time, points }) => [name, place, time, points]),
  ).toEqual([
    ['ben', 1, 1.2, 10],
    ['asha', 2, 1.5, 6],
    ['cara', 3, 1.9, 4],
  ])
  expect(last(host)?.scores).toContainEqual({ seat: 2, points: 10, wins: 1 })
  const again = await started(guests)
  expect(again.runners.map(({ name }) => name)).toEqual(['cara', 'asha', 'ben'])
  close(guests)
}, 30000)

test.concurrent('the grid stands where the host was last heard, however fast that was', async () => {
  const { guests, host } = await company(['asha', 'ben'])
  const time = ((Date.now() - 3000) % clockSpan) / 1000
  host.socket.send(writeCarFrame({ ...car(0, 1000), speed: 40, time }))
  await until('the fast host', () =>
    (guests[1] as Guest).heard.some(
      (message) => message.type === 'car' && message.state.speed === 40,
    ),
  )
  expect((await started(guests)).front).toBe(1000)
  const call = host.heard.filter((message) => message.type === 'lineUp').at(-1)
  expect(call?.type === 'lineUp' && call.lineUp.cars.map(({ s }) => s)).toEqual([1000, 1000])
  close(guests)
}, 30000)

test.concurrent('equal times share the place', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  for (const [index, time] of [1.3, 1.302, 1.6].entries())
    guests[index]?.say({ type: 'finish', time })
  await until('the end', () => last(host)?.race?.phase === 'done')
  expect(last(host)?.race?.runners.map(({ place }) => place)).toEqual([1, 1, 3])
  close(guests)
}, 30000)

test.concurrent('only the host starts and stops, and the journey is locked meanwhile', async () => {
  const { guests, host } = await company(['asha', 'ben'])
  const friend = guests[1] as Guest
  friend.say({ type: 'race', plan: { goal: 2, races: 1, sameCar: false } })
  await Bun.sleep(200)
  expect(last(host)).toBeUndefined()
  await started(guests)
  host.say({ type: 'world', world: { seed: 5 } })
  expect((await host.hear('world')).world).toEqual({ seed: 1 })
  friend.say({ type: 'stop' })
  await Bun.sleep(200)
  expect(last(host)?.race?.phase).toBe('run')
  host.say({ type: 'stop' })
  await until('the stop', () => last(friend)?.off === 'stopped')
  expect(last(friend)?.race).toBeNull()
  close(guests)
}, 30000)

test.concurrent('when the host leaves the next one can stop the race', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  const next = guests[1] as Guest
  host.socket.close()
  await next.hear('left')
  next.say({ type: 'stop' })
  await until('the stop', () => last(next)?.off === 'stopped')
  close(guests)
}, 30000)

test.concurrent('a page that reloads comes back into the race', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  await started(guests)
  guests[1]?.drive(0, 1800)
  await Bun.sleep(100)
  guests[1]?.socket.close()
  await host.hear('left')
  const { guest: back, welcome } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  expect(welcome.race?.phase).toBe('run')
  expect(welcome.race?.runners.find(({ seat }) => seat === welcome.seat)?.s).toBe(1800)
  await Bun.sleep(100)
  back.say({ type: 'finish', time: 1.1 })
  host.say({ type: 'finish', time: 1.4 })
  await until('the end', () => last(host)?.race?.phase === 'done')
  expect(last(host)?.race?.runners.map(({ name }) => name)).toEqual(['ben', 'asha'])
  close([host, back])
}, 30000)

test.concurrent('the last one left can still finish and gets a result', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  guests[1]?.socket.close()
  guests[2]?.socket.close()
  await until('both have left', () => host.heard.filter(({ type }) => type === 'left').length > 1)
  await Bun.sleep(500)
  expect(last(host)?.race?.phase).toBe('run')
  host.say({ type: 'finish', time: 1.3 })
  expect(await ending(host, raceRules.back + 2000)).toEqual([['asha', 1]])
  close(guests)
}, 30000)

const ending = async (host: Guest, patience: number) => {
  const driving = setInterval(() => host.drive(0, 3100), 200)
  try {
    await until('the end', () => last(host)?.race?.phase === 'done', patience)
  } finally {
    clearInterval(driving)
  }
  return last(host)?.race?.runners.map(({ name, place }) => [name, place])
}

test.concurrent('who leaves in the middle for good does not hold up the end', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  guests[1]?.socket.close()
  await host.hear('left')
  host.say({ type: 'finish', time: 1.3 })
  guests[2]?.say({ type: 'finish', time: 1.6 })
  await Bun.sleep(1000)
  expect(last(host)?.race?.phase).toBe('run')
  expect(await ending(host, raceRules.back + 2000)).toEqual([
    ['asha', 1],
    ['cara', 2],
  ])
  close(guests)
}, 30000)

test.concurrent('a hidden page that says nothing more does not hold up the end', async () => {
  const { guests, host } = await company(['asha', 'ben'])
  await started(guests)
  host.say({ type: 'finish', time: 1.3 })
  await Bun.sleep(1000)
  expect(last(host)?.race?.phase).toBe('run')
  expect(await ending(host, raceRules.close + 3000)).toEqual([
    ['asha', 1],
    ['ben', null],
  ])
  close(guests)
}, 90000)

test.concurrent('two drivers with one name are told apart alike on every page, for the whole drive', async () => {
  const code = newRoomCode()
  const enter = async (id: string) => {
    const { guest, welcome } = await Guest.enter(code, id, { seed: 1 }, edition, 'Ana')
    return { guest, twin: welcome.twin, seen: welcome.players.map(({ twin }) => twin) }
  }
  const first = await enter('one')
  const second = await enter('two')
  expect([first.twin, second.twin]).toEqual([0, 1])
  expect(second.seen).toEqual([0])
  expect((await first.guest.hear('joined')).player.twin).toBe(1)
  first.guest.socket.close()
  await second.guest.hear('left')
  const third = await enter('three')
  expect(third.seen).toEqual([1])
  expect(third.twin).toBe(0)
  third.guest.say({ type: 'look', name: 'Eva', look: {} })
  expect((await second.guest.hear('look')).twin).toBe(0)
  const back = await enter('two')
  expect(back.twin).toBe(1)
  close([back.guest, third.guest])
}, 20000)

test.concurrent('a driver put out by the room is back in the race with place, way and time', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  const ben = guests[1] as Guest
  ben.drive(0, 2400)
  await Bun.sleep(300)
  for (let index = 0; index < roomLimits.atOnce * 4; index++) ben.drive(0, 2400)
  expect(await ben.closed).toBe(roomClosings.flooding)
  await host.hear('left')
  await Bun.sleep(1000)
  const { guest: back, welcome } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  expect(welcome.seat).toBe(2)
  const mine = welcome.race?.runners.find(({ seat }) => seat === welcome.seat)
  expect(mine).toMatchObject({ name: 'ben', s: 2400, time: null })
  back.say({ type: 'finish', time: 1.2 })
  host.say({ type: 'finish', time: 1.5 })
  guests[2]?.say({ type: 'finish', time: 1.8 })
  await until('the end', () => last(host)?.race?.phase === 'done')
  expect(last(host)?.race?.runners.map(({ name, place, time }) => [name, place, time])).toEqual([
    ['ben', 1, 1.2],
    ['asha', 2, 1.5],
    ['cara', 3, 1.8],
  ])
  close([host, back, guests[2] as Guest])
}, 30000)

test.concurrent('who comes back after more than 10 s still counts while somebody is driving', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  guests[1]?.socket.close()
  await host.hear('left')
  host.say({ type: 'finish', time: 1.3 })
  await Bun.sleep(raceRules.back + 1500)
  const { guest: back, welcome } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  expect(welcome.race?.phase).toBe('run')
  back.say({ type: 'finish', time: 12 })
  guests[2]?.say({ type: 'finish', time: 12.5 })
  await until('the end', () => last(host)?.race?.phase === 'done')
  expect(last(host)?.race?.runners.map(({ name, place }) => [name, place])).toEqual([
    ['asha', 1],
    ['ben', 2],
    ['cara', 3],
  ])
  close([host, back, guests[2] as Guest])
}, 40000)

test.concurrent('who comes back after more than 10 s to a finished race is not in the result', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  guests[1]?.socket.close()
  await host.hear('left')
  host.say({ type: 'finish', time: 1.3 })
  guests[2]?.say({ type: 'finish', time: 1.6 })
  await ending(host, raceRules.back + 2000)
  const { guest: back, welcome } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  expect(welcome.race?.phase).toBe('done')
  back.say({ type: 'finish', time: 12 })
  await Bun.sleep(300)
  expect(last(host)?.race?.runners.map(({ name, place }) => [name, place])).toEqual([
    ['asha', 1],
    ['cara', 2],
  ])
  close([host, back, guests[2] as Guest])
}, 40000)

test.concurrent('who joins during the race drives along but does not count', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  await started(guests)
  const { guest: late, welcome } = await Guest.enter(code, 'late', { seed: 1 }, edition)
  expect(welcome.race?.runners).toHaveLength(2)
  late.say({ type: 'ready', turn: welcome.turn })
  late.drive(0, 900)
  await seen(host, welcome.seat, 900)
  late.say({ type: 'finish', time: 0.5 })
  for (const guest of guests) guest.say({ type: 'finish', time: 1.5 })
  await until('the end', () => last(host)?.race?.phase === 'done')
  expect(last(host)?.race?.runners.map(({ name }) => name)).toEqual(['asha', 'ben'])
  close([...guests, late])
}, 30000)

test.concurrent('a page that never gets ready is left out after 12 s', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  host.say({ type: 'race', plan: { goal: 2, races: 1, sameCar: false } })
  await until('the call to the grid', () => turnOf(host) > 0)
  for (const guest of guests.slice(0, 2)) guest.say({ type: 'ready', turn: turnOf(host) })
  const began = Date.now()
  const asking = setInterval(() => host.say({ type: 'clock', asked: 1 }), 500)
  await until('the start', () => last(host)?.race?.phase === 'run', 14000)
  clearInterval(asking)
  expect(Date.now() - began).toBeGreaterThan(11000)
  expect(last(host)?.race?.runners.map(({ name }) => name)).toEqual(['asha', 'ben'])
  close(guests)
}, 30000)

test.concurrent('an older page is not called to the grid', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  const { guest: older, welcome } = await Guest.enter(code, 'older', { seed: 1 })
  older.drive(0, 1100)
  await seen(host, welcome.seat, 1100)
  const race = await started(guests)
  expect(race.runners).toHaveLength(2)
  close([...guests, older])
}, 30000)

for (const earlier of [1, 2])
  test.concurrent(`a page of edition ${earlier} drives on in sight while the others race`, async () => {
    const { code, guests, host } = await company(['asha', 'ben'])
    const { guest: older } = await Guest.enter(code, 'older', { seed: 1 }, earlier)
    older.say({ type: 'ready', turn: 0 })
    older.drive(0, 1100)
    await seen(host, 3, 1100)
    const race = await started(guests)
    expect(race.runners.map(({ name }) => name)).toEqual(['asha', 'ben'])
    await Bun.sleep(200)
    host.heard.length = 0
    older.drive(0, 1234)
    expect((await host.hear('car')).state.s).toBe(1234)
    host.drive(0, 1300)
    await until('the host in the older page', () =>
      older.heard.some((message) => message.type === 'car' && message.state.s === 1300),
    )
    const { welcome } = await Guest.enter(code, 'older', { seed: 1 }, earlier)
    expect(welcome.lineUp).toBeNull()
    const told = older.heard.map(({ type }) => type)
    expect(told).not.toContain('race')
    expect(told).not.toContain('lineUp')
    close([...guests, older])
  }, 30000)

test.concurrent('everybody is brought behind the host, and the host role can be handed over', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  host.say({ type: 'gather' })
  await until('the call', () => turnOf(host) > 0)
  const call = await host.hear('lineUp')
  expect(call.lineUp.grid).toBe(false)
  expect(call.lineUp.cars.at(-1)?.seat).toBe(1)
  expect(call.lineUp.cars.at(-1)?.s).toBe(1000)
  host.say({ type: 'host', seat: 3 })
  expect((await host.hear('host')).host).toBe(3)
  close(guests)
}, 30000)

const drivers = ['asha', 'ben', 'cara'].map((id, index) => ({
  id,
  seat: index + 1,
  name: id,
  twin: 0,
}))
const running = (goal: RacePlan['goal'] = 2) => {
  let race = newRace(drivers, { goal, races: 1, sameCar: false }, 1000)
  for (const { id } of drivers) race = readyFor(race, id)
  const begun = giveStart(race, 100000)
  if (!begun) throw new Error('No start')
  return begun
}

test('the race ends 60 s after the winner, the others by their way', () => {
  const won = finish(running(), 'ben', 60, 161000)
  const along = (id: string) => ({ asha: 2400, ben: 3100, cara: 2700 })[id] ?? null
  expect(settleRace(won, 161000 + raceRules.close - 1, along)?.phase).toBe('run')
  const done = settleRace(won, 161000 + raceRules.close, along)
  expect(done?.phase).toBe('done')
  expect(done?.runners.map(({ id, place, points }) => [id, place, points])).toEqual([
    ['ben', 1, 10],
    ['cara', null, 0],
    ['asha', null, 0],
  ])
})

test('a race that nobody finishes ends after its time, without a winner', () => {
  const race = running()
  const along = (id: string) => ({ asha: 2400, ben: 2100, cara: 2700 })[id] ?? null
  const end = 100000 + (120 + 2 * 180) * 1000
  expect(settleRace(race, end - 1, along)?.phase).toBe('run')
  const done = settleRace(race, end, along)
  expect(done?.phase).toBe('done')
  expect(done?.runners.map(({ id, place, time, points }) => [id, place, time, points])).toEqual([
    ['cara', null, null, 0],
    ['asha', null, null, 0],
    ['ben', null, null, 0],
  ])
  const scores = addScores({}, done as RaceRecord)
  expect(Object.values(scores)).toEqual(Array(3).fill({ points: 0, wins: 0 }))
  expect(leaderOf(Object.entries(scores).map(([, score], seat) => ({ seat, ...score })))).toBeNull()
})

test('a time that cannot be true is not taken', () => {
  const race = running()
  expect(finish(race, 'ben', 90, 130000)).toBe(race)
  expect(finish(race, 'nobody', 10, 130000)).toBe(race)
})

test('with fewer than two ready cars there is no race', () => {
  expect(
    giveStart(readyFor(newRace(drivers, plain.plan as RacePlan, 1000), 'asha'), 100000),
  ).toBeNull()
})

const at =
  (ways: Record<string, number>) =>
  (id: string): number | null =>
    ways[id] ?? null

test('in a knockout the last one is out every 30 s until one is left', () => {
  const race = running('knockout')
  const early = settleRace(race, 129999, at({ asha: 1500, ben: 1400, cara: 1600 }))
  expect(early).toBe(race)
  const first = settleRace(race, 130000, at({ asha: 1500, ben: 1400, cara: 1600 }))
  expect(first?.phase).toBe('run')
  expect(first?.runners.map(({ id, out }) => [id, out])).toEqual([
    ['asha', null],
    ['ben', 1],
    ['cara', null],
  ])
  const second = settleRace(first as never, 160000, at({ asha: 2500, ben: 9000, cara: 2400 }))
  expect(second?.phase).toBe('done')
  expect(second?.runners.map(({ id, place, points }) => [id, place, points])).toEqual([
    ['asha', 1, 10],
    ['cara', 2, 6],
    ['ben', 3, 4],
  ])
})

test('a knockout that slept too long makes up for it with a single winner', () => {
  const done = settleRace(running('knockout'), 400000, at({ asha: 1500, ben: 1400, cara: 1600 }))
  expect(done?.phase).toBe('done')
  expect(done?.runners.map(({ id }) => id)).toEqual(['cara', 'asha', 'ben'])
})

test('somebody who left a knockout is out after 10 s and not listed', () => {
  const gone = leaveRace(running('knockout'), 'cara', 1900, 105000)
  const ways = at({ asha: 1500, ben: 1400 })
  expect(settleRace(gone, 115000, ways)).toBe(gone)
  const out = settleRace(gone, 115001, ways)
  expect(out?.runners.find(({ id }) => id === 'cara')?.out).toBe(1)
  const done = settleRace(out as never, 130000, ways)
  expect(done?.runners.map(({ id }) => id)).toEqual(['asha', 'ben'])
})

test('after 3 minutes whoever got farthest wins', () => {
  const race = running('farthest')
  const ways = at({ asha: 7000, ben: 7200, cara: 6800 })
  expect(settleRace(race, 279999, ways)).toBe(race)
  const done = settleRace(race, 280000, ways)
  expect(done?.runners.map(({ id, place, s }) => [id, place, s])).toEqual([
    ['ben', 1, 7200],
    ['asha', 2, 7000],
    ['cara', 3, 6800],
  ])
  expect(finish(race, 'ben', 20, 130000)).toBe(race)
})

test.concurrent('a cup adds up its races, everybody in the car of the host', async () => {
  const { guests, host } = await company(['asha', 'ben'])
  const call = { type: 'race', plan: { goal: 2, races: 3, sameCar: true } }
  const over = () => last(host)?.race?.phase === 'done'
  const totals = () => last(host)?.race?.runners.map(({ name, cup }) => [name, cup])
  const drive = async (times: readonly number[]) => {
    await Bun.sleep(100)
    for (const [index, time] of times.entries()) guests[index]?.say({ type: 'finish', time })
    await until('the end', over)
  }
  const first = await started(guests, call)
  expect(first).toMatchObject({ race: 1, races: 3, car: { vehicle: 'touring' } })
  await drive([1.1, 1.2])
  expect(totals()).toEqual([
    ['asha', 10],
    ['ben', 6],
  ])
  expect(await started(guests, { type: 'again' })).toMatchObject({ race: 2, races: 3 })
  await drive([1.3, 1.2])
  await started(guests, { type: 'again' })
  await drive([1.3, 1.2])
  expect(totals()).toEqual([
    ['ben', 26],
    ['asha', 22],
  ])
  expect(await started(guests, { type: 'again' })).toMatchObject({ race: 1, races: 3 })
  expect(totals()?.map(([, cup]) => cup)).toEqual([0, 0])
  close(guests)
}, 45000)

const cupOfThree = { type: 'race', plan: { goal: 2, races: 3, sameCar: false } }
const arrive = async (guests: readonly Guest[], times: readonly number[], patience?: number) => {
  await Bun.sleep(100)
  for (const [index, time] of times.entries()) guests[index]?.say({ type: 'finish', time })
  await ending(guests[0] as Guest, patience ?? 5000)
  return last(guests[0] as Guest)?.race?.runners.map(({ name, cup }) => [name, cup])
}

test.concurrent('when the host leaves in the middle of a cup for good the next one drives it to its end', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  const left = guests.slice(1)
  const next = left[0] as Guest
  await started(guests, cupOfThree)
  expect(await arrive(guests, [1.1, 1.2, 1.3])).toEqual([
    ['asha', 10],
    ['ben', 6],
    ['cara', 4],
  ])
  await started(guests, { type: 'again' })
  host.socket.close()
  await next.hear('left')
  expect(await arrive(left, [1.2, 1.1], raceRules.back + 3000)).toEqual([
    ['cara', 14],
    ['ben', 12],
  ])
  expect(await started(left, { type: 'again' })).toMatchObject({ race: 3, races: 3 })
  expect(await arrive(left, [1.1, 1.2])).toEqual([
    ['ben', 22],
    ['cara', 20],
  ])
  close(guests)
}, 60000)

test.concurrent('a driver who leaves in the middle of a cup for good misses that race and keeps the points', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  const stayed = [host, guests[2] as Guest]
  await started(guests, cupOfThree)
  await arrive(guests, [1.2, 1.1, 1.3])
  await started(guests, { type: 'again' })
  guests[1]?.socket.close()
  await host.hear('left')
  expect(await arrive(stayed, [1.1, 1.2], raceRules.back + 3000)).toEqual([
    ['asha', 16],
    ['cara', 10],
  ])
  const { guest: back, welcome } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  back.say({ type: 'ready', turn: welcome.turn })
  back.drive(0, 1000)
  await seen(host, welcome.seat, 1000)
  const all = [...stayed, back]
  expect(await started(all, { type: 'again' })).toMatchObject({ race: 3, races: 3 })
  expect(await arrive(all, [1.2, 1.3, 1.1])).toEqual([
    ['ben', 20],
    ['asha', 22],
    ['cara', 14],
  ])
  close(all)
}, 60000)

test.concurrent('a driver who leaves in the middle of a knockout for good is out, the others drive on', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests, { type: 'race', plan: { goal: 'knockout', races: 1, sameCar: false } })
  guests[1]?.socket.close()
  await host.hear('left')
  const outs = () => last(host)?.race?.runners.filter(({ out }) => out !== null)
  const driving = setInterval(() => guests[2]?.drive(0, 2900), 200)
  await until('ben is out', () => outs()?.length === 1, raceRules.back + 4000)
  expect(outs()?.map(({ name }) => name)).toEqual(['ben'])
  expect(last(host)?.race?.phase).toBe('run')
  expect(await ending(host, 40000)).toEqual([
    ['asha', 1],
    ['cara', 2],
  ])
  clearInterval(driving)
  close(guests)
}, 90000)
