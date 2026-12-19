import { mkdir, rename, writeFile } from 'node:fs/promises'
import { type Browser, chromium, type Page } from 'playwright-core'
import { browserExecutable } from './browser'
import {
  assist,
  damageSummary,
  findParked,
  findRail,
  findTree,
  hold,
  type Lab,
  listen,
  loudness,
  orbit,
  ram,
  runUp,
  sideStep,
  unpause,
} from './crash-lab'

const url = process.env.FRAME_URL ?? 'http://localhost:3002/'
const out = process.env.CRASH_OUT ?? '.review/damage'
const report: Record<string, unknown>[] = []
const only = process.env.SCENES?.split(',')
const chosen = (name: string) => !only || only.includes(name)

async function open(browser: Browser, name: string, settings: Record<string, unknown>) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: `${out}/video`, size: { width: 1280, height: 720 } },
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(`${name}: ${error}`))
  await page.addInitScript((settings) => {
    localStorage.setItem(
      'slow-voyage-settings',
      JSON.stringify({ quality: 'high', volume: 0.8, ...settings }),
    )
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, settings)
  await page.goto(url)
  await page.waitForFunction(() => 'voyage' in window, null, { timeout: 120000 })
  await page.locator('.intro .primary-button').click({ timeout: 120000 })
  await page.evaluate(() => {
    ;(window as unknown as Lab).voyage.easeQuality = () => {}
  })
  await listen(page)
  await page.waitForTimeout(2500)
  return { context, page, name }
}

async function close(view: Awaited<ReturnType<typeof open>>) {
  const video = view.page.video()
  await view.context.close()
  if (video) await rename(await video.path(), `${out}/video/${view.name}.webm`)
}

async function note(page: Page, scene: string, extra: Record<string, unknown> = {}) {
  const summary = await damageSummary(page)
  const toasts = await page.locator('.hud-card b').allTextContents()
  const hints = await page.locator('.hud-card small').allTextContents()
  const entry = { scene, ...summary, toasts, hints, ...extra }
  report.push(entry)
  console.log(JSON.stringify(entry))
}

async function still(page: Page, name: string) {
  await page.screenshot({ path: `${out}/${name}.png` })
}

async function look(page: Page, name: string, yaw: number, pitch = 0.1, zoom = 0.72) {
  await orbit(page, yaw, pitch, zoom)
  await page.waitForTimeout(1600)
  await still(page, name)
}

async function stop(page: Page) {
  await hold(page, [['Space', 0, 1.2]], 1.3)
}

async function pressR(page: Page) {
  const where = () =>
    page.evaluate(() => {
      const { physics } = (window as unknown as Lab).voyage
      return { x: physics.x, s: physics.s, speed: physics.speed }
    })
  const before = await where()
  await page.keyboard.press('r')
  const after = await where()
  return {
    moved: Number(
      Math.hypot(after.x - before.x, after.s - before.s - before.speed / 60).toFixed(2),
    ),
  }
}

async function treeScene(page: Page) {
  let ahead = 80
  for (let attempt = 0; attempt < 6; attempt++) {
    const tree = await findTree(page, ahead)
    if (!tree) throw new Error('No roadside tree found')
    const before = (await damageSummary(page)).hits
    await runUp(page, tree, 0, 16, 62)
    await hold(page, [['w', 0, 1.6]], 2)
    const struck = await damageSummary(page)
    if (struck.hits > before && struck.material === 'tree' && struck.approach > 12) break
    console.log(`missed the tree, hit ${struck.material} at ${struck.approach}`)
    await page.keyboard.press('r')
    await page.waitForTimeout(400)
    ahead = tree.s - (await page.evaluate(() => (window as unknown as Lab).voyage.physics.s)) + 60
  }
  await page.waitForTimeout(1800)
  await note(page, 'tree at 62 km/h')
  await still(page, 'tree-toasts')
  await stop(page)
  await look(page, 'tree-front', Math.PI)
  await look(page, 'tree-corner', Math.PI - 0.75)
  await orbit(page, 0, 0, 1)
  await page.waitForTimeout(800)
  const reset = await pressR(page)
  await page.waitForTimeout(600)
  await look(page, 'repaired', Math.PI - 0.75)
  await note(page, 'after R off the road', reset)
  await orbit(page, 0, 0, 1)
}

