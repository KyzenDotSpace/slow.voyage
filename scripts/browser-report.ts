import { z } from 'zod'

const moment = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('listed'), test: z.string() }),
  z.object({ kind: z.literal('started'), test: z.string(), at: z.number() }),
  z.object({ kind: z.literal('phase'), test: z.string(), phase: z.string(), at: z.number() }),
  z.object({
    kind: z.literal('ended'),
    test: z.string(),
    at: z.number(),
    passed: z.boolean(),
  }),
])

export type Moment = z.infer<typeof moment>

export interface TestTimes {
  test: string
  state: 'waiting' | 'running' | 'passed' | 'failed'
  total: number
  phase: string
  phases: Map<string, number>
}

export function readMoments(log: string) {
  return log
    .split('\n')
    .slice(0, -1)
    .map((line) => moment.parse(JSON.parse(line)))
}

export function timeTests(moments: readonly Moment[], now: number) {
  const tests = new Map<string, TestTimes & { began: number; since: number }>()
  for (const entry of moments) {
    if (entry.kind === 'listed') {
      tests.set(entry.test, {
        test: entry.test,
        state: 'waiting',
        total: 0,
        phase: '',
        phases: new Map(),
        began: 0,
        since: 0,
      })
      continue
    }
    const times = tests.get(entry.test)
    if (!times) throw new Error(`The browser test log never listed ${entry.test}`)
    if (entry.kind === 'started') {
      times.state = 'running'
      times.phase = 'setup'
      times.began = times.since = entry.at
      continue
    }
    closePhase(times, entry.at)
    if (entry.kind === 'phase') times.phase = entry.phase
    else times.state = entry.passed ? 'passed' : 'failed'
  }
  for (const times of tests.values()) if (times.state === 'running') closePhase(times, now)
  return [...tests.values()] as TestTimes[]
}

function closePhase(times: TestTimes & { began: number; since: number }, at: number) {
  times.phases.set(times.phase, (times.phases.get(times.phase) ?? 0) + at - times.since)
  times.since = at
  times.total = at - times.began
}

const seconds = (time: number) => `${(time / 1000).toFixed(1)} s`

const split = (phases: Map<string, number>) =>
  [...phases]
    .filter(([, time]) => time >= 50)
    .map(([phase, time]) => `${phase} ${seconds(time)}`)
    .join(', ')

export function describeTimes(tests: readonly TestTimes[]) {
  const ran = tests.filter((times) => times.state !== 'waiting')
  const totals = new Map<string, number>()
  for (const { phases } of ran)
    for (const [phase, time] of phases) totals.set(phase, (totals.get(phase) ?? 0) + time)
  const slowest = [...totals].sort((a, b) => b[1] - a[1])
  return [
    'Browser test times:',
    ...[...ran]
      .sort((a, b) => b.total - a.total)
      .map(
        ({ test, state, total, phases }) =>
          `  ${seconds(total).padStart(7)} ${state} ${test} (${split(phases)})`,
      ),
    'Time in each phase, added over the tests:',
    ...slowest.map(([phase, time]) => `  ${seconds(time).padStart(7)} ${phase}`),
  ].join('\n')
}

export function describeUnfinished(tests: readonly TestTimes[]) {
  const running = tests.filter((times) => times.state === 'running')
  const waiting = tests.filter((times) => times.state === 'waiting')
  return [
    `Still running at the limit: ${running.length}`,
    ...running.map(
      ({ test, total, phase, phases }) =>
        `  ${test}: ${seconds(total)} so far, ${seconds(phases.get(phase) ?? 0)} in ${phase}`,
    ),
    `Not started: ${waiting.length}`,
    ...waiting.map(({ test }) => `  ${test}`),
  ].join('\n')
}
