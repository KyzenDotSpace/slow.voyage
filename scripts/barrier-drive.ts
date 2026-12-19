import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, type Page } from 'playwright-core'
import { browserExecutable } from './browser'

const url = process.env.FRAME_URL ?? 'http://localhost:3002/'

interface Stage {
  barrierLog: { gap: number; speed: number; paused: boolean }[]
  voyage: {
    easeQuality: () => void
    paused: boolean
    world: { road(s: number): { x: number; yaw: number } }
    physics: {
      x: number
      s: number
      yaw: number
      speed: number
      wall: number
      reset(s: number): void
      suspension: { reset(body: unknown): void }
    }
    view: { center(): void; snap(): void }
  }
}

interface Leg {
  name: string
  gap: number
  aside: number
  turn: number
  speed: number
  keys: [key: string, from: number, to: number][]
  seconds: number
}

const legs: Leg[] = [
  {
    name: 'reverse into the barrier on the road',
    gap: 45,
    aside: 0,
    turn: 0,
    speed: 0,
    keys: [['s', 0, 14]],
    seconds: 14,
  },
  {
    name: 'turn round and charge the barrier at speed',
    gap: 120,
    aside: 0,
    turn: Math.PI,
    speed: 70,
    keys: [['w', 0, 8]],
    seconds: 8,
  },
  {
    name: 'try to go round it far off the road',
    gap: 35,
    aside: 45,
    turn: Math.PI - 0.35,
    speed: 30,
    keys: [
      ['w', 0, 16],
      ['a', 3, 8],
      ['d', 9, 15],
    ],
    seconds: 16,
  },
  {
    name: 'slide along it sideways with the handbrake',
    gap: 30,
    aside: -24,
    turn: Math.PI + 0.7,
    speed: 40,
    keys: [
      ['w', 0, 3],
      ['Space', 2, 6],
      ['s', 6, 10],
    ],
    seconds: 10,
  },
]

async function run(page: Page, leg: Leg) {
  await page.evaluate((leg) => {
    const stage = window as unknown as Stage
    const { physics, world, view } = stage.voyage
    const s = physics.wall + leg.gap
    const road = world.road(s)
    physics.reset(s)
    physics.x = road.x + leg.aside
    physics.yaw = road.yaw + leg.turn
    physics.suspension.reset(physics)
    physics.speed = leg.speed
    view.center()
    view.snap()
    stage.barrierLog = []
  }, leg)
  const began = Date.now()
  const held = new Set<string>()
  while (Date.now() - began < leg.seconds * 1000) {
    const time = (Date.now() - began) / 1000
    for (const [key, from, to] of leg.keys) {
      const wanted = time >= from && time < to
      if (wanted && !held.has(key)) {
        held.add(key)
        await page.keyboard.down(key)
      } else if (!wanted && held.has(key)) {
        held.delete(key)
        await page.keyboard.up(key)
      }
    }
    if (await page.evaluate(() => (window as unknown as Stage).voyage.paused)) {
      for (const key of held) await page.keyboard.up(key)
      held.clear()
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !(window as unknown as Stage).voyage.paused, null, {
        timeout: 10000,
      })
    }
    await page.waitForTimeout(50)
  }
  for (const key of held) await page.keyboard.up(key)
  return page.evaluate(() => {
    const log = (window as unknown as Stage).barrierLog
    let closest = Number.POSITIVE_INFINITY
    let fastest = 0
    let paused = 0
    for (const entry of log) {
      closest = Math.min(closest, entry.gap)
      if (entry.gap < 12) fastest = Math.max(fastest, Math.abs(entry.speed))
      if (entry.paused) paused++
    }
    return { samples: log.length, closest, fastest, paused }
  })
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
    localStorage.setItem('slow-voyage-settings', JSON.stringify({ quality: 'high', volume: 0 }))
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  })
  await page.goto(url)
  await page.waitForFunction(() => 'voyage' in window, null, { timeout: 120000 })
  await page.locator('.intro .primary-button').click({ timeout: 120000 })
  await page.evaluate(() => {
    const stage = window as unknown as Stage
    stage.voyage.easeQuality = () => {}
    stage.barrierLog = []
    const watch = () => {
      const { physics } = stage.voyage
      stage.barrierLog.push({
        gap: physics.s - physics.wall,
        speed: physics.speed,
        paused: stage.voyage.paused,
      })
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  const results = []
  for (const leg of legs) {
    const result = await run(page, leg)
    results.push({ leg: leg.name, ...result })
    console.log(
      `${leg.name}: closest ${result.closest.toFixed(3)} m ahead of the barrier, up to ${(result.fastest * 3.6).toFixed(0)} km/h within 12 m, ${result.samples} frames, ${result.paused} paused`,
    )
  }
  await mkdir('.review/stream', { recursive: true })
  await page.screenshot({ path: '.review/stream/barrier-drive.png' })
  await writeFile('.review/stream/barrier-drive.json', JSON.stringify(results, null, 2))
  if (results.some((result) => !(result.closest > 0))) {
    console.error('The car passed the barrier')
    process.exit(1)
  }
  if (results.some((result) => result.closest > 6)) {
    console.error('A leg never reached the barrier')
    process.exit(1)
  }
} finally {
  await browser.close()
}
