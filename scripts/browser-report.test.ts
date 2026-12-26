import { expect, test } from 'bun:test'
import { describeTimes, describeUnfinished, readMoments, timeTests } from './browser-report'

const log = `${[
  { kind: 'listed', test: 'drives' },
  { kind: 'listed', test: 'stops' },
  { kind: 'listed', test: 'waits' },
  { kind: 'started', test: 'drives', at: 1000 },
  { kind: 'started', test: 'stops', at: 1000 },
  { kind: 'phase', test: 'drives', phase: 'page load', at: 1200 },
  { kind: 'phase', test: 'stops', phase: 'page load', at: 1500 },
  { kind: 'phase', test: 'drives', phase: 'checks', at: 4200 },
  { kind: 'ended', test: 'drives', at: 5200, passed: true },
]
  .map((entry) => JSON.stringify(entry))
  .join('\n')}\n`

test('each browser test and each phase gets its own time', () => {
  const tests = timeTests(readMoments(log), 9000)
  expect(tests.map(({ test, state, total }) => ({ test, state, total }))).toEqual([
    { test: 'drives', state: 'passed', total: 4200 },
    { test: 'stops', state: 'running', total: 8000 },
    { test: 'waits', state: 'waiting', total: 0 },
  ])
  expect([...(tests[0]?.phases ?? [])]).toEqual([
    ['setup', 200],
    ['page load', 3000],
    ['checks', 1000],
  ])
  expect(describeTimes(tests)).toBe(
    [
      'Browser test times:',
      '    8.0 s running stops (setup 0.5 s, page load 7.5 s)',
      '    4.2 s passed drives (setup 0.2 s, page load 3.0 s, checks 1.0 s)',
      'Time in each phase, added over the tests:',
      '   10.5 s page load',
      '    1.0 s checks',
      '    0.7 s setup',
    ].join('\n'),
  )
})

test('a stopped run names the tests still running, their phase and those not started', () => {
  expect(describeUnfinished(timeTests(readMoments(log), 9000))).toBe(
    [
      'Still running at the limit: 1',
      '  stops: 8.0 s so far, 7.5 s in page load',
      'Not started: 1',
      '  waits',
    ].join('\n'),
  )
})

test('a line cut short by the stop is ignored', () => {
  expect(readMoments(`${log}{"kind":"sta`)).toEqual(readMoments(log))
})

test('a failed test is reported as failed', () => {
  const failed = log.replace('"passed":true', '"passed":false')
  expect(describeTimes(timeTests(readMoments(failed), 9000))).toContain('4.2 s failed drives')
})
