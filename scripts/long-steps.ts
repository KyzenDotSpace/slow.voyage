import { mkdir } from 'node:fs/promises'
import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import type { Season } from '../src/game/world'
import { streamOnce, unpackLog, withoutCollections } from './stream-steps'
import type { StreamResult } from './stream-steps-page'

export interface LongStep {
  name: string
  drive: string
  count: number
  middle: number
  typical: number
  worst: number
  over: number
  at: number[]
}

type Round = Pick<StreamResult, 'names' | 'log'>

export function longSteps(rounds: readonly Round[], drive: string, limit: number): LongStep[] {
  const lines = rounds.map((round) => {
    const steps = new Map<string, number[]>()
    for (let index = 0; index < round.log.names.length; index++) {
      const name = round.names[round.log.names[index] ?? 0] ?? ''
      const line = steps.get(name)
      if (line) line.push(round.log.spent[index] ?? 0)
      else steps.set(name, [round.log.spent[index] ?? 0])
    }
    return steps
  })
  const [first] = lines
  if (!first) return []
  const places = new Map<string, number[]>()
  const [{ names, log }] = rounds as [Round]
  for (let index = 0; index < log.names.length; index++) {
    const name = names[log.names[index] ?? 0] ?? ''
    const line = places.get(name)
    if (line) line.push(log.frames[index] ?? 0)
    else places.set(name, [log.frames[index] ?? 0])
  }
  const table: LongStep[] = []
  for (const [name, steps] of first) {
    for (const line of lines)
      if (line.get(name)?.length !== steps.length)
        throw new Error(`${drive}: ${name} did not run as often in every round.`)
    const middles = steps.map((_, index) => {
      const same = lines.map((line) => line.get(name)?.[index] ?? 0).sort((a, b) => a - b)
      return (same[same.length >> 1] ?? 0) / 1000
    })
    const worst = middles.reduce((most, spent) => Math.max(most, spent), 0)
    const at = middles.flatMap((spent, index) =>
      spent > limit ? [places.get(name)?.[index] ?? 0] : [],
    )
    const long = middles.filter((spent) => spent > limit).sort((a, b) => a - b)
    const sorted = middles.sort((a, b) => a - b)
    table.push({
      name,
      drive,
      count: steps.length,
      middle: sorted[sorted.length >> 1] ?? 0,
      typical: long[long.length >> 1] ?? 0,
      worst,
      over: long.length,
      at,
    })
  }
  return table.sort((a, b) => b.worst - a.worst)
}

export interface Offender {
  name: string
  typical: number
  worst: number
  over: number
  count: number
  share: number
  drives: string[]
  place: string
}

export type Order = 'share' | 'typical'

export function gather(
  tables: readonly LongStep[],
  place: (name: string) => string,
  repeats = 5,
  order: Order = 'share',
): Offender[] {
  const found = new Map<string, Offender & { steps: LongStep[] }>()
  for (const step of tables) {
    const entry = found.get(step.name) ?? {
      name: step.name,
      typical: 0,
      worst: 0,
      over: 0,
      count: 0,
      share: 0,
      drives: [],
      place: '',
      steps: [],
    }
    entry.over += step.over
    entry.count += step.count
    entry.worst = Math.max(entry.worst, step.worst)
    if (step.over) entry.steps.push(step)
    found.set(step.name, entry)
  }
  return [...found.values()]
    .filter(({ over }) => over >= repeats)
    .map(({ steps, ...entry }) => ({
      ...entry,
      share: entry.over / Math.max(1, entry.count),
      typical:
        steps.reduce((sum, step) => sum + step.typical * step.over, 0) / Math.max(1, entry.over),
      drives: steps.sort((a, b) => b.worst - a.worst).map((step) => step.drive),
      place: place(entry.name),
    }))
    .sort((a, b) => b[order] - a[order] || b.typical - a.typical)
}

