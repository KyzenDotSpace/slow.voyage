import { expect, test } from 'bun:test'
import { lateFileScript, lateFiles } from './late-files'

const now = 1_800_000_000_000

function page(missingFor?: number, rules = 900) {
  const heard = new Map<string, (event: { target: object }) => void>()
  const waits: { run: () => void; delay: number }[] = []
  const stored = new Map<string, string>()
  if (missingFor !== undefined) stored.set(lateFiles.key, String(now - missingFor))
  const seen = { ready: false, driving: false, reloads: 0 }
  new Function(
    'addEventListener',
    'document',
    'sessionStorage',
    'location',
    'setTimeout',
    'Date',
    lateFileScript,
  )(
    (name: string, listener: (event: { target: object }) => void) => heard.set(name, listener),
    {
      querySelector: (names: string) =>
        seen.driving || (seen.ready && names.includes('is-ready')) ? {} : null,
      querySelectorAll: () => [{ sheet: { cssRules: { length: rules } } }],
    },
    {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: unknown) => stored.set(key, String(value)),
    },
    { reload: () => seen.reloads++ },
    (run: () => void, delay: number) => waits.push({ run, delay }),
    { now: () => now },
  )
  return {
    seen,
    waits,
    fail: (target: object) => heard.get('error')?.({ target }),
    load: () => heard.get('load')?.({ target: {} }),
    failLoad: () => heard.get('vite:preloadError')?.({ target: {} }),
  }
}

test('a start without its main script loads the page again once after a short wait', () => {
  const { seen, waits, fail, failLoad } = page()
  fail({ tagName: 'SCRIPT' })
  failLoad()
  expect(waits.map(({ delay }) => delay)).toEqual([lateFiles.wait])
  expect(seen.reloads).toBe(0)
  waits[0]?.run()
  expect(seen.reloads).toBe(1)
})

test('a missing part of the game loads the page again too', () => {
  const { seen, waits, failLoad } = page()
  failLoad()
  waits[0]?.run()
  expect(seen.reloads).toBe(1)
})

test('a game that is ready or driving never loads again', () => {
  const ready = page()
  ready.seen.ready = true
  ready.failLoad()
  expect(ready.waits).toHaveLength(0)
  const late = page()
  late.failLoad()
  late.seen.driving = true
  late.waits[0]?.run()
  expect(late.seen.reloads).toBe(0)
})

test('a start without its style sheet loads again until the drive begins', () => {
  const waiting = page(undefined, 0)
  waiting.seen.ready = true
  waiting.load()
  waiting.waits[0]?.run()
  expect(waiting.seen.reloads).toBe(1)
  const moving = page(undefined, 0)
  moving.load()
  moving.seen.driving = true
  moving.waits[0]?.run()
  expect(moving.seen.reloads).toBe(0)
})

test('a start with all its files does not load again', () => {
  const { waits, load } = page()
  load()
  expect(waits).toHaveLength(0)
})

test('a missing picture does not load the page again', () => {
  const { waits, fail } = page()
  fail({ tagName: 'IMG' })
  fail({ tagName: 'LINK', rel: 'modulepreload' })
  expect(waits).toHaveLength(0)
})

test('the waits grow until a minute and a half is over, then the page stays', () => {
  const loads: number[] = []
  let time = 0
  for (let i = 0; i < 50; i++) {
    const { seen, waits, failLoad } = page(time)
    failLoad()
    if (!waits[0]) break
    waits[0].run()
    expect(seen.reloads).toBe(1)
    time += waits[0].delay + 500
    loads.push(time)
  }
  expect(loads.length).toBeGreaterThan(4)
  expect(loads.length).toBeLessThan(10)
  expect(loads[0]).toBeLessThan(4000)
  expect(loads.at(-1)).toBeGreaterThan(lateFiles.patience)
})

test('a file that is missing again much later gets the whole time again', () => {
  const { seen, waits, failLoad } = page(lateFiles.forgotten + 1)
  failLoad()
  expect(waits.map(({ delay }) => delay)).toEqual([lateFiles.wait])
  waits[0]?.run()
  expect(seen.reloads).toBe(1)
})
