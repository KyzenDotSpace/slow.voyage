import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import type { Settings } from '../src/game/world'
import { browserExecutable } from './browser'

export const devices = {
  gpu: { width: 1600, height: 900, ratio: 1, cpu: 1, software: false },
  mid: {
    width: 1280,
    height: 720,
    ratio: 1,
    cpu: 3,
    software: false,
    renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  low: { width: 960, height: 540, ratio: 1, cpu: 6, software: false },
  software: { width: 1280, height: 720, ratio: 1, cpu: 1, software: true },
} as const

export type Device = keyof typeof devices

const percentile = (sorted: number[], fraction: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0

const watcher = () => {
  interface Texture {
    image?: { width?: number; height?: number }
    mipmaps?: unknown[]
    isTexture?: boolean
  }
  interface Node {
    material?: Record<string, unknown> | Record<string, unknown>[]
    children: Node[]
  }
  interface Voyage {
    started: boolean
    settings: { quality: string }
    renderScale?: number
    scaleApplied?: number
    cinemaBlocked: boolean
    ultra: { scale: number; occlusion: { enabled: boolean } } | null
    cinema: { scale: number; finish: number } | null
    sun: { shadow: { mapSize: { x: number }; camera: { right: number }; bias: number } }
    terrain: { quality: string }
    scene: Node & { fog?: { density?: number } }
    renderer: {
      getPixelRatio(): number
      info: {
        autoReset: boolean
        render: { calls: number; triangles: number }
        memory: { geometries: number; textures: number }
        programs?: unknown[]
        reset(): void
      }
    }
  }
  const log: { time: number; look: string }[] = []
  const intervals: number[] = []
  const calls: number[] = []
  const triangles: number[] = []
  const longTasks: { start: number; duration: number }[] = []
  let recording = false
  let previous = 0
  let shown = ''
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      longTasks.push({ start: entry.startTime, duration: entry.duration })
  }).observe({ type: 'longtask', buffered: true })
  const look = (voyage: Voyage) => {
    const shadow = voyage.sun.shadow
    const pipeline = voyage.ultra
      ? `ultra ${voyage.ultra.scale.toFixed(2)}${voyage.ultra.occlusion.enabled ? '' : ' no-ao'}`
      : voyage.cinema
        ? `cinema ${voyage.cinema.scale.toFixed(2)}${voyage.cinemaBlocked ? ' bare' : ''} finish ${voyage.cinema.finish.toFixed(1)}`
        : 'plain'
    return `${voyage.settings.quality} | ${pipeline} | ratio ${voyage.renderer.getPixelRatio().toFixed(2)} scale ${voyage.scaleApplied ?? voyage.renderScale} | shadow ${shadow.mapSize.x} span ${(shadow.camera.right * 2).toFixed(0)} | terrain ${voyage.terrain.quality} | fog ${(voyage.scene.fog?.density ?? 0).toFixed(5)}`
  }
  const textureBytes = (voyage: Voyage) => {
    const seen = new Set<Texture>()
    let bytes = 0
    const visit = (node: Node) => {
      const materials = Array.isArray(node.material)
        ? node.material
        : node.material
          ? [node.material]
          : []
      for (const material of materials)
        for (const value of Object.values(material)) {
          const texture = value as Texture | null
          if (!texture?.isTexture || seen.has(texture)) continue
          seen.add(texture)
          const width = texture.image?.width ?? 0
          const height = texture.image?.height ?? 0
          bytes += width * height * 4 * (4 / 3)
        }
      for (const child of node.children) visit(child)
    }
    visit(voyage.scene)
    return bytes
  }
  const tick = (now: number) => {
    const voyage = (window as unknown as { voyage?: Voyage }).voyage
    if (voyage) {
      const info = voyage.renderer.info
      if (recording) {
        if (previous) intervals.push(now - previous)
        if (!info.autoReset) {
          calls.push(info.render.calls)
          triangles.push(info.render.triangles)
        }
      }
      info.autoReset = false
      info.reset()
      if (voyage.started) {
        const current = look(voyage)
        if (current !== shown) {
          shown = current
          log.push({ time: now, look: current })
        }
      }
    }
    previous = now
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  Object.assign(window, {
    driveProfile: {
      begin() {
        recording = true
        intervals.length = calls.length = triangles.length = 0
      },
      read() {
        const voyage = (window as unknown as { voyage: Voyage }).voyage
        const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
        return {
          tier: localStorage.getItem('slow-voyage-device'),
          intervals,
          calls,
          triangles,
          log,
          longTasks,
          textures: voyage.renderer.info.memory.textures,
          geometries: voyage.renderer.info.memory.geometries,
          programs: voyage.renderer.info.programs?.length ?? 0,
          textureBytes: textureBytes(voyage),
          heap: memory?.usedJSHeapSize ?? 0,
        }
      },
    },
  })
}

export async function profileDrive(options: {
  url: string
  device: Device
  landscape: Settings['landscape']
  seconds: number
  settle?: number
  settings?: Partial<Settings>
  video?: string
  clip?: number
  seed?: number
  cpu?: number
}) {
  const device = { ...devices[options.device], ...(options.cpu ? { cpu: options.cpu } : {}) }
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--disable-gpu-vsync',
      '--disable-frame-rate-limit',
      ...(device.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
    ],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.ratio,
    })
    await page.addInitScript(
      (settings) => {
        const saved = JSON.parse(localStorage.getItem('slow-voyage-settings') ?? '{}')
        localStorage.setItem('slow-voyage-settings', JSON.stringify({ ...saved, ...settings }))
        if (settings.quality) localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      },
      { landscape: options.landscape, ...options.settings },
    )
    await page.addInitScript(watcher)
    if ('renderer' in device)
      await page.addInitScript((renderer) => {
        const read = WebGL2RenderingContext.prototype.getParameter
        WebGL2RenderingContext.prototype.getParameter = function (name: number) {
          return name === 0x9246 ? renderer : read.call(this, name)
        }
      }, device.renderer)
    const client = await page.context().newCDPSession(page)
    if (device.cpu > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: device.cpu })
    const opened = performance.now()
    const note = (stage: string) =>
      console.error(
        `  ${options.device} ${options.landscape}: ${stage} after ${Math.round((performance.now() - opened) / 1000)} s`,
      )
    page.on('pageerror', (error) => console.error(`  page error: ${error.message}`))
    await page.goto(`${options.url}#${options.landscape}-${options.seed ?? 42}@0.0`, {
      timeout: 300000,
      waitUntil: 'commit',
    })
    note('opened')
    await page.waitForSelector('.intro.is-ready', { timeout: 300000 })
    note('ready')
    const loaded = performance.now() - opened
    const pressed = await page.evaluate(() => performance.now())
    await page.locator('.intro .primary-button').click({ timeout: 120000 })
    await page.keyboard.press('y')
    await page.waitForFunction(
      () => {
        const voyage = (
          window as unknown as {
            voyage: { started: boolean; assistance: string; setAssistance(mode: string): void }
          }
        ).voyage
        if (voyage.started && voyage.assistance !== 'full') voyage.setAssistance('full')
        return voyage.assistance === 'full'
      },
      null,
      { timeout: 120000 },
    )
    note('driving')
    await page.waitForTimeout((options.settle ?? 4) * 1000)
    const frames: { data: string; time: number }[] = []
    if (options.video) {
      client.on('Page.screencastFrame', (frame) => {
        frames.push({ data: frame.data, time: frame.metadata.timestamp ?? 0 })
        void client.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
      })
      await client.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 80,
        maxWidth: device.width,
        maxHeight: device.height,
      })
    }
    await page.evaluate(() =>
      (window as unknown as { driveProfile: { begin(): void } }).driveProfile.begin(),
    )
    const clip = Math.min(options.clip ?? options.seconds, options.seconds)
    await page.waitForTimeout(clip * 1000)
    if (options.video) await client.send('Page.stopScreencast')
    await page.waitForTimeout((options.seconds - clip) * 1000)
    const result = await page.evaluate(() =>
      (
        window as unknown as {
          driveProfile: {
            read(): {
              tier: string | null
              intervals: number[]
              calls: number[]
              triangles: number[]
              log: { time: number; look: string }[]
              longTasks: { start: number; duration: number }[]
              textures: number
              geometries: number
              programs: number
              textureBytes: number
              heap: number
            }
          }
        }
      ).driveProfile.read(),
    )
    if (options.video && frames.length > 1) await encode(frames, options.video)
    const sorted = [...result.intervals].sort((a, b) => a - b)
    const middle = (values: number[]) =>
      percentile(
        [...values].sort((a, b) => a - b),
        0.5,
      )
    const startLog = result.log[0]?.time ?? pressed
    return {
      device: options.device,
      landscape: options.landscape,
      tier: result.tier,
      loaded,
      frames: sorted.length,
      median: percentile(sorted, 0.5),
      p95: percentile(sorted, 0.95),
      drawCalls: middle(result.calls),
      triangles: middle(result.triangles),
      textures: result.textures,
      geometries: result.geometries,
      programs: result.programs,
      textureMegabytes: result.textureBytes / 1048576,
      heapMegabytes: result.heap / 1048576,
      startStalls: result.longTasks.filter(
        (task) => task.start >= pressed && task.start < pressed + 10000,
      ),
      changes: result.log.map((entry) => ({
        seconds: (entry.time - startLog) / 1000,
        look: entry.look,
      })),
    }
  } finally {
    await browser.close()
  }
}

