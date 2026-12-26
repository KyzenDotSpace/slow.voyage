export function middles(rounds: readonly (readonly number[])[]) {
  const [first] = rounds
  if (!first) return []
  return first.map((_, frame) => {
    const line = rounds.map((round) => round[frame] ?? 0).sort((a, b) => a - b)
    return line[line.length >> 1] as number
  })
}

export interface PartCost {
  name: string
  mean: number
  worst: number
  once: number
  over: number[]
  every: number
  frames: number[]
}

export function partCosts(rounds: readonly Record<string, readonly number[]>[], limit = 4) {
  const names = new Set(rounds.flatMap((round) => Object.keys(round)))
  const costs: PartCost[] = []
  for (const name of names) {
    const lines = rounds.map((round) => round[name] ?? [])
    const longest = lines.reduce((most, line) => (line.length > most.length ? line : most), [])
    const whole = lines.map((line) => (line.length ? line : longest.map(() => 0)))
    const middle = middles(whole)
    const least = longest.map((_, frame) => Math.min(...whole.map((line) => line[frame] ?? 0)))
    costs.push({
      name,
      mean: middle.reduce((sum, spent) => sum + spent, 0) / Math.max(1, middle.length),
      worst: Math.max(0, ...middle),
      once: Math.max(0, ...whole.flat()),
      over: [2, limit, limit * 2].map((bar) => middle.filter((spent) => spent > bar).length),
      every: least.filter((spent) => spent > limit).length,
      frames: middle.flatMap((spent, frame) => (spent > limit ? [frame] : [])),
    })
  }
  return costs.sort((a, b) => b.worst - a.worst)
}

interface Run {
  root: string
  landscape: string
  result: { own: Record<string, number[]>; whole: Record<string, number[]> }
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const files = (value('runs') ?? '.review/stream/runs.json').split(',')
  const only = value('only') ? new RegExp(value('only') as string) : null
  const least = Number(value('least') ?? 2)
  const runs: Run[] = (await Promise.all(files.map((file) => Bun.file(file).json()))).flat()
  for (const kind of ['whole', 'own'] as const)
    for (const landscape of [...new Set(runs.map((run) => run.landscape))].sort())
      for (const root of new Set(runs.map((run) => run.root))) {
        const rounds = runs.filter((run) => run.root === root && run.landscape === landscape)
        console.log(`\n${landscape} ${root}, ${kind} time, ${rounds.length} rounds`)
        console.log('part | mean | middle worst | worst once | over 2/4/8 | over 4 in every run')
        for (const cost of partCosts(rounds.map((run) => run.result[kind]))) {
          if (only ? !only.test(cost.name) : cost.worst < least) continue
          console.log(
            `${cost.name} | ${cost.mean.toFixed(3)} | ${cost.worst.toFixed(1)} | ${cost.once.toFixed(1)} | ${cost.over.join('/')} | ${cost.every} | ${cost.frames.slice(0, 6).join(' ')}`,
          )
        }
      }
  process.exit(0)
}
