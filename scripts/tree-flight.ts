import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, type Page } from 'playwright-core'
import { browserExecutable } from './browser'

const url = process.env.FRAME_URL ?? 'http://localhost:3002/'
const label = process.env.FLIGHT_LABEL ?? 'tree-flight'
const folder = '.review/stream'

interface Solid {
  x: number
  s: number
  radius: number
  top?: number
}

interface Stage {
  flightLog: { s: number; y: number; speed: number; impact: number }[]
  voyage: {
    easeQuality: () => void
    paused: boolean
    world: { road(s: number): { x: number; yaw: number }; height(x: number, s: number): number }
    physics: {
      x: number
      s: number
      y: number
      yaw: number
      speed: number
      lateralSpeed: number
      verticalSpeed: number
      impact: number
      reset(s: number): void
      suspension: { reset(body: unknown): void }
      trunks(s: number, x: number): Iterable<Solid>
    }
    view: { center(): void; snap(): void }
  }
}

interface Leg {
  name: string
  lift: number
  speed: number
  run: number
}

const legs: Leg[] = [
  { name: 'launched over the tree at 115 km/h', lift: 5, speed: 32, run: 20 },
  { name: 'driven into the tree at ground level', lift: 0, speed: 15, run: 14 },
]

async function findTree(page: Page) {
  return page.evaluate(() => {
    const { physics, world } = (window as unknown as Stage).voyage
    const near = physics.s
    let best: { tree: Solid; ground: number } | null = null
    for (let s = near - 80; s <= near + 80; s += 20)
      for (const solid of physics.trunks(s, world.road(s).x)) {
        const ground = world.height(solid.x, solid.s)
        const tall = (solid.top ?? ground + 8) - ground
        const aside = Math.abs(solid.x - world.road(solid.s).x)
        if (solid.radius > 0.7 || tall < 4 || tall > 16 || aside < 14 || aside > 60) continue
        let lonely = true
        for (const other of physics.trunks(solid.s, solid.x))
          if (
            other !== solid &&
            Math.abs(other.x - solid.x) < 4 &&
            other.s > solid.s - 22 &&
            other.s < solid.s + 8
          )
            lonely = false
        if (lonely && (!best || Math.abs(solid.s - near) < Math.abs(best.tree.s - near)))
          best = { tree: solid, ground }
      }
    return best
  })
}

async function fly(page: Page, tree: Solid, ground: number, leg: Leg) {
  await page.evaluate(
    ({ tree, ground, leg }) => {
      const stage = window as unknown as Stage
      const { physics, view } = stage.voyage
      const top = tree.top ?? ground + 8
      physics.reset(tree.s - leg.run)
      physics.x = tree.x
      physics.s = tree.s - leg.run
      physics.yaw = 0
      physics.suspension.reset(physics)
      if (leg.lift) physics.y = top + leg.lift
      physics.speed = leg.speed
      physics.lateralSpeed = 0
      physics.verticalSpeed = 0
      view.center()
      view.snap()
      stage.flightLog = []
    },
    { tree, ground, leg },
  )
  const frames: Buffer[] = []
  for (let shot = 0; shot < 6; shot++) {
    frames.push(await page.screenshot())
    await page.waitForTimeout(250)
  }
  return {
    frames,
    log: await page.evaluate(() => (window as unknown as Stage).flightLog),
  }
}

const browser = await chromium.launch({
  executablePath: browserExecutable(),
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    `--use-angle=${process.platform === 'darwin' ? 'metal' : 'vulkan'}`,
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.addInitScript(() => {
    localStorage.setItem(
      'slow-voyage-settings',
      JSON.stringify({ quality: 'high', volume: 0, landscape: 'fjord', vehicle: 'supercar' }),
    )
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  })
  await page.goto(url)
  await page.waitForFunction(() => 'voyage' in window, null, { timeout: 120000 })
  await page.locator('.intro .primary-button').click({ timeout: 120000 })
  await page.waitForTimeout(4000)
  await page.evaluate(() => {
    const stage = window as unknown as Stage
    stage.voyage.easeQuality = () => {}
    stage.flightLog = []
    const watch = () => {
      const { physics } = stage.voyage
      stage.flightLog.push({
        s: physics.s,
        y: physics.y,
        speed: Math.hypot(physics.speed, physics.lateralSpeed),
        impact: physics.impact,
      })
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  const found = await findTree(page)
  if (!found) throw new Error('No lone tree beside the road near the start')
  const { tree, ground } = found
  console.log(
    `tree at s ${tree.s.toFixed(1)}, ${tree.x.toFixed(1)} across, ${tree.top === undefined ? 'no top' : `${(tree.top - ground).toFixed(1)} m tall`}`,
  )
  await mkdir(folder, { recursive: true })
  const results = []
  for (const [index, leg] of legs.entries()) {
    const { frames, log } = await fly(page, tree, ground, leg)
    for (const [shot, frame] of frames.entries())
      await writeFile(`${folder}/${label}-${index}-${shot}.png`, frame)
    const past = log.find((entry) => entry.s > tree.s + 4)
    const crossing = log.filter((entry) => Math.abs(entry.s - tree.s) < 3)
    const result = {
      leg: leg.name,
      cleared: past !== undefined,
      speedPast: past ? past.speed * 3.6 : 0,
      lowestOver: crossing.length ? Math.min(...crossing.map((entry) => entry.y)) - ground : null,
      impact: Math.max(0, ...log.map((entry) => entry.impact)),
      furthest: Math.max(...log.map((entry) => entry.s)) - tree.s,
    }
    results.push(result)
    console.log(
      `${leg.name}: ${result.cleared ? `cleared the tree at ${result.speedPast.toFixed(0)} km/h` : `stopped ${(-result.furthest).toFixed(1)} m short of the tree centre`}, impact ${result.impact.toFixed(2)}`,
    )
  }
  await writeFile(`${folder}/${label}.json`, JSON.stringify({ tree, ground, results }, null, 2))
  const [over, into] = results
  if (!over?.cleared || (over?.speedPast ?? 0) < 100) {
    console.error('The car did not fly over the tree at speed')
    process.exit(1)
  }
  if (into?.cleared) {
    console.error('The car drove through the tree at ground level')
    process.exit(1)
  }
} finally {
  await browser.close()
}
