import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { PNG } from 'pngjs'
import { cinemaLook } from '../src/game/cinema'
import { browserExecutable } from './browser'
import { option } from './media-capture'

interface Tint {
  setRGB(red: number, green: number, blue: number): void
  clone(): Tint
  copy(other: Tint): void
}

interface Surface {
  visible: boolean
  emissive?: Tint
}

interface Shape {
  drawRange: { start: number; count: number }
  setDrawRange(start: number, count: number): void
}

interface Voyage {
  drawScene(): void
  physics: {
    s: number
    x: number
    yaw: number
    speed: number
    suspension: { reset(pose: unknown): void }
  }
  camera: { position: { x: number; y: number; z: number } }
  canvas: HTMLCanvasElement
  setSettings(settings: unknown): void
  settings: Record<string, unknown>
  cinema: { develop: { uniforms: { glowStrength: { value: number } } } } | null
  world: { road(s: number): { x: number; yaw: number } }
  travelTo(s: number): void
  view: { center(): void; snap(): void }
  terrain: {
    palmMaterial: Surface
    fern: Shape
    palms: Shape[]
    bladeMaterial: Surface
    roamingMaterial: Surface
    grassMaterial: Surface
    openMaterial: Surface
    landmarkMaterial: Surface
    crossingMaterial: Surface
    shadeMaterial: Surface | null
    farShadows: { group: { visible: boolean } } | null
    foliage: { treeMaterial: Surface; dustMaterial: Surface }
    boulders: {
      kinds: Record<string, { url: string; part?: string }>
      models: Map<unknown, { parts: { material: Surface }[] } | null>
    } | null
  }
}

interface Stage {
  voyage: Voyage
  darkPatches: {
    draw(): void
    held: boolean
  }
}

const base = option('base') ?? 'http://localhost:3002/'
const label = option('label') ?? 'run'
const landscape = option('landscape') ?? 'jungle'
const seed = option('seed') ?? '42'
const start = option('km') ?? '16.4'
const daylight = option('daylight') ?? 'day'
const camera = option('camera') ?? 'chase'
const quality = option('quality') ?? 'high'
const season = option('season') ?? 'summer'
const seconds = Number(option('seconds') ?? 90)
const every = Number(option('every') ?? 6)
const spots = (option('at') ?? '').split(',').filter(Boolean).map(Number)
const probes = option('probe') === 'yes'
const dark = Number(option('dark') ?? 26)
const width = Number(option('width') ?? 960)
const height = Number(option('height') ?? 540)
const folder = join('.review', 'dark-patches', label)
await mkdir(folder, { recursive: true })

