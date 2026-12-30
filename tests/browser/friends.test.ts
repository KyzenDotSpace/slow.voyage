import { afterAll, beforeAll, expect } from 'bun:test'
import type { Page } from 'playwright-core'
import { newRoomCode, roomHash } from '../../src/rooms/protocol'
import { roomServer } from '../room-server'
import { check, type Run, until } from './harness'

let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(8793, 'friends-browser-test')
}, 25000)

afterAll(() => server.stop())

async function company(run: Run, names: readonly string[]) {
  const code = newRoomCode()
  const pages: Page[] = []
  for (const name of names) {
    const session = await run.session({ lowest: true })
    const { page } = session
    await page.addInitScript(
      ([place, name]) => {
        if (place && name) sessionStorage.setItem(place, crypto.randomUUID())
        if (name) localStorage.setItem('slow-voyage-name', name)
      },
      [`slow-voyage-room-${code}`, name] as const,
    )
    run.phase(`page load ${name}`)
    await page.goto(`${server.site}/${roomHash(code)}`)
    await run.start(session)
    pages.push(page)
  }
  for (const page of pages)
    await until(page, 'voyage.friends && voyage.friends.roadUsers().length > 0', 30000)
  return pages
}

function count(page: Page) {
  return page.evaluate(() => {
    const voyage = Reflect.get(window, 'voyage')
    const seen = { hits: voyage.physics.hits, jump: 0, places: [voyage.physics.s] }
    Reflect.set(window, 'seen', seen)
    let last = { s: voyage.physics.s, y: voyage.physics.y, land: voyage.settings.landscape }
    const look = () => {
      const { s, y } = voyage.physics
      const land = voyage.settings.landscape
      if (!voyage.gate.waiting && land === last.land)
        seen.jump = Math.max(seen.jump, Math.abs(s - last.s), Math.abs(y - last.y))
      last = { s, y, land }
      requestAnimationFrame(look)
    }
    look()
  })
}

const seen = (page: Page) =>
  page.evaluate(() => {
    const { hits, jump } = Reflect.get(window, 'seen')
    const voyage = Reflect.get(window, 'voyage')
    return { hits: voyage.physics.hits - hits, jump, s: voyage.physics.s as number }
  })

check('two friends change the road together and nobody crashes', 180000, async (run) => {
  const pages = (await company(run, ['Asha', 'Ben'])) as [Page, Page]
  const [host, friend] = pages
  const from = await friend.evaluate(() => Reflect.get(window, 'voyage').physics.s)
  await host.evaluate((s) => Reflect.get(window, 'voyage').travelTo(s + 8), from)
  await Promise.all(pages.map(count))
  run.phase('the change')
  const scenery = () =>
    Promise.all(
      pages.map((page) => page.evaluate(() => Reflect.get(window, 'voyage').settings.landscape)),
    )
  const [before] = await scenery()
  await host.keyboard.press('q')
  await Promise.all(pages.map((page) => until(page, 'voyage.gate.waiting', 10000)))
  await Promise.all(pages.map((page) => until(page, '!voyage.gate.waiting', 30000)))
  const [one, other] = await scenery()
  expect(one).toBe(other)
  expect(one).not.toBe(before)
  await host.waitForTimeout(5000)
  const after = await Promise.all(pages.map(seen))
  expect(after.map(({ hits }) => hits)).toEqual([0, 0])
  expect(Math.abs((after[0]?.s ?? 0) - (after[1]?.s ?? 0))).toBeGreaterThan(10)
  expect(Math.max(...after.map(({ jump }) => jump))).toBeLessThan(3)
})
