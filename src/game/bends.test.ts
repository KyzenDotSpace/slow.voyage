import { describe, expect, test } from 'bun:test'
import { bendCaption, nextBend } from './bends'
import { mapReach } from './minimap'
import { defaults, World } from './world'

function curving(turns: { from: number; radius: number }[]) {
  const road = (s: number) => {
    let dx = 0
    let x = 0
    for (const turn of turns) {
      const into = Math.max(0, s - turn.from)
      dx += into / turn.radius
      x += (into * into) / (2 * turn.radius)
    }
    return { x, y: 0, dx, dy: 0, yaw: Math.atan2(-dx, 1), bank: 0 }
  }
  return { road } as unknown as World
}

describe('the next bend', () => {
  test('Endless Straight never shows a bend', () => {
    const world = new World({ ...defaults, roadMode: 'straight', seed: 42 })
    for (const s of [0, 900, 5000, 250000]) expect(nextBend(world, s, mapReach.ahead)).toBeNull()
  })

  test('a right bend ahead is found where the road starts to turn', () => {
    const bend = nextBend(curving([{ from: 200, radius: 150 }]), 0, mapReach.ahead)
    expect(bend?.side).toBe(1)
    expect(bend?.distance ?? 0).toBeGreaterThan(180)
    expect(bend?.distance ?? 0).toBeLessThan(205)
  })

  test('a left bend ahead turns the other way', () => {
    expect(nextBend(curving([{ from: 200, radius: -150 }]), 0, mapReach.ahead)?.side).toBe(-1)
  })

  test('the distance counts down as the car drives towards the bend', () => {
    const world = new World({ ...defaults, landscape: 'alpine', seed: 42 })
    const first = nextBend(world, 0, mapReach.ahead)
    const later = nextBend(world, 60, mapReach.ahead)
    expect(first).not.toBeNull()
    expect(later?.side).toBe(first?.side)
    const driven = Math.abs((first?.distance ?? 0) - (later?.distance ?? 0))
    expect(driven).toBeGreaterThan(55)
    expect(driven).toBeLessThan(70)
  })

  test('a bend never pops up closer than the car has driven', () => {
    for (const [landscape, seed] of [
      ['alpine', 1234],
      ['highlands', 42],
      ['highlands', 7],
      ['highlands', 1234],
    ] as const) {
      const world = new World({ ...defaults, landscape, seed })
      let previous: number | null = null
      let announced = 0
      for (let s = 0; s < 8000; s += 2) {
        const distance = nextBend(world, s, mapReach.ahead)?.distance ?? null
        if (distance !== null) announced++
        if (previous !== null && distance !== null && distance < previous)
          expect(previous - distance).toBeLessThan(2 * Math.hypot(1, world.road(s).dx) + 6)
        previous = distance
      }
      expect(announced).toBeGreaterThan(1000)
    }
  })

  test('bends beyond the map, gentle sweeps and the bend already under way are not announced', () => {
    expect(nextBend(curving([{ from: 700, radius: 150 }]), 0, mapReach.ahead)).toBeNull()
    expect(nextBend(curving([{ from: 100, radius: 1500 }]), 0, mapReach.ahead)).toBeNull()
    const turning = curving([
      { from: 0, radius: 150 },
      { from: 120, radius: -150 },
    ])
    expect(nextBend(turning, 50, mapReach.ahead)).toBeNull()
  })

  test('inside a bend the caption looks on to the one after it', () => {
    const winding = curving([
      { from: 0, radius: 150 },
      { from: 120, radius: -150 },
      { from: 250, radius: -150 },
    ])
    const bend = nextBend(winding, 50, mapReach.ahead)
    expect(bend?.side).toBe(-1)
    expect(bend?.distance ?? 0).toBeGreaterThan(220)
    expect(bend?.distance ?? 0).toBeLessThan(250)
  })

  test('an S-bend names both halves in turn although its turns cancel out', () => {
    const esses = curving([
      { from: 200, radius: 200 },
      { from: 280, radius: -100 },
      { from: 360, radius: 200 },
    ])
    const first = nextBend(esses, 0, mapReach.ahead)
    expect(first?.side).toBe(1)
    expect(first?.distance ?? 0).toBeGreaterThan(180)
    expect(first?.distance ?? 0).toBeLessThan(205)
    const second = nextBend(esses, 230, mapReach.ahead)
    expect(second?.side).toBe(-1)
    expect(second?.distance ?? 0).toBeGreaterThan(40)
    expect(second?.distance ?? 0).toBeLessThan(65)
    expect(nextBend(esses, 300, mapReach.ahead)).toBeNull()
  })

  test('a bend that eases off for a moment is named once as one bend', () => {
    const paused = curving([
      { from: 200, radius: 300 },
      { from: 240, radius: -300 },
      { from: 280, radius: 300 },
      { from: 320, radius: -300 },
    ])
    const bend = nextBend(paused, 0, mapReach.ahead)
    expect(bend?.side).toBe(1)
    expect(bend?.distance ?? 0).toBeGreaterThan(180)
    expect(bend?.distance ?? 0).toBeLessThan(205)
    expect(nextBend(paused, 262, mapReach.ahead)).toBeNull()
  })

  test('a bend that turns mostly through its gentle ends is named', () => {
    const eased = curving([
      { from: 200, radius: 900 },
      { from: 300, radius: 720 },
      { from: 340, radius: -720 },
      { from: 440, radius: -900 },
    ])
    const bend = nextBend(eased, 0, mapReach.ahead)
    expect(bend?.side).toBe(1)
    expect(bend?.distance ?? 0).toBeGreaterThan(195)
    expect(bend?.distance ?? 0).toBeLessThan(225)
  })

  test('the S-bends of the canyon and alpine runs keep a caption all the way', () => {
    for (const [landscape, seed, from, to] of [
      ['canyon', 11, 3950, 4500],
      ['alpine', 42, 2000, 2840],
    ] as const) {
      const world = new World({ ...defaults, landscape, seed })
      let blank = 0
      let longest = 0
      for (let s = from; s <= to; s += 5) {
        blank = nextBend(world, s, mapReach.ahead) ? 0 : blank + 5
        longest = Math.max(longest, blank)
      }
      expect(longest).toBeLessThanOrEqual(20)
    }
  })

  test('a named bend stays named until the car reaches it', () => {
    for (const [landscape, seed] of [
      ['alpine', 42],
      ['canyon', 11],
      ['desert', 7],
      ['highlands', 1234],
    ] as const) {
      const world = new World({ ...defaults, landscape, seed })
      let previous: number | null = null
      for (let s = 0; s < 6000; s += 2) {
        const distance = nextBend(world, s, mapReach.ahead)?.distance ?? null
        if (previous !== null && (distance === null || distance > previous))
          expect(previous).toBeLessThan(2 * Math.hypot(1, world.road(s).dx) + 1)
        previous = distance
      }
    }
  })

  test('the gentle sweeps of Calm Drive are never named', () => {
    for (const landscape of ['alpine', 'canyon', 'desert', 'fjord', 'highlands'] as const)
      for (const seed of [7, 42]) {
        const world = new World({ ...defaults, landscape, seed, roadMode: 'calm' })
        for (let s = 0; s < 20000; s += 50) expect(nextBend(world, s, mapReach.ahead)).toBeNull()
      }
  })

  test('the caption reads the real distance in the chosen units', () => {
    expect(bendCaption(-1, 0, 'km')).toBe('')
    expect(bendCaption(234, 1, 'km')).toBe('RIGHT BEND 230 m')
    expect(bendCaption(2, -1, 'km')).toBe('LEFT BEND 10 m')
    expect(bendCaption(234, -1, 'mi')).toBe('LEFT BEND 750 ft')
  })
})
