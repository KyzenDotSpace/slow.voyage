import { expect, test } from 'bun:test'
import { chromium, type Page } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { landscapeIds } from '../../src/game/landscapes'
import type { Settings } from '../../src/game/world'
import { productionFixture } from './fixture'

async function session(
  options: { controller?: boolean; prepare?: (page: Page) => Promise<void> } = {},
) {
  const fixture = productionFixture(options.controller)
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const source = message.location().url
    errors.push(source ? `${message.text()} (${new URL(source).pathname})` : message.text())
  })
  await options.prepare?.(page)
  return {
    page,
    errors,
    fixture,
    async close() {
      await browser.close()
      fixture.stop()
    },
  }
}

async function ready(page: Page) {
  await page.waitForSelector('.intro.is-ready', { timeout: 60000 })
}

async function start(page: Page, button = '.intro .primary-button') {
  await ready(page)
  await page.locator(button).click()
  await page.waitForSelector('main.is-driving', { timeout: 30000 })
}

function until(page: Page, check: string, timeout = 30000) {
  return page.waitForFunction(`(() => { const voyage = window.voyage; return ${check} })()`, null, {
    timeout,
  })
}

async function rendersOn(page: Page) {
  const frame = await page.evaluate(() => Reflect.get(window, 'voyage').renderer.info.render.frame)
  await until(page, `voyage.renderer.info.render.frame > ${frame + 3}`)
}

async function openPlaces(page: Page) {
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('button', { name: 'Places', exact: true }).click()
  await page.locator('.stops').waitFor()
}

async function settle(page: Page) {
  await until(page, '!voyage.terrain.rebuilding && voyage.incoming === null', 45000)
  await rendersOn(page)
}

test('drives from the keyboard and hands the wheel to autodrive and back', async () => {
  const { page, errors, fixture, close } = await session()
  try {
    await page.goto(fixture.url)
    await start(page)
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 5', 20000)
    const driving = (shown: boolean) =>
      page.waitForFunction(
        (wanted) => {
          const seen = (name: string) => {
            const node = document.querySelector(name)
            return node !== null && getComputedStyle(node).opacity === '1'
          }
          return ['.driving', '.pause-button'].every((name) => seen(name) === wanted)
        },
        shown,
        { timeout: 10000 },
      )
    await driving(true)
    const charge = await page.locator('.driving .line-charge').boundingBox()
    expect(charge?.width).toBeGreaterThan(200)
    await page.keyboard.up('ArrowUp')
    await page.keyboard.press('f')
    await until(page, "voyage.assistance === 'full'")
    await page.keyboard.press('f')
    await until(page, "voyage.assistance !== 'full'")
    for (const [key, dialog] of [
      ['h', '.keys'],
      ['p', '.fork'],
    ]) {
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'visible' })
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'detached' })
    }
    await page.keyboard.press('p')
    await driving(false)
    const parked = () =>
      page.evaluate(() => {
        const { physics, settings, paused } = Reflect.get(window, 'voyage')
        return { s: physics.s, vehicle: settings.vehicle, bike: settings.bike, paused }
      })
    const before = await parked()
    for (const key of ['r', 'v', 'f', 'c']) await page.keyboard.press(key)
    await rendersOn(page)
    expect(await parked()).toEqual(before)
    expect(before.paused).toBe(true)
    await page.keyboard.press('Escape')
    await driving(true)
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 90000)

const seasons: Partial<Settings>[] = [
  { season: 'autumn' },
  { season: 'winter' },
  { season: 'summer' },
]
const lights: Partial<Settings>[] = [
  { daylight: 'dawn' },
  { daylight: 'day' },
  { daylight: 'sunset' },
  { daylight: 'dusk' },
  { daylight: 'night' },
  { daylight: 'cycle' },
  { weather: 'overcast' },
  { weather: 'rain' },
  { weather: 'storm' },
  { weather: 'fog' },
  { weather: 'clear' },
]

const landscapeHalves = [
  { name: 'the first landscapes', from: 0, to: 4, looks: [] as Partial<Settings>[] },
  {
    name: 'the remaining landscapes',
    from: 4,
    to: landscapeIds.length,
    looks: [] as Partial<Settings>[],
  },
  { name: 'every season', from: 0, to: 0, looks: seasons },
  { name: 'every light and weather', from: 0, to: 0, looks: lights },
]

for (const half of landscapeHalves) {
  test(`${half.name} build and render without page or shader errors`, async () => {
    const { page, errors, fixture, close } = await session()
    try {
      await page.goto(fixture.url)
      await start(page)
      await page.keyboard.press('f')
      const landscapes = page.locator('.stops button')
      const shown = new Set<string>()
      for (let index = half.from; index < half.to; index++) {
        await openPlaces(page)
        expect(await landscapes.count()).toBe(landscapeIds.length + 1)
        await landscapes.nth(index).click()
        await until(
          page,
          `voyage.settings.landscape === document.querySelector('main').dataset.landscape`,
        )
        await settle(page)
        shown.add(await page.evaluate(() => Reflect.get(window, 'voyage').settings.landscape))
      }
      expect(shown.size).toBe(half.to - half.from)
      for (const look of half.looks) {
        await page.evaluate((next) => {
          const voyage = Reflect.get(window, 'voyage')
          voyage.setSettings({ ...voyage.settings, ...next })
        }, look)
        await settle(page)
      }
      expect(errors).toEqual([])
    } finally {
      await close()
    }
  }, 150000)
}

