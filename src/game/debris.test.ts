import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { carContact, type DebrisCar, Tumbler, type Tumbling } from './debris'

const flat = { height: () => 2 }

function piece(x: number, y: number, s: number): Tumbling {
  return {
    resting: false,
    still: 0,
    x,
    y,
    s,
    vx: 0,
    vy: 0,
    vs: 0,
    spin: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
    size: new THREE.Vector3(0.2, 0.1, 0.12),
  }
}

function car(speed: number, wheels: DebrisCar['wheels'] = []): DebrisCar {
  return {
    x: 0,
    y: 2,
    s: 0,
    yaw: 0,
    velocityX: 0,
    velocityS: speed,
    front: 2.1,
    rear: 2,
    halfWidth: 0.85,
    wheels,
  }
}

function settle(body: Tumbling, tumbler: Tumbler, around: DebrisCar | null, seconds = 6) {
  for (let t = 0; t < seconds; t += 1 / 60) tumbler.advance(body, 1 / 60, flat, around)
}

describe('debris tumbling', () => {
  test('a dropped part falls, lands on the road and comes to rest on it', () => {
    const tumbler = new Tumbler()
    const body = piece(0, 3.5, 10)
    body.vs = 4
    let knock = 0
    for (let t = 0; t < 6; t += 1 / 60)
      knock = Math.max(knock, tumbler.advance(body, 1 / 60, flat, null))
    expect(knock).toBeGreaterThan(3)
    expect(body.resting).toBe(true)
    expect(body.y).toBeGreaterThan(2)
    expect(body.y).toBeLessThan(2.15)
    expect(body.s).toBeGreaterThan(10)
  })

  test('the car body shoves a part it drives into ahead of it instead of passing through', () => {
    const tumbler = new Tumbler()
    const body = piece(0.3, 2.3, 2)
    body.resting = true
    const driving = car(12)
    expect(tumbler.touched(body, driving)).toBe(true)
    tumbler.advance(body, 1 / 60, flat, driving)
    expect(body.resting).toBe(false)
    expect(body.s).toBeGreaterThan(driving.front)
    expect(body.vs).toBeGreaterThan(driving.velocityS)
    expect(body.vy).toBeGreaterThan(0)
  })

  test('a part flat on the road under the bumper line is flicked away by a tyre', () => {
    const tumbler = new Tumbler()
    const wheel = { x: 0.78, s: 1.35, ground: 2, contact: true }
    const body = piece(0.8, 2.03, 1.4)
    const rolling = car(8, [wheel])
    expect(tumbler.inside(body, rolling)).toBeNull()
    tumbler.advance(body, 1 / 60, flat, rolling)
    expect(Math.hypot(body.x - wheel.x, body.s - wheel.s)).toBeGreaterThan(carContact.tyre)
    expect(Math.hypot(body.vx, body.vs)).toBeGreaterThan(4)
  })

  test('a resting part far from the car is left alone', () => {
    const tumbler = new Tumbler()
    const body = piece(0, 2.05, 60)
    body.resting = true
    expect(tumbler.touched(body, car(20))).toBe(false)
    settle(body, tumbler, car(20), 1)
    expect(body.s).toBe(60)
  })
})
