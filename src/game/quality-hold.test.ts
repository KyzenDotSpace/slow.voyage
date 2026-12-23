import { expect, test } from 'bun:test'
import {
  type HoldVerdict,
  holdPlan,
  loweredScale,
  QualityHold,
  quantizedScale,
  rampScale,
  scaleFloor,
} from './quality-hold'

interface Drive {
  frame: (time: number, scale: number) => number
  gpu?: (frame: number) => number
  busy?: (time: number) => boolean
  pace?: (time: number) => number
  capped?: boolean
}

function drive(hold: QualityHold, seconds: number, plan: Drive, floor: number = holdPlan.floor) {
  const events: { time: number; verdict: HoldVerdict; scale: number }[] = []
  let time = 0
  let scale = 1
  let before = 1
  while (time < seconds) {
    const frame = plan.frame(time, scale)
    const verdict = hold.step(
      frame,
      plan.busy?.(time) ?? false,
      plan.capped ?? false,
      plan.gpu?.(frame) ?? 0,
      plan.pace?.(time) ?? 0,
    )
    if (verdict === 'lower') {
      before = scale
      scale = loweredScale(scale, hold.median, floor)
    }
    if (verdict === 'raise') {
      before = scale
      scale = Math.min(1, scale + holdPlan.raise)
    }
    if (verdict === 'revert') scale = before
    if (verdict) events.push({ time, verdict, scale })
    time += frame
  }
  return { events, scale, lowered: events.filter(({ verdict }) => verdict === 'lower') }
}

const smooth = () => 1 / 60
const heavy = () => 1 / 22
const byPixels = (full: number) => (_time: number, scale: number) =>
  Math.max(1 / 120, full * scale * scale)
const gpuBound = (frame: number) => frame * 0.95

function begun(slow?: number) {
  const hold = new QualityHold(slow)
  hold.begin()
  return hold
}

test('nothing changes before the drive starts', () => {
  const hold = new QualityHold()
  expect(drive(hold, 60, { frame: heavy, gpu: gpuBound }).events).toEqual([])
  expect(hold.phase).toBe('waiting')
})

test('a device that keeps up is never lowered', () => {
  expect(drive(begun(), 300, { frame: smooth, gpu: gpuBound }).lowered).toEqual([])
})

test('a drive at 40 frames a second counts as slow and reaches 55 within ten seconds', () => {
  const plan = { frame: byPixels(1 / 40), gpu: gpuBound }
  const { lowered } = drive(begun(), 10, plan)
  expect(lowered[0]?.time).toBeLessThan(holdPlan.warmup + holdPlan.judge + 1)
  const { scale } = drive(begun(), 10, plan)
  expect(plan.frame(0, scale)).toBeLessThanOrEqual(holdPlan.slow)
})

test('a very heavy picture gets bigger steps than a slightly heavy one', () => {
  expect(loweredScale(1, 1 / 20, 0.5)).toBeCloseTo(1 - holdPlan.largestStep, 6)
  expect(loweredScale(1, 1 / 54, 0.5)).toBeGreaterThan(0.9)
  expect(loweredScale(1, 1 / 54, 0.5)).toBeLessThanOrEqual(1 - holdPlan.smallestStep)
  expect(loweredScale(0.55, 1 / 20, 0.5)).toBe(0.5)
})

test('only sharp screens go down to half, ordinary ones keep most of their pixels', () => {
  expect(scaleFloor(2)).toBe(holdPlan.lowestFloor)
  expect(scaleFloor(1)).toBe(holdPlan.floor)
  expect(scaleFloor(1.7)).toBeCloseTo(1 / 1.7, 6)
})

test('the picture gets sharper again once a heavy stretch is over', () => {
  const { scale } = drive(begun(), 300, {
    frame: (time, scale) => byPixels(time < 30 ? 1 / 35 : 1 / 70)(time, scale),
    gpu: gpuBound,
  })
  expect(scale).toBe(1)
})

