import { afterAll, expect, test } from 'bun:test'
import { appendFileSync } from 'node:fs'
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import type { Moment } from '../../scripts/browser-report'
import { daylight, seasons, weather } from '../../src/components/options'
import { landscapeIds } from '../../src/game/landscapes'
import { defaults, type Settings } from '../../src/game/world'
import { productionFixture } from './fixture'

const executablePath = browserExecutable()
const mostPages = 2
const desk = { width: 960, height: 540 }
const small = { width: 568, height: 320 }

interface PageOptions {
  controller?: boolean
  phone?: boolean
  small?: boolean
  lowest?: boolean
  graphicsCard?: boolean
  reuse?: boolean
  prepare?: (page: Page) => Promise<unknown>
}

export interface Session {
  page: Page
  errors: string[]
  fixture: ReturnType<typeof productionFixture>
  context: BrowserContext
  reuse: boolean
  lane: Lane
  start: { s: number; quality: string } | null
}

const log = process.env.BROWSER_TESTS_LOG

function record(moment: Moment) {
  if (log) appendFileSync(log, `${JSON.stringify(moment)}\n`)
}

const idle: Session[] = []
let wanted = 0
let open = 0

interface Lane {
  pages: number
  browser: Promise<Browser> | null
}

const lanes: Lane[] = Array.from({ length: mostPages }, () => ({ pages: 0, browser: null }))

function quietestLane() {
  return lanes.reduce((quietest, lane) => (lane.pages < quietest.pages ? lane : quietest))
}

async function browserOf(lane: Lane) {
  const running = await lane.browser?.catch(() => null)
  if (running?.isConnected()) return running
  lane.browser = chromium.launch({ executablePath, headless: true })
  return lane.browser
}

afterAll(async () => {
  await Promise.all(idle.splice(0).map(close))
  await Promise.all(lanes.map(async (lane) => (await lane.browser?.catch(() => null))?.close()))
})

const queue: (() => void)[] = []

async function takePlace() {
  if (open < mostPages) {
    open++
    return
  }
  const place = new Promise<void>((resolve) => queue.push(resolve))
  const spare = idle.shift()
  if (spare) await close(spare)
  await place
}

function leavePlace() {
  const next = queue.shift()
  if (next) next()
  else open--
}

async function close(session: Session) {
  await session.context.close().catch(() => {})
  session.fixture.stop()
  session.lane.pages--
  leavePlace()
}

export class Run {
  sessions: Session[] = []

  constructor(readonly name: string) {}

  phase(phase: string) {
    record({ kind: 'phase', test: this.name, phase, at: Date.now() })
  }

  async session(options: PageOptions = {}): Promise<Session> {
    this.phase('waiting for a page')
    await takePlace()
    const lane = quietestLane()
    lane.pages++
    const fixture = productionFixture(options.controller)
    try {
      this.phase('browser')
      const browser = await browserOf(lane)
      const context = await browser.newContext(
        options.phone
          ? { viewport: small, isMobile: true, hasTouch: true }
          : { viewport: options.small ? small : desk },
      )
      const page = await context.newPage()
      const session: Session = {
        page,
        errors: [],
        fixture,
        context,
        reuse: options.reuse ?? false,
        lane,
        start: null,
      }
      this.sessions.push(session)
      page.on('pageerror', (error) => session.errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() !== 'error') return
        const source = message.location().url
        session.errors.push(
          source ? `${message.text()} (${new URL(source).pathname})` : message.text(),
        )
      })
      if (options.lowest) {
        await page.addInitScript(chooseLowest)
        await page.addInitScript(paintFlatInSoftware)
      }
      if (options.graphicsCard) await page.addInitScript(hideSoftwareRenderer)
      await options.prepare?.(page)
      return session
    } catch (error) {
      if (!this.sessions.some((session) => session.fixture === fixture)) {
        fixture.stop()
        lane.pages--
        leavePlace()
      }
      throw error
    }
  }

  async driving(options?: PageOptions): Promise<Session> {
    const spare = options ? undefined : idle.shift()
    if (spare) {
      this.sessions.push(spare)
      this.phase('checks')
      return spare
    }
    const session = await this.session(options ?? { reuse: true })
    this.phase('page load')
    await session.page.goto(session.fixture.url)
    await this.start(session)
    return session
  }

  async ready(session: Session) {
    await session.page.waitForSelector('.intro.is-ready', { timeout: 60000 })
    session.start = await session.page.evaluate(() => {
      const { physics, settings } = Reflect.get(window, 'voyage')
      return { s: physics.s, quality: settings.quality }
    })
  }

  async start(session: Session) {
    await this.ready(session)
    this.phase('start')
    await session.page.locator('.intro .primary-button').click()
    await session.page.waitForSelector('main.is-driving', { timeout: 30000 })
    this.phase('checks')
  }

  async finish(passed: boolean) {
    this.phase('hand over')
    for (const session of this.sessions.splice(0))
      if (passed && session.reuse && wanted > 0 && !session.fixture.originStopped)
        await this.handOver(session)
      else await close(session)
  }

  private async handOver(session: Session) {
    try {
      await returnToStart(this, session)
      expect(session.errors).toEqual([])
      idle.push(session)
    } catch (error) {
      await close(session)
      if (session.errors.length) throw error
      console.error(`The page of "${this.name}" was not reused: ${error}`)
    }
  }
}

