import { afterAll, beforeAll, expect } from 'bun:test'
import type { Page } from 'playwright-core'
import { defaults, World } from '../../src/game/world'
import { writeCarFrame } from '../../src/rooms/car-frame'
import { edition, newRoomCode, roomHash } from '../../src/rooms/protocol'
import { clockSpan } from '../../src/rooms/room-clock'
import { refusingLink } from '../refusing-link'
import { car, Guest } from '../room-guest'
import { roomServer } from '../room-server'
import { check, type Run, until } from './harness'

const port = 8877
const offline = 'Friends are out of reach. You keep driving alone.'
const friends = 'voyage.friends?.roadUsers().length === 1'
const roads = {
  forest: { landscape: 'forest', seed: 918 },
  alpine: { landscape: 'alpine', seed: 42 },
} as const
let server: Awaited<ReturnType<typeof roomServer>>

beforeAll(async () => {
  server = await roomServer(port, 'outage-browser-test')
  Guest.site = server.site
}, 25000)

afterAll(() => server.stop())

async function asha(code: string, pace: number) {
  const { guest, welcome } = await Guest.enter(code, 'Asha', roads.forest, edition)
  guest.say({ type: 'ready', turn: welcome.turn })
  const world = new World({ ...defaults, ...roads.forest })
  const from = performance.now()
  const friend = { guest, welcome, s: 600, stop: () => {} }
  const timer = setInterval(() => {
    friend.s = 600 + ((performance.now() - from) / 1000) * pace
    const { x, y, yaw } = world.road(friend.s)
    const time = (Date.now() % clockSpan) / 1000
    guest.socket.send(
      writeCarFrame({ ...car(x - 2, friend.s), y, yaw, time, speed: pace, rpm: 2000 }),
    )
  }, 50)
  friend.stop = () => {
    clearInterval(timer)
    guest.socket.close()
  }
  return friend
}

async function visit(run: Run, site: string, code: string | null, phone = false) {
  const session = await run.session({ lowest: true, phone })
  const { page } = session
  await page.addInitScript(
    ([place, settings]) => {
      if (place && !sessionStorage.getItem(place))
        sessionStorage.setItem(place, crypto.randomUUID())
      localStorage.setItem('slow-voyage-name', 'Ben')
      if (!sessionStorage.getItem('road-chosen')) {
        sessionStorage.setItem('road-chosen', 'yes')
        localStorage.setItem('slow-voyage-settings', settings)
      }
      const told: string[] = []
      let last = ''
      const read = () => {
        const words = document.querySelector('.hud-cards')?.textContent ?? ''
        if (words !== last && words) told.push(words)
        last = words
      }
      Reflect.set(window, 'told', told)
      new MutationObserver(read).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    },
    [
      code ? `slow-voyage-room-${code}` : '',
      JSON.stringify({ quality: 'low', traffic: 'off', ...roads.alpine }),
    ] as const,
  )
  run.phase('page load')
  await page.goto(`${site}/${code ? roomHash(code) : ''}`)
  await run.ready(session)
  await begin(page)
  return session
}

async function begin(page: Page, pace = 25) {
  await page.locator('.intro .primary-button').click()
  await page.waitForSelector('main.is-driving', { timeout: 30000 })
  await page.evaluate((pace) => {
    const voyage = Reflect.get(window, 'voyage')
    const plain = voyage.manualInput.bind(voyage)
    voyage.manualInput = () => ({ ...plain(), ...voyage.physics.autoInput(pace, 2) })
    const seen = { jump: 0 }
    Reflect.set(window, 'seen', seen)
    let last = voyage.physics.s
    const look = () => {
      const { s } = voyage.physics
      seen.jump = Math.max(seen.jump, Math.abs(s - last))
      last = s
      requestAnimationFrame(look)
    }
    look()
  }, pace)
}

const told = (page: Page, words: string) =>
  page.evaluate(
    (words) =>
      (Reflect.get(window, 'told') as string[]).filter((line) => line.includes(words)).length,
    words,
  )
const hears = (page: Page, words: string, timeout: number) =>
  page.waitForFunction(
    (words) => (Reflect.get(window, 'told') as string[]).some((line) => line.includes(words)),
    words,
    { timeout },
  )
const place = (page: Page) => page.evaluate(() => Reflect.get(window, 'voyage').physics.s as number)
const land = (page: Page) =>
  page.evaluate(() => Reflect.get(window, 'voyage').settings.landscape as string)