async function railScene(page: Page) {
  let ahead = 120
  for (let attempt = 0; attempt < 5; attempt++) {
    const rail = await findRail(page, ahead)
    if (!rail) throw new Error('No guardrail found')
    const target = await page.evaluate((rail) => {
      const { world } = (window as unknown as Lab).voyage
      const offset = (world as unknown as { roadway: { railOffset: number } }).roadway.railOffset
      return { x: world.road(rail.s).x + rail.side * offset, s: rail.s }
    }, rail)
    const before = (await damageSummary(page)).hits
    await runUp(page, target, -rail.side * 0.38, 14, 100)
    await hold(
      page,
      [
        ['w', 0, 0.6],
        ['Space', 0.9, 3],
      ],
      3,
    )
    const struck = await damageSummary(page)
    if (struck.hits > before && struck.material === 'rail') {
      await note(page, 'guardrail at 100 km/h')
      await stop(page)
      const struckLeft = (struck.lamps.headLeft ?? 1) < (struck.lamps.headRight ?? 1)
      console.log(`rail side ${rail.side}, struck ${struckLeft ? 'left' : 'right'}`)
      await look(page, 'rail-side', struckLeft ? -Math.PI * 0.68 : Math.PI * 0.68, 0.06, 0.72)
      await look(page, 'rail-nose', Math.PI, 0.1, 0.72)
      await orbit(page, 0, 0, 1)
      await page.keyboard.press('r')
      await page.waitForTimeout(600)
      return
    }
    console.log(`missed the rail, hit ${struck.material}`)
    await page.keyboard.press('r')
    await page.waitForTimeout(400)
    ahead = rail.s - (await page.evaluate(() => (window as unknown as Lab).voyage.physics.s)) + 200
  }
  console.log('No guardrail crash recorded')
}

async function parkedScene(page: Page) {
  let ahead = 40
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.waitForTimeout(1500)
    const car = await findParked(page, ahead)
    if (!car) {
      await sideStep(
        page,
        (await page.evaluate(() => (window as unknown as Lab).voyage.physics.s)) + 700,
        0,
        0,
        60,
      )
      continue
    }
    const before = (await damageSummary(page)).hits
    await ram(page, car, 18, 55)
    await hold(page, [['w', 0, 1.5]], 2)
    const struck = await damageSummary(page)
    if (struck.hits > before && struck.material === 'car' && struck.approach > 10) {
      await page.waitForTimeout(1200)
      await note(page, 'parked car at 55 km/h')
      await stop(page)
      await look(page, 'car-front', Math.PI - 0.6)
      await orbit(page, 0, 0, 1)
      await page.keyboard.press('r')
      await page.waitForTimeout(600)
      return
    }
    console.log(`missed the parked car, hit ${struck.material}`)
    await page.keyboard.press('r')
    ahead = car.s - (await page.evaluate(() => (window as unknown as Lab).voyage.physics.s)) + 30
  }
  console.log('No parked car crash recorded')
}

async function charge(page: Page, turn: number, kmh: number, lateral = 0, distance = 30) {
  const wall = await page.evaluate(() => {
    const { physics, world } = (window as unknown as Lab).voyage
    const s = physics.wall + 2.5
    return { x: world.road(s).x, s }
  })
  await runUp(page, wall, Math.PI + turn, distance, kmh, lateral)
}

async function wallScene(page: Page) {
  await charge(page, 0, 100)
  await hold(page, [['w', 0, 3]], 3.5)
  await note(page, 'road closure wall at 100 km/h')
  await look(page, 'wall-front', Math.PI, 0.12)
  await look(page, 'wall-corner', Math.PI + 0.8, 0.15)
  await orbit(page, 0, 0, 1)
  await page.waitForTimeout(800)
  const wall = await page.evaluate(() => (window as unknown as Lab).voyage.physics.wall)
  await sideStep(page, wall + 120, 0, 0, 40)
  const track: number[] = []
  await hold(page, [['w', 0, 6]], 6, async () => {
    track.push(await page.evaluate(() => (window as unknown as Lab).voyage.physics.speed * 3.6))
  })
  await still(page, 'wall-limping')
  await note(page, 'limping on after the wall', {
    topSpeed: Number(Math.max(...track).toFixed(1)),
  })
  await page.keyboard.press('r')
  await page.waitForTimeout(1500)
  await note(page, 'after R')
}

async function cruise(page: Page, wall: number, seconds: number, name: string) {
  await sideStep(page, wall + 160, 0, 0, 45)
  await assist(page, 'steer')
  let shot = false
  await hold(page, [], seconds, async (time) => {
    if (time > seconds - 1.5 && !shot) {
      shot = true
      await still(page, name)
    }
  })
  await assist(page, 'off')
}

