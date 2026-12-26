import { createHash, X509Certificate } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { type CDPSession, chromium } from 'playwright-core'
import { browserExecutable } from './browser'
import { installFrameLab, type Reflection } from './frame-cpu-page'
import { networks } from './load-profile'
import {
  realClock,
  type Spell,
  type StartOptions,
  type StartRecord,
  watchStart,
} from './start-line-page'

const folder = '.review/start-line'
const memoryFile = '.review/frame-cpu/reflections.json'
const packed = /\.(html|js|css|json|svg|webmanifest|txt|glb)$/
const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  avif: 'image/avif',
  webp: 'image/webp',
  woff2: 'font/woff2',
  glb: 'model/gltf-binary',
}

export interface Request {
  path: string
  start: number
  end: number
  bytes: number
  from: 'network' | 'cache' | 'worker'
}

export interface Visit {
  record: StartRecord
  requests: Request[]
  thread: Record<string, number>
  decodes: Spell[]
  scripts: Spell[]
  drive: Spell[]
}

export function middle(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] ?? 0
}

export function chainDepth(requests: readonly Pick<Request, 'start' | 'end'>[]) {
  const depths: number[] = []
  const ordered = [...requests].sort((a, b) => a.start - b.start)
  for (const [index, request] of ordered.entries()) {
    let depth = 1
    for (let before = 0; before < index; before++)
      if ((ordered[before]?.end ?? 0) <= request.start)
        depth = Math.max(depth, (depths[before] ?? 0) + 1)
    depths.push(depth)
  }
  return Math.max(0, ...depths)
}

export function busyWithin(spells: readonly Spell[], from: number, to: number) {
  let total = 0
  let reached = from
  for (const { start, end } of [...spells].sort((a, b) => a.start - b.start)) {
    const begin = Math.max(start, reached)
    const finish = Math.min(end, to)
    if (finish <= begin) continue
    total += finish - begin
    reached = finish
  }
  return total
}

async function certificate() {
  const key = join(folder, 'key.pem')
  const cert = join(folder, 'cert.pem')
  if (!existsSync(cert)) {
    await mkdir(folder, { recursive: true })
    const made = Bun.spawnSync(
      `openssl req -x509 -newkey rsa:2048 -nodes -keyout ${key} -out ${cert} -days 3650 -subj /CN=localhost -addext subjectAltName=DNS:localhost`.split(
        ' ',
      ),
    )
    if (made.exitCode) throw new Error(made.stderr.toString())
  }
  return { key: Bun.file(key), cert: Bun.file(cert) }
}

async function trustedPin() {
  const { publicKey } = new X509Certificate(await Bun.file(join(folder, 'cert.pem')).text())
  return createHash('sha256')
    .update(new Uint8Array(publicKey.export({ type: 'spki', format: 'der' })))
    .digest('base64')
}

const zipped = new Map<string, Uint8Array<ArrayBuffer>>()

async function serve(root: string) {
  return Bun.serve({
    port: 0,
    hostname: 'localhost',
    tls: await certificate(),
    http2: true,
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const name = path.endsWith('/') ? `${path}index.html` : path
      const file = Bun.file(`${root}${name}`)
      if (!(await file.exists())) return new Response('missing', { status: 404 })
      const headers = new Headers({
        'content-type': types[name.split('.').pop() ?? ''] ?? 'application/octet-stream',
        'cache-control': 'max-age=600',
      })
      if (!packed.test(name)) return new Response(file, { headers })
      const key = `${root}${name}`
      let body = zipped.get(key)
      if (!body) {
        body = new Uint8Array(gzipSync(new Uint8Array(await file.arrayBuffer()), { level: 6 }))
        zipped.set(key, body)
      }
      headers.set('content-encoding', 'gzip')
      return new Response(body, { headers })
    },
  })
}

async function warmServer(root: string) {
  for (const name of new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true })) {
    const key = `${root}/${name}`
    if (packed.test(name) && !zipped.has(key))
      zipped.set(
        key,
        new Uint8Array(gzipSync(new Uint8Array(await Bun.file(key).arrayBuffer()), { level: 6 })),
      )
  }
}

interface TraceEvent {
  name: string
  ph: string
  ts: number
  dur?: number
  pid: number
  tid: number
  args?: { data?: { url?: string; name?: string }; name?: string }
}

async function traced(client: CDPSession) {
  const events: TraceEvent[] = []
  client.on('Tracing.dataCollected', ({ value }) => {
    events.push(...(value as unknown as TraceEvent[]))
  })
  const finished = new Promise<void>((resolve) =>
    client.once('Tracing.tracingComplete', () => resolve()),
  )
  await client.send('Tracing.end')
  await finished
  return events
}

