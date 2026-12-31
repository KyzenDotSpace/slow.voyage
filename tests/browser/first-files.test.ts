import { afterAll, beforeAll, expect } from 'bun:test'
import type { Page } from 'playwright-core'
import { newRoomCode, roomHash } from '../../src/rooms/protocol'
import { roomServer } from '../room-server'
import { checkAlone, type Run } from './harness'

let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(8796, 'first-files-test')
}, 25000)

afterAll(() => server.stop())

function noteUses() {
  const used = new Set<string>()
  Reflect.set(window, 'usedFiles', used)
  const use = (url: string) => used.add(new URL(url, location.href).href)
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...source,
    set(url: string) {
      use(url)
      source?.set?.call(this, url)
    },
  })
  const plain = window.fetch.bind(window)
  window.fetch = Object.assign((input: RequestInfo | URL, how?: RequestInit) => {
    if (how?.priority !== 'low') use(input instanceof Request ? input.url : String(input))
    return plain(input, how)
  }, window.fetch)
}

const filesOf = (page: Page) =>
  page.evaluate(() => {
    const used = Reflect.get(window, 'usedFiles') as Set<string>
    const early = [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')]
      .map(({ href }) => href)
      .filter((href) => href.includes('/assets/'))
    return { early, unused: early.filter((href) => !used.has(href)), used: [...used] }
  })

const chosen = (settings: object) => {
  localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
}

const named = ({ code, name }: { code: string; name: string }) => {
  sessionStorage.setItem(`slow-voyage-room-${code}`, crypto.randomUUID())
  localStorage.setItem('slow-voyage-name', name)
}

const visits = [
  { name: 'a desktop', cores: 8, quality: 'high' },
  { name: 'a small device', cores: 4, quality: 'high' },
  { name: 'a device the game rates as low', cores: 2, quality: null },
]

for (const { name, cores, quality } of visits)
  checkAlone(`a first visit on ${name} loads nothing for nothing`, 90000, async (run: Run) => {
    const session = await run.session({
      graphicsCard: true,
      small: true,
      prepare: async (page) => {
        await page.addInitScript(noteUses)
        await page.addInitScript(
          (cores) => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => cores }),
          cores,
        )
        if (quality) await page.addInitScript(chosen, { quality })
      },
    })
    const { page, errors, fixture } = session
    run.phase('page load')
    await page.goto(fixture.url)
    await run.ready(session)
    const { early, unused, used } = await filesOf(page)
    expect(session.start?.quality).toBe(quality ?? 'low')
    expect(early.length).toBeGreaterThan(15)
    expect(unused).toEqual([])
    if (!quality) expect(used.filter((href) => href.includes('-light-'))).toEqual([])
    expect(errors).toEqual([])
  })

checkAlone('an invite into another land loads nothing for nothing', 150000, async (run) => {
  const code = newRoomCode()
  const link = `${server.site}/${roomHash(code)}`
  const host = await run.session({ lowest: true })
  await host.page.addInitScript(chosen, { quality: 'low', landscape: 'desert' })
  await host.page.addInitScript(named, { code, name: 'Asha' })
  run.phase('the host')
  await host.page.goto(link)
  await run.start(host)
  const guest = await run.session({ small: true })
  await guest.page.addInitScript(noteUses)
  await guest.page.addInitScript(named, { code, name: 'Ben' })
  run.phase('the guest')
  await guest.page.goto(link)
  await run.ready(guest)
  const land = await guest.page.evaluate(
    () => Reflect.get(window, 'voyage').settings.landscape as string,
  )
  expect(land).toBe('desert')
  const { early, unused } = await filesOf(guest.page)
  expect(early.length).toBeGreaterThan(5)
  expect(unused).toEqual([])
  expect(guest.errors).toEqual([])
})
