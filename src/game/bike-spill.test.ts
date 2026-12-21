import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { lieAngle, lowestAt, Spill, type SpillBody, spillLayout } from './bike-spill'
import type { Trunk } from './collision'
import { defaults, World } from './world'

function scene(
  world: World,
  s: number,
  shape: THREE.BufferGeometry = new THREE.BoxGeometry(0.45, 1.4, 0.6),
) {
  const root = new THREE.Group()
  const spill = new Spill()
  root.add(spill.group)
  const road = world.road(s)
  const bike = new THREE.Group()
  bike.position.set(road.x + 1.5, world.restingHeight(road.x + 1.5, s), -s)
  bike.rotation.order = 'YXZ'
  bike.rotation.y = road.yaw
  root.add(bike)
  const body = new THREE.Group()
  body.name = 'Body'
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 1.8))
  shell.position.set(0, 0.8, 0)
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.05))
  bars.position.set(0, 1.05, -0.6)
  body.add(shell, bars)
  const figure = new THREE.Mesh(shape)
  figure.name = 'Rider'
  figure.position.set(0, 1.0, 0.1)
  bike.add(body, figure)
  root.updateMatrixWorld(true)
  spill.fit(body, bike, figure)
  return { spill, bike, figure, road }
}

function rider(world: World, s: number, yaw: number, trunks: Trunk[] = []): SpillBody {
  const road = world.road(s)
  return {
    x: road.x + 1.5,
    s,
    yaw,
    speed: 0,
    lateralSpeed: 0,
    hitSpeed: 15,
    trunks: () => trunks,
    fences: () => {},
    world,
  }
}

describe('a bike going down', () => {
  test('it lies at the angle where the bars touch the road', () => {
    const outline = [new THREE.Vector3(0.4, 1, -0.6), new THREE.Vector3(-0.4, 1, -0.6)]
    const lie = lieAngle(outline, 1)
    expect(lie).toBeGreaterThan(Math.atan2(1, 0.4) - 0.02)
    expect(lie).toBeLessThan(Math.atan2(1, 0.4) + spillLayout.lie.extra + 0.03)
    expect(lowestAt(outline, 1, lie)).toBeLessThan(0)
  })

  test('the bike falls onto its side, the rider lands clear and lies on the ground, and all is put back', () => {
    const world = new World(defaults)
    const s = 900
    const { spill, bike, figure, road } = scene(world, s)
    const body = rider(world, s, road.yaw)
    const home = figure.parent
    const place = figure.position.clone()
    spill.begin(1, 0, body, bike)
    expect(spill.active).toBe(true)
    expect(figure.parent).not.toBe(home)
    let landed = 0
    for (let step = 0; step < 60 * 8 && !spill.ready; step++)
      if (spill.update(1 / 60, body)) landed++
    expect(landed).toBe(1)
    expect(spill.phase).toBe('down')
    expect(spill.roll).toBeGreaterThan(1)
    expect(spill.ready).toBe(true)
    const thrown = spill.rider
    if (!thrown) throw new Error('no rider')
    expect(Math.hypot(thrown.x - body.x, thrown.s - body.s)).toBeGreaterThan(2)
    for (let step = 0; step < 60 * 3; step++) spill.update(1 / 60, body)
    spill.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(figure)
    expect(box.min.y).toBeCloseTo(world.restingHeight(thrown.x, thrown.s), 1)
    expect(box.max.y - box.min.y).toBeLessThan(0.8)
    spill.clear()
    expect(spill.active).toBe(false)
    expect(figure.parent).toBe(home)
    expect(figure.position.toArray()).toEqual(place.toArray())
  })

  test('a tumbling rider touches the ground instead of hovering over it', () => {
    const world = new World(defaults)
    const s = 900
    const { spill, bike, figure, road } = scene(world, s, new THREE.IcosahedronGeometry(0.5, 2))
    const body = rider(world, s, road.yaw)
    spill.begin(1, 0, body, bike)
    let hover = 0
    let grounded = 0
    for (let step = 0; step < 60 * 4; step++) {
      spill.update(1 / 60, body)
      const thrown = spill.rider
      if (!thrown?.grounded) continue
      grounded++
      spill.group.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(figure, true)
      hover = Math.max(hover, box.min.y - world.restingHeight(thrown.x, thrown.s))
    }
    expect(grounded).toBeGreaterThan(60)
    expect(hover).toBeLessThan(0.03)
  })

  test('a slow knock drops the rider within two metres while a hard hit throws them clear', () => {
    const world = new World(defaults)
    const s = 900
    const landing = (hitSpeed: number, knock: boolean) => {
      const { spill, bike, road } = scene(world, s)
      const body = { ...rider(world, s, road.yaw), hitSpeed }
      spill.begin(1, 0, body, bike, knock)
      for (let step = 0; step < 60 * 6; step++) spill.update(1 / 60, body)
      const thrown = spill.rider
      if (!thrown) throw new Error('no rider')
      return Math.hypot(thrown.x - body.x, thrown.s - body.s)
    }
    expect(landing(15 / 3.6, true)).toBeGreaterThan(0.8)
    expect(landing(33 / 3.6, true)).toBeLessThan(2.2)
    expect(landing(33 / 3.6, true)).toBeGreaterThan(landing(15 / 3.6, true))
    expect(landing(40 / 3.6, false)).toBeGreaterThan(4)
  })

  test('a rider thrown at a tree is stopped by it instead of passing through', () => {
    const world = new World(defaults)
    const s = 900
    const { spill, bike, road } = scene(world, s)
    const away = road.yaw + spillLayout.glance
    const trunk: Trunk = {
      x: road.x + 1.5 - Math.sin(away) * 3,
      s: s + Math.cos(away) * 3,
      radius: 0.4,
      top: 8,
      material: 'tree',
    }
    const body = rider(world, s, road.yaw, [trunk])
    spill.begin(1, 0, body, bike)
    let closest = Number.POSITIVE_INFINITY
    for (let step = 0; step < 60 * 4; step++) {
      spill.update(1 / 60, body)
      const thrown = spill.rider
      if (thrown) closest = Math.min(closest, Math.hypot(thrown.x - trunk.x, thrown.s - trunk.s))
    }
    expect(closest).toBeGreaterThan(trunk.radius)
  })
})