test('stops at a roadside garage, opens it and drives on', async () => {
  const { page, errors, fixture, close } = await session()
  try {
    await page.goto(fixture.url)
    await start(page)
    const reached = await page.evaluate(async () => {
      const voyage = Reflect.get(window, 'voyage')
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      for (let s = 600; s < 9600; s += 1200) {
        voyage.travelTo(s)
        for (let wait = 0; wait < 60 && voyage.workshop.sites.built.size === 0; wait++)
          await frame()
        const [site] = voyage.workshop.sites.built.values()
        if (site) {
          voyage.travelTo(site.garage.s)
          return true
        }
      }
      return false
    })
    expect(reached).toBe(true)
    await page.locator('.road-prompt').click({ timeout: 30000 })
    await page.locator('.garage-panel').waitFor({ timeout: 30000 })
    await page.locator('.garage-panel .primary-button').click({ timeout: 30000 })
    await page.waitForSelector('main[data-garage="idle"]', { timeout: 45000 })
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 120000)

test('drives with a standard controller and no keyboard input', async () => {
  const { page, errors, fixture, close } = await session({ controller: true })
  try {
    await page.goto(fixture.url)
    await start(page)
    await page.keyboard.press('Digit1')
    await until(page, 'voyage.physics.speed > 3', 20000)
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 90000)

test('reloads and drives from the offline cache after the origin shuts down', async () => {
  const { page, errors, fixture, close } = await session()
  try {
    await page.goto(fixture.url)
    await ready(page)
    const filled = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      const worker = registration.active
      if (!worker) return false
      const channel = new MessageChannel()
      const answer = new Promise((resolve) => {
        channel.port1.onmessage = (event) => resolve(event.data)
      })
      worker.postMessage({ fill: true }, [channel.port2])
      return answer
    })
    expect(filled).toBe(true)
    await page.goto(`${fixture.url}__disconnect`)
    await page.waitForURL(fixture.url, { timeout: 30000 })
    expect(fixture.originStopped).toBe(true)
    await start(page)
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect(errors.filter((error) => !error.includes('ERR_CONNECTION_REFUSED'))).toEqual([])
  } finally {
    await close()
  }
}, 90000)

test('terrain images hold the start button until they load', async () => {
  let release = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const { page, errors, fixture, close } = await session({
    prepare: (page) =>
      page.route(/\/assets\/rock-.*\.webp$/, async (route) => {
        await pending
        await route.continue()
      }),
  })
  try {
    const requested = page.waitForRequest(/\/assets\/rock-normal[^/]*\.webp$/, { timeout: 60000 })
    await page.goto(fixture.url, { waitUntil: 'domcontentloaded' })
    await requested
    await page.locator('.intro .primary-button').waitFor()
    expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
    release()
    await start(page)
    expect(errors).toEqual([])
  } finally {
    release()
    await close()
  }
}, 90000)

test('a car model and a terrain image that answer 503 once are fetched again', async () => {
  const patterns = [/\/assets\/touring-[^/]+\.glb$/, /\/assets\/rock-normal[^/]*\.webp$/]
  const statuses = new Map<RegExp, number[]>(patterns.map((pattern) => [pattern, []]))
  const { page, errors, fixture, close } = await session({
    prepare: async (page) => {
      await page.route(
        (url) => url.pathname === '/',
        async (route) => {
          const response = await route.fetch()
          const body = (await response.text()).replace(
            /<script>\(\(\)=>\{try\{const m=.*?<\/script>/s,
            '',
          )
          await route.fulfill({ response, body })
        },
      )
      for (const pattern of patterns)
        await page.route(pattern, async (route) => {
          const seen = statuses.get(pattern) ?? []
          if (seen.length) return route.continue()
          seen.push(503)
          await route.fulfill({ status: 503, body: 'busy' })
        })
    },
  })
  page.on('response', (response) => {
    for (const pattern of patterns)
      if (pattern.test(response.url()) && response.ok())
        statuses.get(pattern)?.push(response.status())
  })
  try {
    await page.goto(fixture.url)
    await start(page)
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect([...statuses.values()]).toEqual([
      [503, 200],
      [503, 200],
    ])
    expect(errors.filter((error) => !error.includes('status of 503'))).toEqual([])
  } finally {
    await close()
  }
}, 90000)

test('a failed terrain image shows a recoverable error', async () => {
  const pattern = /\/assets\/rock-normal[^/]*\.webp$/
  const { page, fixture, close } = await session({
    prepare: (page) => page.route(pattern, (route) => route.abort()),
  })
  try {
    await page.goto(fixture.url)
    await page.getByText('The road failed to load.').waitFor({ timeout: 60000 })
    expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
    await page.unroute(pattern)
    await page.reload()
    await start(page)
  } finally {
    await close()
  }
}, 90000)
