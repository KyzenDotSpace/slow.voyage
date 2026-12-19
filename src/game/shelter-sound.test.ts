import { describe, expect, test } from 'bun:test'
import { crossingLayout, crossingOn, crossingWall, shelterLayout } from './crossings'
import { CarPhysics, type Input } from './physics'
import { SoundFrame } from './sound-frame'
import { paramIndex } from './sound-synth'
import {
  ambienceLevels,
  freshAmbience,
  freshReflection,
  freshSurroundings,
  reflection,
  type Space,
  spaceMix,
  surveySurroundings,
} from './soundscape'
import { defaults, type Settings, World } from './world'

const rain: Settings = { ...defaults, landscape: 'alpine', weather: 'storm' }

function tunnel() {
  const world = new World(rain)
  for (let stretch = 0; stretch * crossingLayout.stretch < 80000; stretch++) {
    const site = crossingOn(world, stretch)
    if (site?.kind === 'tunnel') return { world, site }
  }
  throw new Error('no tunnel')
}

const { world, site } = tunnel()
const middle = (site.start + site.end) / 2
const rest: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function parkedAt(s: number) {
  const car = new CarPhysics(world)
  car.reset(s)
  for (let step = 0; step < 10; step++) car.update(1 / 60, rest, rain)
  return car
}

describe('sound under the roof', () => {
  test('rain, breeze, leaves and birds drop out and the bore takes over the reverb', () => {
    const settings: Settings = { ...rain, weather: 'rain', daylight: 'day' }
    const around = surveySurroundings(world, world.road(middle).x, middle, 0, freshSurroundings())
    expect(around.shelter).toBe(1)
    expect(around.bore).toBe(crossingWall(world, site).offset)
    const open = surveySurroundings(
      world,
      world.road(site.start - 150).x,
      site.start - 150,
      0,
      freshSurroundings(),
    )
    expect(open.shelter).toBe(0)
    const inside = ambienceLevels(settings, 0.4, around, freshAmbience())
    const outside = ambienceLevels(settings, 0.4, open, freshAmbience())
    expect(outside.breeze).toBeGreaterThan(0)
    for (const key of ['breeze', 'leaves', 'birds', 'insects', 'owls'] as const)
      expect(inside[key]).toBe(0)
    const levels: Record<Space, number> = { open: 0, cut: 0, forest: 0, bore: 0 }
    spaceMix(around, levels)
    expect(levels.bore).toBeGreaterThan(1)
    expect(levels.open + levels.cut + levels.forest).toBe(0)
    spaceMix(open, levels)
    expect(levels.bore).toBe(0)
    const walls = reflection(around, 0, world.roadway.railOffset, 1, freshReflection(), 1)
    expect(walls.level).toBeGreaterThan(0.4)
    expect(walls.delay).toBeLessThan(0.05)
  })

  test('the synth gets the portal roar but no drops, film hiss or gusts deep inside', () => {
    const frame = new SoundFrame()
    const levels = (s: number) => {
      const car = parkedAt(s)
      car.speed = 25
      return Float32Array.from(frame.update(car, rest, rain, freshAmbience(), 1 / 60))
    }
    const outside = levels(site.start - 150)
    const deep = levels(middle)
    expect(outside[paramIndex.rain]).toBeGreaterThan(0)
    expect(outside[paramIndex.drops]).toBeGreaterThan(0)
    expect(deep[paramIndex.rain] ?? 1).toBeLessThan((outside[paramIndex.rain] ?? 0) * 0.1)
    expect(deep[paramIndex.drops]).toBe(0)
    expect(deep[paramIndex.buffet]).toBe(0)
    expect(deep[paramIndex.rush] ?? 1).toBeLessThan(outside[paramIndex.rush] ?? 0)
    expect(levels(site.start + shelterLayout.ramp + 2)[paramIndex.rain] ?? 0).toBeGreaterThan(
      deep[paramIndex.rain] ?? 1,
    )
  })
})
