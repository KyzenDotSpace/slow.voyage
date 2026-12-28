import { expect, test } from 'bun:test'
import {
  fittingScale,
  type HoldVerdict,
  holdPlan,
  type Level,
  probesOn,
  QualityHold,
  quantizedScale,
  rampScale,
  type Stage,
  scaleFloor,
  startVerdict,
} from './quality-hold'

interface Drive {
  frame: (time: number, scale: number) => number
  gpu?: (frame: number, time: number, scale: number) => number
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
      plan.gpu?.(frame, time, hold.scale) ?? 0,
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
  const { lowered, scale } = drive(begun(), 10, plan)
  expect(lowered[0]?.time).toBeLessThan(holdPlan.warmup + holdPlan.first + holdPlan.window)
  expect(plan.frame(0, scale)).toBeLessThanOrEqual(holdPlan.slow)
})

test('a very heavy picture gets bigger steps than a slightly heavy one', () => {
  expect(fittingScale(1, 1 / 20, 0.5)).toBeLessThanOrEqual(0.55)
  expect(fittingScale(1, 1 / 54, 0.5)).toBeGreaterThanOrEqual(0.9)
  expect(fittingScale(1, 1 / 54, 0.5)).toBeLessThanOrEqual(1 - holdPlan.smallestStep)
  expect(fittingScale(0.55, 1 / 20, 0.5)).toBe(0.5)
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

const steadyClock = [gpuBound, undefined] as const

test('a machine that is always too slow gets its size once and is asked for more only rarely', () => {
  for (const gpu of steadyClock) {
    const { events, lowered, scale } = drive(begun(), 1200, { frame: byPixels(1 / 45), gpu })
    const raises = events.filter(({ verdict }) => verdict === 'raise')
    expect(lowered).toHaveLength(1)
    expect(lowered[0]?.time).toBeLessThan(6)
    expect(scale).toBeGreaterThanOrEqual(0.8)
    expect(raises.length).toBeLessThanOrEqual(gpu ? 1 : 6)
    expect(raises.filter(({ time }) => time > 200).length).toBeLessThanOrEqual(gpu ? 0 : 3)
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

test('uneven frames that no size makes quicker never leave the picture small', () => {
  for (let first = 1; first <= 30; first++) {
    let seed = first * 7919
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 2 ** 32
    }
    const waits = [2, 3, 3, 4, 3]
    const frame = () => (waits[Math.floor(random() * waits.length)] ?? 3) / 60
    const { scale, lowered } = drive(begun(), 120, { frame })
    expect(lowered.length).toBeLessThanOrEqual(1)
    expect(scale).toBe(1)
  }
})

test('a step that helps is kept when the processor takes almost half of the frame', () => {
  const frame = (_time: number, scale: number) => 0.01 + 0.014 * (0.25 + 0.75 * scale * scale)
  expect(drive(begun(), 20, { frame }).scale).toBeLessThan(0.8)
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

test('under steady overload the first drop comes after three slow seconds, also in a drive that ran well', () => {
  const overload = (_time: number, scale: number) => 0.031 * (0.25 + 0.75 * scale * scale)
  for (const calm of [20, 20.2, 20.4, 300]) {
    const frame = (time: number, scale: number) => (time < calm ? 1 / 60 : overload(time, scale))
    const { lowered } = drive(begun(), calm + 20, { frame })
    const first = (lowered[0]?.time ?? Number.POSITIVE_INFINITY) - calm
    expect(first).toBeGreaterThan(2.4)
    expect(first).toBeLessThan(3.6)
    expect(lowered).toHaveLength(1)
  }
})

test('a hitch of up to two seconds never lowers the picture', () => {
  for (const length of [0.3, 1, 1.5, 2])
    for (const start of [20, 20.1, 20.2, 20.3, 20.4]) {
      const frame = (time: number) => (time >= start && time < start + length ? 1 / 15 : 1 / 60)
      expect(drive(begun(), 60, { frame }).lowered).toEqual([])
    }
})

test('an overload that keeps growing is followed within four seconds a step', () => {
  const load = (time: number) => (time < 20 ? 0.012 : time < 26 ? 0.021 : time < 32 ? 0.028 : 0.036)
  const { lowered } = drive(
    begun(),
    45,
    { frame: (time, scale) => Math.max(1 / 60, load(time) * (0.25 + 0.75 * scale * scale)) },
    0.5,
  )
  expect(lowered).toHaveLength(3)
  for (const [index, from] of [20, 26, 32].entries())
    expect((lowered[index]?.time ?? 0) - from).toBeLessThan(4)
})

test('two bursts within a minute still bring the full picture back within two minutes or so', () => {
  const burst = (time: number) => (time > 20 && time < 30) || (time > 60 && time < 70)
  const frame = (time: number, scale: number) =>
    Math.max(1 / 60, 0.012 * (burst(time) ? 3 : 1) * (0.25 + 0.75 * scale * scale))
  const hold = begun()
  const { events } = drive(hold, 200, { frame })
  const back = events.find(({ time, scale }) => time > 70 && scale === 1)?.time ?? 200
  expect(back - 70).toBeLessThan(130)
})

test('the level falls only after three quarters of a minute at the lowest scale', () => {
  const { events, scale } = drive(begun(), 60, { frame: () => 1 / 40, gpu: gpuBound }, 1)
  const relief = events.find(({ verdict }) => verdict === 'relief')
  expect(relief?.time).toBeGreaterThan(holdPlan.relief)
  expect(scale).toBe(1)
})

test('a new landscape is judged afresh and keeps the scale that was found', () => {
  const hold = begun()
  drive(hold, 30, { frame: byPixels(1 / 45), gpu: gpuBound })
  const { scale } = hold
  expect(scale).toBeLessThan(1)
  hold.rejudge()
  expect(hold.scale).toBe(scale)
  const { lowered } = drive(hold, 20, { frame: byPixels(1 / 30), gpu: gpuBound })
  expect(lowered[0]?.time).toBeLessThan(6)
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
  const verdict = (quality: 'ultra' | 'high', total: number, waited: number) =>
    startVerdict(quality, { total, waited }, null)
  expect(verdict('ultra', 0.015, 0.01)).toMatchObject(steady)
  expect(verdict('ultra', 0.022, 0.015)).toMatchObject({ ...steady, ease: true })
  expect(verdict('ultra', 0.05, 0.04)).toMatchObject({ ease: true, plain: true })
  expect(verdict('ultra', 0.036, 0.006)).toMatchObject({ ease: true, plain: false, weak: true })
  expect(verdict('high', 0.022, 0.015)).toMatchObject(steady)
  expect(verdict('high', 0.03, 0.02)).toMatchObject({ ...steady, plain: true })
  expect(verdict('high', 0.04, 0.01)).toMatchObject({ ...steady, weak: true })
})

test('the loading probe draws a third frame after a busy start only when the machine is near the limit', () => {
  const busy = holdPlan.probeCap * 3
  expect(probesOn(0, 0, Number.POSITIVE_INFINITY)).toBe(true)
  expect(probesOn(1, busy, 0.3)).toBe(true)
  expect(probesOn(2, busy, 0.0192)).toBe(true)
  expect(probesOn(2, busy, 0.03)).toBe(false)
  expect(probesOn(2, 60, 0.03)).toBe(true)
  expect(probesOn(1, 15, 0.015)).toBe(false)
  expect(probesOn(3, 60, 0.0192)).toBe(false)
})

test('a machine at the edge between two levels starts every visit on the same one', () => {
  const visits = (quality: 'ultra' | 'high', totals: number[], first: Level | null) => {
    let earlier = first
    return totals.map((total) => {
      const { stage } = staged(quality)
      new QualityHold().open({ ...stage, earlier }, { total, waited: total * 0.8 })
      earlier = stage.level
      return earlier
    })
  }
  const edge = [0.0179, 0.0185, 0.0179, 0.0172, 0.0184, 0.0179]
  expect(new Set(visits('ultra', edge, null))).toEqual(new Set(['high']))
  expect(new Set(visits('ultra', edge, 'high'))).toEqual(new Set(['high']))
  expect(visits('ultra', [0.0179, 0.0172, 0.0181], 'ultra')).toEqual(['ultra', 'ultra', 'ultra'])
  expect(visits('ultra', [0.016, 0.0179], 'high')).toEqual(['ultra', 'ultra'])
  const lowerEdge = [0.0255, 0.0245, 0.0252, 0.0247]
  expect(new Set(visits('high', lowerEdge, null))).toEqual(new Set(['plain']))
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
  const run = drive(above, 100, {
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

test('one useless step stops further steps only until the drive ran well again', () => {
  const hold = begun()
  drive(hold, 30, { frame: smooth })
  const busy = drive(hold, 50, { frame: () => 1 / 38 })
  expect(verdicts(busy)).toEqual(['lower', 'revert'])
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
  expect(lowered[0]?.time).toBeLessThan(6)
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
    earlier: null,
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

function leftUltra(scale: number) {
  const hold = begun()
  hold.eased(scale)
  return hold
}

test('a picture that left ultra without a clock gets sharper again in small steps', () => {
  const at = (full: number) => (_time: number, scale: number) =>
    0.004 + (full - 0.004) * (scale / 0.6) ** 2
  for (const [full, reached] of [
    [0.013, 0.7],
    [0.0142, 0.65],
    [0.015, 0.65],
  ] as const) {
    const run = drive(leftUltra(0.6), 1200, { frame: at(full) }, 0.6)
    const raises = run.events.filter(({ verdict }) => verdict === 'raise')
    expect(raises[0]?.time).toBeLessThan(holdPlan.calm + 5)
    expect(raises[0]?.scale).toBeCloseTo(0.65, 6)
    expect(run.scale).toBeGreaterThanOrEqual(reached - 0.001)
    expect(run.lowered).toEqual([])
  }
})

test('a size that did not fit is tried again after 50, 100, 200 and then every 400 calm seconds', () => {
  const frame = (_time: number, scale: number) => 0.004 + 0.012 * (scale / 0.6) ** 2
  const { events, scale } = drive(leftUltra(0.6), 1400, { frame }, 0.6)
  const raises = events.filter(({ verdict }) => verdict === 'raise').map(({ time }) => time)
  const reverts = events.filter(({ verdict }) => verdict === 'revert').map(({ time }) => time)
  expect(raises).toHaveLength(6)
  for (const [index, wait] of [50, 100, 200, 400, 400].entries()) {
    const gap = (raises[index + 1] ?? 0) - (reverts[index] ?? 0)
    expect(gap).toBeGreaterThanOrEqual(wait)
    expect(gap).toBeLessThan(wait + 30)
  }
  for (const [index, time] of reverts.entries()) expect(time - (raises[index] ?? 0)).toBeLessThan(8)
  expect(scale).toBeCloseTo(0.6, 6)
})

const card = (from: number, to: number, load: number) => (time: number, scale: number) =>
  byPixels(time > from && time < to ? load : 1 / 80)(time, scale)

const burst = (from: number, to: number, load: number) => (time: number, scale: number) =>
  Math.max(1 / 60, card(from, to, load)(time, scale))

test('after a burst of load the full picture is back within two minutes', () => {
  for (const load of [1 / 28, 1 / 20]) {
    const clocks = [
      undefined,
      lateFrames,
      (_frame: number, time: number, scale: number) => card(30, 60, load)(time, scale),
    ]
    for (const gpu of clocks) {
      const { events, lowered, scale } = drive(begun(), 180, { frame: burst(30, 60, load), gpu })
      expect(lowered.length).toBeGreaterThan(0)
      expect(Math.min(...events.map((event) => event.scale))).toBeLessThanOrEqual(0.75)
      expect(scale).toBe(1)
    }
  }
})

test('a picture that comes back rises step by step and never falls on the way', () => {
  const { events } = drive(begun(), 300, { frame: burst(30, 60, 1 / 28) })
  const after = events.filter(({ time, verdict }) => time > 60 && verdict !== 'calm')
  expect(new Set(after.map(({ verdict }) => verdict))).toEqual(new Set(['raise']))
  const scales = after.map(({ scale }) => scale)
  expect(scales.length).toBeGreaterThan(3)
  expect(scales.at(-1)).toBe(1)
  for (const [index, scale] of scales.slice(1).entries())
    expect(scale - (scales[index] ?? 0)).toBeCloseTo(0.05, 6)
})

test('a second burst makes the last step wait longer, not the ones before it', () => {
  const hold = begun()
  drive(hold, 300, { frame: burst(30, 60, 1 / 28) })
  drive(hold, 40, { frame: burst(0, 30, 1 / 28) })
  const { events } = drive(hold, 400, { frame: smooth })
  const reached = (scale: number) => events.find((event) => event.scale >= scale - 0.001)?.time ?? 0
  expect(reached(0.95)).toBeGreaterThan(0)
  expect(reached(0.95)).toBeLessThan(120)
  expect(reached(1) - reached(0.95)).toBeGreaterThan(45)
})

test('a machine that gets hot is lowered once it lasts and returns when it cools', () => {
  const heat = (time: number) => Math.min(1, Math.max(0, time - 60) / 120)
  const cooled = (time: number) => Math.min(1, Math.max(0, 600 - time) / 60)
  const frame = (time: number, scale: number) =>
    Math.max(1 / 60, (1 / 75) * (1 + 0.8 * heat(time) * cooled(time)) * scale * scale)
  const hold = begun()
  const { events, lowered } = drive(hold, 540, { frame })
  expect(lowered[0]?.time).toBeGreaterThan(80)
  expect(lowered.length).toBeLessThanOrEqual(3)
  expect(events.map(({ verdict }) => verdict)).not.toContain('relief')
  expect(frame(400, hold.scale)).toBeLessThanOrEqual(holdPlan.slow)
  expect(drive(hold, 900, { frame: (_time, scale) => frame(0, scale) }).scale).toBe(1)
})

test('a tab that was away does not cost any sharpness', () => {
  const hold = begun()
  drive(hold, 30, { frame: smooth })
  for (let visit = 0; visit < 5; visit++) {
    hold.pause(holdPlan.warmup)
    expect(hold.step(8, false, false)).toBeNull()
    const back = drive(hold, 20, { frame: (time) => (time < 4 ? 1 / 25 : 1 / 60) })
    expect(back.lowered).toEqual([])
  }
  expect(hold.scale).toBe(1)
})

test('a step that only spares the card is taken back when the processor holds the frames', () => {
  const hold = begun()
  const run = drive(hold, 12, { frame: () => 0.028, gpu: () => 0.021 * hold.scale ** 2 })
  expect(verdicts(run)).toEqual(['lower', 'revert'])
  expect(run.scale).toBe(1)
})

function hitching(card: number, every: number, length: number, until = 0) {
  let due = 5
  let seed = 7
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const own = (time: number, scale: number) =>
    card * (time > 30 && time < until ? 2.6 : 1) * (0.25 + 0.75 * scale * scale)
  const frame = (time: number, scale: number) => {
    const hitch = time > due ? length : 0
    if (hitch) due = time + every * (0.5 + random())
    return Math.ceil((Math.max(own(time, scale), hitch) * 60) / 1000 - 1e-9) / 60
  }
  return { frame, clock: (_: number, time: number, scale: number) => own(time, scale) / 1000 }
}

test('steady hitches never keep the picture small after a burst', () => {
  for (const [card, every, length] of [
    [10, 0.4, 30],
    [10, 0.65, 40],
    [14, 0.65, 40],
    [16, 0.5, 40],
    [14, 0.65, 100],
    [16, 5, 60],
  ] as const)
    for (const timed of card < 16 ? [false, true] : [false]) {
      const { frame, clock } = hitching(card, every, length, 50)
      const { lowered, scale } = drive(begun(), 300, { frame, gpu: timed ? clock : undefined })
      const label = `${card} ms, ${length} ms, ${timed}`
      if (!timed) expect(lowered.length, label).toBeGreaterThan(0)
      expect(scale, label).toBe(1)
    }
})

test('steady hitches alone never lower the picture', () => {
  for (const length of [40, 100]) {
    const { frame } = hitching(16, 0.5, length)
    expect(drive(begun(), 300, { frame }).lowered).toEqual([])
  }
})

function queued(card: number) {
  let done = 0
  const own = (scale: number) => (card / 1000) * (0.25 + 0.75 * scale * scale)
  const frame = (time: number, scale: number) => {
    done = Math.max(done, time - 1 / 60) + own(scale)
    return Math.max(1, Math.ceil((done - time) * 60 - 1e-6)) / 60
  }
  return { frame, clock: (_: number, _time: number, scale: number) => own(scale) }
}

test('a card just too slow for the full size goes one step down and stays there', () => {
  for (const card of [17, 17.3]) {
    const { frame, clock } = queued(card)
    const { events, lowered, scale } = drive(begun(), 900, { frame, gpu: clock })
    expect(lowered).toHaveLength(1)
    expect(lowered[0]?.time).toBeLessThan(150)
    expect(events.map(({ verdict }) => verdict)).not.toContain('raise')
    expect(scale).toBe(0.95)
  }
})

test('without a card clock a few late frames never cost sharpness', () => {
  const { frame } = queued(17)
  expect(drive(begun(), 900, { frame }).lowered).toEqual([])
})

test('a step at full size that removes no late frame is taken back and rarely tried again', () => {
  let count = 0
  const frame = () => (++count % 20 === 0 ? 2 : 1) / 60
  const { events, scale } = drive(begun(), 900, { frame, gpu: () => 0.0176 })
  const lowered = events.filter(({ verdict }) => verdict === 'lower')
  const back = events.find(({ verdict, scale }) => verdict === 'revert' && scale === 1)
  expect(lowered.length).toBeGreaterThan(0)
  expect((lowered[1]?.time ?? 900) - (back?.time ?? 0)).toBeGreaterThan(holdPlan.longestCalm)
  expect((back?.time ?? 900) - (lowered[0]?.time ?? 0)).toBeLessThan(120)
  expect(scale).toBe(1)
})
