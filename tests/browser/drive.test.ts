import { expect, test } from 'bun:test'
import { chromium, type Page } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { landscapeIds } from '../../src/game/landscapes'
import { productionFixture } from './fixture'

async function session(
  options: { controller?: boolean; phone?: boolean; prepare?: (page: Page) => Promise<void> } = {},
) {
  const fixture = productionFixture(options.controller)
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true })
  const page = await browser.newPage(
    options.phone
      ? { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 720 } },
  )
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

async function openSettings(page: Page) {
  const button = page.getByRole('button', { name: 'Open settings', exact: true })
  const box = await button.boundingBox()
  if (!box) throw new Error('The settings button has no layout')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await button.click()
  await page.getByRole('tabpanel').waitFor()
}

function loseFocus(page: Page) {
  return page.evaluate(() => window.dispatchEvent(new Event('blur')))
}

function reachGarage(page: Page) {
  return page.evaluate(async () => {
    const voyage = Reflect.get(window, 'voyage')
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    for (let s = 600; s < 9600; s += 1200) {
      voyage.travelTo(s)
      for (let wait = 0; wait < 60 && voyage.workshop.sites.built.size === 0; wait++) await frame()
      const [site] = voyage.workshop.sites.built.values()
      if (site) {
        voyage.travelTo(site.garage.s)
        return true
      }
    }
    return false
  })
}

function gameFrames(page: Page, count: number) {
  return page.evaluate(async (count) => {
    const voyage = Reflect.get(window, 'voyage')
    let last = voyage.lastTime
    let seen = 0
    const began = performance.now()
    while (seen < count) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      if (voyage.lastTime !== last) {
        last = voyage.lastTime
        seen++
      }
      if (performance.now() - began > 20000) throw new Error('The game drew no frames')
    }
  }, count)
}

async function tapPad(page: Page, index: number) {
  const hold = (value: number) =>
    page.evaluate(
      ([at, amount]) => {
        const button = Reflect.get(window, 'virtualPad').buttons[at ?? 0]
        button.value = amount
        button.pressed = amount === 1
      },
      [index, value],
    )
  await hold(1)
  await gameFrames(page, 2)
  await hold(0)
  await gameFrames(page, 2)
}

async function settle(page: Page) {
  expect(
    Math.abs(await page.evaluate(() => Reflect.get(window, 'voyage').physics.speed)),
  ).toBeLessThan(1)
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
    const corners = (value: string) =>
      page.waitForFunction(
        (opacity) =>
          ['.place', '.hud-rest'].every((name) => {
            const node = document.querySelector(name)
            return node && getComputedStyle(node).opacity === opacity
          }),
        value,
        { timeout: 10000 },
      )
    await corners('0')
    await page.mouse.move(640, 300)
    await page.mouse.move(660, 320)
    await corners('1')
    await corners('0')
    await page.keyboard.up('ArrowUp')
    await page.keyboard.press('y')
    await until(page, "voyage.assistance === 'full'")
    await page.keyboard.press('y')
    await until(page, "voyage.assistance !== 'full'")
    await page.keyboard.press('f')
    await until(page, 'document.fullscreenElement !== null')
    await page.keyboard.press('f')
    await until(page, 'document.fullscreenElement === null')
    for (const [key, dialog] of [
      ['h', '.help-dialog'],
      ['p', '.pause-dialog'],
    ]) {
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'visible' })
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'detached' })
    }
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 90000)

const landscapeHalves = [
  { name: 'the first landscapes', from: 0, to: 4, looks: [] as string[] },
  { name: 'the remaining landscapes', from: 4, to: landscapeIds.length, looks: [] as string[] },
  { name: 'every season', from: 0, to: 0, looks: ['Season'] },
  { name: 'every light and weather', from: 0, to: 0, looks: ['Time of day', 'Weather'] },
]

