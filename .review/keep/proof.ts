import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { type Landscape, landscapeProfiles } from '../../src/game/landscapes'
import { browserExecutable } from '../../scripts/browser'
import { compareDrives } from '../../scripts/frame-compare'
import {
  type DriveResult,
  driveFrameLab,
  installFrameLab,
  openFrameLab,
  type Reflection,
  shootFrame,
} from '../../scripts/frame-cpu-page'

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

export interface Run {
  root: string
  landscape: Landscape
  camera: 'chase' | 'cockpit'
  daylight: 'day' | 'night'
}

interface Options {
  seconds: number
  warm: number
  proof: number
  dump: number
  garbage: boolean
  profile?: string
  weather?: string
  shots?: string
}

const memoryFile = '.review/frame-cpu/reflections.json'

function serve(root: string) {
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

let memory: Promise<Record<string, Reflection>> | null = null

function recall() {
  memory ??= existsSync(memoryFile) ? Bun.file(memoryFile).json() : Promise.resolve({})
  return memory
}

async function learn(fresh: Record<string, Reflection>) {
  if (!Object.keys(fresh).length) return
  const known = Object.assign(await recall(), fresh)
  await mkdir('.review/frame-cpu', { recursive: true })
  await Bun.write(memoryFile, JSON.stringify(known))
}

function keepBusy(count: number) {
  const spin = 'const parent = process.ppid; while (process.ppid === parent) {}'
  const spinners = Array.from({ length: count }, () =>
    Bun.spawn([process.execPath, '-e', spin], { stdout: 'ignore', stderr: 'ignore' }),
  )
  return () => {
    for (const spinner of spinners) spinner.kill()
  }
}

export async function driveOnce(run: Run, options: Options): Promise<DriveResult | null> {
  const server = serve(run.root)
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-precise-memory-info',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
    ],
  })
  try {
    const context = await browser.newContext({
      viewport: options.shots ? { width: 960, height: 540 } : { width: 1600, height: 900 },
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(1800000)
    const known = await recall()
    const setup = {
      proof: options.proof,
      dump: options.dump,
      garbage: options.garbage,
      drawn: !!options.shots,
      reflections: known,
    }
    await page.addInitScript(
      (settings) => {
        localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
        localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      },
      {
        landscape: run.landscape,
        daylight: run.daylight, season: process.env.SEASON ?? "summer",
        camera: run.camera,
        weather: options.weather ?? 'clear',
        quality: 'high',
        cinematicAutodrive: false, traffic: (process.env.TRAFFIC ?? 'off') as never,
        autodriveMode: 'full',
      },
    )
    await page.addInitScript(installFrameLab, setup)
    page.on('pageerror', (error) => console.error(`  page: ${error.message}`))
    await page.goto(`${server.url}#${run.landscape}-42@0.0`)
    await page.evaluate(openFrameLab)
    if (options.shots) {
      const frames = options.seconds * 60
      const picture = await page.evaluate(shootFrame, { frames, settle: Math.min(frames, 95) })
      const place = `${run.landscape}-${run.camera}-${run.daylight}-${options.weather ?? 'clear'}`
      const build = run.root.split('/').filter(Boolean).pop()
      await Bun.write(
        `${options.shots}/${place}-${build}.png`,
        Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'),
      )
      return null
    }
    const client = await context.newCDPSession(page)
    const learned = (await page.evaluate(
      () => (window as unknown as { frameLab: { learned: object } }).frameLab.learned,
    )) as Record<string, Reflection>
    if (options.profile) {
      await client.send('Profiler.enable')
      await client.send('Profiler.setSamplingInterval', { interval: 200 })
      await page.evaluate(driveFrameLab, {
        ...setup,
        reflections: {},
        warm: 600,
        frames: 0,
        camera: run.camera,
      })
      await client.send('Profiler.start')
      if (options.garbage)
        await client.send('HeapProfiler.startSampling', {
          samplingInterval: 16384,
          includeObjectsCollectedByMajorGC: true,
          includeObjectsCollectedByMinorGC: true,
        })
    }
    const result = await page.evaluate(driveFrameLab, {
      ...setup,
      reflections: {},
      warm: options.profile ? 0 : options.warm * 60,
      frames: options.seconds * 60,
      camera: run.camera,
    })
    if (options.profile) {
      const { profile } = await client.send('Profiler.stop')
      await Bun.write(`${options.profile}.cpuprofile`, JSON.stringify(profile))
      if (options.garbage) {
        const heap = await client.send('HeapProfiler.stopSampling')
        await Bun.write(`${options.profile}.heapprofile`, JSON.stringify(heap.profile))
      }
    }
    const late = (await page.evaluate(
      () => (window as unknown as { frameLab: { learned: object } }).frameLab.learned,
    )) as Record<string, Reflection>
    await learn({ ...learned, ...late })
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
  const cameras = list('camera', 'chase,cockpit') as Run['camera'][]
  const lights = list('daylight', 'day,night') as Run['daylight'][]
  const rounds = Number(value('rounds') ?? 3)
  const options: Options = {
    seconds: Number(value('seconds') ?? 60),
    warm: Number(value('warm') ?? 10),
    proof: Number(value('proof') ?? 0),
    dump: Number(value('dump') ?? -1),
    garbage: flags.includes('--garbage'),
    profile: value('profile'),
    weather: value('weather'),
    shots: value('shots'),
  }
  const lanes = Number(value('lanes') ?? 1)
  const output = value('out') ?? '.review/frame-cpu/runs.json'
  const jobs = landscapes.flatMap((landscape) =>
    cameras.flatMap((camera) =>
      lights.flatMap((daylight) =>
        Array.from({ length: rounds }, (_, round) =>
          roots.map((root) => ({ root, landscape, camera, daylight, round })),
        ).flat(),
      ),
    ),
  )
  const done: (Run & { round: number; result: DriveResult })[] = []
  const comparing = flags.includes('--compare')
  if (comparing && (!options.proof || roots.length * rounds < 2))
    throw new Error('--compare needs --proof and two builds or two rounds.')
  const relax = keepBusy(Number(value('busy') ?? 0))
  let failed = 0
  const lane = async () => {
    for (let run = jobs.shift(); run; run = jobs.shift()) {
      const result = await driveOnce(run, options).catch((error: Error) => {
        failed++
        console.error(
          `${run.root} ${run.landscape} ${run.camera} ${run.daylight}: ${error.message}`,
        )
      })
      if (!result) continue
      done.push({ ...run, result })
      const parts = Object.entries(result.parts)
        .sort(([, a], [, b]) => b.own - a.own)
        .slice(0, 10)
        .map(([name, part]) => `${name} ${(part.own / result.frames).toFixed(3)}`)
      console.log(
        `${run.root} ${run.landscape} ${run.camera} ${run.daylight}: mean ${result.mean.toFixed(2)} median ${result.median.toFixed(2)} p99 ${result.p99.toFixed(2)} longest ${result.longest.toFixed(1)} ms, ${(result.bytes / 1e6 / (options.seconds / 60)).toFixed(0)} MB/min, ${result.travelled.toFixed(1)} m, path ${result.path}, pictures ${result.pictures.length}, programs ${result.programs}\n    ${parts.join(', ')}`,
      )
      if (result.errors.length)
        console.log(`    errors: ${[...new Set(result.errors)].join(' | ')}`)
      await Bun.write(output, JSON.stringify(done))
    }
  }
  await Promise.all(Array.from({ length: lanes }, lane))
  relax()
  if (comparing)
    for (const landscape of landscapes)
      for (const camera of cameras)
        for (const daylight of lights) {
          const runs = done
            .filter(
              (run) =>
                run.landscape === landscape && run.camera === camera && run.daylight === daylight,
            )
            .sort((a, b) => a.round - b.round || roots.indexOf(a.root) - roots.indexOf(b.root))
          const first = runs.find((run) => run.root === roots[0])
          if (!first) {
            failed++
            continue
          }
          for (const run of runs) {
            if (run === first) continue
            const { faults, pictures, draws, offScreen } = compareDrives(
              first.result,
              run.result,
              run.root === first.root,
            )
            if (faults.length) failed++
            console.log(
              `${faults.length ? 'DIFFERS' : 'same'} ${landscape} ${camera} ${daylight} ${run.root} round ${run.round + 1}: ${pictures} pictures, ${draws} draws, ${offScreen} off screen left out`,
            )
            for (const fault of faults.slice(0, 6)) console.log(`    ${fault}`)
          }
        }
  process.exit(failed ? 1 : 0)
}