async function cardsScene(page: Page) {
  const wall = await page.evaluate(() => (window as unknown as Lab).voyage.physics.wall)
  await charge(page, 0.12, 56, -0.7, 18)
  await hold(page, [['w', 0, 1.5]], 1.8)
  await note(page, 'front right kerb at 56 km/h')
  await still(page, 'cards-hit')
  await cruise(page, wall, 6, 'cards-leak')
  await note(page, 'driving on with the leak')
  await charge(page, 0.12, 95, -0.7, 22)
  await hold(page, [['w', 0, 1.5]], 1.8)
  await still(page, 'cards-burst')
  await note(page, 'second hit bursts the leaking tyre')
  await cruise(page, wall, 7, 'cards-rim')
  await note(page, 'on the rim')
  const fixed = await pressR(page)
  await page.waitForTimeout(1200)
  await still(page, 'cards-repaired')
  await note(page, 'after R on the road', fixed)
  await page.waitForTimeout(800)
  await note(page, 'R on a clean car', await pressR(page))
  await page.waitForTimeout(4500)
}

async function nightScene(page: Page) {
  const wall = await page.evaluate(() => (window as unknown as Lab).voyage.physics.wall)
  await sideStep(page, wall + 200, 0, 0, 55)
  await hold(page, [['w', 0, 3]], 3)
  const cruising = await loudness(page, 1)
  await charge(page, 0.12, 95, -0.7, 22)
  await hold(page, [['w', 0, 2.5]], 3)
  await note(page, 'front right corner into the closure wall at 95 km/h')
  await stop(page)
  await look(page, 'night-front', Math.PI, 0.08, 0.8)
  await orbit(page, 0, 0, 1)
  await sideStep(page, wall + 140, 0, 0, 50)
  const drift: { t: number; offset: number }[] = []
  let grinding: Awaited<ReturnType<typeof loudness>> = null
  await hold(page, [['w', 0, 7]], 7, async (time) => {
    drift.push(
      await page.evaluate((t) => {
        const { physics, world } = (window as unknown as Lab).voyage
        const road = world.road(physics.s)
        return { t, offset: physics.x - road.x }
      }, time),
    )
    if (time > 3 && !grinding) grinding = await loudness(page, 1)
  })
  await sideStep(page, wall + 260, 0, 0, 45)
  await orbit(page, Math.PI * 0.72, 0.03, 0.6)
  let shot = false
  await hold(page, [['w', 0, 4]], 4, async (time) => {
    if (time > 1.8 && !shot) {
      shot = true
      await still(page, 'night-rim-sparks')
    }
  })
  await orbit(page, 0, 0, 1)
  await note(page, 'hands off on the rim', {
    drift: drift
      .filter((_, index) => index % 8 === 0)
      .map((sample) => ({
        t: Number(sample.t.toFixed(1)),
        offset: Number(sample.offset.toFixed(2)),
      })),
    cruising,
    grinding,
  })
  await page.keyboard.press('r')
  await page.waitForTimeout(800)
  await still(page, 'night-repaired')
  await sideStep(page, wall + 400, 0, 0, 50)
  await assist(page, 'steer')
  await page.waitForTimeout(4000)
  await assist(page, 'off')
  await note(page, 'after R at night', { repaired: await loudness(page, 1) })
}

const dayScenes = {
  tree: treeScene,
  rail: railScene,
  parked: parkedScene,
  wall: wallScene,
  cards: cardsScene,
}

await mkdir(`${out}/video`, { recursive: true })
const browser = await chromium.launch({
  executablePath: browserExecutable(),
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--autoplay-policy=no-user-gesture-required',
    `--use-angle=${process.platform === 'darwin' ? 'metal' : 'vulkan'}`,
  ],
})
try {
  const day = await open(browser, 'crash-day', {
    landscape: 'forest',
    traffic: 'normal',
    daylight: 'day',
  })
  await unpause(day.page)
  for (const [name, scene] of Object.entries(dayScenes)) if (chosen(name)) await scene(day.page)
  await close(day)
  if (chosen('night')) {
    const night = await open(browser, 'crash-night', {
      landscape: 'forest',
      traffic: 'off',
      daylight: 'night',
    })
    await nightScene(night.page)
    await close(night)
  }
} finally {
  await browser.close()
  await writeFile(`${out}/crash-drive.json`, JSON.stringify(report, null, 2))
}