test('a sharper picture that turns out too heavy goes back and is tried less and less often', () => {
  const { events } = drive(begun(), 1200, { frame: byPixels(1 / 45), gpu: gpuBound })
  const raised = events.filter(({ verdict }) => verdict === 'raise').map(({ time }) => time)
  expect(raised.length).toBeGreaterThan(2)
  expect(raised.length).toBeLessThan(16)
  const gaps = raised.slice(1).map((time, index) => time - (raised[index] ?? 0))
  expect(gaps.at(-1)).toBeGreaterThan(gaps[0] ?? 0)
})

test('frames held back by the processor never lower the picture', () => {
  const { lowered } = drive(begun(), 300, { frame: heavy, gpu: (frame) => frame * 0.3 })
  expect(lowered).toEqual([])
})

test('a step that does not make frames quicker is taken back', () => {
  const { events, scale } = drive(begun(), 20, { frame: heavy })
  expect(events.map(({ verdict }) => verdict)).toEqual(['lower', 'revert'])
  expect(scale).toBe(1)
})

test('a step judged while the car pulls away is kept, since parked frames tell nothing about driving ones', () => {
  const pullsAway = 5
  const { events, scale } = drive(begun(), 10, {
    frame: (time, scale) => byPixels(time < pullsAway ? 1 / 30 : 1 / 15)(time, scale),
    pace: (time) => (time < pullsAway ? 0 : 28),
  })
  expect(events.map(({ verdict }) => verdict)).not.toContain('revert')
  expect(events[0]?.verdict).toBe('lower')
  expect(scale).toBeLessThan(0.9)
})

test('a lone burst of slow frames changes nothing', () => {
  const { lowered } = drive(begun(), 300, {
    frame: (time) => (time > 20 && time % 12 < 0.7 ? 1 / 20 : 1 / 60),
    gpu: gpuBound,
  })
  expect(lowered).toEqual([])
})

test('frames while the world rebuilds or a fade runs are ignored', () => {
  const { events } = drive(begun(), 300, { frame: heavy, gpu: gpuBound, busy: () => true })
  expect(events).toEqual([])
})

test('a display capped at thirty frames a second is not mistaken for a struggling device', () => {
  const { lowered } = drive(begun(), 300, { frame: () => 1 / 30, gpu: gpuBound, capped: true })
  expect(lowered).toEqual([])
})

test('a pause after a settings change delays judging', () => {
  const hold = begun()
  drive(hold, 20, { frame: smooth, gpu: gpuBound })
  hold.pause(5)
  expect(drive(hold, 4.5, { frame: heavy, gpu: gpuBound }).events).toEqual([])
})

test('choosing a quality by hand starts a fresh judgement', () => {
  const hold = begun()
  drive(hold, 20, { frame: heavy })
  expect(hold.steps).toBe(1)
  hold.reset()
  expect(hold.phase).toBe('judging')
  expect(hold.steps).toBe(0)
})

test('the render scale eases both ways in small steps', () => {
  let shown = 1
  const seen = new Set<number>()
  for (let time = 0; time < holdPlan.ramp; time += 1 / 60) {
    shown = rampScale(shown, 0.85, 1 / 60)
    seen.add(quantizedScale(shown))
  }
  expect(shown).toBeCloseTo(0.85, 6)
  expect([...seen].sort((a, b) => b - a)).toEqual([1, 0.95, 0.9, 0.85])
  expect(rampScale(0.7, 1, 1 / 60)).toBeLessThan(0.72)
  expect(rampScale(0.7, 1, 10)).toBe(1)
})

test('a software renderer at one frame a second is judged within seconds, not minutes', () => {
  const { lowered } = drive(begun(holdPlan.softwareSlow), 60, { frame: () => 0.9 })
  expect(lowered[0]?.time).toBeLessThan(15)
})

test('one long stall changes nothing', () => {
  const hold = begun()
  drive(hold, 20, { frame: smooth, gpu: gpuBound })
  expect(hold.step(3, false, false, 2.9)).toBeNull()
  expect(drive(hold, 20, { frame: smooth, gpu: gpuBound }).lowered).toEqual([])
})

test('a drive held back by the processor reports strain once so the next visit starts lower', () => {
  const { events } = drive(begun(), 120, { frame: () => 1 / 12, gpu: () => 1 / 60 })
  expect(events.map(({ verdict }) => verdict)).toEqual(['strained'])
})
