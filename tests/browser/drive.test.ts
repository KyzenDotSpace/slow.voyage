import { expect } from 'bun:test'
import type { Page } from 'playwright-core'
import { landscapeIds } from '../../src/game/landscapes'
import { check, openSettings, optionsUnder, rendersOn, restPointerOn, until } from './harness'

function loseFocus(page: Page) {
  return page.evaluate(() => window.dispatchEvent(new Event('blur')))
}

function refuseAvif() {
  localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  localStorage.setItem('slow-voyage-settings', JSON.stringify({ quality: 'high' }))
  Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g' } })
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...source,
    set(url: string) {
      source?.set?.call(
        this,
        url.startsWith('data:image/avif') ? 'data:image/avif,unreadable' : url,
      )
    },
  })
  const decode = window.createImageBitmap
  Reflect.set(window, 'createImageBitmap', (image: ImageBitmapSource, ...rest: []) =>
    image instanceof Blob && image.type === 'image/avif'
      ? Promise.reject(new DOMException('The source image could not be decoded.'))
      : decode(image, ...rest),
  )
}

async function reachGarage(page: Page) {
  for (let s = 600; s < 9600; s += 1200) {
    await page.evaluate((s) => Reflect.get(window, 'voyage').travelTo(s), s)
    await gameFrames(page, 2)
    const found = await page.evaluate(() => {
      const voyage = Reflect.get(window, 'voyage')
      const [site] = voyage.workshop.sites.built.values()
      if (site) voyage.travelTo(site.garage.s)
      return Boolean(site)
    })
    if (found) return true
  }
  return false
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
  await gameFrames(page, 1)
}

async function settle(page: Page) {
  expect(
    Math.abs(await page.evaluate(() => Reflect.get(window, 'voyage').physics.speed)),
  ).toBeLessThan(1)
  await until(page, '!voyage.terrain.rebuilding && voyage.incoming === null', 45000)
  await rendersOn(page)
}

check(
  'early presses on the top icons are carried out and terrain images hold the start button',
  90000,
  async (run) => {
    const scripts = Promise.withResolvers<void>()
    const images = Promise.withResolvers<void>()
    const session = await run.session({
      reuse: true,
      prepare: async (page) => {
        await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
          await scripts.promise
          await route.continue()
        })
        await page.route(/\/assets\/rock-.*\.(avif|webp)$/, async (route) => {
          await images.promise
          await route.continue()
        })
      },
    })
    const { page, errors, fixture } = session
    run.phase('page load')
    try {
      const requested = page.waitForRequest(/\/assets\/rock-normal[^/]*\.(avif|webp)$/, {
        timeout: 60000,
      })
      await page.goto(fixture.url, { waitUntil: 'commit' })
      const press = (label: string) =>
        page.locator(`.top-actions [aria-label="${label}"]`).click({ timeout: 20000 })
      await press('Mute sound')
      await press('Open settings')
      await press('Open settings')
      expect(await page.locator('.settings-panel').count()).toBe(0)
      scripts.resolve()
      await page.locator('.settings-panel').waitFor({ timeout: 30000 })
      await page.locator('.top-actions [aria-label="Unmute sound"]').waitFor()
      await requested
      await page.locator('.intro .primary-button').waitFor()
      expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
      images.resolve()
      await run.ready(session)
      expect(await page.locator('.settings-panel').count()).toBe(1)
      await page.getByRole('button', { name: 'Close settings' }).click()
      await run.start(session)
      expect(errors).toEqual([])
    } finally {
      scripts.resolve()
      images.resolve()
    }
  },
)

function holdParts() {
  const parts = /\/assets\/(SettingsPanel|garage-session)-[^/]+\.js$/
  const { promise, resolve } = Promise.withResolvers<void>()
  return {
    arrive: resolve,
    hold: async (page: Page) => {
      await page.addInitScript(() => {
        navigator.serviceWorker.register = () => new Promise(() => {})
      })
      await page.route(parts, (route) => promise.then(() => route.continue()))
    },
  }
}

check('a settings press before the panel has arrived is carried out', 120000, async (run) => {
  const { arrive, hold } = holdParts()
  const session = await run.session({ lowest: true, prepare: hold })
  const { page, errors, fixture } = session
  await page.goto(fixture.url)
  await run.start(session)
  await (await restPointerOn(page, 'Open settings')).click()
  expect(await page.locator('.settings-panel').count()).toBe(0)
  expect(await page.evaluate(() => Reflect.get(window, 'voyage').controlsBlocked)).toBe(false)
  arrive()
  await page.getByRole('tabpanel').waitFor()
  expect(errors).toEqual([])
})

