import { describe, expect, test } from 'bun:test'
import { randomTrials, runTrial, trials } from './pilot-trials'
import { tumble } from './rollover'
import type { Vehicle } from './world'

const verdictOf = (outcome: ReturnType<typeof runTrial>) => ({
  passed: outcome.passed,
  rescues: outcome.rescues,
  stall: outcome.longestStall,
  upright: outcome.leaned < tumble.tipped,
})

describe('autodrive finds its way back to the road', () => {
  test.each(trials.map((trial) => trial.name))('touring car %s', (name) => {
    const trial = trials.find((candidate) => candidate.name === name)
    if (!trial) throw new Error(name)
    expect(verdictOf(runTrial(trial))).toEqual({
      passed: true,
      rescues: 0,
      stall: 0,
      upright: true,
    })
  })

  const fleet: [Vehicle, string][] = [
    ['bus', 'behind a garage, facing away'],
    ['bus', 'ringed by rocks with one gap behind'],
    ['bus', 'outside a guardrail'],
    ['bus', 'across a steep slope'],
    ['motorcycle', 'behind a garage, facing away'],
    ['motorcycle', 'on a steep slope, facing uphill'],
    ['supercar', 'in shallow water by the shore'],
    ['pickup', 'nose into a tree'],
  ]
  test.each(fleet)('%s %s', (vehicle, name) => {
    const trial = trials.find((candidate) => candidate.name === name)
    if (!trial) throw new Error(name)
    const outcome = runTrial({ ...trial, settings: { ...trial.settings, vehicle } })
    expect(verdictOf(outcome)).toEqual({ passed: true, rescues: 0, stall: 0, upright: true })
  })

  const drops = randomTrials(30, 4)
  test.each(drops.map((trial) => `${trial.settings?.vehicle} ${trial.name}`))('%s', (name) => {
    const trial = drops.find(
      (candidate) => `${candidate.settings?.vehicle} ${candidate.name}` === name,
    )
    if (!trial) throw new Error(name)
    expect(verdictOf(runTrial(trial))).toEqual({
      passed: true,
      rescues: 0,
      stall: 0,
      upright: true,
    })
  })
})
