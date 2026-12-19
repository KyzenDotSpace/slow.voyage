import { expect, test } from 'bun:test'
import { holdPlan, QualityHold, quantizedScale, rampScale } from './quality-hold'

interface Drive {
  frame: (time: number, steps: number) => number
  gpu?: (frame: number) => number
  busy?: (time: number) => boolean
  capped?: boolean
}

function drive(hold: QualityHold, seconds: number, plan: Drive) {
  const lowered: number[] = []
  let time = 0
  while (time < seconds) {
    const frame = plan.frame(time, lowered.length)
    const verdict = hold.step(
      frame,
      plan.busy?.(time) ?? false,
      plan.capped ?? false,
      plan.gpu?.(frame) ?? 0,
    )
    if (verdict === 'lower') lowered.push(time)
    time += frame
  }
  return lowered
}

const smooth = () => 1 / 60
const heavy = () => 1 / 22
const gpuBound = (frame: number) => frame * 0.95

test('nothing changes before the drive starts', () => {
  const hold = new QualityHold()
  expect(drive(hold, 60, { frame: heavy, gpu: gpuBound })).toEqual([])
  expect(hold.phase).toBe('waiting')
})

test('a device that keeps up holds its starting quality for the whole drive', () => {
  const hold = new QualityHold()
  hold.begin()
  expect(drive(hold, 300, { frame: smooth, gpu: gpuBound })).toEqual([])
  expect(hold.phase).toBe('holding')
})

test('a slow graphics card steps down once at the start, after the warmup and the judging window', () => {
  const hold = new QualityHold()
  hold.begin()
  const lowered = drive(hold, 300, {
    frame: (_time, steps) => (steps ? 1 / 45 : 1 / 22),
    gpu: gpuBound,
  })
  expect(lowered.length).toBe(1)
  expect(lowered[0]).toBeGreaterThanOrEqual(holdPlan.warmup + holdPlan.judge - 0.1)
  expect(lowered[0]).toBeLessThan(holdPlan.warmup + holdPlan.judge + 1)
})

test('frames held back by the processor never lower the picture', () => {
  const hold = new QualityHold()
  hold.begin()
  expect(drive(hold, 300, { frame: heavy, gpu: (frame) => frame * 0.3 })).toEqual([])
})

test('a step that does not make frames quicker ends all stepping for the drive', () => {
  const hold = new QualityHold()
  hold.begin()
  expect(drive(hold, 300, { frame: heavy })).toHaveLength(1)
  expect(hold.phase).toBe('settled')
})

test('later steps need ten seconds of trouble and stay at least twenty seconds apart', () => {
  const hold = new QualityHold()
  hold.begin()
  const lowered = drive(hold, 300, {
    frame: (_time, steps) => (1 / 22) * 0.85 ** steps,
    gpu: gpuBound,
  })
  expect(lowered.length).toBeGreaterThan(1)
  for (let index = 1; index < lowered.length; index++)
    expect((lowered[index] ?? 0) - (lowered[index - 1] ?? 0)).toBeGreaterThanOrEqual(
      holdPlan.spacing,
    )
  expect(lowered.length).toBeLessThanOrEqual(300 / holdPlan.spacing)
})

test('short bursts of slow frames during the drive change nothing', () => {
  const hold = new QualityHold()
  hold.begin()
  const lowered = drive(hold, 300, {
    frame: (time) => (time > 20 && time % 12 < 4 ? 1 / 20 : 1 / 60),
    gpu: gpuBound,
  })
  expect(lowered).toEqual([])
})

test('frames while the world rebuilds or a fade runs are ignored', () => {
  const hold = new QualityHold()
  hold.begin()
  expect(drive(hold, 300, { frame: heavy, gpu: gpuBound, busy: () => true })).toEqual([])
})

test('a display capped at thirty frames a second is not mistaken for a struggling device', () => {
  const hold = new QualityHold()
  hold.begin()
  expect(drive(hold, 300, { frame: () => 1 / 30, gpu: gpuBound, capped: true })).toEqual([])
})

test('a pause after a settings change delays judging without losing the drive', () => {
  const hold = new QualityHold()
  hold.begin()
  drive(hold, 20, { frame: smooth, gpu: gpuBound })
  hold.pause(5)
  expect(drive(hold, 4.5, { frame: heavy, gpu: gpuBound })).toEqual([])
  expect(hold.trouble).toBe(0)
})

test('choosing a quality by hand starts a fresh judgement', () => {
  const hold = new QualityHold()
  hold.begin()
  drive(hold, 300, { frame: heavy })
  expect(hold.phase).toBe('settled')
  hold.reset()
  expect(hold.phase).toBe('judging')
  expect(hold.steps).toBe(0)
})

test('the render scale eases down over the ramp and never creeps back up', () => {
  let shown = 1
  const seen = new Set<number>()
  for (let time = 0; time < holdPlan.ramp + 0.5; time += 1 / 60) {
    shown = rampScale(shown, 1 - holdPlan.step, 1 / 60)
    seen.add(quantizedScale(shown))
  }
  expect(shown).toBeCloseTo(1 - holdPlan.step, 6)
  expect([...seen].sort((a, b) => b - a)).toEqual([1, 0.95, 0.9, 0.85])
  expect(rampScale(0.7, 1, 1 / 60)).toBe(1)
  expect(quantizedScale(0.7)).toBeCloseTo(0.7, 6)
})

test('a software renderer at one frame a second is judged within seconds, not minutes', () => {
  const hold = new QualityHold(holdPlan.softwareSlow)
  hold.begin()
  const lowered = drive(hold, 60, { frame: (_time, steps) => 0.9 * 0.6 ** steps })
  expect(lowered[0]).toBeLessThan(15)
})

test('one long stall counts as half a second at most', () => {
  const hold = new QualityHold()
  hold.begin()
  drive(hold, 20, { frame: smooth, gpu: gpuBound })
  hold.step(3, false, false, 2.9)
  expect(hold.trouble).toBeLessThanOrEqual(holdPlan.longestCounted)
})

test('a drive held back by the processor reports strain once so the next visit starts lower', () => {
  const hold = new QualityHold()
  hold.begin()
  const verdicts: string[] = []
  let time = 0
  while (time < 120) {
    const verdict = hold.step(1 / 12, false, false, 1 / 60)
    if (verdict) verdicts.push(verdict)
    time += 1 / 12
  }
  expect(verdicts).toEqual(['strained'])
})
