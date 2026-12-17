import { describe, expect, test } from 'bun:test'
import { type FenceMaterial, type FenceSpan, fenceObstacle, footprints } from './collision'
import { neutralInput } from './controls'
import { fenceKey, fenceStrength, remainingSpeed } from './fence-damage'
import { fenceSpans, roadsideClutter } from './fences'
import { groundLayout } from './ground-grid'
import { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, type Vehicle, World } from './world'

class OpenWorld extends World {
  constructor(settings: Settings) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return false
  }
}

const line = 14
const bay = 2.9

function fenceAcross(material: FenceMaterial, gate = false): FenceSpan[] {
  return [-2, -1, 0, 1].map((index) => ({
    key: fenceKey(1, 100 + index),
    side: 1,
    bay: 100 + index,
    ax: (index + 0.5) * bay,
    as: line,
    bx: (index - 0.5) * bay,
    bs: line,
    length: bay,
    top: 1.02,
    ground: 0,
    material,
    gate,
    timber: material === 'fence',
  }))
}

function charge(
  vehicle: Vehicle,
  kmh: number,
  spans: FenceSpan[],
  world?: World,
  input = neutralInput,
  seconds = 4,
) {
  const settings = { ...defaults, vehicle }
  const target = world ?? new OpenWorld(settings)
  const car = new CarPhysics(target)
  car.reset(line - footprints[vehicle].front - 1.5)
  car.speed = kmh / 3.6
  car.suspension.reset(car)
  car.fences = (_s, out) => {
    for (const span of spans) out.push(span)
  }
  const front = footprints[vehicle].front
  let furthest = Number.NEGATIVE_INFINITY
  let slowest = Number.POSITIVE_INFINITY
  let afterBreak: number | null = null
  let beforeBreak = car.speed
  let brokeAt: number | null = null
  for (let step = 0; step < seconds * 120; step++) {
    const broke = target.fences.size
    const speed = car.speed
    car.update(1 / 120, input, settings)
    if (afterBreak === null && target.fences.size > broke) {
      afterBreak = car.speed
      beforeBreak = speed
      brokeAt = step / 120
    }
    furthest = Math.max(furthest, car.s + front)
    slowest = Math.min(slowest, car.speed)
  }
  return { car, furthest, slowest, afterBreak, beforeBreak, brokeAt, damage: target.fences }
}

describe('fence collisions', () => {
  test('a car resting on a fence holds, but driving on pushes the bay over', () => {
    const resting = charge('touring', 6, fenceAcross('fence'))
    expect(resting.damage.size).toBe(0)
    const pushed = charge(
      'touring',
      6,
      fenceAcross('fence'),
      undefined,
      { ...neutralInput, throttle: 1 },
      10,
    )
    expect(pushed.damage.size).toBe(1)
    expect(pushed.brokeAt).toBeGreaterThan(1.7)
    expect(pushed.brokeAt).toBeLessThan(7)
    expect(pushed.car.hitBroke).toBe(true)
    expect(pushed.furthest).toBeGreaterThan(line + 2)
    expect(pushed.slowest).toBeLessThan(0.5)
  })

  test('a wooden fence stops a car at walking and town speeds', () => {
    for (const kmh of [8, 20]) {
      const run = charge('touring', kmh, fenceAcross('fence'))
      expect(run.furthest).toBeLessThan(line + 0.1)
      expect(run.damage.size).toBe(0)
      expect(run.car.hitMaterial).toBe('fence')
      expect(run.car.hitBroke).toBe(false)
      expect(Math.abs(run.car.speed)).toBeLessThan(1)
    }
  })

  test('a wooden fence breaks at crash speed and costs a believable share of speed', () => {
    const run = charge('touring', 70, fenceAcross('fence'))
    expect(run.damage.size).toBeGreaterThanOrEqual(1)
    expect(run.car.hitBroke).toBe(true)
    expect(run.car.hitMaterial).toBe('fence')
    expect(run.furthest).toBeGreaterThan(line + 20)
    const into = run.beforeBreak
    expect(into * 3.6).toBeGreaterThan(68)
    const expected =
      remainingSpeed(into, vehicleMetrics.touring.mass, fenceAcross('fence')[2] as FenceSpan) ?? 0
    expect(run.afterBreak).not.toBeNull()
    const after = (run.afterBreak ?? 0) * 3.6
    expect(after).toBeGreaterThan(expected * 3.6 - 1)
    expect(after).toBeLessThan(expected * 3.6 + 1)
    const lost = into * 3.6 - after
    expect(lost).toBeGreaterThan(6)
    expect(lost).toBeLessThan(22)
  })

  test('the speed lost depends on the mass and the speed of the car', () => {
    const span = fenceAcross('fence')[2] as FenceSpan
    const share = (vehicle: Vehicle, kmh: number) =>
      (remainingSpeed(kmh / 3.6, vehicleMetrics[vehicle].mass, span) ?? 0) / (kmh / 3.6)
    expect(share('bus', 70)).toBeGreaterThan(share('touring', 70))
    expect(share('touring', 110)).toBeGreaterThan(share('touring', 70))
    expect(remainingSpeed(20 / 3.6, vehicleMetrics.touring.mass, span)).toBeNull()
    expect(remainingSpeed(50 / 3.6, vehicleMetrics.motorcycle.mass, span)).toBeNull()
    expect(charge('bus', 25, fenceAcross('fence')).damage.size).toBeGreaterThan(0)
    expect(charge('motorcycle', 50, fenceAcross('fence')).furthest).toBeLessThan(line + 0.1)
  })

  test('a crawling bus leans a wire fence over that stops a car at town speed', () => {
    expect(charge('bus', 7, fenceAcross('wire')).damage.size).toBeGreaterThan(0)
    expect(charge('touring', 20, fenceAcross('wire')).damage.size).toBe(0)
  })

  test('a wire fence bounces a slow car back and snaps under a fast one', () => {
    const slow = charge('touring', 20, fenceAcross('wire'))
    expect(slow.damage.size).toBe(0)
    expect(slow.furthest).toBeLessThan(line + 0.1)
    expect(slow.slowest).toBeLessThan(-0.8)
    expect(slow.car.hitMaterial).toBe('wire')
    const fast = charge('touring', 60, fenceAcross('wire'))
    expect(fast.damage.size).toBeGreaterThan(0)
    expect(fast.car.hitMaterial).toBe('wire')
    expect(fast.furthest).toBeGreaterThan(line + 15)
  })

  test('a gate holds like a fence and gives way only to a harder hit', () => {
    expect(fenceStrength.gate.energy).toBeGreaterThan(fenceStrength.fence.energy)
    const slow = charge('touring', 20, fenceAcross('gate', true))
    expect(slow.damage.size).toBe(0)
    expect(slow.furthest).toBeLessThan(line + 0.1)
    expect(slow.car.hitMaterial).toBe('gate')
    const fast = charge('touring', 80, fenceAcross('gate', true))
    expect(fast.damage.size).toBeGreaterThan(0)
  })

  test('a broken section stays broken and lets the car through afterwards', () => {
    const spans = fenceAcross('fence')
    const world = new OpenWorld({ ...defaults })
    const crash = charge('touring', 70, spans, world)
    const broken = spans.filter((span) => crash.damage.broken(span.key))
    expect(broken.length).toBeGreaterThan(0)
    const again = charge('touring', 20, spans, world)
    expect(again.furthest).toBeGreaterThan(line + 3)
    for (const span of broken) expect(again.damage.broken(span.key)).toBe(true)
  })

  test('a car flying above the fence clears it', () => {
    const span = fenceAcross('fence')[2] as FenceSpan
    const pose = { x: 0, s: line - footprints.touring.front + 0.05, yaw: 0, y: 1.2 }
    expect(fenceObstacle(pose, footprints.touring, span)).toBeNull()
    expect(fenceObstacle({ ...pose, y: 0 }, footprints.touring, span)?.material).toBe('fence')
  })
})