const wanted: Record<string, string> = {
  EvaluateScript: 'script evaluation',
  'v8.evaluateModule': 'module evaluation',
  'v8.compile': 'script compile',
  'v8.compileModule': 'module compile',
  'v8.produceCache': 'code cache',
  MinorGC: 'garbage',
  MajorGC: 'garbage',
  V8GCScavenger: 'garbage',
  Layout: 'layout',
  UpdateLayoutTree: 'style',
  Paint: 'paint',
  ParseHTML: 'page parsing',
}

function readTrace(events: TraceEvent[], navigated: number, ready: number, driving: number) {
  const main = events.find(
    (event) =>
      event.name === 'thread_name' &&
      event.args?.name === 'CrRendererMain' &&
      events.some(
        (other) =>
          other.pid === event.pid && other.tid === event.tid && other.name === 'EvaluateScript',
      ),
  )
  const thread: Record<string, number> = {}
  const decodes: Spell[] = []
  const scripts: Spell[] = []
  const drive: Spell[] = []
  for (const event of events) {
    if (event.ph !== 'X' || event.pid !== main?.pid) continue
    const start = event.ts / 1000 - navigated
    const spent = (event.dur ?? 0) / 1000
    if (event.name === 'RunTask' && event.tid === main.tid && start > driving)
      drive.push({ name: 'task', start: start - driving, end: start - driving + spent })
    if (start < 0 || start > ready) continue
    if (event.name === 'ImageDecodeTask' || event.name === 'Decode Image')
      decodes.push({ name: event.name, start, end: start + spent })
    if (event.tid !== main.tid) continue
    const part = wanted[event.name]
    if (!part) continue
    thread[part] = (thread[part] ?? 0) + spent
    if (/evaluateModule|EvaluateScript/.test(event.name))
      scripts.push({
        name: `${event.name} ${event.args?.data?.url?.split('/').pop() ?? ''}`,
        start,
        end: start + spent,
      })
  }
  return { thread, decodes, scripts, drive }
}

interface Setup {
  root: string
  landscape: string
  visits: ('first' | 'warm')[]
  options: Omit<StartOptions, 'settings'>
  profile?: string
  shots?: string
  drive?: number
}

let memory: Record<string, Reflection> | null = null

async function scorer() {
  const built = await Bun.build({
    entrypoints: [new URL('../src/game/device-tier.ts', import.meta.url).pathname],
    format: 'esm',
    target: 'browser',
  })
  const code = await built.outputs[0]?.text()
  return `import('data:text/javascript;base64,${Buffer.from(code ?? '').toString('base64')}').then(({ benchmarkCpu }) => Math.max(...Array.from({ length: 5 }, () => benchmarkCpu())))`
}

