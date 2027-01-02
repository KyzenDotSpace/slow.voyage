import { lineUpRules } from '../server/line-up'
import { edition, newRoomCode } from '../src/rooms/protocol'
import type { Race, Score } from '../src/rooms/race'
import { Guest } from './room-guest'

export const last = (guest: Guest) =>
  guest.heard.filter((message) => message.type === 'race').at(-1) as
    | { race: Race | null; scores: Score[]; off?: string }
    | undefined

export async function until(what: string, holds: () => boolean, patience = 5000) {
  const deadline = Date.now() + patience
  while (!holds()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`)
    await Bun.sleep(10)
  }
}

export const seen = (watcher: Guest, seat: number, s: number) =>
  until(`the place of seat ${seat}`, () =>
    watcher.heard.some(
      (message) => message.type === 'car' && message.seat === seat && message.state.s === s,
    ),
  )

export async function company(names: readonly string[]) {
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

export const plain = { type: 'race', plan: { goal: 2, races: 1, sameCar: false } }

export const turnOf = (guest: Guest) => {
  const call = guest.heard.filter((message) => message.type === 'lineUp').at(-1)
  return call?.type === 'lineUp' ? call.turn : -1
}

export async function started(guests: readonly Guest[], call: object = plain) {
  const host = guests[0] as Guest
  const before = turnOf(host)
  host.say(call)
  await until('the call to the grid', () => turnOf(host) > before)
  for (const guest of guests) guest.say({ type: 'ready', turn: turnOf(host) })
  await until('the start', () => last(host)?.race?.phase === 'run')
  await Bun.sleep(lineUpRules.lead.grid)
  return last(host)?.race as Race
}

export const close = (guests: readonly Guest[]) => {
  for (const guest of guests) guest.socket.close()
}

export const ending = async (host: Guest, patience: number) => {
  const driving = setInterval(() => host.drive(0, 3100), 200)
  try {
    await until('the end', () => last(host)?.race?.phase === 'done', patience)
  } finally {
    clearInterval(driving)
  }
  return last(host)?.race?.runners.map(({ name, place }) => [name, place])
}

export const cupOfThree = { type: 'race', plan: { goal: 2, races: 3, sameCar: false } }
export const arrive = async (
  guests: readonly Guest[],
  times: readonly number[],
  patience?: number,
) => {
  await Bun.sleep(100)
  for (const [index, time] of times.entries()) guests[index]?.say({ type: 'finish', time })
  await ending(guests[0] as Guest, patience ?? 5000)
  return last(guests[0] as Guest)?.race?.runners.map(({ name, cup }) => [name, cup])
}
