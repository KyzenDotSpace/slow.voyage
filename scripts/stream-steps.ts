import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { type BrowserContext, chromium, type Page } from 'playwright-core'
import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import type { Season } from '../src/game/world'
import { browserExecutable } from './browser'
import { installFrameLab, openFrameLab, type Reflection } from './frame-cpu-page'
import { driveStream, type StreamOptions, type StreamResult } from './stream-steps-page'

const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  avif: 'image/avif',
  webp: 'image/webp',
  woff2: 'font/woff2',
  glb: 'model/gltf-binary',
  wasm: 'application/wasm',
}

export const roomyHeap = '--min-semi-space-size=512 --max-semi-space-size=512'

const memoryFile = '.review/frame-cpu/reflections.json'

export function nameSteps(source: string) {
  let owner = 'steps'
  let count = 0
  return source.replace(
    /function\*\s*(\w*)\s*\(|^\s*(?:static\s+)?\*(\w+)\s*\(|\byield;/gm,
    (found, plain: string | undefined, method: string | undefined) => {
      if (found !== 'yield;') {
        owner = plain || method || 'steps'
        count = 0
        return found
      }
      count++
      return `yield "@${owner}#${count}";`
    },
  )
}

function serve(root: string) {
  return Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const name = path.endsWith('/') ? `${path}index.html` : path
      const file = Bun.file(`${root}${name}`)
      if (!(await file.exists())) return new Response('missing', { status: 404 })
      const ours = /\/(routes|ground)-[^/]*\.js$/.test(name)
      return new Response(ours ? nameSteps(await file.text()) : file, {
        headers: {
          'content-type': types[name.split('.').pop() ?? ''] ?? 'application/octet-stream',
          'cross-origin-opener-policy': 'same-origin',
          'cross-origin-embedder-policy': 'require-corp',
          'cache-control': 'no-store',
        },
      })
    },
  })
}

interface LabSetup {
  root: string
  landscape: Landscape
  season?: Season
  settings?: Record<string, unknown>
  roomy?: boolean
}

interface Setup extends LabSetup {
  profile?: string
}