for (const half of landscapeHalves) {
  test(`${half.name} build and render without page or shader errors`, async () => {
    const { page, errors, fixture, close } = await session()
    try {
      await page.goto(fixture.url)
      await start(page)
      await openSettings(page)
      const landscapes = page.locator('.landscape-option')
      expect(await landscapes.count()).toBe(landscapeIds.length)
      const shown = new Set<string>()
      for (let index = half.from; index < half.to; index++) {
        await landscapes.nth(index).click()
        await until(
          page,
          `voyage.settings.landscape === document.querySelector('main').dataset.landscape`,
        )
        await settle(page)
        shown.add(await page.evaluate(() => Reflect.get(window, 'voyage').settings.landscape))
      }
      expect(shown.size).toBe(half.to - half.from)
      for (const heading of half.looks) {
        const options = page.locator('.setting-section', { hasText: heading }).getByRole('button')
        for (let index = 0; index < (await options.count()); index++) {
          await options.nth(index).click()
          await settle(page)
        }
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
    expect(await reachGarage(page)).toBe(true)
    await page.locator('.garage-prompt').click({ timeout: 30000 })
    await page.locator('[aria-label="Roadside garage"]').waitFor({ timeout: 30000 })
    await page.locator('[aria-label="Paint Midnight black"]').waitFor({ timeout: 30000 })
    expect(
      await page.evaluate(() => {
        const swatch = document.querySelector('[aria-label="Paint Midnight black"]')
        return swatch && getComputedStyle(swatch, '::after').borderTopWidth
      }),
    ).toBe('1px')
    await loseFocus(page)
    await page.waitForSelector('.pause-dialog')
    expect(await page.locator('.pause-menu button').allInnerTexts()).toEqual([
      'Resume',
      'Driving controls',
    ])
    await page.keyboard.press('Escape')
    await page.waitForSelector('.pause-dialog', { state: 'detached' })
    await page.locator('[aria-label="Roadside garage"] .primary-button').click({ timeout: 30000 })
    await page.waitForSelector('main[data-garage="idle"]', { timeout: 45000 })
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 120000)

test('the longest place name ends before the first button on small phones', async () => {
  const { page, errors, fixture, close } = await session({ phone: true })
  try {
    await page.goto(`${fixture.url}#jungle-2@0.3`)
    await start(page)
    for (const [width, height] of [
      [568, 320],
      [610, 340],
      [640, 360],
      [390, 844],
      [360, 640],
    ] as const) {
      await page.setViewportSize({ width, height })
      const line = await page.evaluate(() => {
        const place = document.querySelector('.place-name')
        if (!place) return null
        const { top, right, bottom } = place.getBoundingClientRect()
        const buttons = [...document.querySelectorAll('.hud-actions .icon-button')]
          .map((button) => button.getBoundingClientRect())
          .filter((box) => box.top < bottom && box.bottom > top)
        return {
          name: place.textContent,
          right,
          button: Math.min(...buttons.map((box) => box.left)),
        }
      })
      expect(line?.name).toBe('Kingfisher Crossing')
      expect(line?.right).toBeLessThan(line?.button ?? 0)
    }
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 90000)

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

test('a controller only does what pause, photo mode and the garage offer', async () => {
  const { page, errors, fixture, close } = await session({ controller: true })
  const pad = { a: 0, x: 2, y: 3, leftBumper: 4, rightTrigger: 7, back: 8, start: 9, stick: 10 }
  const state = () =>
    page.evaluate(() => {
      const { assistance, neutral, settings, physics } = Reflect.get(window, 'voyage')
      const { camera, autodriveMode } = settings
      return { assistance, neutral, camera, autodriveMode, s: physics.s }
    })
  const pressUnoffered = async () => {
    const before = await state()
    for (const button of [pad.x, pad.y, pad.leftBumper, pad.rightTrigger, pad.back, pad.stick])
      await tapPad(page, button)
    expect(await state()).toEqual(before)
  }
  try {
    await page.goto(fixture.url)
    await start(page)
    await tapPad(page, pad.x)
    await until(page, "voyage.assistance === 'full'")
    await page.keyboard.press('t')
    await page.waitForSelector('.photo-hint')
    await pressUnoffered()
    await tapPad(page, pad.a)
    await page.getByText('Photo saved').waitFor({ timeout: 15000 })
    expect(await page.getByText('Photo saved').count()).toBe(1)
    await tapPad(page, pad.start)
    await page.waitForSelector('.photo-hint', { state: 'detached' })
    expect(await page.locator('.pause-dialog').count()).toBe(0)
    await tapPad(page, pad.x)
    await until(page, "voyage.assistance === 'off'")

    await tapPad(page, pad.start)
    await page.waitForSelector('.pause-dialog')
    await pressUnoffered()
    await tapPad(page, pad.a)
    await page.waitForSelector('.pause-dialog', { state: 'detached' })

    expect(await reachGarage(page)).toBe(true)
    await page.locator('.garage-prompt').click({ timeout: 30000 })
    await page.locator('.garage-skip').waitFor()
    await tapPad(page, pad.a)
    await page.waitForSelector('main[data-garage="ready"]')
    await pressUnoffered()
    await tapPad(page, pad.start)
    await page.waitForSelector('main[data-garage="leaving"]')
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 120000)

test('presses on the top icons before the scripts arrive are carried out afterwards', async () => {
  const held = Promise.withResolvers<void>()
  const { page, errors, fixture, close } = await session({
    prepare: (page) =>
      page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        await held.promise
        await route.continue()
      }),
  })
  try {
    await page.goto(fixture.url, { waitUntil: 'commit' })
    const press = (label: string) =>
      page.locator(`.top-actions [aria-label="${label}"]`).click({ timeout: 20000 })
    await press('Mute sound')
    await press('Open settings')
    await press('Open settings')
    expect(await page.locator('.settings-panel').count()).toBe(0)
    held.resolve()
    await page.locator('.settings-panel').waitFor({ timeout: 30000 })
    await page.locator('.top-actions [aria-label="Unmute sound"]').waitFor()
    await ready(page)
    expect(await page.locator('.settings-panel').count()).toBe(1)
    expect(errors).toEqual([])
  } finally {
    held.resolve()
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
    await page
      .getByText('The renderer could not prepare the road. Reload to try again.')
      .waitFor({ timeout: 60000 })
    expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
    await page.unroute(pattern)
    await page.reload()
    await start(page)
  } finally {
    await close()
  }
}, 90000)

test('pause, open panels, photo keys and messages keep out of each other', async () => {
  const { page, errors, fixture, close } = await session()
  const visible = (selector: string) => page.locator(selector).isVisible()
  const pauseOver = async (selector: string) => {
    await loseFocus(page)
    await page.waitForSelector('.pause-dialog')
    const covered = await visible(selector)
    await page.keyboard.press('Escape')
    await page.waitForSelector('.pause-dialog', { state: 'detached' })
    return { covered, back: await visible(selector) }
  }
  try {
    await page.goto(fixture.url)
    await start(page)
    const seen: Record<string, unknown> = {}

    await page.keyboard.press('h')
    await page.waitForSelector('.help-dialog')
    seen.outline = await page.evaluate(() => {
      const list = document.querySelector('.help-dialog')
      return list && getComputedStyle(list).outlineStyle
    })
    seen.help = await pauseOver('.help-dialog')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.help-dialog', { state: 'detached' })

    await openSettings(page)
    await page.keyboard.press('Tab')
    seen.tab = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
    await page.setViewportSize({ width: 390, height: 844 })
    seen.settings = await pauseOver('.settings-panel')
    await page.getByRole('button', { name: 'Close settings' }).click()
    await page.setViewportSize({ width: 1280, height: 720 })

    await page.keyboard.press('t')
    await page.locator('.photo-back').focus()
    await page.keyboard.press('Enter')
    await rendersOn(page)
    seen.photoAfterBack = await visible('.photo-hint')
    if (!seen.photoAfterBack) await page.keyboard.press('t')
    await page.waitForSelector('.photo-hint')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Enter')
    await rendersOn(page)
    seen.photoSaved = await page.getByText('Photo saved').count()
    await page.keyboard.press('Escape')
    await page.waitForSelector('.photo-hint', { state: 'detached' })

    await page.keyboard.press('u')
    await page.getByText('Move the mouse to steer').waitFor()
    await page.keyboard.press('u')
    await rendersOn(page)
    seen.mouseMessage = await page.getByText('Move the mouse to steer').count()

    expect(seen).toEqual({
      outline: 'none',
      help: { covered: false, back: true },
      tab: 'Close settings',
      settings: { covered: false, back: true },
      photoAfterBack: false,
      photoSaved: 1,
      mouseMessage: 0,
    })
    expect(errors).toEqual([])
  } finally {
    await close()
  }
}, 90000)
