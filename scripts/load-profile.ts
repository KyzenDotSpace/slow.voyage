import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { browserExecutable } from './browser'
import { servePages } from './pages-serve'

export const networks = {
  none: null,
  cable: {
    latency: 40,
    downloadThroughput: 20_000_000 / 8,
    uploadThroughput: 5_000_000 / 8,
  },
  fast4g: {
    latency: 165,
    downloadThroughput: (9000 * 1024 * 0.9) / 8,
    uploadThroughput: (1500 * 1024 * 0.9) / 8,
  },
  slow4g: {
    latency: 562.5,
    downloadThroughput: (1600 * 1024 * 0.9) / 8,
    uploadThroughput: (750 * 1024 * 0.9) / 8,
  },
} as const

export type Network = keyof typeof networks

interface Fetched {
  url: string
  type: string
  start: number
  end: number
  bytes: number
  source: 'network' | 'cache' | 'worker'
}

const watcher = () => {
  const marks: Record<string, number> = {}
  const longTasks: { start: number; duration: number }[] = []
  Object.assign(window, { loadMarks: marks, loadLongTasks: longTasks })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      longTasks.push({ start: entry.startTime, duration: entry.duration })
  }).observe({ type: 'longtask', buffered: true })
  const check = () => {
    if (!marks.ready && document.querySelector('.intro.is-ready')) marks.ready = performance.now()
    if (!marks.driving && marks.pressed && document.querySelector('main.is-driving')) {
      marks.driving = performance.now()
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          marks.drivingFrame = performance.now()
        }),
      )
    }
  }
  new MutationObserver(check).observe(document, {
    subtree: true,
    attributes: true,
    childList: true,
    attributeFilter: ['class'],
  })
  addEventListener(
    'pointerdown',
    () => {
      marks.pressed ??= performance.now()
    },
    { capture: true },
  )
}

