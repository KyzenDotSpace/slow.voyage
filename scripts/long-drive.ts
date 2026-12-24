import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import type { Settings } from '../src/game/world'
import { browserExecutable } from './browser'

const flags = process.argv.slice(2)
const value = (name: string) =>
  flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
const url = process.env.FRAME_URL ?? 'http://localhost:3002/'
const every = Number(value('every') ?? 5) * 1000
const label = value('label') ?? 'run'
const startKm = Number(value('from') ?? 0)
const size = (value('size') ?? '1280x720').split('x').map(Number)
const plans = (value('runs') ?? 'low:60,ultra:60').split(',').map((run) => {
  const [quality, km, mode] = run.split(':')
  return {
    quality: (quality ?? 'low') as Settings['quality'],
    distance: Number(km ?? 60) * 1000,
    unbounded: mode === 'unbounded',
  }
})
type Plan = (typeof plans)[number]
const step = 1000 / Number(value('fps') ?? 30)
const stride = 200

interface Sample {
  km: number
  geometries: number
  textures: number
  calls: number
  triangles: number
  tiles: number
  building: number
  ground: number
  groves: number
  objects: number
  heap: number
}

interface Stage {
  gc?: () => void
  pump(frames: number): Promise<void>
  voyage: {
    easeQuality: () => void
    paused: boolean
    setPaused(paused: boolean): void
    physics: { s: number }
    travelTo(s: number): void
    renderer: {
      info: {
        autoReset: boolean
        reset(): void
        memory: { geometries: number; textures: number }
        render: { calls: number; triangles: number }
      }
    }
    scene: { traverse(visit: (object: unknown) => void): void }
    terrain: {
      wallAt: () => number
      tiles: Map<number, unknown>
      builds: Map<number, unknown>
      retired: unknown[]
      open: { field: { held: number; rear: number } }
      scenery: { field: { held: number } }
    }
  }
}

async function open(plan: Plan) {
  const { quality } = plan
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--enable-precise-memory-info',
      '--js-flags=--expose-gc',
      `--use-angle=${process.platform === 'darwin' ? 'metal' : 'vulkan'}`,
    ],
  })
  const page = await browser.newPage({
    viewport: { width: size[0] ?? 1280, height: size[1] ?? 720 },
  })
  await page.addInitScript(
    ({ quality, step }) => {
      localStorage.setItem(
        'slow-voyage-settings',
        JSON.stringify({ quality, volume: 0, cruiseSpeed: 45, vehicle: 'supercar' }),
      )
      localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      const native = window.requestAnimationFrame.bind(window)
      const queue: FrameRequestCallback[] = []
      let manual = false
      let clock = 0
      window.requestAnimationFrame = (callback) => {
        if (manual) return queue.push(callback)
        return native((now) => {
          if (manual) return queue.push(callback)
          clock = now
          return callback(now)
        })
      }
      const channel = new MessageChannel()
      const breathe = () =>
        new Promise<void>((resolve) => {
          channel.port1.onmessage = () => resolve()
          channel.port2.postMessage(null)
        })
      Object.assign(window, {
        pump: async (frames: number) => {
          manual = true
          for (let frame = 0; frame < frames; frame++) {
            clock += step
            for (const callback of queue.splice(0)) callback(clock)
            if (frame % 4 === 3) await breathe()
          }
        },
      })
    },
    { quality, step },
  )
  await page.goto(url)
  await page.waitForFunction(() => 'voyage' in window, null, { timeout: 120000 })
  await page.evaluate(() => {
    ;(window as unknown as Stage).voyage.easeQuality = () => {}
  })
  await page.locator('.intro .primary-button').click({ timeout: 120000 })
  if (startKm > 0)
    await page.evaluate((s) => (window as unknown as Stage).voyage.travelTo(s), startKm * 1000)
  await page.keyboard.press('y')
  await page.waitForSelector('[data-assistance="full"]')
  await page.waitForTimeout(3000)
  await page.evaluate((unbounded) => {
    const stage = window as unknown as Stage
    if (unbounded) {
      stage.voyage.terrain.wallAt = () => Number.NEGATIVE_INFINITY
      stage.voyage.terrain.open.field.rear = 1
    }
    return stage.pump(0)
  }, plan.unbounded)
  return { plan, browser, page }
}

async function drive({ plan, browser, page }: Awaited<ReturnType<typeof open>>) {
  const { quality, distance } = plan
  const name = plan.unbounded ? `${quality} without retiring` : quality
  try {
    const start = await page.evaluate(() => (window as unknown as Stage).voyage.physics.s)
    await page.evaluate(() => (window as unknown as Stage).pump(4))
    const samples: Sample[] = []
    const began = Date.now()
    let frames = 0
    for (let mark = 0; mark <= distance; mark += every) {
      for (;;) {
        const s = await page.evaluate(() => (window as unknown as Stage).voyage.physics.s)
        if (s >= start + mark) break
        await page.evaluate((count) => {
          const stage = window as unknown as Stage
          if (stage.voyage.paused) stage.voyage.setPaused(false)
          return stage.pump(count)
        }, stride)
        frames += stride
      }
      const sample = await page.evaluate(async () => {
        const stage = window as unknown as Stage
        const { voyage } = stage
        const info = voyage.renderer.info
        info.autoReset = false
        info.reset()
        await stage.pump(1)
        const calls = info.render.calls
        const triangles = info.render.triangles
        info.autoReset = true
        let objects = 0
        voyage.scene.traverse(() => {
          objects++
        })
        stage.gc?.()
        const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
        return {
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          calls,
          triangles,
          tiles: voyage.terrain.tiles.size,
          building: voyage.terrain.builds.size + voyage.terrain.retired.length,
          ground: voyage.terrain.open.field.held,
          groves: voyage.terrain.scenery.field.held,
          objects,
          heap: Math.round((memory?.usedJSHeapSize ?? 0) / 1048576),
        }
      })
      samples.push({ km: Math.round(mark / 1000), ...sample })
      const latest = samples[samples.length - 1]
      if (latest) console.log(`${name} ${JSON.stringify(latest)}`)
    }
    return {
      name,
      distance,
      seconds: Math.round((Date.now() - began) / 1000),
      frames,
      samples,
    }
  } finally {
    await browser.close()
  }
}

const stages = await Promise.all(plans.map(open))
const runs = []
for (const stage of stages) runs.push(await drive(stage))
await mkdir('.review/stream', { recursive: true })
await writeFile(`.review/stream/long-drive-${label}.json`, JSON.stringify(runs, null, 2))
for (const run of runs) {
  console.log(
    `\n${run.name}: ${run.distance / 1000} km in ${run.frames} frames of ${step.toFixed(1)} ms, ${run.seconds} s of wall time`,
  )
  console.table(run.samples)
}