export async function openDriveLab<Result>(
  { root, landscape, season, settings, roomy }: LabSetup,
  prepare: (page: Page) => Promise<unknown>,
  run: (page: Page, context: BrowserContext) => Promise<Result>,
): Promise<Result> {
  const server = serve(root)
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      ...(roomy ? [`--js-flags=${roomyHeap}`] : []),
    ],
  })
  try {
    const context = await browser.newContext({
      viewport: { width: 1600, height: 900 },
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(1800000)
    const reflections: Record<string, Reflection> = existsSync(memoryFile)
      ? await Bun.file(memoryFile).json()
      : {}
    await page.addInitScript(
      (settings) => {
        localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
        localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      },
      {
        landscape,
        daylight: 'day',
        camera: 'chase',
        weather: 'clear',
        quality: 'high',
        cinematicAutodrive: false,
        autodriveMode: 'full',
        ...(season ? { season } : {}),
        ...settings,
      },
    )
    await page.addInitScript(installFrameLab, {
      proof: 0,
      dump: -1,
      garbage: false,
      drawn: false,
      reflections,
    })
    await prepare(page)
    page.on('pageerror', (error) => console.error(`  page: ${error.message}`))
    await page.goto(`${server.url}#${landscape}-42@0.0`)
    await page.evaluate(openFrameLab)
    const result = await run(page, context)
    const learned = (await page.evaluate(
      () => (window as unknown as { frameLab: { learned: object } }).frameLab.learned,
    )) as Record<string, Reflection>
    if (Object.keys(learned).length) {
      const known = existsSync(memoryFile) ? await Bun.file(memoryFile).json() : {}
      await mkdir('.review/frame-cpu', { recursive: true })
      await Bun.write(memoryFile, JSON.stringify(Object.assign(known, learned)))
    }
    return result
  } finally {
    await browser.close()
    server.stop(true)
  }
}

export interface Collection {
  began: number
  spent: number
}

export interface TraceEvent {
  name: string
  ph: string
  ts: number
  dur?: number
  tid: number
}

export function collectionsIn(events: readonly TraceEvent[]): Collection[] {
  const mark = events.find(({ name }) => name === 'drive')
  if (!mark) return []
  const found: Collection[] = []
  const open: number[] = []
  const own = events.filter(({ name, tid }) => tid === mark.tid && /^M..orGC$/.test(name))
  for (const { ph, ts, dur = 0 } of own.sort((a, b) => a.ts - b.ts)) {
    if (ph === 'B') open.push(ts)
    const from = ph === 'X' ? ts : ph === 'E' ? open.pop() : undefined
    if (from === undefined) continue
    const spent = ph === 'X' ? dur : ts - from
    found.push({ began: (from - mark.ts) / 1000, spent: spent / 1000 })
  }
  return found
}

export function withoutCollections(
  spent: readonly number[],
  noticed: StreamResult['noticed'],
  collections: readonly Collection[],
) {
  const own = [...spent]
  for (const { began, spent: held } of collections) {
    const middle = began + held / 2
    let inner: StreamResult['noticed'][number] | null = null
    for (const step of noticed)
      if (step.began <= middle && step.began + step.whole >= middle)
        if (!inner || step.whole < inner.whole) inner = step
    if (inner) own[inner.index] = Math.max(0, Math.round((own[inner.index] ?? 0) - held * 1000))
  }
  return own
}

async function traced<Result>(context: BrowserContext, run: () => Promise<Result>) {
  const client = await context.browser()?.newBrowserCDPSession()
  if (!client) throw new Error('The browser cannot be traced.')
  const events: TraceEvent[] = []
  client.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value as unknown as TraceEvent[])
      if (/^(M..orGC|drive)$/.test(event.name)) events.push(event)
  })
  await client.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: {
      includedCategories: ['v8', 'blink.user_timing'],
      excludedCategories: ['*'],
    },
  })
  const result = await run()
  const ended = new Promise((resolve) => client.once('Tracing.tracingComplete', resolve))
  await client.send('Tracing.end')
  await ended
  return { result, collections: collectionsIn(events) }
}

export async function streamOnce(setup: Setup, options: StreamOptions): Promise<StreamResult> {
  const { landscape, profile } = setup
  return openDriveLab(
    setup,
    async () => {},
    async (page, context) => {
      const client = await context.newCDPSession(page)
      if (profile) {
        await client.send('Profiler.enable')
        await client.send('Profiler.setSamplingInterval', { interval: 200 })
        await client.send('Profiler.start')
      }
      const drive = () => page.evaluate(driveStream, options)
      const { result, collections } = options.every
        ? await traced(context, drive)
        : { result: await drive(), collections: [] }
      result.collections = collections
      if (profile) {
        const taken = await client.send('Profiler.stop')
        await Bun.write(`${profile}-${landscape}.cpuprofile`, JSON.stringify(taken.profile))
      }
      return result
    },
  )
}

export function unpackLog(packed: string): StreamResult['log'] {
  const words = new Uint32Array(new Uint8Array(Buffer.from(packed, 'base64')).buffer)
  const part = words.length / 3
  const list = (index: number) => Array.from(words.subarray(index * part, (index + 1) * part))
  return { names: list(0), spent: list(1), frames: list(2) }
}

export function countOver(frames: readonly number[], limit: number) {
  return frames.reduce((count, spent) => count + (spent > limit ? 1 : 0), 0)
}

export interface QuietStep {
  name: string
  count: number
  total: number
  worst: number
  over: number[]
}

