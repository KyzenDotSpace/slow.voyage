import { afterAll, beforeAll, expect, test } from 'bun:test'
import { giveStart, leaveRace, newRace, raceRules, readyFor, settleRace } from '../server/race'
import { acceptedSizes, edition, newRoomCode, usualRules } from '../src/rooms/protocol'
import { type RacePlan, racePoints } from '../src/rooms/race'
import {
  arrive,
  close,
  company,
  cupOfThree,
  ending,
  last,
  plain,
  seen,
  started,
  turnOf,
  until,
} from './race-company'
import { Guest } from './room-guest'
import { roomServer } from './room-server'

let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(8796, 'race-edges')
  Guest.site = server.site
}, 25000)

afterAll(() => server.stop())

const knockout = { type: 'race', plan: { goal: 'knockout', races: 1, sameCar: false } }
const most = Math.max(...acceptedSizes)
const names = (count: number) => Array.from({ length: count }, (_, index) => `driver ${index}`)
const places = (guest: Guest) => last(guest)?.race?.runners.map(({ name, place }) => [name, place])
const outs = (guest: Guest) =>
  last(guest)?.race?.runners.flatMap(({ name, out }) => (out === null ? [] : [name]))

async function join(code: string, id: string, turn: number, s = 1000) {
  const { guest, welcome } = await Guest.enter(code, id, { seed: 1 }, edition)
  guest.say({ type: 'ready', turn: welcome.turn })
  if (turn >= 0) expect(welcome.turn).toBe(turn)
  guest.drive(0, s)
  return { guest, welcome }
}

async function called(guests: readonly Guest[], call: object) {
  const host = guests[0] as Guest
  const before = turnOf(host)
  host.say(call)
  await until('the call to the grid', () => turnOf(host) > before)
  return turnOf(host)
}

function keepDriving(guests: readonly Guest[], from = 3000) {
  const timer = setInterval(() => {
    for (const [index, guest] of guests.entries()) guest.drive(0, from - index * 100)
  }, 200)
  return () => clearInterval(timer)
}

test.concurrent('a full room races and every place has its own points', async () => {
  const code = newRoomCode()
  const guests: Guest[] = []
  for (const id of names(most)) {
    const { guest } = await join(code, id, 0)
    if (!guests.length) {
      guest.say({ type: 'rules', rules: { ...usualRules, size: most } })
      await guest.hear('rules')
    }
    guests.push(guest)
  }
  const host = guests[0] as Guest
  await Promise.all(guests.slice(1).map((_, index) => seen(host, index + 2, 1000)))
  expect((await started(guests)).runners).toHaveLength(most)
  await arrive(
    guests,
    guests.map((_, index) => 1 + index / 10),
  )
  expect(last(host)?.race?.runners.map(({ name, points }) => [name, points])).toEqual(
    names(most).map((name, index) => [name, racePoints[index] ?? 0]),
  )
  expect(new Set(guests.map((guest) => JSON.stringify(last(guest)?.race))).size).toBe(1)
  close(guests)
}, 60000)

test('up to ten drivers everybody has points, a win clearly the most', () => {
  expect(racePoints).toHaveLength(10)
  expect(Math.min(...racePoints)).toBe(1)
  expect(racePoints.slice(0, 5)).toEqual([10, 6, 4, 3, 2])
})
const lined = (count: number, goal: RacePlan['goal'] = 'knockout') => {
  const drivers = names(count).map((id, index) => ({ id, seat: index + 1, name: id, twin: 0 }))
  let race = newRace(drivers, { goal, races: 1, sameCar: false }, 1000)
  for (const { id } of drivers) race = readyFor(race, id)
  const begun = giveStart(race, 100000)
  if (!begun) throw new Error('No start')
  return begun
}
const inOrder = (id: string) => 5000 - Number(id.split(' ')[1]) * 10

test('a knockout never takes more than 3 minutes: from seven drivers on a round has 20 s', () => {
  for (const [count, round] of [
    [2, 30],
    [6, 30],
    [7, 20],
    [10, 20],
  ] as const) {
    let race = lined(count)
    expect(race.round).toBe(round)
    for (let turn = 1; turn < count; turn++) {
      const at = 100000 + turn * round * 1000
      expect(settleRace(race, at - 1, inOrder)).toBe(race)
      race = settleRace(race, at, inOrder) as typeof race
      expect(race.runners.filter(({ out }) => out !== null)).toHaveLength(turn)
    }
    expect(race.phase).toBe('done')
    expect(race.runners.map(({ id }) => id)).toEqual(names(count))
    expect((count - 1) * round).toBeLessThanOrEqual(180)
  }
})

test('a round keeps its length when drivers leave a big knockout', () => {
  let race = lined(7)
  for (const id of ['driver 5', 'driver 6']) race = leaveRace(race, id, null, 101000)
  race = settleRace(race, 101000 + raceRules.back + 1, inOrder) as typeof race
  expect(race.runners.filter(({ out }) => out !== null)).toHaveLength(2)
  race = settleRace(race, 120000, inOrder) as typeof race
  expect(race.round).toBe(20)
  expect(race.runners.filter(({ out }) => out !== null)).toHaveLength(3)
})

