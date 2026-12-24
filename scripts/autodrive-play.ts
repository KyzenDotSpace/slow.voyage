import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { trials } from '../src/game/pilot-trials'
import { encodeSpot } from '../src/game/share'
import { defaults, type Settings, World } from '../src/game/world'
import { advance, openCapture, option } from './media-capture'

interface Reading {
  offset: number
  heading: number
  speed: number
  mode: string
  rescues: number
  halfWidth: number
}

interface Voyage {
  physics: {
    x: number
    s: number
    yaw: number
    speed: number
    suspension: { reset(pose: unknown): void }
  }
  pilot: { mode: string; rescues: number }
  world: {
    road(s: number): { x: number; yaw: number }
    roadway: { halfWidth: number }
  }
  travelTo(s: number): void
  view: { center(): void; snap(): void }
}

const base = option('base') ?? 'http://localhost:3002/'
const only = option('only')
const seconds = Number(option('seconds') ?? 60)
const quality = option('quality') ?? 'low'
const directory = join('.review', 'autodrive')
await mkdir(directory, { recursive: true })

const { browser, page } = await openCapture(1280, 720, 1)
const results: { name: string; rejoined: number; rescues: number }[] = []
try {
  for (const trial of trials) {
    if (only && !trial.name.includes(only)) continue
    const settings: Settings = { ...defaults, ...trial.settings }
    const spot = trial.place(new World(settings))
    const slug = trial.name.replaceAll(/[^a-z]+/g, '-')
    const hash = encodeSpot({
      landscape: settings.landscape,
      seed: settings.seed,
      distance: spot.s,
    })
    await page.goto(`${base}?trial=${slug}-setup${hash}`)
    await page.evaluate(
      (value) => {
        localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
        localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      },
      { ...settings, quality, volume: 0 },
    )
    await page.goto(`${base}?trial=${slug}${hash}`)
    for (let wait = 0; wait < 3600; wait++) {
      await page.clock.runFor(100)
      if (await page.locator('.intro .primary-button:not([disabled])').count()) break
      await Bun.sleep(50)
    }
    await page.locator('.intro .primary-button').click()
    await page.keyboard.press('y')
    await advance(page, 30)
    await page.evaluate((place) => {
      const voyage = (window as unknown as { voyage: Voyage }).voyage
      voyage.travelTo(place.s)
      voyage.physics.x = place.x
      voyage.physics.s = place.s
      voyage.physics.yaw = place.yaw
      voyage.physics.speed = place.speed ?? 0
      voyage.physics.suspension.reset(voyage.physics)
      voyage.view.center()
      voyage.view.snap()
    }, spot)
    await advance(page, 90)
    await page.screenshot({ path: join(directory, `${slug}-start.png`) })
    let rejoined = Number.NaN
    let reading: Reading | null = null
    for (let frame = 0; frame < seconds * 60; frame += 30) {
      await advance(page, 30)
      reading = await page.evaluate(() => {
        const voyage = (window as unknown as { voyage: Voyage }).voyage
        const car = voyage.physics
        const road = voyage.world.road(car.s)
        const offset = (car.x - road.x) * Math.cos(road.yaw)
        const heading = Math.atan2(Math.sin(car.yaw - road.yaw), Math.cos(car.yaw - road.yaw))
        return {
          offset,
          heading,
          speed: car.speed,
          mode: voyage.pilot.mode,
          rescues: voyage.pilot.rescues,
          halfWidth: voyage.world.roadway.halfWidth,
        }
      })
      if (
        Number.isNaN(rejoined) &&
        Math.abs(reading.offset) < reading.halfWidth &&
        Math.abs(reading.heading) < 0.5 &&
        reading.speed > 3
      )
        rejoined = frame / 60
      if (frame === 600) await page.screenshot({ path: join(directory, `${slug}-ten.png`) })
      if (!Number.isNaN(rejoined) && frame / 60 > rejoined + 6) break
    }
    await page.screenshot({ path: join(directory, `${slug}-end.png`) })
    const rescues = reading?.rescues ?? 0
    results.push({ name: trial.name, rejoined, rescues })
    console.log(
      `${!Number.isNaN(rejoined) && !rescues ? 'PASS' : rescues ? 'TOWED' : 'FAIL'} ${trial.name.padEnd(48)} rejoined ${rejoined.toFixed(1)}s rescues ${rescues}`,
    )
  }
} finally {
  await browser.close()
}
await Bun.write(join(directory, 'results.json'), JSON.stringify(results, null, 2))
process.exit(results.every((result) => !Number.isNaN(result.rejoined) && !result.rescues) ? 0 : 1)
