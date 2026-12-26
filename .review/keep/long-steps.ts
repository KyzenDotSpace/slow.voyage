import { mkdir } from 'node:fs/promises'
import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import type { Season } from '../src/game/world'
import { streamOnce, unpackLog } from './stream-steps'
import type { StreamResult } from './stream-steps-page'

export interface LongStep {
  name: string
  drive: string
  count: number
  middle: number
  worst: number
  over: number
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
    const over = middles.filter((spent) => spent > limit).length
    const sorted = middles.sort((a, b) => a - b)
    table.push({
      name,
      drive,
      count: steps.length,
      middle: sorted[sorted.length >> 1] ?? 0,
      worst,
      over,
    })
  }
  return table.sort((a, b) => b.worst - a.worst)
}

export interface Offender {
  name: string
  worst: number
  over: number
  count: number
  drives: string[]
  place: string
}

export function gather(tables: readonly LongStep[], place: (name: string) => string): Offender[] {
  const found = new Map<string, Offender & { at: LongStep[] }>()
  for (const step of tables) {
    const entry = found.get(step.name) ?? {
      name: step.name,
      worst: 0,
      over: 0,
      count: 0,
      drives: [],
      place: '',
      at: [],
    }
    entry.over += step.over
    entry.count += step.count
    entry.worst = Math.max(entry.worst, step.worst)
    if (step.over) entry.at.push(step)
    found.set(step.name, entry)
  }
  return [...found.values()]
    .map(({ at, ...entry }) => ({
      ...entry,
      drives: at.sort((a, b) => b.worst - a.worst).map((step) => step.drive),
      place: place(entry.name),
    }))
    .sort((a, b) => b.worst - a.worst)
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
  let failed = 0
  const lane = async () => {
    for (let drive = jobs.shift(); drive; drive = jobs.shift()) {
      const label = `${drive.landscape} ${drive.season} ${drive.speed}`
      try {
        const result = await streamOnce(
          { root, landscape: drive.landscape as Landscape, season: drive.season as Season },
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
        drive.results.push({ names: result.names, log: unpackLog(result.packed) })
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
  const names = [...new Bun.Glob('src/game/**/*.ts').scanSync('.')].filter(
    (path) => !path.endsWith('.test.ts'),
  )
  const files = await Promise.all(
    names.sort().map(async (path) => ({ path, text: await Bun.file(path).text() })),
  )
  const place = placeSteps(files)
  const table = gather(tables, (name) => place(name, owners))
  await Bun.write(`${folder}/table.json`, JSON.stringify(table))
  console.log('\nms | over | times | step | place | drives')
  for (const step of table.slice(0, Number(value('top') ?? 30)))
    console.log(
      `${step.worst.toFixed(2)} | ${step.over} | ${step.count} | ${step.name} | ${step.place} | ${step.drives.slice(0, 3).join(', ')}${step.drives.length > 3 ? ` and ${step.drives.length - 3} more` : ''}`,
    )
  process.exit(failed ? 1 : 0)
}