test('the drivers at the start set the length of a round, not those called to the grid', () => {
  for (const [called, waiting, round] of [
    [7, 1, 30],
    [8, 1, 20],
    [7, 0, 20],
  ] as const) {
    const drivers = names(called).map((id, index) => ({ id, seat: index + 1, name: id, twin: 0 }))
    let race = newRace(drivers, { goal: 'knockout', races: 1, sameCar: false }, 1000)
    for (const { id } of drivers.slice(waiting)) race = readyFor(race, id)
    const begun = giveStart(race, 100000)
    expect(begun?.runners).toHaveLength(called - waiting)
    expect(begun?.round).toBe(round)
  }
})

test('the last two side by side at the end of a knockout: one is out, one wins', () => {
  const done = settleRace(lined(2), 130000, () => 2000)
  expect(done?.phase).toBe('done')
  expect(done?.runners.map(({ place, points }) => [place, points])).toEqual([
    [1, racePoints[0]],
    [2, racePoints[1]],
  ])
})

test.concurrent('the last two finish at the same moment: one result, one shared place', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests)
  await arrive(guests, [1.1, 1.4, 1.4])
  await Bun.sleep(300)
  expect(places(host)).toEqual([
    ['asha', 1],
    ['ben', 2],
    ['cara', 2],
  ])
  expect(
    last(host)
      ?.scores.map(({ points }) => points)
      .sort(),
  ).toEqual([10, 6, 6])
  close(guests)
}, 30000)

test.concurrent('who joins during a knockout only watches, and can win the next one', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  await started(guests, knockout)
  const { guest: late, welcome } = await join(code, 'late', turnOf(host), 9000)
  expect(welcome.race?.runners).toHaveLength(2)
  const stop = keepDriving([host, guests[1] as Guest, late])
  await until('the end', () => last(host)?.race?.phase === 'done', 34000)
  expect(places(late)).toEqual([
    ['asha', 1],
    ['ben', 2],
  ])
  stop()
  expect((await started([...guests, late], { type: 'again' })).runners).toHaveLength(3)
  close([...guests, late])
}, 60000)

test.concurrent('who joins during a cup starts in its next race without points', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  await started(guests, cupOfThree)
  const { guest: late } = await join(code, 'late', turnOf(host))
  await arrive(guests, [1.1, 1.2])
  expect(places(host)).toHaveLength(2)
  const all = [...guests, late]
  expect(await started(all, { type: 'again' })).toMatchObject({ race: 2, races: 3 })
  expect(await arrive(all, [1.3, 1.2, 1.1])).toEqual([
    ['late', 10],
    ['ben', 12],
    ['asha', 14],
  ])
  close(all)
}, 60000)

test.concurrent('when the host leaves in the middle of a knockout it goes on, and the next one can stop it', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara', 'dan'])
  const left = guests.slice(1)
  const next = left[0] as Guest
  await started(guests, knockout)
  host.socket.close()
  const gone = await next.hear('left')
  expect(gone.host).toBe(2)
  const stop = keepDriving(left)
  await until('asha is out', () => outs(next)?.length === 1, raceRules.back + 4000)
  expect(outs(next)).toEqual(['asha'])
  await until('dan is out', () => outs(next)?.length === 2, 24000)
  expect(outs(next)?.sort()).toEqual(['asha', 'dan'])
  next.say({ type: 'stop' })
  await until('the stop', () => last(next)?.off === 'stopped')
  stop()
  close(guests)
}, 60000)

test.concurrent('host and another leave in the same moment: the others finish and go on', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara', 'dan'])
  const left = guests.slice(2)
  const next = left[0] as Guest
  await started(guests)
  host.socket.close()
  guests[1]?.socket.close()
  await until('both have left', () => next.heard.filter(({ type }) => type === 'left').length > 1)
  expect(next.heard.filter((message) => message.type === 'left').at(-1)).toMatchObject({ host: 3 })
  await arrive(left, [1.2, 1.1], raceRules.back + 3000)
  expect(places(next)).toEqual([
    ['dan', 1],
    ['cara', 2],
  ])
  expect((await started(left, { type: 'again' })).runners).toHaveLength(2)
  close(guests)
}, 60000)

test.concurrent('a page that drops out during the start wait holds nobody up and still counts', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  const turn = await called(guests, plain)
  guests[1]?.socket.close()
  for (const guest of [host, guests[2] as Guest]) guest.say({ type: 'ready', turn })
  await until('the start', () => last(host)?.race?.phase === 'run')
  const { guest: back, welcome } = await join(code, 'ben', turn)
  expect(welcome.race?.runners.find(({ seat }) => seat === welcome.seat)?.name).toBe('ben')
  await Bun.sleep(4000)
  await arrive([host, back, guests[2] as Guest], [1.2, 1.1, 1.3])
  expect(places(host)).toEqual([
    ['ben', 1],
    ['asha', 2],
    ['cara', 3],
  ])
  close([...guests, back])
}, 40000)