const clean = (run: Run) => {
  for (const { errors } of run.sessions)
    expect(errors.filter((error) => !/WebSocket|\(\/rooms\//.test(error))).toEqual([])
}

const tagsTooSoon = (page: Page) =>
  page.evaluate(() => {
    const voyage = Reflect.get(window, 'voyage')
    return new Promise<number>((resolve) => {
      let soon = 0
      const look = () => {
        const shown = document.querySelector('.friend-tag:not([hidden])') !== null
        const old = voyage.settings.landscape !== 'forest' || voyage.gate.fetching
        if (shown && old) soon++
        if (!old && voyage.friends.roadUsers().length === 1) resolve(soon)
        else requestAnimationFrame(look)
      }
      look()
    })
  })

for (const phone of [false, true])
  check(
    phone
      ? 'an invited guest who is refused on a phone starts alone and joins later'
      : 'an invited guest who is refused starts alone, keeps the invite over a reload and joins later',
    90000,
    async (run) => {
      const code = newRoomCode()
      const link = await refusingLink(port)
      const friend = await asha(code, 20)
      try {
        link.refuse('refused')
        const session = await visit(run, link.site, code, phone)
        const { page } = session
        await page.waitForTimeout(1000)
        expect(await told(page, offline)).toBe(1)
        expect(await land(page)).toBe('alpine')
        expect(page.url()).toContain(roomHash(code))
        if (!phone) {
          run.phase('the reload')
          await page.reload()
          await run.ready(session)
          await begin(page)
          expect(page.url()).toContain(roomHash(code))
        }
        link.accept()
        run.phase('the way back')
        await hears(page, 'Friends are back. This is their road now', 30000)
        expect(await tagsTooSoon(page)).toBe(0)
        await friend.guest.hear('car')
        await until(page, '!voyage.gate.waiting', 20000)
        expect(Math.abs(friend.s - (await place(page)))).toBeLessThan(300)
        clean(run)
      } finally {
        friend.stop()
        link.stop()
      }
    },
  )

check('who opens a room that is refused drives on and has the room later', 90000, async (run) => {
  const link = await refusingLink(port)
  let friend: Awaited<ReturnType<typeof asha>> | null = null
  try {
    link.refuse('refused')
    const { page } = await visit(run, link.site, null)
    await page
      .getByRole('button', { name: 'Drive with friends' })
      .evaluate((button) => (button as HTMLElement).click())
    await page.getByRole('button', { name: 'Invite friends' }).click()
    await hears(page, offline, 15000)
    const code = new URL(page.url()).hash
    expect(code).toStartWith('#room-')
    await page.keyboard.press('Escape')
    link.accept()
    run.phase('the way back')
    const latest = Date.now() + 30000
    while (link.tries.at(-1)?.mode !== null && Date.now() < latest) await Bun.sleep(50)
    expect(link.tries.at(-1)?.mode).toBe(null)
    await page.waitForTimeout(1000)
    friend = await asha(code.slice(6), 20)
    expect(friend.welcome.world.landscape).toBe('alpine')
    await until(page, friends, 20000)
    expect(await land(page)).toBe('alpine')
    expect(await told(page, offline)).toBe(1)
    clean(run)
  } finally {
    friend?.stop()
    link.stop()
  }
})

check(
  'a link refused on the way brings one line, no jump and the friends back',
  90000,
  async (run) => {
    const code = newRoomCode()
    const link = await refusingLink(port)
    const friend = await asha(code, 20)
    try {
      const { page } = await visit(run, link.site, code)
      await until(page, friends, 30000)
      await page.waitForTimeout(6000)
      await page.evaluate(() => Object.assign(Reflect.get(window, 'seen'), { jump: 0 }))
      const before = await place(page)
      const tries = link.tries.length
      link.refuse('refused')
      link.cut()
      await hears(page, offline, 15000)
      await until(page, 'voyage.friends.roadUsers().length === 0', 2000)
      friend.guest.heard.length = 0
      link.accept()
      run.phase('the way back')
      await hears(page, 'Friends are back', 30000)
      await until(page, friends, 10000)
      await friend.guest.hear('car')
      const jump = await page.evaluate(() => Reflect.get(window, 'seen').jump as number)
      console.log(`${link.tries.length - tries} tries, longest step ${jump.toFixed(1)} m`)
      expect(link.tries.length).toBeGreaterThan(tries + 1)
      expect(jump).toBeLessThan(20)
      expect(await place(page)).toBeGreaterThan(before)
      expect(await told(page, offline)).toBe(1)
      clean(run)
    } finally {
      friend.stop()
      link.stop()
    }
  },
)

check(
  'a race goes on alone to the line and shows the own time and no place',
  90000,
  async (run) => {
    const code = newRoomCode()
    const link = await refusingLink(port)
    const friend = await asha(code, 0)
    try {
      const { page } = await visit(run, link.site, code)
      await until(page, friends, 30000)
      await friend.guest.hear('car')
      run.phase('the grid')
      friend.guest.say({ type: 'race', plan: { goal: 2, races: 1, sameCar: false } })
      const { turn } = await friend.guest.hear('lineUp')
      friend.guest.say({ type: 'ready', turn })
      await page.waitForSelector('.race-count', { timeout: 30000 })
      await until(page, 'voyage.race?.left < 1990', 30000)
      link.refuse('refused')
      link.cut()
      await hears(page, offline, 10000)
      await page.waitForTimeout(500)
      const row = page.locator('.standings-row')
      expect(await row.count()).toBe(1)
      expect(await row.textContent()).toMatch(/^Ben.*left$/)
      expect(await page.evaluate(() => Reflect.get(window, 'voyage').manualOnly)).toBe(true)
      await page.evaluate(() => {
        const voyage = Reflect.get(window, 'voyage')
        voyage.travelTo(voyage.race.line - 40)
      })
      await hears(page, 'You finished in', 20000)
      expect(await page.locator('.race-result').count()).toBe(0)
      await until(page, 'voyage.race === null && voyage.manualOnly === false', 8000)
      expect(await page.locator('.standings').count()).toBe(0)
      clean(run)
    } finally {
      friend.stop()
      link.stop()
    }
  },
)