export function placeSteps(files: readonly { path: string; text: string }[]) {
  const pauses = new Map<string, string[]>()
  const methods = new Map<string, string>()
  const heads = /function\*\s*(\w*)\s*\(|^\s*(?:private\s+|static\s+)*\*(\w+)\s*\(|\byield$/
  for (const { path, text } of files) {
    let owner = 'steps'
    let count = 0
    let kind = ''
    const add = (name: string, line: number) => {
      const places = pauses.get(name) ?? []
      places.push(`${path}:${line}`)
      pauses.set(name, places)
    }
    for (const [index, row] of text.split('\n').entries()) {
      const holder = /^(?:export )?(?:abstract )?class (\w+)/.exec(row)?.[1]
      if (holder) kind = holder
      const method = /^ {2}(?:private |static |override )*(\w+)(?:<[^>]*>)?\(/.exec(row)?.[1]
      if (method && kind) methods.set(`${kind}.${method}`, `${path}:${index + 1}`)
      const head = heads.exec(row)
      if (!head) continue
      if (head[0] !== 'yield') {
        owner = head[1] || head[2] || 'steps'
        count = 0
        add(owner, index + 1)
      } else {
        count++
        add(`${owner}#${count}`, index + 1)
      }
    }
  }
  return (name: string, owners: Record<string, string> = {}) => {
    if (name.startsWith('call '))
      return methods.get((owners[name.slice(5)] ?? '').replace(/\$\d+\./, '.')) ?? ''
    const [from, to] = name.split(' > ')
    const at = (label: string | undefined) =>
      (pauses.get(label ?? '') ?? []).slice(0, 3).join(' or ')
    return from === 'start' ? `before ${at(to)}` : at(from)
  }
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const list = (name: string, fallback: string) => (value(name) ?? fallback).split(',')
  const root = value('root') ?? 'dist/client'
  const landscapes = list('landscape', Object.keys(landscapeProfiles).sort().join(','))
  const seasons = list('season', 'summer,winter')
  const speeds = list('speed', '250,130').map(Number)
  const rounds = Number(value('rounds') ?? 3)
  const limit = Number(value('limit') ?? 1.5)
  const folder = value('out') ?? '.review/long-steps'
  await mkdir(folder, { recursive: true })
  const drives = seasons.flatMap((season) =>
    speeds.flatMap((speed) =>
      landscapes.map((landscape) => ({ landscape, season, speed, results: [] as Round[] })),
    ),
  )
  const jobs = drives.flatMap((drive) => Array.from({ length: rounds }, () => drive))
  const owners: Record<string, string> = {}
  const tables: LongStep[] = []
  const pauses: number[] = []
  let failed = 0
  const lane = async () => {
    for (let drive = jobs.shift(); drive; drive = jobs.shift()) {
      const label = `${drive.landscape} ${drive.season} ${drive.speed}`
      try {
        const result = await streamOnce(
          {
            root,
            landscape: drive.landscape as Landscape,
            season: drive.season as Season,
            roomy: true,
          },
          {
            frames: Number(value('seconds') ?? 180) * 60,
            warm: 60,
            speed: drive.speed / 3.6,
            clock: 'still',
            hashes: false,
            bare: false,
            every: true,
          },
        )
        Object.assign(owners, result.owners)
        const log = unpackLog(result.packed)
        log.spent = withoutCollections(log.spent, result.noticed, result.collections ?? [])
        drive.results.push({ names: result.names, log })
        pauses.push(...(result.collections ?? []).map(({ spent }) => spent))
        for (const error of new Set(result.errors)) console.log(`    ${label}: ${error}`)
        if (drive.results.length < rounds) continue
        const table = longSteps(drive.results, label, limit)
        drive.results = []
        tables.push(...table)
        await Bun.write(`${folder}/${label.replaceAll(' ', '-')}.json`, JSON.stringify(table))
        const over = table.filter((step) => step.over)
        console.log(
          `${label}: ${over.length} kinds of step over ${limit} ms, ${over.reduce((sum, step) => sum + step.over, 0)} steps, longest ${(table[0]?.worst ?? 0).toFixed(1)} ms ${table[0]?.name}`,
        )
      } catch (error) {
        failed++
        console.error(`${label}: ${error instanceof Error ? error.message : error}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Number(value('lanes') ?? 1) }, lane))
  const source = value('source') ?? '.'
  const names = [...new Bun.Glob('src/game/**/*.ts').scanSync(source)].filter(
    (path) => !path.endsWith('.test.ts'),
  )
  const files = await Promise.all(
    names.sort().map(async (path) => ({ path, text: await Bun.file(`${source}/${path}`).text() })),
  )
  const place = placeSteps(files)
  const table = gather(
    tables,
    (name) => place(name, owners),
    Number(value('repeats') ?? 5),
    value('by') === 'typical' ? 'typical' : 'share',
  )
  await Bun.write(`${folder}/table.json`, JSON.stringify(table))
  console.log('\nshare | typical ms | longest ms | over | times | step | place | drives')
  for (const step of table.slice(0, Number(value('top') ?? 30)))
    console.log(
      `${(step.share * 100).toFixed(2)} % | ${step.typical.toFixed(2)} | ${step.worst.toFixed(2)} | ${step.over} | ${step.count} | ${step.name} | ${step.place} | ${step.drives.slice(0, 3).join(', ')}${step.drives.length > 3 ? ` and ${step.drives.length - 3} more` : ''}`,
    )
  pauses.sort((a, b) => a - b)
  console.log(
    `\n${pauses.length} collections of memory left out, ${pauses.filter((spent) => spent > 4).length} over 4 ms, middle ${(pauses[pauses.length >> 1] ?? 0).toFixed(1)} ms, longest ${(pauses.at(-1) ?? 0).toFixed(1)} ms`,
  )
  process.exit(failed ? 1 : 0)
}