export function quietSteps(rounds: readonly Pick<StreamResult, 'names' | 'log'>[]) {
  const [first] = rounds
  const table = new Map<string, QuietStep>()
  if (!first) return []
  const { names, spent } = first.log
  for (const round of rounds)
    if (round.log.names.length !== names.length) throw new Error('The rounds took different steps.')
  for (let index = 0; index < names.length; index++) {
    const name = first.names[names[index] ?? 0] ?? ''
    let least = spent[index] ?? 0
    for (const round of rounds) {
      if (round.names[round.log.names[index] ?? 0] !== name)
        throw new Error(`Step ${index} is not ${name} in every round.`)
      least = Math.min(least, round.log.spent[index] ?? 0)
    }
    least /= 1000
    let step = table.get(name)
    if (!step) {
      step = { name, count: 0, total: 0, worst: 0, over: [0, 0, 0, 0] }
      table.set(name, step)
    }
    step.count++
    step.total += least
    step.worst = Math.max(step.worst, least)
    for (const [at, limit] of [1, 2, 4, 8].entries())
      if (least > limit) step.over[at] = (step.over[at] ?? 0) + 1
  }
  return [...table.values()].sort((a, b) => b.worst - a.worst)
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const list = (name: string, fallback: string) => (value(name) ?? fallback).split(',')
  const roots = list('root', 'dist/client')
  const landscapes = list(
    'landscape',
    Object.keys(landscapeProfiles).sort().join(','),
  ) as Landscape[]
  const rounds = Number(value('rounds') ?? 1)
  const lanes = Number(value('lanes') ?? 1)
  const options: StreamOptions = {
    frames: Number(value('seconds') ?? 120) * 60,
    warm: Number(value('warm') ?? 5) * 60,
    speed: Number(value('speed') ?? 200) / 3.6,
    clock: value('clock') === 'still' ? 'still' : 'real',
    hashes: flags.includes('--hashes'),
    bare: flags.includes('--bare'),
    parts: flags.includes('--parts'),
  }
  const output = value('out') ?? '.review/stream/runs.json'
  const jobs = landscapes.flatMap((landscape) =>
    Array.from({ length: rounds }, (_, round) =>
      roots.map((root) => ({ root, landscape, round, profile: value('profile') })),
    ).flat(),
  )
  const done: (Setup & { round: number; result: StreamResult })[] = []
  const lane = async () => {
    for (let run = jobs.shift(); run; run = jobs.shift()) {
      const result = await streamOnce(run, options)
      done.push({ ...run, result })
      const { frames } = result
      const mean = frames.reduce((sum, spent) => sum + spent, 0) / frames.length
      console.log(
        `${run.root} ${run.landscape} ${run.round + 1}: mean ${mean.toFixed(2)} longest ${Math.max(...frames).toFixed(1)} ms, over 16.7/20/33/50: ${[16.7, 20, 33, 50].map((limit) => countOver(frames, limit)).join('/')}, ${result.travelled.toFixed(0)} m, missing ground ${result.gaps}`,
      )
      for (const step of [...result.steps.slice(0, 12), ...result.parts.slice(0, 8)])
        console.log(
          `    ${step.worst.toFixed(1)} ms worst, ${step.over.join('/')} over 2/4/8, ${step.count} times: ${step.name}`,
        )
      if (result.errors.length)
        console.log(`    errors: ${[...new Set(result.errors)].slice(0, 5).join(' | ')}`)
      if (!options.bare) await Bun.write(output, JSON.stringify(done))
    }
  }
  await Promise.all(Array.from({ length: lanes }, lane))
  if (options.bare)
    for (const root of roots)
      for (const landscape of landscapes) {
        const rounds = done.filter((run) => run.root === root && run.landscape === landscape)
        const table = quietSteps(rounds.map((run) => run.result))
        console.log(`${root} ${landscape}, quickest of ${rounds.length}`)
        for (const step of table.slice(0, Number(value('top') ?? 20)))
          console.log(
            `    ${step.worst.toFixed(2)} ms worst, ${step.over.join('/')} over 1/2/4/8, ${step.count} times, ${step.total.toFixed(0)} ms in all: ${step.name}`,
          )
        await Bun.write(
          output.replace(/\.json$/, `-${root.split('/').filter(Boolean).pop()}-${landscape}.json`),
          JSON.stringify(table),
        )
      }
  process.exit(0)
}
