import { chromium } from 'playwright-core'
import type { Settings } from '../src/game/world'
import { browserExecutable } from './browser'

interface Readout {
  quality: string
  scale: number
  steps: number
}

export interface FrameOptions {
  url: string
  seconds: number
  angle?: string
  uncapped?: boolean
  software?: boolean
  settle?: number
  hash?: string
  settings?: Partial<Settings>
}

function percentile(sorted: number[], fraction: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0
}

function middle(values: number[]) {
  return percentile(
    [...values].sort((a, b) => a - b),
    0.5,
  )
}

export async function measureFrames(quality: Settings['quality'], options: FrameOptions) {
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      ...(options.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
      ...(options.angle && !options.software ? [`--use-angle=${options.angle}`] : []),
      ...(options.uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
    ],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    await page.addInitScript(
      (settings) => {
        localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
        localStorage.setItem('slow-voyage-quality-chosen', 'yes')
        const intervals: number[] = []
        const calls: number[] = []
        const triangles: number[] = []
        let previous = 0
        const tick = (now: number) => {
          if (previous) intervals.push(now - previous)
          previous = now
          const scope = window as unknown as {
            voyage?: {
              renderer: {
                info: {
                  autoReset: boolean
                  render: { calls: number; triangles: number }
                  reset(): void
                }
              }
            }
          }
          const info = scope.voyage?.renderer.info
          if (info) {
            if (info.autoReset) info.autoReset = false
            else {
              calls.push(info.render.calls)
              triangles.push(info.render.triangles)
            }
            info.reset()
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
        Object.assign(window, {
          frameIntervals: intervals,
          frameCalls: calls,
          frameTriangles: triangles,
        })
      },
      { ...options.settings, quality },
    )
    await page.goto(`${options.url}${options.hash ? `#${options.hash}` : ''}`)
    await page.waitForFunction(() => 'voyage' in window, null, { timeout: 300000 })
    await page.evaluate(() => {
      const scope = window as unknown as {
        voyage: { easeQuality: () => void; quality: { step: () => null } }
      }
      scope.voyage.easeQuality = () => {}
      scope.voyage.quality.step = () => null
    })
    await page.locator('.intro .primary-button').click({ timeout: 300000 })
    await page.keyboard.press('y')
    await page.waitForFunction(() => Reflect.get(window, 'voyage')?.assistance === 'full')
    await page.waitForTimeout((options.settle ?? 6) * 1000)
    await page.evaluate(() => {
      const scope = window as unknown as Record<
        'frameIntervals' | 'frameCalls' | 'frameTriangles',
        number[]
      >
      scope.frameIntervals.length = 0
      scope.frameCalls.length = 0
      scope.frameTriangles.length = 0
    })
    await page.waitForTimeout(options.seconds * 1000)
    const result = await page.evaluate(() => {
      interface Node {
        visible: boolean
        isInstancedMesh?: boolean
        count?: number
        children: Node[]
      }
      const scope = window as unknown as {
        frameIntervals: number[]
        frameCalls: number[]
        frameTriangles: number[]
        voyage?: { frameBudget(): Readout; scene: Node }
      }
      const readout = scope.voyage?.frameBudget()
      const context = document.createElement('canvas').getContext('webgl2')
      const debug = context?.getExtension('WEBGL_debug_renderer_info')
      let instances = 0
      let batches = 0
      const count = (node: Node) => {
        if (!node.visible) return
        if (node.isInstancedMesh && node.count) {
          instances += node.count
          batches++
        }
        for (const child of node.children) count(child)
      }
      if (scope.voyage) count(scope.voyage.scene)
      return {
        intervals: scope.frameIntervals,
        calls: scope.frameCalls,
        triangles: scope.frameTriangles,
        instances,
        batches,
        readout: readout ? { ...readout } : null,
        renderer:
          context && debug ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : '',
      }
    })
    const sorted = result.intervals.sort((a, b) => a - b)
    return {
      quality,
      frames: sorted.length,
      median: percentile(sorted, 0.5),
      p95: percentile(sorted, 0.95),
      drawCalls: middle(result.calls),
      triangles: middle(result.triangles),
      instances: result.instances,
      instancedBatches: result.batches,
      readout: result.readout,
      renderer: result.renderer,
    }
  } finally {
    await browser.close()
  }
}

export type FrameRun = Awaited<ReturnType<typeof measureFrames>>

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const uncapped = flags.includes('--uncapped')
  const angle = flags.find((flag) => flag.startsWith('--angle='))?.slice(8)
  const seconds = Number(flags.find((flag) => /^\d+$/.test(flag)) ?? 20)
  const url = process.env.FRAME_URL ?? 'http://localhost:3002/'
  const software = flags.includes('--software')
  const settle = Number(flags.find((flag) => flag.startsWith('--settle='))?.slice(9) ?? 6)
  const qualities = (flags
    .find((flag) => flag.startsWith('--quality='))
    ?.slice(10)
    .split(',') ?? ['high', 'ultra']) as Settings['quality'][]
  console.log(`${seconds} s of autodrive at 1600x900, ${uncapped ? 'uncapped' : 'display paced'}`)
  for (const [index, quality] of qualities.entries()) {
    const run = await measureFrames(quality, { url, seconds, angle, uncapped, software, settle })
    if (index === 0) console.log(`renderer: ${run.renderer || 'unknown'}`)
    const readout = run.readout
      ? `, ended on ${run.readout.quality} at ${run.readout.scale.toFixed(2)}x, ${run.readout.steps} steps down`
      : ''
    console.log(
      `${quality.padEnd(5)} median ${run.median.toFixed(2)} ms, p95 ${run.p95.toFixed(2)} ms, ${run.frames} frames${readout}`,
    )
  }
}