export function check(
  name: string,
  limit: number,
  body: (run: Run) => Promise<void>,
  shares = false,
  alone = false,
) {
  const plan = alone ? test.serial : test
  record({ kind: 'listed', test: name })
  if (shares) wanted++
  plan(
    name,
    async () => {
      if (shares) wanted--
      record({ kind: 'started', test: name, at: Date.now() })
      const run = new Run(name)
      const timer = setTimeout(() => {
        for (const session of run.sessions) void session.context.close().catch(() => {})
      }, limit)
      let passed = false
      try {
        try {
          await body(run)
        } catch (error) {
          await run.finish(false)
          throw error
        }
        await run.finish(true)
        passed = true
      } finally {
        clearTimeout(timer)
        record({ kind: 'ended', test: name, at: Date.now(), passed })
      }
    },
    limit,
  )
}

export const checkAlone = (name: string, limit: number, body: (run: Run) => Promise<void>) =>
  check(name, limit, body, false, true)

function chooseLowest() {
  if (localStorage.getItem('slow-voyage-settings')) return
  localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  localStorage.setItem('slow-voyage-settings', JSON.stringify({ quality: 'low' }))
}

function paintFlatInSoftware() {
  const unmaskedRenderer = 0x9246
  const { getParameter, shaderSource } = WebGL2RenderingContext.prototype
  const software = new WeakMap<WebGL2RenderingContext, boolean>()
  const inSoftware = (context: WebGL2RenderingContext) => {
    const known = software.get(context)
    if (known !== undefined) return known
    context.getExtension('WEBGL_debug_renderer_info')
    const name = String(getParameter.call(context, unmaskedRenderer))
    const found = /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(name)
    software.set(context, found)
    return found
  }
  WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
    const flat =
      this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER &&
      source.includes('out highp vec4 pc_fragColor;') &&
      inSoftware(this)
    shaderSource.call(
      this,
      shader,
      flat
        ? `${source.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void picture()')}\nvoid main() { pc_fragColor = vec4(0.5); }`
        : source,
    )
  }
}

function hideSoftwareRenderer() {
  const unmaskedRenderer = 0x9246
  const read = WebGL2RenderingContext.prototype.getParameter
  WebGL2RenderingContext.prototype.getParameter = function (name) {
    const value = read.call(this, name)
    if (name !== unmaskedRenderer) return value
    return /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(value)
      ? 'Test graphics card'
      : value
  }
}

export function until(page: Page, condition: string, timeout = 30000) {
  return page.waitForFunction(
    `(() => { const voyage = window.voyage; return ${condition} })()`,
    null,
    { timeout },
  )
}

export async function rendersOn(page: Page) {
  const frame = await page.evaluate(() => Reflect.get(window, 'voyage').renderer.info.render.frame)
  await until(
    page,
    `(() => {
      if (voyage.software && voyage.controlsBlocked) window.dispatchEvent(new Event('resize'))
      return voyage.renderer.info.render.frame > ${frame + 3}
    })()`,
  )
}

