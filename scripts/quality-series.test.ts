import { expect, test } from 'bun:test'
import { machines, type Run, refreshes, series, simulate, timers } from './quality-series'

type Kind = keyof typeof series
type Name = keyof typeof machines

const kinds = Object.keys(series) as Kind[]
const names = Object.keys(machines) as Name[]
const runs = names.flatMap((name) =>
  kinds.flatMap((kind) =>
    refreshes.flatMap((refresh) =>
      timers.map((timer) => ({
        name,
        kind,
        refresh,
        timer,
        label: `${name}, ${kind}, ${refresh} Hz, ${timer}`,
        run: simulate(machines[name], series[kind], refresh, timer),
      })),
    ),
  ),
)

type Limits = Partial<Record<Kind, [number, number]>>

const movement: Limits = {
  'outside early': [1, 4],
  'busy start': [1, 4],
  'outside long': [2, 8],
  landscape: [2, 3],
  weather: [2, 3],
  view: [2, 4],
  lighter: [2, 5],
  'slower display': [1, 3],
  'lasting slowdown': [4, 6],
  'slower processor': [5, 8],
}
const movementAtThirty: Limits = {
  ...movement,
  'outside twice': [1, 4],
  landscape: [2, 5],
  weather: [2, 5],
  view: [2, 5],
  'slower display': [1, 2],
}
const slowing: Kind[] = ['lasting slowdown', 'slower processor']
const lasting: Kind[] = ['alternating', ...slowing]
const deep: Kind[] = [...lasting, 'outside long', 'busy start']
const lateStart: Kind[] = ['outside early', 'busy start']
const able: Name[] = ['fast', 'middle']
const slowProcessors: Name[] = ['processor', 'ultra processor']
const slowSeconds: Partial<Record<Kind, number>> = { alternating: 25, 'lasting slowdown': 90 }
const beyondHelp: Partial<Record<Kind, Name[]>> = {
  spikes: slowProcessors,
  alternating: ['misjudged'],
  'lasting slowdown': ['slow', 'misjudged'],
  'slower processor': names,
}

type One = (typeof runs)[number]

const failing = (chosen: One[], fails: (run: Run, one: One) => boolean) =>
  chosen.filter((one) => fails(one.run, one)).map(({ label }) => label)
const loadGoesUnseen = ({ kind, refresh, timer }: One) =>
  (timer === 'none' || timer === 'overlapping') &&
  lateStart.includes(kind) &&
  refresh < (kind === 'busy start' ? 120 : 60)

for (const kind of kinds) {
  const chosen = runs.filter((one) => one.kind === kind)

  if (!slowing.includes(kind))
    test(`${kind}: the level at the start is the level for the whole drive`, () => {
      expect(chosen).toHaveLength(names.length * refreshes.length * timers.length)
      expect(
        failing(chosen, ({ start, atMinute, end }) => start !== atMinute || start !== end),
      ).toEqual([])
      expect(failing(chosen, ({ levelSteps }) => levelSteps > 0)).toEqual([])
    })

  if (!lasting.includes(kind))
    test(`${kind}: a machine that can keep up settles at 0.8 or more`, () => {
      const seen = chosen.filter((one) => able.includes(one.name) && !loadGoesUnseen(one))
      const least = kind === 'slower display' ? 0.75 : 0.8
      expect(failing(seen, ({ scale }) => scale < 0.8 - 1e-6)).toEqual([])
      if (!deep.includes(kind))
        expect(failing(seen, ({ lowest }) => lowest < least - 1e-6)).toEqual([])
    })

  test(`${kind}: the scale does not go up and down in turns`, () => {
    const limits = ({ refresh }: One) =>
      (refresh > 30 ? movement : movementAtThirty)[kind] ?? [1, 2]
    expect(failing(chosen, ({ turns }, one) => turns > limits(one)[0])).toEqual([])
    expect(failing(chosen, ({ scaleSteps }, one) => scaleSteps > limits(one)[1])).toEqual([])
  })

  test(`${kind}: every machine gets smooth within six seconds of its own slowness`, () => {
    const limit = lateStart.includes(kind) ? 10 + 6 : 6
    expect(failing(chosen, ({ smoothAt }) => smoothAt < 0 || smoothAt > limit)).toEqual([])
    const steady = chosen.filter(({ name }) => !beyondHelp[kind]?.includes(name))
    expect(failing(steady, ({ tooSlow }) => tooSlow > (slowSeconds[kind] ?? 7))).toEqual([])
  })
}

test('a fast machine keeps its full picture through every short disturbance', () => {
  const heavier: Kind[] = ['outside long', 'busy start', ...slowing, 'slower display']
  const fast = runs.filter(({ name, kind }) => name === 'fast' && !heavier.includes(kind))
  expect(failing(fast, ({ lowest }) => lowest < 1)).toEqual([])
  const shown = runs.filter(({ name, kind }) => name === 'fast' && kind === 'slower display')
  expect(failing(shown, ({ scale }) => scale < 1)).toEqual([])
})

test('a slowdown that lasts lowers every level by one and never by more', () => {
  const slowed = runs.filter(({ kind, refresh }) => kind === 'lasting slowdown' && refresh > 30)
  expect(failing(slowed, ({ levelSteps }) => levelSteps > 1)).toEqual([])
  const ways = new Set(slowed.map(({ run }) => `${run.start} to ${run.end}`))
  expect([...ways].sort()).toEqual([
    'high to plain',
    'low to low',
    'plain to low',
    'ultra to high',
    'ultra to ultra',
  ])
})

test('a processor that is too slow starts on low, also when its score asked for ultra', () => {
  const slow = runs.filter(({ name }) => slowProcessors.includes(name))
  expect(failing(slow, ({ start }) => start !== 'low')).toEqual([])
})

test('a clock that counts overlapping work more than once changes no drive', () => {
  const plain = runs.filter(({ timer, refresh }) => timer === 'none' && refresh > 30)
  const same = plain.filter(({ name, kind, refresh, run }) => {
    const other = runs.find(
      (one) =>
        one.timer === 'overlapping' &&
        one.name === name &&
        one.kind === kind &&
        one.refresh === refresh,
    )?.run
    return other?.end === run.end && Math.abs(other.scale - run.scale) < 0.06
  })
  expect(plain.filter((one) => !same.includes(one)).map(({ label }) => label)).toEqual([])
})