async function encode(frames: { data: string; time: number }[], output: string) {
  const folder = `${output}.frames`
  await mkdir(folder, { recursive: true })
  const lines: string[] = []
  for (const [index, frame] of frames.entries()) {
    const name = `${String(index).padStart(5, '0')}.jpg`
    await Bun.write(`${folder}/${name}`, Buffer.from(frame.data, 'base64'))
    const next = frames[index + 1]
    lines.push(
      `file '${name}'`,
      `duration ${Math.max(0.001, (next ? next.time : frame.time + 1 / 30) - frame.time).toFixed(4)}`,
    )
  }
  await Bun.write(`${folder}/list.txt`, lines.join('\n'))
  const ffmpeg = Bun.spawn(
    [
      'ffmpeg',
      '-y',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      `${folder}/list.txt`,
      '-vf',
      'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '23',
      output,
    ],
    { stdout: 'inherit', stderr: 'inherit' },
  )
  if ((await ffmpeg.exited) !== 0) throw new Error('Video encoding failed')
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const url = process.env.FRAME_URL ?? 'http://127.0.0.1:3061/'
  const seconds = Number(value('seconds') ?? 60)
  const landscapes = (value('landscape') ?? 'forest,alpine,jungle').split(
    ',',
  ) as Settings['landscape'][]
  const list = (value('device') ?? 'gpu,low,software').split(',') as Device[]
  const output = value('out')
  const quality = value('quality') as Settings['quality'] | undefined
  const video = value('video')
  const clip = value('clip')
  const runs = []
  for (const device of list)
    for (const landscape of landscapes) {
      const run = await profileDrive({
        url,
        device,
        landscape,
        seconds,
        video: video ? `${video}-${device}-${landscape}.mp4` : undefined,
        clip: clip ? Number(clip) : undefined,
        settings: quality ? { quality } : undefined,
        cpu: value('cpu') ? Number(value('cpu')) : undefined,
      })
      runs.push(run)
      const stalls = run.startStalls
      console.log(
        `${device.padEnd(8)} ${landscape.padEnd(8)} tier ${run.tier}, median ${run.median.toFixed(1)} ms, p95 ${run.p95.toFixed(1)} ms, ${run.drawCalls} calls, ${(run.triangles / 1e6).toFixed(2)} M tris, ${run.textures} textures (${run.textureMegabytes.toFixed(0)} MB scene), heap ${run.heapMegabytes.toFixed(0)} MB, ${run.programs} programs, start stalls ${stalls.length} (longest ${Math.round(Math.max(0, ...stalls.map((task) => task.duration)))} ms), ${run.changes.length - 1} quality changes`,
      )
      for (const change of run.changes)
        console.log(`    ${change.seconds.toFixed(1).padStart(6)} s  ${change.look}`)
    }
  if (output) await Bun.write(output, JSON.stringify(runs, null, 2))
}
