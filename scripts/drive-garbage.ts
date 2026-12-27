import { mkdir } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { type BrowserContext, chromium } from 'playwright-core'
import type { Landscape } from '../src/game/landscapes'
import { browserExecutable } from './browser'
import { type GarbageDrive, openGarbage, runGarbage, tallyArrays } from './drive-garbage-page'
import { installFrameLab, openFrameLab } from './frame-cpu-page'
import { collectionsIn, type TraceEvent } from './stream-steps'
import { serve } from './upload-log'

export interface HeapNode {
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number }
  selfSize: number
  children: HeapNode[]
}

export interface Maker {
  name: string
  module: string
  line: number
  bytes: number
}

export type Place = { module: string; line: number }
type Finder = (url: string, line: number, column: number) => Place

const outside: Place = { module: 'script', line: 0 }

export async function placesIn(root: string): Promise<Finder> {
  const maps = new Map<string, SourceMap>()
  for (const name of new Bun.Glob('assets/*.js.map').scanSync(root))
    maps.set(name.slice(0, -4), new SourceMap(await Bun.file(`${root}/${name}`).json()))
  return (url, line, column) => {
    const entry = maps.get(url.split('/').slice(3).join('/'))?.findEntry(line, column)
    if (!entry || !('originalSource' in entry)) return outside
    const module = entry.originalSource
      .replace(/^(\.\.\/)+/, '')
      .replace(/^.*node_modules\//, 'lib/')
    return { module, line: entry.originalLine + 1 }
  }
}

export function makersOf(head: HeapNode, placeOf: Finder) {
  const makers = new Map<string, Maker>()
  const visit = (node: HeapNode) => {
    const { functionName, url, lineNumber, columnNumber } = node.callFrame
    if (node.selfSize) {
      const key = `${url}:${lineNumber}:${functionName}`
      const maker = makers.get(key) ?? {
        name: functionName || '(nameless)',
        ...placeOf(url, lineNumber, columnNumber),
        bytes: 0,
      }
      maker.bytes += node.selfSize
      makers.set(key, maker)
    }
    node.children.forEach(visit)
  }
  visit(head)
  return [...makers.values()].sort((a, b) => b.bytes - a.bytes)
}

export function wholeOf(head: HeapNode, placeOf: Finder) {
  const totals = new Map<string, number>()
  const visit = (node: HeapNode, above: ReadonlySet<string>): number => {
    const { functionName, url, lineNumber, columnNumber } = node.callFrame
    const { module, line } = placeOf(url, lineNumber, columnNumber)
    const key = `${functionName || '(nameless)'}  ${module}:${line}`
    const fresh = kindOf(module) !== 'script' && !above.has(key)
    const inside = fresh ? new Set(above).add(key) : above
    const bytes = node.children.reduce((sum, child) => sum + visit(child, inside), node.selfSize)
    if (fresh) totals.set(key, (totals.get(key) ?? 0) + bytes)
    return bytes
  }
  visit(head, new Set())
  return [...totals].sort(([, a], [, b]) => b - a)
}

export const kindOf = (module: string) =>
  module.startsWith('src/') ? 'own' : module.startsWith('lib/') ? 'library' : 'script'

async function collected<Result>(context: BrowserContext, run: () => Promise<Result>) {
  const client = await context.browser()?.newBrowserCDPSession()
  if (!client) throw new Error('The browser cannot be traced.')
  const events: TraceEvent[] = []
  client.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value as unknown as TraceEvent[])
      if (/^(M..orGC|drive)$/.test(event.name)) events.push(event)
  })
  await client.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: ['v8', 'blink.user_timing'], excludedCategories: ['*'] },
  })
  const result = await run()
  const ended = new Promise((resolve) => client.once('Tracing.tracingComplete', resolve))
  await client.send('Tracing.end')
  await ended
  return { result, collections: collectionsIn(events) }
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const root = value('root') ?? 'dist/client'
  const landscapes = (value('landscape') ?? 'forest,jungle,desert,alpine').split(',') as Landscape[]
  const warm = Number(value('warm') ?? 20) * 60
  const frames = Number(value('seconds') ?? 30) * 60
  const length = Number(value('drive') ?? 0) * 60
  const speed = Number(value('speed') ?? 130) / 3.6
  const top = Number(value('top') ?? 20)
  const out = value('out') ?? '.review/drive-garbage'
  await mkdir(out, { recursive: true })
  const places = await placesIn(root)
  for (const landscape of landscapes) {
    const server = serve(root)
    const browser = await chromium.launch({
      executablePath: browserExecutable(),
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
    })
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
    const page = await context.newPage()
    page.setDefaultTimeout(1800000)
    await page.addInitScript(
      (settings) => {
        localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
        localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      },
      {
        landscape,
        daylight: value('daylight') ?? 'day',
        camera: 'chase',
        weather: value('weather') ?? 'clear',
        quality: value('quality') ?? 'high',
        cinematicAutodrive: false,
        autodriveMode: 'full',
      },
    )
    await page.addInitScript(tallyArrays, flags.includes('--arrays'))
    await page.addInitScript(installFrameLab, {
      proof: 0,
      dump: -1,
      garbage: false,
      drawn: false,
      reflections: {},
    })
    page.on('pageerror', (error) => console.error(`  page: ${error.message}`))
    await page.goto(`${server.url}#${landscape}-42@0.0`)
    await page.evaluate(openFrameLab)
    await page.evaluate(openGarbage, speed)
    await page.evaluate(runGarbage, warm)
    const session = await context.newCDPSession(page)
    const report: Record<string, unknown> = { landscape, frames }
    if (frames) {
      await session.send('HeapProfiler.startSampling', {
        samplingInterval: 8192,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      })
      const driven: GarbageDrive = await page.evaluate(runGarbage, frames)
      const { profile } = await session.send('HeapProfiler.stopSampling')
      const makers = makersOf(profile.head as HeapNode, places)
      const each = (bytes: number) => bytes / frames / 1000
      const sum = (kind: string) =>
        makers
          .filter((maker) => kindOf(maker.module) === kind)
          .reduce((total, { bytes }) => total + bytes, 0)
      console.log(
        `${landscape}: own ${each(sum('own')).toFixed(1)} library ${each(sum('library')).toFixed(1)} script ${each(sum('script')).toFixed(1)} KB a frame, typed arrays ${each(driven.arrays).toFixed(1)} KB a frame, ${driven.metres.toFixed(0)} m`,
      )
      for (const { name, module, line, bytes } of makers
        .filter((maker) => kindOf(maker.module) !== 'script')
        .slice(0, top))
        console.log(`  ${each(bytes).toFixed(2).padStart(8)}  ${name}  ${module}:${line}`)
      const whole = wholeOf(profile.head as HeapNode, places)
      if (flags.includes('--whole'))
        for (const [name, bytes] of whole.slice(0, top * 2))
          console.log(`  ${each(bytes).toFixed(2).padStart(8)}  whole  ${name}`)
      for (const [stack, bytes] of Object.entries(driven.stacks)
        .sort(([, a], [, b]) => b - a)
        .slice(0, top))
        console.log(`  ${each(bytes).toFixed(2).padStart(8)}  array  ${stack}`)
      Object.assign(report, { makers, whole, driven })
    }
    if (length) {
      const { result, collections } = await collected(context, () =>
        page.evaluate(runGarbage, length),
      )
      const spent = collections.map((entry) => entry.spent).sort((a, b) => a - b)
      const over = spent.filter((time) => time > 4).length
      console.log(
        `${landscape}: ${spent.length} collections in ${(length / 60).toFixed(0)} s, ${over} over 4 ms, middle ${(spent[spent.length >> 1] ?? 0).toFixed(1)}, longest ${(spent.at(-1) ?? 0).toFixed(1)}, all ${spent.reduce((total, time) => total + time, 0).toFixed(0)} ms, ${result.metres.toFixed(0)} m`,
      )
      Object.assign(report, { collections })
    }
    await Bun.write(`${out}/${landscape}.json`, JSON.stringify(report))
    await browser.close()
    server.stop(true)
  }
}
