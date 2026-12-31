import { afterAll, beforeAll, expect } from 'bun:test'
import type { Page } from 'playwright-core'
import { newRoomCode, roomHash } from '../../src/rooms/protocol'
import { looseLink } from '../loose-link'
import { roomServer } from '../room-server'
import { checkAlone, type Run, until } from './harness'

let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(8793, 'friends-browser-test')
}, 25000)

afterAll(() => server.stop())

async function company(run: Run, names: readonly string[], sites: readonly string[] = []) {
  const code = newRoomCode()
  const pages: Page[] = []
  for (const [index, name] of names.entries()) {
    const session = await run.session({ lowest: true })
    const { page } = session
    await page.addInitScript(
      ([place, name, settings]) => {
        if (place && name) sessionStorage.setItem(place, crypto.randomUUID())
        if (name) localStorage.setItem('slow-voyage-name', name)
        if (settings) localStorage.setItem('slow-voyage-settings', settings)
      },
      [
        `slow-voyage-room-${code}`,
        name,
        sites.length ? JSON.stringify({ quality: 'low', traffic: 'off' }) : '',
      ] as const,
    )
    run.phase(`page load ${name}`)
    await page.goto(`${sites[index] ?? server.site}/${roomHash(code)}`)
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

checkAlone('two friends change the road together and nobody crashes', 180000, async (run) => {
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

checkAlone(
  'two friends race 2 km, one loses the link on the way, and both see one result',
  240000,
  async (run) => {
    const link = await looseLink(8798, 8793)
    try {
      const pages = (await company(run, ['Asha', 'Ben'], [server.site, link.site])) as [Page, Page]
      const [host, friend] = pages
      const from = await host.evaluate(() => Reflect.get(window, 'voyage').physics.s as number)
      await friend.evaluate((s) => Reflect.get(window, 'voyage').travelTo(s - 20), from)
      run.phase('the grid')
      await host
        .getByRole('button', { name: 'Drive with friends' })
        .evaluate((button) => (button as HTMLElement).click())
      await host.getByRole('button', { name: 'Start', exact: true }).click()
      await Promise.all(
        pages.map((page) => page.waitForSelector('.race-count', { timeout: 40000 })),
      )
      for (const [index, page] of pages.entries())
        await page.evaluate((pace) => {
          const voyage = Reflect.get(window, 'voyage')
          const plain = voyage.manualInput.bind(voyage)
          voyage.manualInput = () => ({
            ...plain(),
            ...voyage.physics.autoInput(pace, pace === 32 ? 2 : -2),
          })
        }, [32, 31][index] as number)
      await Promise.all(pages.map((page) => until(page, '!voyage.gate.waiting', 30000)))
      run.phase('the race')
      await until(friend, 'voyage.race.left < 1850', 30000)
      const left = await friend.evaluate(() => Reflect.get(window, 'voyage').race.left as number)
      const heard = await friend.evaluate(
        () => Reflect.get(window, 'voyage').friends.roadUsers()[0].along as number,
      )
      link.lose()
      await Promise.all(
        pages.map((page) => until(page, 'voyage.friends.roadUsers().length === 0', 15000)),
      )
      await friend.waitForTimeout(3000)
      link.regain()
      run.phase('the way back')
      await until(host, 'voyage.friends.roadUsers().length === 1', 15000)
      await until(friend, `voyage.friends.roadUsers()[0]?.along > ${heard + 20}`, 15000)
      const after = await friend.evaluate(() => Reflect.get(window, 'voyage').race.left as number)
      expect(after).toBeLessThan(left - 50)
      expect(after).toBeGreaterThan(left - 600)
      const row = host.locator('.standings-row', { hasText: 'Ben' })
      await row.waitFor({ timeout: 5000 })
      run.phase('the finish')
      for (const [index, page] of pages.entries())
        await page.evaluate(
          (behind) => {
            const voyage = Reflect.get(window, 'voyage')
            voyage.travelTo(voyage.race.line - behind)
          },
          150 + index * 40,
        )
      for (const page of pages) await page.waitForSelector('.race-result', { timeout: 90000 })
      const cards = await Promise.all(
        pages.map((page) => page.locator('.race-places').textContent()),
      )
      expect(cards[0]).toBe(cards[1] as string)
      expect(cards[0]).toMatch(/^(Asha|Ben|Asha and Ben) won/)
      expect(cards[0]?.match(/\d:\d\d\.\d\d/g)).toHaveLength(2)
      await friend.keyboard.press('Escape')
      await friend.waitForSelector('.race-result', { state: 'detached' })
      expect(await host.getByRole('button', { name: 'Again' }).count()).toBe(1)
      for (const { errors } of run.sessions) expect(errors).toEqual([])
    } finally {
      link.stop()
    }
  },
)