describe('fence damage in the world', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const tile = groundLayout.tileLength

  function fencedTile() {
    for (let start = 0; start < 60000; start += tile) {
      const spans = fenceSpans(world, start, tile).spans.filter(
        (span) => !span.gate && span.material === 'fence',
      )
      if (spans.length > 4) return { start, span: spans[2] as FenceSpan }
    }
    throw new Error('no fenced tile')
  }

  test('a broken section is drawn without its rails and keeps that state when the tile is rebuilt', () => {
    const { start, span } = fencedTile()
    const whole = roadsideClutter(world, start, tile)
    const intact = whole.geometry?.getAttribute('position').count ?? 0
    const middleX = (span.ax + span.bx) / 2
    const middleS = (span.as + span.bs) / 2
    const event = world.fences.breakSpan(span, middleX, middleS, 0, 18, 18)
    expect(event?.span.key).toBe(span.key)
    expect(world.fences.broken(span.key)).toBe(true)
    const after = roadsideClutter(world, start, tile)
    const left = after.geometry?.getAttribute('position').count ?? 0
    expect(left).toBeLessThan(intact)
    const rebuilt = roadsideClutter(world, start, tile)
    expect(rebuilt.geometry?.getAttribute('position').count).toBe(left)
    expect(after.spans.some((other) => other.key === span.key)).toBe(true)
    expect(world.fences.breakSpan(span, middleX, middleS, 0, 18, 18)).toBeNull()
    expect(world.fences.post(span.side, span.bay)).toBeDefined()
  })

  test('hard hits near a post snap it while softer ones only knock the posts over', () => {
    const { span } = fencedTile()
    const fresh = new World({ ...defaults, landscape: 'highlands' })
    const near = fresh.fences.breakSpan(span, span.ax, span.as, 0, 20, 20)
    expect(near?.snapped).toEqual([span.bay])
    expect(fresh.fences.post(span.side, span.bay)?.snapped).toBe(true)
    expect(fresh.fences.post(span.side, span.bay + 1)?.snapped).toBe(false)
    const soft = new World({ ...defaults, landscape: 'highlands' })
    const middle = soft.fences.breakSpan(
      span,
      (span.ax + span.bx) / 2,
      (span.as + span.bs) / 2,
      0,
      8,
      8,
    )
    expect(middle?.snapped).toEqual([])
  })

  test('damage is forgotten when the course changes', () => {
    const fresh = new World({ ...defaults, landscape: 'highlands' })
    const { span } = fencedTile()
    fresh.fences.breakSpan(span, span.ax, span.as, 0, 20, 20)
    expect(fresh.fences.size).toBe(1)
    fresh.settings = { ...fresh.settings, seed: fresh.settings.seed + 1 }
    expect(fresh.fences.size).toBe(0)
  })
})