export async function profileLoad(options: {
  url: string
  network: Network
  cpu?: number
  width?: number
  height?: number
  ratio?: number
  drive?: number
  visits?: ('cold' | 'warm')[]
  filmstrip?: string
}) {
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  })
  try {
    const context = await browser.newContext({
      viewport: { width: options.width ?? 1600, height: options.height ?? 900 },
      deviceScaleFactor: options.ratio ?? 1,
    })
    await context.addInitScript(watcher)
    const runs = []
    for (const visit of options.visits ?? (['cold', 'warm'] as const)) {
      const page = await context.newPage()
      const client = await context.newCDPSession(page)
      await client.send('Network.enable')
      const throttle = networks[options.network]
      if (throttle)
        await client.send('Network.emulateNetworkConditions', { offline: false, ...throttle })
      if (options.cpu) await client.send('Emulation.setCPUThrottlingRate', { rate: options.cpu })
      const requests = new Map<string, Fetched>()
      let origin = 0
      client.on('Network.requestWillBeSent', (event) => {
        if (!origin) origin = event.timestamp
        requests.set(event.requestId, {
          url: event.request.url,
          type: event.type ?? '',
          start: event.timestamp,
          end: event.timestamp,
          bytes: 0,
          source: 'network',
        })
      })
      client.on('Network.responseReceived', (event) => {
        const entry = requests.get(event.requestId)
        if (!entry) return
        entry.type = event.type
        if (event.response.fromServiceWorker) entry.source = 'worker'
        else if (event.response.fromDiskCache || event.response.status === 304)
          entry.source = 'cache'
      })
      client.on('Network.loadingFinished', (event) => {
        const entry = requests.get(event.requestId)
        if (!entry) return
        entry.end = event.timestamp
        entry.bytes = event.encodedDataLength
      })
      const frames: { time: number; data: string }[] = []
      const filming = visit === 'cold' && options.filmstrip
      if (filming) {
        client.on('Page.screencastFrame', (frame) => {
          frames.push({ time: frame.metadata.timestamp ?? 0, data: frame.data })
          void client
            .send('Page.screencastFrameAck', { sessionId: frame.sessionId })
            .catch(() => {})
        })
        await client.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 70,
          maxWidth: 800,
          maxHeight: 450,
        })
      }
      const navigated = Date.now() / 1000
      await page.goto(options.url, { waitUntil: 'commit', timeout: 600000 })
      await page.waitForSelector('.intro.is-ready', { timeout: 600000 })
      await page.locator('.intro .primary-button').click({ timeout: 600000 })
      await page.waitForFunction(
        () => (window as unknown as { loadMarks: Record<string, number> }).loadMarks.drivingFrame,
        null,
        { timeout: 600000 },
      )
      if (filming) {
        await page.waitForTimeout(1000)
        await client.send('Page.stopScreencast')
        const folder = options.filmstrip ?? ''
        await mkdir(folder, { recursive: true })
        for (const frame of frames)
          await Bun.write(
            `${folder}/${String(Math.max(0, Math.round((frame.time - navigated) * 1000))).padStart(6, '0')}.jpg`,
            Buffer.from(frame.data, 'base64'),
          )
      }
      await page.waitForTimeout((options.drive ?? 10) * 1000)
      const result = await page.evaluate(() => {
        const scope = window as unknown as {
          loadMarks: Record<string, number>
          loadLongTasks: { start: number; duration: number }[]
        }
        const paint = performance.getEntriesByType('paint')
        return {
          marks: scope.loadMarks,
          firstPaint: paint.find((entry) => entry.name === 'first-paint')?.startTime ?? 0,
          firstContentfulPaint:
            paint.find((entry) => entry.name === 'first-contentful-paint')?.startTime ?? 0,
          longTasks: scope.loadLongTasks,
          heap: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
            ?.usedJSHeapSize,
        }
      })
      if (visit === 'cold')
        await page.evaluate(async () => {
          await Promise.race([
            navigator.serviceWorker?.ready,
            new Promise((resolve) => setTimeout(resolve, 15000)),
          ])
        })
      const pressed = result.marks.pressed ?? 0
      const fetched = [...requests.values()].map((entry) => ({
        ...entry,
        start: (entry.start - origin) * 1000,
        end: (entry.end - origin) * 1000,
      }))
      runs.push({
        visit,
        firstPaint: result.firstPaint,
        firstContentfulPaint: result.firstContentfulPaint,
        ready: result.marks.ready ?? 0,
        startToDriving: (result.marks.drivingFrame ?? 0) - pressed,
        longTasks: result.longTasks,
        startLongTasks: result.longTasks.filter(
          (task) => task.start >= pressed && task.start < pressed + 10000,
        ),
        loadLongTasks: result.longTasks.filter((task) => task.start < (result.marks.ready ?? 0)),
        heap: result.heap ?? 0,
        requests: fetched.sort((a, b) => a.start - b.start),
        bytes: fetched.reduce(
          (total, entry) => total + (entry.source === 'network' ? entry.bytes : 0),
          0,
        ),
        beforeReady: fetched
          .filter((entry) => entry.start <= (result.marks.ready ?? 0))
          .reduce((total, entry) => total + (entry.source === 'network' ? entry.bytes : 0), 0),
      })
      await page.close()
    }
    return runs
  } finally {
    await browser.close()
  }
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const port = Number(process.env.PROFILE_PORT ?? 3061)
  const server = servePages(process.env.PROFILE_ROOT ?? 'dist/client', port)
  const output = flags.find((flag) => flag.startsWith('--out='))?.slice(6)
  const list = (
    flags.find((flag) => flag.startsWith('--network='))?.slice(10) ?? 'none,fast4g,slow4g'
  ).split(',') as Network[]
  const all: Record<string, unknown> = {}
  try {
    for (const network of list) {
      const visits = flags
        .find((flag) => flag.startsWith('--visits='))
        ?.slice(9)
        .split(',') as ('cold' | 'warm')[] | undefined
      const filmstrip = flags.find((flag) => flag.startsWith('--filmstrip='))?.slice(12)
      const spot = flags.find((flag) => flag.startsWith('--spot='))?.slice(7)
      const cpu = Number(flags.find((flag) => flag.startsWith('--cpu='))?.slice(6) ?? 0)
      const runs = await profileLoad({
        cpu: cpu || undefined,
        url: `${server.url}${spot ? `#${spot}` : ''}`,
        network,
        visits,
        filmstrip: filmstrip ? `${filmstrip}/${network}` : undefined,
      })
      all[network] = runs
      for (const run of runs) {
        const stalls = (tasks: { duration: number }[]) =>
          `${tasks.length} over 50 ms, longest ${Math.round(Math.max(0, ...tasks.map((task) => task.duration)))} ms`
        console.log(
          `${network.padEnd(6)} ${run.visit}: paint ${Math.round(run.firstPaint)} ms, start ready ${Math.round(run.ready)} ms, start to driving ${Math.round(run.startToDriving)} ms, ${(run.bytes / 1048576).toFixed(2)} MB over network (${(run.beforeReady / 1048576).toFixed(2)} MB before ready), load stalls ${stalls(run.loadLongTasks)}, drive stalls ${stalls(run.startLongTasks)}`,
        )
      }
    }
  } finally {
    server.stop(true)
  }
  if (output) await Bun.write(output, JSON.stringify(all, null, 2))
}