check('a garage asked for before its crew has arrived still opens', 120000, async (run) => {
  const { arrive, hold } = holdParts()
  const session = await run.session({ lowest: true, prepare: hold })
  const { page, errors, fixture } = session
  await page.goto(fixture.url)
  await run.start(session)
  expect(await reachGarage(page)).toBe(true)
  await page.locator('.garage-prompt').click({ timeout: 30000 })
  expect(await page.evaluate(() => Reflect.get(window, 'voyage').workshop.active)).toBe(false)
  arrive()
  await page.locator('.garage-skip').waitFor()
  expect(errors).toEqual([])
})

check('a crew that arrives on the road waits until the garage is opened', 120000, async (run) => {
  const { arrive, hold } = holdParts()
  const session = await run.session({ lowest: true, prepare: hold })
  const { page, errors, fixture } = session
  await page.goto(fixture.url)
  await run.start(session)
  await page.evaluate(() => Reflect.get(window, 'voyage').setAssistance('full'))
  await until(page, 'voyage.physics.speed > 5')
  const crew = page.waitForEvent('requestfinished', (request) =>
    request.url().includes('/garage-session-'),
  )
  arrive()
  await crew
  await gameFrames(page, 60)
  const road = await page.evaluate(() => {
    const { physics, workshop } = Reflect.get(window, 'voyage')
    return { driving: physics.speed > 5, crew: workshop.session !== null }
  })
  expect(road).toEqual({ driving: true, crew: false })
  await page.evaluate(() => Reflect.get(window, 'voyage').setAssistance('off'))
  expect(await reachGarage(page)).toBe(true)
  await page.locator('.garage-prompt').click({ timeout: 30000 })
  await page.locator('.garage-skip').waitFor()
  expect(errors).toEqual([])
})

check('a failed terrain image shows a recoverable error', 90000, async (run) => {
  const pattern = /\/assets\/rock-normal[^/]*\.(avif|webp)$/
  const session = await run.session({
    reuse: true,
    prepare: (page) => page.route(pattern, (route) => route.abort()),
  })
  const { page, errors, fixture } = session
  run.phase('failed page load')
  await page.goto(fixture.url)
  await page
    .getByText('The renderer could not prepare the road. Reload to try again.')
    .waitFor({ timeout: 60000 })
  expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
  await page.unroute(pattern)
  errors.length = 0
  run.phase('page load')
  await page.reload()
  await run.start(session)
})

check('a browser that cannot read AVIF is told to update', 90000, async (run) => {
  const { page, fixture } = await run.session({
    prepare: async (page) => {
      await page.route(/\.avif$/, (route) =>
        route.fulfill({ contentType: 'image/avif', body: 'unreadable' }),
      )
      await page.addInitScript(refuseAvif)
    },
  })
  run.phase('failed page load')
  await page.goto(fixture.url)
  await page
    .getByText('This browser is too old for the game. Update it and come back.')
    .waitFor({ timeout: 60000 })
  expect(await page.getByText('Reload to try again.').count()).toBe(0)
  expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
})

const landscapeHalves = [
  { name: 'the first landscapes', from: 0, to: 4, looks: [] as string[] },
  { name: 'the remaining landscapes', from: 4, to: landscapeIds.length, looks: [] as string[] },
  { name: 'every season', from: 0, to: 0, looks: ['Season'] },
  { name: 'every light and weather', from: 0, to: 0, looks: ['Time of day', 'Weather'] },
]

for (const half of landscapeHalves) {
  check(
    `${half.name} build and render without page or shader errors`,
    150000,
    async (run) => {
      const { page, errors } = await run.driving()
      await openSettings(page)
      const landscapes = page.locator('.landscape-option')
      expect(await landscapes.count()).toBe(landscapeIds.length)
      const shown = new Set<string>()
      for (let index = half.from; index < half.to; index++) {
        run.phase(landscapeIds[index] ?? 'landscape')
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
        run.phase(heading.toLowerCase())
        const options = optionsUnder(page, heading)
        for (let index = 0; index < (await options.count()); index++) {
          await options.nth(index).click()
          await settle(page)
        }
      }
      expect(errors).toEqual([])
    },
    true,
  )
}

check(
  'stops at a roadside garage, opens it and drives on',
  120000,
  async (run) => {
    const { page, errors } = await run.driving()
    run.phase('garage')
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
  },
  true,
)

