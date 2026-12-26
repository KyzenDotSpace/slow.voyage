import { mkdir } from 'node:fs/promises'
import { type CDPSession, chromium } from 'playwright-core'
import type { Landscape } from '../src/game/landscapes'
import { browserExecutable } from './browser'
import { installFrameLab, openFrameLab } from './frame-cpu-page'
import {
  installLevelRelay,
  type LevelStep,
  measureLists,
  openLevel,
  runLevel,
  strayLists,
} from './level-drive-page'
import { serve } from './upload-log'

export interface LevelSample extends Omit<LevelStep, 'over' | 'linked' | 'errors'> {
  heap: number
  arrays: number
  lists: Record<string, number>
}

export const levelNumbers = [
  'heap',
  'arrays',
  'buffers',
  'bufferBytes',
  'textures',
  'textureBytes',
  'geometries',
  'programs',
  'objects',
] as const

export function levelTrend(values: readonly number[]) {
  const third = Math.max(1, Math.floor(values.length / 3))
  const mean = (part: readonly number[]) =>
    part.reduce((sum, value) => sum + value, 0) / part.length
  const early = mean(values.slice(0, third))
  const middle = mean(values.slice(third, -third))
  const late = mean(values.slice(-third))
  const least = Math.min(...values)
  const most = Math.max(...values)
  const grows = late > early * 1.03 + 1 && middle > early && late > middle
  return { early, middle, late, least, most, grows }
}

async function sizes(session: CDPSession) {
  const lists: Record<string, number> = {}
  for (const name of ['Map', 'Set']) {
    const { result } = await session.send('Runtime.evaluate', {
      expression: `${name}.prototype`,
      objectGroup: 'level',
    })
    const { objects } = await session.send('Runtime.queryObjects', {
      prototypeObjectId: result.objectId as string,
      objectGroup: 'level',
    })
    const found = await session.send('Runtime.callFunctionOn', {
      functionDeclaration: strayLists.toString(),
      objectId: objects.objectId as string,
      returnByValue: true,
    })
    Object.assign(lists, found.result.value)
  }
  await session.send('Runtime.evaluate', { expression: 'levelSeen = null' })
  await session.send('Runtime.releaseObjectGroup', { objectGroup: 'level' })
  return lists
}

async function snapshot(session: CDPSession, path: string) {
  const file = Bun.file(path).writer()
  const write = ({ chunk }: { chunk: string }) => file.write(chunk)
  session.on('HeapProfiler.addHeapSnapshotChunk', write)
  await session.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
  session.off('HeapProfiler.addHeapSnapshotChunk', write)
  await file.end()
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const landscape = (value('landscape') ?? 'forest') as Landscape
  const every = Number(value('every') ?? 1000)
  const frames = Number(value('minutes') ?? 30) * 3600
  const shots = (value('snapshots') ?? '').split(',').filter(Boolean).map(Number)
  const out = value('out') ?? `.review/level/${landscape}.json`
  await mkdir(out.replace(/[^/]*$/, '') || '.', { recursive: true })
  const server = serve(value('root') ?? 'dist/client')
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--mute-audio',
      '--js-flags=--max-old-space-size=4096',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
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
    reflections: {},
  })
  await page.addInitScript(installLevelRelay)
  page.on('pageerror', (error) => console.error(`  page: ${error.message}`))
  await page.goto(`${server.url}#${landscape}-42@0.0`)
  await page.evaluate(openFrameLab)
  await page.evaluate(openLevel, { speed: Number(value('speed') ?? 200) / 3.6 })
  const session = await page.context().newCDPSession(page)
  const samples: LevelSample[] = []
  const over: LevelStep['over'] = []
  const linked: LevelStep['linked'] = []
  const errors: string[] = []
  for (let frame = 0; frame < frames; frame += every) {
    const step = await page.evaluate(runLevel, every)
    over.push(...step.over)
    linked.push(...step.linked)
    errors.push(...step.errors)
    await session.send('HeapProfiler.collectGarbage')
    const heap = (await session.send('Runtime.getHeapUsage')) as {
      usedSize: number
      backingStorageSize?: number
    }
    const lists = await page.evaluate(measureLists)
    Object.assign(lists, await sizes(session))
    const { over: _over, linked: _linked, errors: _errors, ...numbers } = step
    samples.push({
      ...numbers,
      heap: heap.usedSize,
      arrays: heap.backingStorageSize ?? 0,
      lists,
    })
    if (shots.includes(step.frame))
      await snapshot(session, out.replace(/\.json$/, `-${step.frame}.heapsnapshot`))
    console.log(
      `${landscape} ${step.frame}: heap ${(heap.usedSize / 1e6).toFixed(1)} arrays ${((heap.backingStorageSize ?? 0) / 1e6).toFixed(1)} buffers ${step.buffers} ${(step.bufferBytes / 1e6).toFixed(1)} textures ${step.textures} ${(step.textureBytes / 1e6).toFixed(1)} geometries ${step.geometries} programs ${step.programs} objects ${step.objects} median ${step.median.toFixed(1)} ms largest ${(step.largest / 1e6).toFixed(2)} MB over ${step.over.length} linked ${step.linked.length} errors ${step.errors.length}`,
    )
    for (const late of step.linked)
      if (late.frame > 300) console.log(`  linked at ${late.frame}: ${late.name} ${late.owners}`)
    for (const large of step.over)
      if (large.frame > 300) console.log(`  over at ${large.frame}: ${JSON.stringify(large)}`)
    await Bun.write(out, JSON.stringify({ samples, over, linked, errors }))
  }
  const steady = samples.filter(({ frame }) => frame > 18000)
  for (const name of levelNumbers) {
    const { early, middle, late, grows } = levelTrend(steady.map((sample) => sample[name]))
    console.log(
      `${grows ? 'GROWS' : 'level'} ${name}: ${early.toFixed(0)} ${middle.toFixed(0)} ${late.toFixed(0)}`,
    )
  }
  const paths = new Set(steady.flatMap(({ lists }) => Object.keys(lists)))
  for (const path of paths) {
    const { early, middle, late, grows } = levelTrend(steady.map(({ lists }) => lists[path] ?? 0))
    if (grows)
      console.log(`GROWS ${path}: ${early.toFixed(0)} ${middle.toFixed(0)} ${late.toFixed(0)}`)
  }
  await browser.close()
  server.stop(true)
}