const browser = await chromium.launch({
  executablePath: browserExecutable(),
  headless: true,
  args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
page.setDefaultTimeout(600000)
page.on('pageerror', (error) => console.log('page error', error.message))
const opened = Date.UTC(2026, 5, 1)
await page.clock.install({ time: opened })
await page.clock.pauseAt(opened + 1000)
await page.addInitScript(() => {
  const read = WebGL2RenderingContext.prototype.getParameter
  WebGL2RenderingContext.prototype.getParameter = function (name: number) {
    return name === 0x9246 ? 'Reference renderer' : read.call(this, name)
  }
})

const settings = {
  quality,
  season,
  daylight,
  camera,
  landscape,
  seed: Number(seed),
  volume: 0,
  weather: 'clear',
  traffic: 'off',
  life: 'none',
}

async function hold(target: Page) {
  return target.evaluate(() => {
    const stage = window as unknown as Stage
    const { voyage } = stage
    if (!voyage || stage.darkPatches) return !!stage.darkPatches
    const draw = voyage.drawScene.bind(voyage)
    stage.darkPatches = { draw, held: false }
    voyage.drawScene = () => {
      if (!stage.darkPatches.held) draw()
    }
    return true
  })
}

async function park(target: Page, place: number) {
  await target.evaluate((s) => {
    const { voyage } = window as unknown as Stage
    const { physics } = voyage
    const road = voyage.world.road(s)
    voyage.travelTo(s)
    physics.x = road.x + 1.8 * Math.cos(road.yaw)
    physics.s = s
    physics.yaw = road.yaw
    physics.speed = 0
    physics.suspension.reset(physics)
    voyage.view.center()
    voyage.view.snap()
  }, place)
}

async function frame(target: Page) {
  const url = await target.evaluate(() => {
    const { voyage, darkPatches } = window as unknown as Stage
    darkPatches.draw()
    return voyage.canvas.toDataURL('image/png')
  })
  return PNG.sync.read(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
}

function level(image: PNG, pixel: number) {
  const at = pixel * 4
  return (
    0.3 * (image.data[at] ?? 0) +
    0.59 * (image.data[at + 1] ?? 0) +
    0.11 * (image.data[at + 2] ?? 0)
  )
}

function darkness(image: PNG) {
  const mask = new Uint8Array(image.width * image.height)
  for (let row = 3; row < image.height - 3; row++)
    for (let column = 3; column < image.width - 3; column++) {
      let sum = 0
      for (let down = -3; down <= 3; down += 3)
        for (let across = -3; across <= 3; across += 3)
          sum += level(image, (row + down) * image.width + column + across)
      if (sum / 9 < dark) mask[row * image.width + column] = 1
    }
  return mask
}

const kinds = [
  'trees',
  'palms',
  'ferns',
  'blades',
  'ground',
  'tunnel',
  'crags',
  'plants',
  'rocks',
] as const

async function light(target: Page, kind: string, on: boolean) {
  await target.evaluate(
    ([name, lit, glow]) => {
      const { terrain, cinema } = (window as unknown as Stage).voyage
      if (cinema) cinema.develop.uniforms.glowStrength.value = lit ? 0 : glow
      const modelled = (rock: boolean) =>
        [...(terrain.boulders?.models.entries() ?? [])]
          .filter(([key]) => ((key as { rock?: boolean }).rock === true) === rock)
          .flatMap(([, model]) => model?.parts.map((part) => part.material) ?? [])
      const surfaces: Record<string, Surface[]> = {
        trees: [terrain.foliage.treeMaterial, terrain.foliage.dustMaterial],
        palms: [terrain.palmMaterial],
        ferns: [terrain.palmMaterial],
        blades: [terrain.bladeMaterial, terrain.roamingMaterial],
        ground: [terrain.grassMaterial, terrain.openMaterial],
        tunnel: [terrain.crossingMaterial],
        crags: [terrain.landmarkMaterial],
        plants: modelled(false),
        rocks: modelled(true),
      }
      for (const surface of surfaces[name as string] ?? [])
        surface.emissive?.setRGB(lit ? 4 : 0, 0, lit ? 4 : 0)
      if (name === 'ferns')
        for (const palm of terrain.palms) palm.setDrawRange(0, lit ? 0 : Number.POSITIVE_INFINITY)
      if (name === 'palms') terrain.fern.setDrawRange(0, lit ? 0 : Number.POSITIVE_INFINITY)
    },
    [kind, on, cinemaLook.bloomStrength] as const,
  )
}

const report: Record<string, unknown>[] = []
try {
  const hash = `#${landscape}-${seed}@${start}`
  await page.goto(`${base}${hash}`)
  await page.evaluate((value) => {
    localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, settings)
  await page.goto(`${base}?patches=${label}${hash}`)
  for (let wait = 0; wait < 6000; wait++) {
    await page.clock.runFor(100)
    await hold(page)
    if (await page.locator('.intro .primary-button:not([disabled])').count()) break
    await Bun.sleep(50)
  }
  await hold(page)
  await page.evaluate(() => {
    ;(window as unknown as Stage).darkPatches.held = true
  })
  await page.locator('.intro .primary-button').click()
  if (!spots.length) await page.keyboard.press('y')
  const began = performance.now()
  const stops = spots.length
    ? spots
    : Array.from({ length: Math.floor(seconds / every) + 1 }, (_, index) => index * every)
  for (const stop of stops) {
    if (spots.length) {
      await park(page, stop)
      await page.clock.runFor(1000)
    } else await page.clock.runFor(stop ? every * 1000 : 1000)
    await page.evaluate(() => {
      const stage = (window as unknown as Stage).darkPatches
      stage.held = false
    })
    for (let warm = 0; warm < 1; warm++) await page.clock.runFor(16)
    await page.evaluate(() => {
      const stage = (window as unknown as Stage).darkPatches
      stage.held = true
    })
    const image = await frame(page)
    const name = String(stop).padStart(3, '0')
    await writeFile(join(folder, `${name}.png`), PNG.sync.write(image))
    const mask = darkness(image)
    const count = mask.reduce((sum, value) => sum + value, 0)
    const place = await page.evaluate(() => {
      const { physics } = (window as unknown as Stage).voyage
      return { s: physics.s, speed: physics.speed }
    })
    const owners: Record<string, number> = {}
    if (probes)
      for (const kind of kinds) {
        await light(page, kind, true)
        const lit = await frame(page)
        await light(page, kind, false)
        let share = 0
        for (let pixel = 0; pixel < mask.length; pixel++) {
          const at = pixel * 4
          const red = (lit.data[at] ?? 0) - (image.data[at] ?? 0)
          const green = (lit.data[at + 1] ?? 0) - (image.data[at + 1] ?? 0)
          if (mask[pixel] && red > 60 && red > green + 30) share++
        }
        owners[kind] = Math.round((share / Math.max(1, count)) * 1000) / 10
      }
    const reading = {
      stop,
      s: Math.round(place.s),
      speed: Math.round(place.speed * 10) / 10,
      dark: Math.round((count / mask.length) * 10000) / 100,
      owners,
    }
    report.push(reading)
    console.log(JSON.stringify(reading), `${Math.round((performance.now() - began) / 1000)}s`)
  }
} finally {
  await browser.close()
}
await writeFile(join(folder, 'report.json'), JSON.stringify(report, null, 2))