check(
  'a car model and a terrain image that answer 503 once are fetched again',
  90000,
  async (run) => {
    const patterns = [/\/assets\/touring-[^/]+\.glb$/, /\/assets\/rock-normal[^/]*\.(avif|webp)$/]
    const statuses = new Map<RegExp, number[]>(patterns.map((pattern) => [pattern, []]))
    const session = await run.session({
      lowest: true,
      graphicsCard: true,
      small: true,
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
    const { page, errors, fixture } = session
    page.on('response', (response) => {
      for (const pattern of patterns)
        if (pattern.test(response.url()) && response.ok())
          statuses.get(pattern)?.push(response.status())
    })
    run.phase('page load')
    await page.goto(fixture.url)
    await run.start(session)
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect([...statuses.values()]).toEqual([
      [503, 200],
      [503, 200],
    ])
    expect(errors.filter((error) => !error.includes('status of 503'))).toEqual([])
  },
)

check(
  'drives from the keyboard and hands the wheel to autodrive and back',
  90000,
  async (run) => {
    const { page, errors } = await run.driving()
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
    const shown = corners('1')
    await page.mouse.move(480, 220)
    await page.mouse.move(500, 240)
    await shown
    await corners('0')
    await page.keyboard.up('ArrowUp')
    run.phase('autodrive and panels')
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
    ] as const) {
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'visible' })
      await page.keyboard.press(key)
      await page.waitForSelector(dialog, { state: 'detached' })
    }
    expect(errors).toEqual([])
  },
  true,
)

check('a controller only does what pause, photo mode and the garage offer', 120000, async (run) => {
  const { page, errors } = await run.driving({ controller: true, lowest: true })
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
    await gameFrames(page, 1)
    expect(await state()).toEqual(before)
  }
  run.phase('photo mode')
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

  run.phase('pause')
  await tapPad(page, pad.start)
  await page.waitForSelector('.pause-dialog')
  await pressUnoffered()
  await tapPad(page, pad.a)
  await page.waitForSelector('.pause-dialog', { state: 'detached' })

  run.phase('garage')
  expect(await reachGarage(page)).toBe(true)
  await page.locator('.garage-prompt').click({ timeout: 30000 })
  await page.locator('.garage-skip').waitFor()
  await tapPad(page, pad.a)
  await page.waitForSelector('main[data-garage="ready"]')
  await pressUnoffered()
  await tapPad(page, pad.start)
  await page.waitForSelector('main[data-garage="leaving"]')
  expect(errors).toEqual([])
})

