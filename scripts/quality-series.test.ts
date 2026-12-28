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

const swingLimit: Partial<Record<Kind, number>> = {
  'outside twice': 3,
  'outside long': 3,
  'slower display': 3,
  'lasting slowdown': 7,
  'slower processor': 5,
  hot: 5,
}
const slowing: Kind[] = ['lasting slowdown', 'slower processor', 'hot']
const lasting: Kind[] = ['alternating', ...slowing]
const bursts: Kind[] = ['outside', 'outside early', 'busy start', 'outside twice', 'outside long']
const deep: Kind[] = [...lasting, ...bursts, 'garage', 'slower display']
const lateStart: Kind[] = ['outside early', 'busy start']
const able: Name[] = ['fast', 'middle']
const slowProcessors: Name[] = ['processor', 'ultra processor']
const slowSeconds: Partial<Record<Kind, number>> = {
  alternating: 60,
  spikes: 16,
  landscape: 13,
  'outside twice': 11,
  'outside long': 11,
  'lasting slowdown': 90,
  hot: 90,
}
const beyondHelp: Partial<Record<Kind, Name[]>> = {
  spikes: slowProcessors,
  alternating: ['misjudged'],
  'lasting slowdown': ['slow', 'misjudged'],
  hot: ['slow', 'misjudged'],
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
      expect(failing(seen, ({ scale }) => scale < 0.8 - 1e-6)).toEqual([])
      if (!deep.includes(kind))
        expect(failing(seen, ({ lowest }) => lowest < 0.8 - 1e-6)).toEqual([])
    })

  test(`${kind}: the picture does not swing between sharp and soft`, () => {
    const limit = ({ name }: One) => swingLimit[kind] ?? (able.includes(name) ? 1 : 2)
    expect(failing(chosen, ({ swings }, one) => swings > limit(one))).toEqual([])
  })

  test(`${kind}: every machine gets smooth within seven seconds of its own slowness`, () => {
    const limit = lateStart.includes(kind) ? 10 + 7 : 7
    expect(failing(chosen, ({ smoothAt }) => smoothAt < 0 || smoothAt > limit)).toEqual([])
    const steady = chosen.filter(({ name }) => !beyondHelp[kind]?.includes(name))
    expect(failing(steady, ({ tooSlow }) => tooSlow > (slowSeconds[kind] ?? 8))).toEqual([])
  })
}

test('a fast machine keeps its full picture through every short disturbance', () => {
  const heavier: Kind[] = [...bursts, ...slowing, 'slower display']
  const fast = runs.filter(({ name, kind }) => name === 'fast' && !heavier.includes(kind))
  expect(failing(fast, ({ lowest }) => lowest < 1)).toEqual([])
  const shown = runs.filter(({ name, kind }) => name === 'fast' && kind === 'slower display')
  expect(failing(shown, ({ scale }) => scale < 1)).toEqual([])
})

test('long after a lasting slowdown a machine only tries one small step every six minutes', () => {
  for (const name of names) {
    const raises: number[] = []
    const seen: number[] = []
    let last = 0
    const watch = (time: number, scale: number) => {
      if (time < 600) last = scale
      else {
        if (scale > last) raises.push(time)
        last = scale
        seen.push(scale)
      }
    }
    simulate(machines[name], series['lasting slowdown'], 60, 'none', undefined, 1320, watch)
    expect(raises.length, name).toBeLessThanOrEqual(3)
    expect(Math.max(...seen) - Math.min(...seen), name).toBeLessThan(0.11)
  }
})

const longDrive = (card: number) => {
  const seconds = 900
  const late: number[] = Array(seconds / 60).fill(0)
  const sizes = new Set<number>()
  let last = 0
  const processor = { ultra: 1, high: 1, plain: 1, low: 1 }
  const machine = { ...machines.middle, card, processor, ratio: 1 }
  simulate(machine, series.quiet, 60, 'none', undefined, seconds, (time, scale) => {
    const minute = Math.floor(time / 60)
    if (time - last > 1 / 40 && minute < late.length) late[minute] = (late[minute] ?? 0) + 1
    last = time
    sizes.add(scale)
  })
  return { late: late.slice(4), sizes: [...sizes] }
}

test('a machine at its limit settles at a size with few doubled frames', () => {
  for (const card of [18, 19, 21, 24]) {
    const { late } = longDrive(card)
    const mean = late.reduce((sum, count) => sum + count, 0) / late.length
    expect(mean, `${card} ms`).toBeLessThan(40)
    expect(Math.max(...late), `${card} ms`).toBeLessThan(100)
  }
})

test('a machine that can draw the full picture never leaves it', () => {
  for (const card of [12, 16, 16.5]) expect(longDrive(card).sizes, `${card} ms`).toEqual([1])
})

test('after any burst every machine that could draw the full picture draws it again', () => {
  const whole: Name[] = ['fast', 'middle']
  const seen = runs.filter(({ name, kind }) => whole.includes(name) && bursts.includes(kind))
  expect(failing(seen, ({ scale }) => scale < 1)).toEqual([])
})

test('a slowdown that lasts lowers every level by one and never by more', () => {
  const slowed = runs.filter(({ kind, refresh }) => kind === 'lasting slowdown' && refresh > 30)
  expect(failing(slowed, ({ levelSteps }) => levelSteps > 1)).toEqual([])
  const ways = new Set(slowed.map(({ run }) => `${run.start} to ${run.end}`))
  expect([...ways].sort()).toEqual([
    'high to high',
    'high to plain',
    'low to low',
    'plain to low',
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
