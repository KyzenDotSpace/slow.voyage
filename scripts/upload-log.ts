import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import { browserExecutable } from './browser'
import { installFrameLab, openFrameLab, type Reflection } from './frame-cpu-page'
import {
  installUploadRelay,
  type LargeUpload,
  logUploads,
  type UploadCount,
  type UploadOptions,
  type UploadResult,
} from './upload-log-page'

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

const memoryFile = '.review/frame-cpu/reflections.json'

export const uploadLimit = 1_000_000

const sentKinds: UploadCount[] = ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D']

export function sentIn(frame: Record<UploadCount, number>) {
  return sentKinds.reduce((sum, kind) => sum + frame[kind], 0)
}

export interface UploadSummary {
  largest: number
  largestAt: number
  over: number
  total: number
  calls: number
  draws: number
  mipmaps: number
  programs: number
  buffers: number
  textures: number
  median: number
}

export function summarise(result: Pick<UploadResult, 'frames' | 'times'>, from = 0): UploadSummary {
  const frames = result.frames.slice(from)
  const times = result.times.slice(from).sort((a, b) => a - b)
  const sizes = frames.map(sentIn)
  const largest = sizes.reduce((most, size) => Math.max(most, size), 0)
  const sum = (kind: UploadCount) => frames.reduce((all, frame) => all + frame[kind], 0)
  return {
    largest,
    largestAt: from + sizes.indexOf(largest),
    over: sizes.filter((size) => size > uploadLimit).length,
    total: sizes.reduce((all, size) => all + size, 0),
    calls: sum('calls'),
    draws: sum('draws'),
    mipmaps: sum('mipmaps'),
    programs: sum('programs'),
    buffers: sum('buffersMade'),
    textures: sum('texturesMade'),
    median: times[Math.floor(times.length / 2)] ?? 0,
  }
}

export function offenders(large: readonly LargeUpload[], from = 0) {
  const table = new Map<string, { owner: string; count: number; total: number; worst: number }>()
  for (const { frame, kind, bytes, owner } of large) {
    if (frame < from) continue
    const key = `${kind} ${owner}`
    const entry = table.get(key) ?? { owner: key, count: 0, total: 0, worst: 0 }
    entry.count++
    entry.total += bytes
    entry.worst = Math.max(entry.worst, bytes)
    table.set(key, entry)
  }
  return [...table.values()].sort((a, b) => b.worst - a.worst || b.total - a.total)
}

export function serve(root: string) {
  return Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const name = path.endsWith('/') ? `${path}index.html` : path
      const file = Bun.file(`${root}${name}`)
      if (!(await file.exists())) return new Response('missing', { status: 404 })
      const tagged = name.endsWith('.js')
        ? (await file.text()).replace(
            /Math\.random\(\)(\s*\*\s*4294967295\s*\|\s*0)/g,
            '(globalThis.frameLabTag ?? Math.random)()$1',
          )
        : file
      return new Response(tagged, {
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

interface Setup {
  root: string
  landscape: Landscape
  round: number
  daylight: string
  weather: string
}

export async function logOnce(setup: Setup, options: UploadOptions): Promise<UploadResult> {
  const server = serve(setup.root)
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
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
        landscape: setup.landscape,
        daylight: setup.daylight,
        camera: 'chase',
        weather: setup.weather,
        quality: 'high',
        cinematicAutodrive: false,
        autodriveMode: 'full',
      },
    )
    await page.addInitScript(installFrameLab, {
      proof: 0,
      dump: -1,
      garbage: false,
      drawn: false,
      reflections,
    })
    await page.addInitScript(installUploadRelay, options.check > 0)
    page.on('pageerror', (error) => console.error(`  page: ${error.message}`))
    await page.goto(`${server.url}#${setup.landscape}-42@0.0`)
    await page.evaluate(openFrameLab)
    const result = await page.evaluate(logUploads, options)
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
  const after = Number(value('after') ?? 5) * 60
  const options: UploadOptions = {
    frames: Number(value('seconds') ?? 120) * 60,
    speed: Number(value('speed') ?? 200) / 3.6,
    clock: value('clock') === 'still' ? 'still' : 'real',
    least: Number(value('least') ?? 65536),
    check: Number(value('check') ?? 0),
  }
  const output = value('out') ?? '.review/uploads/runs.json'
  await mkdir(output.replace(/[^/]*$/, '') || '.', { recursive: true })
  const jobs: Setup[] = landscapes.flatMap((landscape) =>
    Array.from({ length: rounds }, (_, round) =>
      roots.map((root) => ({
        root,
        landscape,
        round,
        daylight: value('daylight') ?? 'day',
        weather: value('weather') ?? 'clear',
      })),
    ).flat(),
  )
  const done: (Setup & { result: UploadResult })[] = []
  let failed = 0
  const mega = (bytes: number) => (bytes / 1e6).toFixed(2)
  const lane = async () => {
    for (let run = jobs.shift(); run; run = jobs.shift()) {
      const result = await logOnce(run, options).catch((error: Error) => {
        failed++
        console.error(`${run.root} ${run.landscape}: ${error.message}`)
      })
      if (!result) continue
      done.push({ ...run, result })
      for (const [label, from] of [
        ['whole', 0],
        [`after ${after / 60} s`, after],
      ] as const) {
        const sum = summarise(result, from)
        console.log(
          `${run.root} ${run.landscape} ${run.round + 1} ${label}: largest ${mega(sum.largest)} MB at ${sum.largestAt}, over 1 MB ${sum.over}, total ${mega(sum.total)} MB, calls ${sum.calls}, draws ${sum.draws}, mipmaps ${sum.mipmaps}, programs ${sum.programs}, buffers ${sum.buffers}, textures ${sum.textures}, median ${sum.median.toFixed(2)} ms, missing ground ${result.gaps}`,
        )
      }
      for (const { owner, count, total, worst } of offenders(result.large, after).slice(0, 14))
        console.log(`    ${mega(worst)} worst ${mega(total)} all ${count} times: ${owner}`)
      for (const { frame, name, materials } of result.linked)
        if (frame >= after) console.log(`    linked at ${frame}: ${name} ${materials.join(' | ')}`)
      for (const { frame, size, owner } of result.renewed)
        if (frame >= after) console.log(`    texture at ${frame}: ${size} ${owner}`)
      if (options.check) {
        const { draws, bytes, faults } = result.checked
        console.log(
          `    checked ${draws} draws, ${mega(bytes)} MB, ${faults.length} stale ${faults.slice(0, 8).join(' | ')}`,
        )
        if (faults.length) failed++
      }
      if (result.errors.length)
        console.log(`    errors: ${[...new Set(result.errors)].slice(0, 5).join(' | ')}`)
      await Bun.write(output, JSON.stringify(done))
    }
  }
  await Promise.all(Array.from({ length: lanes }, lane))
  process.exit(failed ? 1 : 0)
}