export async function restPointerOn(page: Page, label: string) {
  const button = page.getByRole('button', { name: label, exact: true })
  const box = await button.boundingBox()
  if (!box) throw new Error(`The button "${label}" has no layout`)
  await page.evaluate((label) => {
    const { dataset } = document.documentElement
    delete dataset.pointerOn
    const watch = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest('button') : null
      if (target?.getAttribute('aria-label') !== label) return
      dataset.pointerOn = label
      window.removeEventListener('pointermove', watch)
    }
    window.addEventListener('pointermove', watch)
  }, label)
  const resting = () =>
    page.evaluate(
      (label) =>
        new Promise<boolean>((resolve) =>
          requestAnimationFrame(() =>
            resolve(document.documentElement.dataset.pointerOn === label),
          ),
        ),
      label,
    )
  const began = Date.now()
  let nudge = 0
  do {
    if (Date.now() - began > 30000) throw new Error(`The button "${label}" stayed hidden`)
    await page.mouse.move(box.x + box.width / 2 + (nudge++ % 2), box.y + box.height / 2)
  } while (!(await resting()))
  return button
}

export async function openSettings(page: Page) {
  const button = await restPointerOn(page, 'Open settings')
  await button.click()
  await page.getByRole('tabpanel').waitFor()
}

export function optionsUnder(page: Page, heading: string) {
  return page.locator('.setting-section', { hasText: heading }).getByRole('button')
}

const sceneChoices = [
  { key: 'season', heading: 'Season', ids: seasons.map(({ id }) => id as string) },
  { key: 'daylight', heading: 'Time of day', ids: daylight.map(({ id }) => id as string) },
  { key: 'weather', heading: 'Weather', ids: weather.map(({ id }) => id as string) },
] as const

const perVisit = new Set(['seed', 'quality', 'rightHandDrive'])

function settingsOf(page: Page) {
  return page.evaluate(() => ({ ...Reflect.get(window, 'voyage').settings })) as Promise<Settings>
}

async function returnToStart(run: Run, session: Session) {
  const { page } = session
  const { start } = session
  if (!start) throw new Error('its first scene was never ready')
  await page.unrouteAll()
  await page.setViewportSize(desk)
  const panel = page.getByRole('button', { name: 'Close settings' })
  if (await page.locator('main.is-welcome').count()) {
    if (await panel.count()) await panel.click()
    await run.start(session)
    run.phase('hand over')
  }
  const settings = await settingsOf(page)
  const changed = sceneChoices.filter(({ key }) => settings[key] !== defaults[key])
  const moved = settings.landscape !== defaults.landscape
  if ((moved || changed.length) && !(await panel.count())) await openSettings(page)
  if (moved)
    await page.locator('.landscape-option').nth(landscapeIds.indexOf(defaults.landscape)).click()
  for (const { key, heading, ids } of changed)
    await optionsUnder(page, heading).nth(ids.indexOf(defaults[key])).click()
  if (await panel.count()) await panel.click()
  if (settings.volume !== defaults.volume) await page.keyboard.press('m')
  await page.mouse.move(desk.width / 2, desk.height / 2)
  await page.evaluate((s) => {
    const voyage = Reflect.get(window, 'voyage')
    if (voyage.crash.damaged) voyage.reset()
    voyage.travelTo(s)
  }, start.s)
  await until(
    page,
    `document.querySelector('main').className.trim() === 'drive is-driving'
      && !document.querySelector('dialog[open], .help-dialog')
      && !document.fullscreenElement
      && voyage.assistance === 'off'
      && !voyage.crash.damaged
      && !voyage.terrain.rebuilding
      && voyage.incoming === null
      && Math.abs(voyage.physics.speed) < 1`,
    20000,
  )
  const restored = await settingsOf(page)
  const kept = (all: Settings) =>
    Object.fromEntries(Object.entries(all).filter(([key]) => !perVisit.has(key)))
  expect(kept(restored)).toEqual(kept(defaults))
  expect(restored.quality).toBe(start.quality as Settings['quality'])
}
