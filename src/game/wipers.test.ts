import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import { wiperLayout } from './grime'
import { screenWetness, WiperBlades, Wipers, wiperMode, wiperSpeeds } from './wipers'

const step = 1 / 60

function run(wipers: Wipers, rainfall: number, speed: number, seconds: number) {
  let parked = 0
  let longestPark = 0
  for (let time = 0; time < seconds; time += step) {
    wipers.update(rainfall, speed, step)
    parked = wipers.at === 0 ? parked + step : 0
    longestPark = Math.max(longestPark, parked)
  }
  return longestPark
}

describe('wiper speeds', () => {
  it('picks a speed from the water on the glass, which grows with speed', () => {
    expect(wiperMode(0)).toBe('off')
    expect(wiperMode(0.2)).toBe('intermittent')
    expect(wiperMode(0.5)).toBe('slow')
    expect(wiperMode(0.9)).toBe('fast')
    expect(screenWetness(0.6, 0)).toBeLessThan(screenWetness(0.6, 25))
    expect(wiperMode(screenWetness(0.6, 0))).toBe('intermittent')
    expect(wiperMode(screenWetness(0.6, 25))).toBe('slow')
    expect(wiperMode(screenWetness(1, 25))).toBe('fast')
  })

  it('stays parked when dry', () => {
    const wipers = new Wipers()
    run(wipers, 0, 20, 10)
    expect(wipers.strokes).toBe(0)
    expect(wipers.at).toBe(0)
  })

  it('wipes now and then in light rain at a standstill, parking between wipes', () => {
    const wipers = new Wipers()
    const longestPark = run(wipers, 0.6, 0, 20)
    expect(wipers.mode).toBe('intermittent')
    expect(wipers.strokes).toBeGreaterThanOrEqual(3)
    expect(wipers.strokes).toBeLessThanOrEqual(8)
    expect(longestPark).toBeGreaterThan(wiperSpeeds.pause.shortest)
  })

  it('sweeps without pause in rain at speed, and faster in a storm', () => {
    const slow = new Wipers()
    run(slow, 0.6, 25, 4)
    const slowStrokes = slow.strokes
    const slowPark = run(slow, 0.6, 25, 10)
    expect(slow.mode).toBe('slow')
    expect(slowPark).toBeLessThan(0.1)
    const fast = new Wipers()
    run(fast, 1, 25, 4)
    const fastStrokes = fast.strokes
    run(fast, 1, 25, 10)
    expect(fast.mode).toBe('fast')
    expect(fast.strokes - fastStrokes).toBeGreaterThan(slow.strokes - slowStrokes)
  })

  it('finishes the stroke, falls to intermittent and parks when the rain stops', () => {
    const wipers = new Wipers()
    run(wipers, 1, 25, 3.3)
    expect(wipers.at).toBeGreaterThan(0)
    const strokes = wipers.strokes
    run(wipers, 0, 25, 0.5)
    expect(wipers.mode).toBe('intermittent')
    run(wipers, 0, 25, 8)
    expect(wipers.at).toBe(0)
    expect(wipers.mode).toBe('off')
    expect(wipers.strokes).toBeLessThanOrEqual(strokes + 1)
  })
})

describe('wiper blades', () => {
  it('pivot at the foot of the windscreen and sweep up across it', () => {
    const blades = new WiperBlades()
    const screen = new THREE.Vector4(0.9, -0.95, 1.27, -0.3)
    blades.fit(screen, 0.69)
    const tip = new THREE.Vector3()
    const reachOf = (angle: number) => {
      blades.sweep(angle)
      blades.group.updateMatrixWorld(true)
      const blade = blades.group.children[0]?.children[0]?.children[1] as THREE.Mesh
      blade.geometry.computeBoundingBox()
      const box = blade.geometry.boundingBox as THREE.Box3
      return tip.set(box.max.x, 0, 0).applyMatrix4(blade.matrixWorld).clone()
    }
    expect(blades.group.children.length).toBe(2)
    const parked = reachOf(wiperLayout.rest)
    const raised = reachOf(wiperLayout.reach)
    expect(parked.y).toBeLessThan(screen.x + 0.05)
    expect(parked.x).toBeGreaterThan(-0.84 * 0.69)
    expect(raised.y).toBeGreaterThan(screen.x + 0.2)
    expect(raised.z).toBeGreaterThan(screen.y)
    expect(raised.x).toBeLessThan(parked.x)
    blades.dispose()
  })
})

describe('wipers in snow', () => {
  const light = wiperLayout.drizzle * wiperSpeeds.snow
  const heavy = wiperSpeeds.snow

  it('sweep on intermittent in light snow and at normal speed in heavy snow', () => {
    for (const [fall, mode] of [
      [light, 'intermittent'],
      [heavy, 'slow'],
    ] as const) {
      const wipers = new Wipers()
      run(wipers, fall, 25, 8)
      expect(wipers.mode).toBe(mode)
      expect(wipers.strokes).toBeGreaterThan(0)
    }
  })

  it('never reach fast for snow, which settles rather than streams', () => {
    const wipers = new Wipers()
    run(wipers, heavy, 40, 8)
    expect(wipers.mode).not.toBe('fast')
  })
})