test.concurrent('a page that reconnects during the start wait is waited for again', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  const turn = await called(guests, plain)
  guests[1]?.say({ type: 'ready', turn })
  await Bun.sleep(100)
  const { guest: back } = await Guest.enter(code, 'ben', { seed: 1 }, edition)
  for (const guest of [host, guests[2] as Guest]) guest.say({ type: 'ready', turn })
  await Bun.sleep(800)
  expect(last(host)?.race?.phase).toBe('grid')
  back.say({ type: 'ready', turn })
  await until('the start', () => last(host)?.race?.phase === 'run')
  expect(last(host)?.race?.runners).toHaveLength(3)
  close([...guests, back])
}, 30000)

test.concurrent('a page that reconnects within 10 s is not out of the knockout', async () => {
  const { code, guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests, knockout)
  guests[1]?.socket.close()
  await host.hear('left')
  await Bun.sleep(5000)
  const { guest: back } = await join(code, 'ben', turnOf(host))
  const stop = keepDriving([back, host, guests[2] as Guest])
  await Bun.sleep(raceRules.back)
  expect(outs(host)).toEqual([])
  await until('the first round', () => outs(host)?.length === 1, 20000)
  expect(outs(host)).toEqual(['cara'])
  stop()
  close([...guests, back])
}, 60000)

test.concurrent('a page in the background at the start is left out, and counts in the next race', async () => {
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  const [, hidden, other] = guests as [Guest, Guest, Guest]
  const turn = await called(guests, plain)
  for (const guest of [host, other]) guest.say({ type: 'ready', turn })
  const asking = setInterval(() => host.say({ type: 'clock', asked: 1 }), 500)
  await until('the start', () => last(host)?.race?.phase === 'run', 14000)
  clearInterval(asking)
  await Bun.sleep(4000)
  hidden.say({ type: 'ready', turn })
  hidden.say({ type: 'finish', time: 0.5 })
  await arrive([host, other], [1.2, 1.1])
  expect(places(host)).toEqual([
    ['cara', 1],
    ['asha', 2],
  ])
  expect((await started(guests)).runners).toHaveLength(3)
  close(guests)
}, 60000)

test.concurrent('a room that drops to one driver: no start without a rival, a knockout has its winner', async () => {
  const waiting = await company(['asha', 'ben'])
  const turn = await called(waiting.guests, plain)
  waiting.host.say({ type: 'ready', turn })
  waiting.guests[1]?.socket.close()
  await until('no race', () => last(waiting.host)?.off === 'few')
  expect(last(waiting.host)?.race).toBeNull()
  const { guests, host } = await company(['asha', 'ben', 'cara'])
  await started(guests, knockout)
  guests[1]?.socket.close()
  guests[2]?.socket.close()
  expect(await ending(host, raceRules.back + 4000)).toEqual([['asha', 1]])
  close([...guests, ...waiting.guests])
}, 60000)

test.concurrent('a cup waits for a rival when only the host is left', async () => {
  const { code, guests, host } = await company(['asha', 'ben'])
  await started(guests, cupOfThree)
  await arrive(guests, [1.1, 1.2])
  guests[1]?.socket.close()
  await host.hear('left')
  host.say({ type: 'again' })
  await Bun.sleep(300)
  expect(last(host)?.race).toMatchObject({ phase: 'done', race: 1 })
  const { guest: back, welcome } = await join(code, 'ben', turnOf(host))
  await seen(host, welcome.seat, 1000)
  const race = await started([host, back], { type: 'again' })
  expect(race).toMatchObject({ race: 2, races: 3 })
  expect(race.runners.map(({ name, cup }) => [name, cup]).sort()).toEqual([
    ['asha', 10],
    ['ben', 6],
  ])
  close([host, back])
}, 60000)

test.concurrent('equal names stay apart in the result, also after one came back', async () => {
  const code = newRoomCode()
  const enter = async (id: string, s = 1000) => {
    const { guest, welcome } = await Guest.enter(code, id, { seed: 1 }, edition, 'Ana')
    guest.say({ type: 'ready', turn: welcome.turn })
    guest.drive(0, s)
    return { guest, seat: welcome.seat }
  }
  const first = await enter('one')
  const second = await enter('two')
  const third = await enter('three')
  const guests = [first.guest, second.guest, third.guest]
  await Promise.all([second, third].map(({ seat }) => seen(first.guest, seat, 1000)))
  await started(guests)
  second.guest.socket.close()
  await first.guest.hear('left')
  const back = await enter('two', 1010)
  await seen(first.guest, back.seat, 1010)
  await arrive([first.guest, back.guest, third.guest], [1.3, 1.1, 1.2])
  const runners = last(first.guest)?.race?.runners
  expect(runners?.map(({ name, twin, seat }) => [name, twin, seat])).toEqual([
    ['Ana', 1, back.seat],
    ['Ana', 2, third.seat],
    ['Ana', 0, first.seat],
  ])
  close([first.guest, back.guest, third.guest])
}, 40000)
