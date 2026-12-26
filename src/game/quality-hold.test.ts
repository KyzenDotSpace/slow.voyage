import { expect, test } from 'bun:test'
import {
  type HoldVerdict,
  holdPlan,
  type Level,
  loweredScale,
  QualityHold,
  quantizedScale,
  rampScale,
  type Stage,
  scaleFloor,
  startVerdict,
} from './quality-hold'

interface Drive {
  frame: (time: number, scale: number) => number
  gpu?: (frame: number) => number
  busy?: (time: number) => boolean
  pace?: (time: number) => number
  capped?: boolean | ((time: number) => boolean)
}

function drive(hold: QualityHold, seconds: number, plan: Drive, floor: number = holdPlan.floor) {
  const events: { time: number; verdict: HoldVerdict; scale: number }[] = []
  let time = 0
  hold.floor = floor
  while (time < seconds) {
    const frame = plan.frame(time, hold.scale)
    const verdict = hold.step(
      frame,
      plan.busy?.(time) ?? false,
      typeof plan.capped === 'function' ? plan.capped(time) : (plan.capped ?? false),
      plan.gpu?.(frame) ?? 0,
      plan.pace?.(time) ?? 0,
    )
    if (verdict) events.push({ time, verdict, scale: hold.scale })
    time += frame
  }
  return { events, scale: hold.scale, lowered: events.filter(({ verdict }) => verdict === 'lower') }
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
  expect(lowered[0]?.time).toBeLessThan(holdPlan.warmup + holdPlan.opening + holdPlan.window)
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

test('a picture that only fits when smaller is not raised and lowered in turns', () => {
  for (const gpu of [gpuBound, undefined]) {
    const run = drive(begun(), 1200, { frame: byPixels(1 / 45), gpu })
    const events = run.events.filter(({ verdict }) => verdict !== 'calm')
    const turns = events.filter(
      ({ scale }, index) =>
        index > 0 &&
        (scale - (events[index - 1]?.scale ?? 1)) *
          ((events[index - 1]?.scale ?? 1) - (events[index - 2]?.scale ?? 1)) <
          0,
    )
    expect(turns.length).toBeLessThanOrEqual(gpu ? 1 : 2)
    expect(events.filter(({ verdict }) => verdict === 'lower')).toHaveLength(1)
    expect(run.scale).toBeGreaterThanOrEqual(0.8)
  }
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

test('a drive held back by the processor reports strain once', () => {
  const { events } = drive(begun(), 120, { frame: () => 1 / 12, gpu: () => 1 / 60 })
  expect(events.map(({ verdict }) => verdict)).toEqual(['strained'])
})

test('a first slow second is forgiven while frames keep getting quicker', () => {
  const { lowered } = drive(begun(), 60, {
    frame: (time) => 1 / 60 + 0.05 * Math.exp(-time / 1.3),
    gpu: gpuBound,
  })
  expect(lowered).toEqual([])
})

test('ten seconds of a busy graphics card change nothing once the drive has run well', () => {
  const plan = (time: number) => (time > 20 && time < 30 ? 1 / 24 : 1 / 60)
  for (const gpu of [gpuBound, undefined, () => 1 / 80])
    expect(
      drive(begun(), 120, { frame: plan, gpu }).events.filter(({ verdict }) => verdict !== 'calm'),
    ).toEqual([])
})

test('frames slower than the loading probe promised are taken for outside load', () => {
  const hold = new QualityHold()
  hold.expect(0.008, 0.7)
  hold.begin()
  const plan = { frame: (time: number) => (time < 10 ? 1 / 25 : 1 / 60) }
  expect(drive(hold, 60, plan).lowered).toEqual([])
})

test('the level falls only after half a minute at the lowest scale', () => {
  const { events, scale } = drive(begun(), 60, { frame: () => 1 / 40, gpu: gpuBound }, 1)
  const relief = events.find(({ verdict }) => verdict === 'relief')
  expect(relief?.time).toBeGreaterThan(holdPlan.relief)
  expect(scale).toBe(1)
})

test('the level of a drive that ran well holds for a minute of outside load', () => {
  const hold = begun()
  hold.floor = 1
  drive(hold, 20, { frame: smooth, gpu: gpuBound }, 1)
  const { events } = drive(hold, 90, { frame: () => 1 / 40, gpu: gpuBound }, 1)
  expect(events.find(({ verdict }) => verdict === 'relief')?.time).toBeGreaterThan(55)
})

test('a new landscape is judged afresh and keeps the scale that was found', () => {
  const hold = begun()
  drive(hold, 30, { frame: byPixels(1 / 45), gpu: gpuBound })
  const { scale } = hold
  expect(scale).toBeLessThan(1)
  hold.rejudge()
  expect(hold.scale).toBe(scale)
  const { lowered } = drive(hold, 20, { frame: byPixels(1 / 30), gpu: gpuBound })
  expect(lowered[0]?.time).toBeLessThan(5)
})

test('steady thirty frames a second count as slow once the machine is known to be busy', () => {
  const capped = { frame: () => 1 / 30, capped: true }
  const hold = new QualityHold()
  hold.expect(0.024, 0.7)
  hold.begin()
  expect(drive(hold, 10, capped).lowered.length).toBeGreaterThan(0)
  const quick = begun()
  drive(quick, 1, { frame: smooth })
  expect(drive(quick, 10, capped).lowered.length).toBeGreaterThan(0)
})

test('a software renderer walks down its own scales and never reports strain', () => {
  const hold = new QualityHold(holdPlan.softwareSlow)
  hold.ladder = [1, 0.75, 0.56, 0.42]
  hold.begin()
  const { events } = drive(hold, 400, { frame: (_time, scale) => 0.3 + 0.8 * scale * scale })
  expect(events.filter(({ verdict }) => verdict === 'lower').map(({ scale }) => scale)).toEqual([
    0.75, 0.56, 0.42,
  ])
  expect(events.map(({ verdict }) => verdict)).toContain('relief')
  expect(events.map(({ verdict }) => verdict)).not.toContain('strained')
  expect(events.map(({ verdict }) => verdict)).not.toContain('raise')
})

test('the loading probe settles the start level', () => {
  const steady = { ease: false, plain: false, weak: false }
  expect(startVerdict('ultra', { total: 0.015, waited: 0.01 })).toMatchObject(steady)
  expect(startVerdict('ultra', { total: 0.022, waited: 0.015 })).toMatchObject({
    ...steady,
    ease: true,
  })
  expect(startVerdict('ultra', { total: 0.05, waited: 0.04 })).toMatchObject({
    ease: true,
    plain: true,
  })
  expect(startVerdict('ultra', { total: 0.036, waited: 0.006 })).toMatchObject({
    ease: true,
    plain: false,
    weak: true,
  })
  expect(startVerdict('high', { total: 0.022, waited: 0.015 })).toMatchObject(steady)
  expect(startVerdict('high', { total: 0.03, waited: 0.02 })).toMatchObject({
    ...steady,
    plain: true,
  })
  expect(startVerdict('high', { total: 0.04, waited: 0.01 })).toMatchObject({
    ...steady,
    weak: true,
  })
})

const verdicts = ({ events }: ReturnType<typeof drive>) => events.map(({ verdict }) => verdict)

test('a display that goes from sixty to thirty frames costs no quality', () => {
  const plan = {
    frame: (time: number) => (time < 60 ? 1 / 60 : 1 / 30),
    capped: (time: number) => time > 61,
  }
  for (const gpu of [undefined, () => 0.008]) {
    const run = drive(begun(), 400, { ...plan, gpu })
    expect(verdicts(run)).not.toContain('strained')
    expect(verdicts(run)).not.toContain('relief')
    expect(run.lowered.length).toBeLessThanOrEqual(1)
    expect(run.scale).toBe(1)
  }
})

test('a display that shows thirty frames from the start costs no quality', () => {
  for (const gpu of [undefined, () => 0.015]) {
    const hold = new QualityHold()
    hold.expect(0.0166, 0.588)
    hold.begin()
    const run = drive(hold, 400, { frame: () => 1 / 30, capped: true, gpu })
    expect(verdicts(run)).not.toContain('strained')
    expect(verdicts(run)).not.toContain('relief')
    expect(run.scale).toBe(1)
  }
})

test('a machine that only manages thirty frames on a faster display is still helped', () => {
  const uneven = () => {
    let count = 0
    return () => {
      count++
      return count % 60 === 0 ? 0.05 : count % 60 === 1 ? 1 / 60 : 1 / 30
    }
  }
  const atFloor = drive(begun(), 60, { frame: uneven(), capped: true }, 1)
  expect(atFloor.events.find(({ verdict }) => verdict !== 'calm')?.verdict).toBe('strained')
  const above = begun()
  drive(above, 1, { frame: smooth })
  const run = drive(above, 60, {
    frame: (_time, scale) => (scale > 0.8 ? 1 / 30 : 1 / 60),
    capped: (_time) => above.scale > 0.8,
  })
  expect(run.lowered.length).toBeGreaterThan(0)
  expect(run.scale).toBeLessThanOrEqual(0.8)
})

test('a scale found in a heavy landscape is tried higher once in a lighter one', () => {
  const hold = new QualityHold()
  hold.expect(0.02, 0.7)
  hold.begin()
  drive(hold, 40, { frame: byPixels(1 / 45) })
  expect(hold.scale).toBeLessThan(1)
  hold.rejudge()
  expect(drive(hold, 300, { frame: smooth }).scale).toBe(1)
})

test('outside load in the first seconds of a drive without a probe is made good', () => {
  const run = drive(begun(), 300, {
    frame: (time, scale) => Math.max(1 / 60, byPixels(time < 8 ? 1 / 28 : 1 / 90)(time, scale)),
  })
  expect(run.lowered.length).toBeGreaterThan(0)
  expect(run.scale).toBe(1)
})

test('two useless steps do not switch the judgement off for the whole visit', () => {
  const hold = begun()
  drive(hold, 30, { frame: smooth })
  const busy = drive(hold, 50, { frame: () => 1 / 38 })
  expect(verdicts(busy).filter((verdict) => verdict === 'revert')).toHaveLength(2)
  drive(hold, 100, { frame: smooth })
  const { lowered } = drive(hold, 60, { frame: byPixels(1 / 45) })
  expect(lowered.length).toBeGreaterThan(0)
})

test('a quality chosen by hand is not judged by the probe of the level before', () => {
  const hold = new QualityHold()
  hold.expect(0.0125, 0.6)
  hold.begin()
  drive(hold, 30, { frame: smooth })
  hold.reset()
  const { lowered } = drive(hold, 20, { frame: byPixels(1 / 30) })
  expect(lowered[0]?.time).toBeLessThan(5)
})

test('a drive that is slow for almost half of the time is helped', () => {
  const plan = {
    frame: (time: number, scale: number) =>
      time % 20 > 11 ? byPixels(1 / 38)(time, scale) : 1 / 60,
  }
  const hold = begun()
  drive(hold, 10, { frame: smooth })
  const { lowered } = drive(hold, 90, plan)
  expect(lowered.length).toBeGreaterThan(0)
  expect(plan.frame(15, hold.scale)).toBeLessThanOrEqual(holdPlan.slow)
})

function staged(level: Level, qualityChosen = false) {
  const shown: [Level, boolean][] = []
  const asked: boolean[] = []
  const stage: Stage = {
    get level() {
      return shown.at(-1)?.[0] ?? level
    },
    qualityChosen,
    strained(driven) {
      asked.push(driven)
      return 'low'
    },
    show(next, lasting) {
      shown.push([next, lasting])
    },
  }
  return { stage, shown, asked }
}

test('a slow processor found by the probe lowers an ultra start and is not a driven strain', () => {
  const { stage, shown, asked } = staged('ultra')
  new QualityHold().open(stage, { total: 0.036, waited: 0.006 })
  expect(shown).toEqual([
    ['high', false],
    ['low', false],
  ])
  expect(asked).toEqual([false])
})

test('relief goes one level down, keeps the scale near full and spares a chosen quality', () => {
  const hold = begun()
  hold.scale = 0.7
  const { stage, shown, asked } = staged('ultra')
  hold.answer('relief', stage)
  expect(hold.scale).toBe(holdPlan.afterUltra)
  hold.answer('relief', stage)
  expect(shown).toEqual([
    ['high', true],
    ['plain', true],
  ])
  hold.answer('relief', stage)
  expect(shown).toHaveLength(2)
  hold.median = 1 / 30
  hold.answer('relief', stage)
  expect(shown.at(-1)).toEqual(['low', false])
  expect(asked).toEqual([true])
  const chosen = staged('ultra', true)
  hold.answer('relief', chosen.stage)
  hold.answer('strained', chosen.stage)
  expect(chosen.shown).toEqual([])
  expect(chosen.asked).toEqual([])
})

test('the lowest scale is one that can be drawn, so no step is left that changes nothing', () => {
  const hold = begun()
  for (const ratio of [1, 1.25, 1.5, 1.7, 2]) {
    hold.fit('high', false, ratio)
    expect(quantizedScale(hold.floor)).toBe(hold.floor)
  }
  hold.fit('ultra', false, 2)
  expect(hold.floor).toBe(holdPlan.floor)
  hold.fit('ultra', true, 2)
  expect(hold.floor).toBe(holdPlan.lowestFloor)
})

test('the start probe draws the weather of the drive and no other', async () => {
  const engine = await Bun.file(new URL('./engine.ts', import.meta.url)).text()
  const draw = engine.slice(engine.indexOf('draw: () => {'), engine.indexOf('open: () => {'))
  expect(draw).toContain('precipitation.setAppearance')
  expect(draw.indexOf('precipitation.setAppearance')).toBeLessThan(draw.indexOf('judgeUltra'))
})

const lateFrames = (frame: number) => frame * 1.6

test('a graphics clock that reads more than the frame lasts is not believed again', () => {
  for (const change of ['none', 'scene', 'level', 'chosen'] as const) {
    const hold = begun()
    drive(hold, 6, { frame: smooth, gpu: lateFrames })
    expect(hold.gpu).toBe(0)
    if (change === 'scene') hold.rejudge()
    if (change === 'level') hold.eased(1)
    if (change === 'chosen') hold.reset()
    const run = drive(hold, 40, { frame: byPixels(1 / 30), gpu: (frame) => frame * 0.5 })
    expect(run.lowered.length).toBeGreaterThan(0)
  }
})

test('one window with a late graphics reading does not cost a sound clock its trust', () => {
  const hold = begun()
  drive(hold, 5.6, { frame: smooth, gpu: (frame) => frame * 0.6 })
  drive(hold, 0.5, { frame: smooth, gpu: lateFrames })
  drive(hold, 5, { frame: smooth, gpu: (frame) => frame * 0.6 })
  expect(hold.gpu).toBeCloseTo(0.6 / 60, 6)
})

test('a scale lowered under an unsound clock is tried higher in a lighter landscape', () => {
  const hold = begun()
  drive(hold, 40, { frame: byPixels(1 / 45), gpu: lateFrames })
  expect(hold.scale).toBeLessThan(1)
  hold.rejudge()
  const light = (_time: number, scale: number) => Math.max(1 / 60, scale * scale * 0.013)
  expect(drive(hold, 300, { frame: light, gpu: lateFrames }).scale).toBe(1)
})

test('a step that only spares the card is taken back when the processor holds the frames', () => {
  const hold = begun()
  const run = drive(hold, 12, { frame: () => 0.028, gpu: () => 0.021 * hold.scale ** 2 })
  expect(verdicts(run)).toEqual(['lower', 'revert'])
  expect(run.scale).toBe(1)
})