check('closing the settings never shows the pause menu', 60000, async (run) => {
  const { page } = await run.driving()
  const seen = { painted: 0, lost: 0 }
  for (let round = 0; round < 5; round++) {
    await openSettings(page)
    await loseFocus(page)
    await until(page, 'voyage.paused')
    await rendersOn(page)
    await page.evaluate(() => {
      const watch = { painted: 0, on: true }
      Reflect.set(window, 'watch', watch)
      const step = () => {
        if (document.querySelector('dialog[open] .pause-dialog')) watch.painted++
        if (watch.on) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    await page.getByRole('button', { name: 'Close settings' }).click()
    await until(page, '!voyage.paused')
    await page.keyboard.press('t')
    await rendersOn(page)
    const { painted, photo } = await page.evaluate(() => {
      const watch = Reflect.get(window, 'watch')
      watch.on = false
      return { painted: watch.painted, photo: Reflect.get(window, 'voyage').photo }
    })
    seen.painted += painted
    if (photo) await page.keyboard.press('t')
    else seen.lost++
    await rendersOn(page)
  }
  expect(seen).toEqual({ painted: 0, lost: 0 })
})

check(
  'pause, open panels, photo keys and messages keep out of each other',
  90000,
  async (run) => {
    const { page, errors } = await run.driving()
    const visible = (selector: string) => page.locator(selector).isVisible()
    const pauseOver = async (selector: string) => {
      await loseFocus(page)
      await page.waitForSelector('.pause-dialog')
      const covered = await visible(selector)
      await page.keyboard.press('Escape')
      await page.waitForSelector('.pause-dialog', { state: 'detached' })
      return { covered, back: await visible(selector) }
    }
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
    await loseFocus(page)
    await until(page, 'voyage.paused')
    await rendersOn(page)
    seen.menuOverPanel = await visible('.pause-dialog')
    await page.getByRole('tab', { name: 'Vehicle' }).click({ timeout: 5000 })
    seen.tapped = await page.getByRole('tab', { selected: true }).first().textContent()
    await page.getByRole('button', { name: 'Close settings' }).click()
    await until(page, '!voyage.paused')
    seen.menuAfterwards = await visible('.pause-dialog')
    await page.setViewportSize({ width: 960, height: 540 })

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
      menuOverPanel: false,
      tapped: 'vehicle',
      menuAfterwards: false,
      photoAfterBack: false,
      photoSaved: 1,
      mouseMessage: 0,
    })
    expect(errors).toEqual([])
  },
  true,
)

check(
  'reloads and drives from the offline cache after the origin shuts down',
  90000,
  async (run) => {
    const session = await run.driving()
    const { page, errors, fixture } = session
    run.phase('cache fill')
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
    run.phase('offline load')
    await page.goto(`${fixture.url}__disconnect`)
    await page.waitForURL(fixture.url, { timeout: 30000 })
    expect(fixture.originStopped).toBe(true)
    await run.start(session)
    await page.keyboard.down('ArrowUp')
    await until(page, 'voyage.physics.speed > 3', 20000)
    await page.keyboard.up('ArrowUp')
    expect(errors.filter((error) => !error.includes('ERR_CONNECTION_REFUSED'))).toEqual([])
  },
  true,
)

check('the longest place name ends before the first button on small phones', 90000, async (run) => {
  const session = await run.session({ phone: true, lowest: true })
  const { page, errors, fixture } = session
  run.phase('page load')
  await page.goto(`${fixture.url}#jungle-2@0.3`)
  await run.start(session)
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
})

check('nobody joins or opens a room without a name', 90000, async (run) => {
  const session = await run.session({ lowest: true })
  const { page, fixture } = session
  const calls: string[] = []
  page.on('websocket', (socket) => calls.push(new URL(socket.url()).pathname))
  const form = page.locator('.name-form')
  const name = form.getByLabel('Your name')
  run.phase('page load')
  await page.goto(`${fixture.url}#room-k7m2qx9a`)
  await form.getByText('Join the room').waitFor()
  expect(await page.locator('dialog').count()).toBe(0)
  for (const empty of ['', '   ']) {
    await name.fill(empty)
    await name.press('Enter')
    expect(await form.isVisible()).toBe(true)
  }
  expect(calls).toEqual([])
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'detached' })
  expect(new URL(page.url()).hash).toBe('')
  await run.ready(session)
  const friends = page.locator('.start-actions').getByRole('button', { name: 'Drive with friends' })
  await friends.click()
  await form.getByRole('button', { name: 'Back' }).click()
  await form.waitFor({ state: 'detached' })
  const focused = () => page.evaluate(() => document.activeElement?.textContent)
  expect(await focused()).toBe('Drive with friends')
  await friends.click()
  await page.locator('.wordmark').click()
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'detached' })
  expect(await focused()).toBe('Drive with friends')
  expect(await page.locator('main.is-driving').count()).toBe(0)
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('tab', { name: 'Friends' }).click()
  await page.getByRole('button', { name: 'Invite friends' }).click()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await page.locator('.settings-panel').waitFor({ state: 'detached' })
  expect(calls).toEqual([])
  await friends.click()
  await name.fill('  Asha  ')
  const called = page.waitForEvent('websocket')
  await name.press('Enter')
  await page.waitForSelector('main.is-driving')
  expect(new URL((await called).url()).pathname).toStartWith('/rooms/')
  expect(await page.evaluate(() => localStorage.getItem('slow-voyage-name'))).toBe('Asha')
})

check('an invite still on its way keeps a second room from opening', 90000, async (run) => {
  const session = await run.session({ lowest: true })
  const { page, fixture } = session
  const calls: string[] = []
  page.on('websocket', (socket) => calls.push(new URL(socket.url()).pathname))
  const held: (() => void)[] = []
  await page.route(/room-session/, async (route) => {
    await new Promise<void>((resolve) => held.push(resolve))
    await route.continue()
  })
  run.phase('page load')
  await page.goto(`${fixture.url}#room-k7m2qx9a`)
  const form = page.locator('.name-form')
  await form.getByLabel('Your name').fill('Asha')
  await form.getByText('Join the room').click()
  await form.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('tab', { name: 'Friends' }).click()
  await page.getByRole('button', { name: 'Invite friends' }).click()
  const called = page.waitForEvent('websocket')
  expect(held.length).toBeGreaterThan(0)
  for (const release of held) release()
  await called
  await page.waitForTimeout(500)
  expect(calls).toEqual(['/rooms/room/k7m2qx9a'])
  expect(new URL(page.url()).hash).toBe('#room-k7m2qx9a')
})

check('drives with a standard controller and no keyboard input', 90000, async (run) => {
  const { page, errors } = await run.driving({ controller: true, lowest: true })
  await page.keyboard.press('Digit1')
  await until(page, 'voyage.physics.speed > 3', 20000)
  expect(errors).toEqual([])
})