export async function startOnce(setup: Setup) {
  memory ??= existsSync(memoryFile) ? await Bun.file(memoryFile).json() : {}
  const known = memory ?? {}
  await mkdir(folder, { recursive: true })
  const place = await mkdtemp(join(folder, 'visitor-'))
  const server = await serve(setup.root)
  const url = `https://localhost:${server.port}/`
  const visits: Partial<Record<'first' | 'warm', Visit>> = {}
  try {
    for (const visit of ['first', 'warm'] as const) {
      if (!setup.visits.includes(visit) && visit === 'warm') continue
      const context = await chromium.launchPersistentContext(place, {
        executablePath: browserExecutable(),
        headless: true,
        viewport: { width: 1600, height: 900 },
        args: [
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
          `--ignore-certificate-errors-spki-list=${await trustedPin()}`,
          '--autoplay-policy=no-user-gesture-required',
          '--mute-audio',
        ],
      })
      try {
        const page = context.pages()[0] ?? (await context.newPage())
        page.setDefaultTimeout(600000)
        const lab = {
          proof: 0,
          dump: -1,
          garbage: false,
          drawn: false,
          reflections: known,
        }
        const settings = { landscape: setup.landscape, daylight: 'day', weather: 'clear' }
        const watch = `(${watchStart})(${JSON.stringify({ ...setup.options, settings })})`
        await page.addInitScript(
          setup.options.gl === 'silent'
            ? `${realClock(`(${installFrameLab})(${JSON.stringify(lab)})`)};${watch}`
            : watch,
        )
        const client = await context.newCDPSession(page)
        await client.send('Network.enable')
        await client.send('Network.emulateNetworkConditions', {
          offline: false,
          ...networks.cable,
        })
        const requests = new Map<string, Request>()
        client.on('Network.requestWillBeSent', (event) => {
          if (!event.request.url.startsWith(url)) return
          requests.set(event.requestId, {
            path: new URL(event.request.url).pathname,
            start: event.timestamp * 1000,
            end: Number.POSITIVE_INFINITY,
            bytes: 0,
            from: 'network',
          })
        })
        client.on('Network.responseReceived', (event) => {
          const entry = requests.get(event.requestId)
          if (!entry) return
          if (event.response.fromServiceWorker) entry.from = 'worker'
          else if (event.response.fromDiskCache) entry.from = 'cache'
        })
        client.on('Network.requestServedFromCache', (event) => {
          const entry = requests.get(event.requestId)
          if (entry) entry.from = 'cache'
        })
        client.on('Network.loadingFinished', (event) => {
          const entry = requests.get(event.requestId)
          if (!entry) return
          entry.end = event.timestamp * 1000
          entry.bytes = event.encodedDataLength
        })
        if (setup.profile) {
          await client.send('Profiler.enable')
          await client.send('Profiler.setSamplingInterval', { interval: 200 })
          await client.send('Profiler.start')
        } else
          await client.send('Tracing.start', {
            transferMode: 'ReportEvents',
            traceConfig: {
              includedCategories: [
                'devtools.timeline',
                'disabled-by-default-devtools.timeline',
                'v8',
                'blink.user_timing',
                '__metadata',
              ],
            },
          })
        await page.goto(url, { waitUntil: 'commit' })
        await page.waitForFunction(
          () => (window as unknown as { startLine: StartRecord }).startLine.marks['driving frame'],
          null,
          { polling: 250 },
        )
        const record = (await page.evaluate(
          () => (window as unknown as { startLine: StartRecord }).startLine,
        )) as StartRecord
        if (setup.drive) await page.waitForTimeout(setup.drive * 1000)
        if (setup.profile) {
          const { profile } = await client.send('Profiler.stop')
          await Bun.write(
            `${setup.profile}-${setup.landscape}-${visit}.cpuprofile`,
            JSON.stringify({
              ...profile,
              ready: record.marks.ready,
              zero: await page.evaluate(() => performance.timeOrigin),
            }),
          )
        }
        const events = setup.profile ? [] : await traced(client)
        const all = [...requests.values()]
          .filter(({ path }) => /\.\w+$|\/$/.test(path))
          .sort((a, b) => a.start - b.start)
        const origin = all[0]?.start ?? 0
        const ready = record.marks.ready ?? 0
        const parted = readTrace(events, origin, ready, record.marks['driving frame'] ?? ready)
        visits[visit] = {
          record,
          requests: all.map((entry) => ({
            ...entry,
            start: entry.start - origin,
            end: entry.end - origin,
          })),
          ...parted,
        }
        if (setup.shots)
          await page.screenshot({
            path: `${setup.shots}/${setup.landscape}-${visit}.png`,
          })
        if (visit === 'first' && setup.visits.includes('warm')) {
          await page.waitForFunction(
            async () => {
              if (!navigator.serviceWorker.controller) return false
              const loaded = performance
                .getEntriesByType('resource')
                .map((entry) => new URL(entry.name))
                .filter((address) => address.pathname.startsWith('/assets/'))
              const held = await Promise.all(
                loaded.map((address) => caches.match(address.pathname)),
              )
              return held.every(Boolean)
            },
            null,
            { polling: 1000, timeout: 90000 },
          )
          await page.waitForTimeout(3000)
        }
        const learned =
          setup.options.gl === 'silent'
            ? ((await page.evaluate(
                () => (window as unknown as { frameLab: { learned: object } }).frameLab.learned,
              )) as Record<string, Reflection>)
            : {}
        if (Object.keys(learned).length) {
          Object.assign(known, learned)
          await mkdir('.review/frame-cpu', { recursive: true })
          await Bun.write(memoryFile, JSON.stringify(known))
        }
        await page.goto('about:blank')
        await page.waitForTimeout(500)
        record.score = (await page.evaluate(await scorer())) as number
      } finally {
        await context.close()
      }
    }
    return visits
  } finally {
    server.stop(true)
    await rm(place, { recursive: true, force: true })
  }
}

export function summary({ record, requests, thread, decodes, scripts, drive }: Visit) {
  const ready = record.marks.ready ?? 0
  const before = requests.filter((request) => request.end <= ready)
  const network = before.filter((request) => request.from === 'network')
  const spent = (name: string) =>
    record.spells
      .filter((spell) => spell.name === name && spell.start < ready)
      .reduce((sum, spell) => sum + spell.end - spell.start, 0)
  const asked = record.programs.filter((program) => program.asked && program.asked < ready)
  const long = record.long.filter((task) => task.start < ready)
  const names = [...new Set(record.spells.map((spell) => spell.name))]
  const once = network.filter(
    ({ path }, index) => network.findIndex((other) => other.path === path) === index,
  )
  return {
    'processor score': record.score,
    ...Object.fromEntries(Object.entries(record.marks).map(([name, at]) => [`at ${name}`, at])),
    'requests before ready': before.length,
    'files over network before ready': once.length,
    'kB over network before ready': network.reduce((sum, { bytes }) => sum + bytes, 0) / 1000,
    'request chain depth': chainDepth(once),
    'last request ends': Math.max(0, ...before.map((request) => request.end)),
    'thread busy in long tasks': busyWithin(long, 0, ready),
    'long tasks': long.length,
    'longest task': Math.max(0, ...long.map((task) => task.end - task.start)),
    'programs before ready': asked.length,
    'programs drawn before ready': asked.filter(({ drawn }) => drawn && drawn < ready).length,
    'programs drawn in the first moments': asked.filter(({ drawn }) => drawn).length,
    'blocked on programs': asked.reduce((sum, program) => sum + program.waited, 0),
    'last program linked': Math.max(0, ...asked.map((program) => program.linked)),
    'texture uploads': record.uploads.count,
    'texture upload time': record.uploads.spent,
    'picture decode threads': decodes.reduce((sum, { start, end }) => sum + end - start, 0),
    ...(drive.length
      ? {
          'drive longest task': Math.max(...drive.map(({ start, end }) => end - start)),
          ...Object.fromEntries(
            [8, 16.7, 33, 50].map((limit) => [
              `drive tasks over ${limit}`,
              drive.filter(({ start, end }) => end - start > limit).length,
            ]),
          ),
        }
      : {}),
    'module evaluation': scripts.reduce((sum, { start, end }) => sum + end - start, 0),
    ...Object.fromEntries(Object.entries(thread).map(([name, time]) => [`thread ${name}`, time])),
    ...Object.fromEntries(names.map((name) => [`step ${name}`, spent(name)])),
  } as Record<string, number>
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const list = (name: string, fallback: string) => (value(name) ?? fallback).split(',')
  const roots = list('root', 'dist/client')
  const landscapes = list('landscape', 'alpine,fjord,forest,jungle')
  const rounds = Number(value('rounds') ?? 3)
  const visits = list('visits', 'first,warm') as Setup['visits']
  const options = {
    gl: value('gl') === 'software' ? ('software' as const) : ('silent' as const),
    link: Number(value('link') ?? 0),
    lanes: Number(value('link-lanes') ?? 4),
  }
  const output = value('out') ?? `${folder}/runs.json`
  const done: {
    root: string
    landscape: string
    round: number
    visits: Awaited<ReturnType<typeof startOnce>>
  }[] = []
  for (const root of roots) await warmServer(root)
  for (const landscape of landscapes)
    for (let round = 0; round < rounds; round++)
      for (const root of roots) {
        const run = await startOnce({
          root,
          landscape,
          visits,
          options,
          profile: value('profile'),
          shots: value('shots'),
          drive: Number(value('drive') ?? 0),
        })
        done.push({ root, landscape, round, visits: run })
        for (const [visit, result] of Object.entries(run)) {
          const { marks, errors } = result.record
          console.log(
            `${root} ${landscape} ${round + 1} ${visit}: ready ${Math.round(marks.ready ?? 0)} ms, driving frame ${Math.round(marks['driving frame'] ?? 0)} ms${errors.length ? `, errors ${[...new Set(errors)].slice(0, 3).join(' | ')}` : ''}`,
          )
        }
        await Bun.write(output, JSON.stringify(done))
      }
  for (const landscape of landscapes)
    for (const visit of visits) {
      const tables = roots.map((root) => {
        const runs = done
          .filter((run) => run.root === root && run.landscape === landscape)
          .flatMap((run) => (run.visits[visit] ? [summary(run.visits[visit])] : []))
        const keys = [...new Set(runs.flatMap((run) => Object.keys(run)))]
        return Object.fromEntries(
          keys.map((key) => [key, middle(runs.map((run) => run[key] ?? 0))]),
        )
      })
      console.log(`\n${landscape}, ${visit} visit, middle of ${rounds}: ${roots.join(' | ')}`)
      const keys = [...new Set(tables.flatMap((table) => Object.keys(table)))]
      keys.sort((a, b) => {
        const timed = Number(b.startsWith('at ')) - Number(a.startsWith('at '))
        if (timed) return timed
        return a.startsWith('at ') ? (tables[0]?.[a] ?? 0) - (tables[0]?.[b] ?? 0) : 0
      })
      for (const key of keys)
        console.log(
          `  ${key.padEnd(32)}${tables.map((table) => (table[key] ?? 0).toFixed(1).padStart(10)).join('')}`,
        )
    }
  process.exit(0)
}
