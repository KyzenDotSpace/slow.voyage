import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { groundRows } from './ground'
import { groundLayout } from './ground-grid'
import {
  buffersOf,
  GroundScout,
  type ScoutLink,
  scoutPace,
  scoutShapes,
  tileKey,
  unpackShape,
} from './ground-scout'
import { nodeKey, selectNodes } from './open-grid'
import { openGeometry } from './open-ground'
import { primedGround } from './terrain'
import { defaults, World } from './world'

const base = new THREE.Color('#5f8544')
const light = new THREE.Color('#a8b77c')

function whole(steps: Generator<undefined, THREE.BufferGeometry, undefined>) {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

function sameShape(shape: THREE.BufferGeometry, expected: THREE.BufferGeometry) {
  expect(Object.keys(shape.attributes).sort()).toEqual(Object.keys(expected.attributes).sort())
  for (const [name, attribute] of Object.entries(expected.attributes)) {
    expect(shape.getAttribute(name).itemSize).toBe(attribute.itemSize)
    expect(shape.getAttribute(name).normalized).toBe(attribute.normalized)
    expect(shape.getAttribute(name).array).toEqual(attribute.array)
  }
  expect(shape.index?.array).toEqual(expected.index?.array as THREE.TypedArray)
}

function heldLink() {
  const sent: unknown[] = []
  const link = {
    ended: 0,
    onmessage: null,
    onerror: null,
    postMessage: (message: unknown) => sent.push(message),
    terminate() {
      this.ended++
    },
  }
  return { link: link as unknown as ScoutLink & { ended: number }, sent }
}

const answer = (link: ScoutLink, key: string) =>
  link.onmessage?.call(
    link as Worker,
    {
      data: {
        key,
        attributes: { position: { array: new Float32Array(9), size: 3 } },
        index: new Uint16Array([0, 1, 2]),
      },
    } as MessageEvent,
  )

describe('ground scout', () => {
  test('shapes the same ground as the page does', () => {
    for (const settings of [
      defaults,
      { ...defaults, landscape: 'fjord', season: 'winter', seed: 918 } as const,
    ]) {
      const world = new World(settings)
      const nodes = selectNodes(world.road(900).x, 900).slice(0, 2)
      const shapes = [
        ...scoutShapes({
          settings: structuredClone(settings),
          tiles: [3],
          nodes,
          base: base.toArray(),
          light: light.toArray(),
        }),
      ].map((shape) => structuredClone(shape, { transfer: buffersOf(shape) }))
      expect(shapes.map(({ key }) => key)).toEqual([tileKey(3), ...nodes.map(nodeKey)])
      const { tileLength, fullRows } = groundLayout
      const page = new World(settings)
      const [tile, ...open] = shapes.map(unpackShape)
      sameShape(
        tile as THREE.BufferGeometry,
        whole(groundRows(page, 3 * tileLength, base, light, fullRows, 4)),
      )
      for (const [index, node] of nodes.entries())
        sameShape(
          open[index] as THREE.BufferGeometry,
          whole(openGeometry(page, node, base, light, 4)),
        )
    }
  })

  test('plans the tiles and far ground around the car', () => {
    const plan = primedGround('high', 0, 1000, -Infinity)
    expect(plan.tiles).toContain(Math.floor(1000 / groundLayout.tileLength))
    expect(plan.nodes.length).toBeGreaterThan(0)
  })

  test('hands each shape over once and only for the world it was asked for', () => {
    const { link, sent } = heldLink()
    const scout = new GroundScout(link)
    scout.send(defaults, { tiles: [1, 2], nodes: [] }, base, light)
    expect(sent).toHaveLength(1)
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    expect(scout.expects(tileKey(9), defaults)).toBe(false)
    answer(link, tileKey(1))
    expect(scout.expects(tileKey(1), defaults)).toBe(false)
    const other = { ...defaults, seed: defaults.seed + 1 }
    expect(scout.take(tileKey(1), other)).toBeNull()
    expect(scout.expects(tileKey(2), other)).toBe(false)
    expect(scout.take(tileKey(1), defaults)?.index?.count).toBe(3)
    expect(scout.take(tileKey(1), defaults)).toBeNull()
  })

  test('stops waiting for a worker that has gone quiet', () => {
    let now = 5
    const { link } = heldLink()
    const scout = new GroundScout(link, () => now)
    scout.send(defaults, { tiles: [1, 2], nodes: [] }, base, light)
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    now += scoutPace.patience - 1
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    answer(link, tileKey(2))
    now += scoutPace.patience
    expect(scout.expects(tileKey(1), defaults)).toBe(false)
    expect(link.ended).toBe(1)
    expect(scout.take(tileKey(2), defaults)).not.toBeNull()
  })

  test('gives up at once when the worker fails and closes one that arrives late', async () => {
    const { link } = heldLink()
    const failed = new GroundScout(link)
    failed.send(defaults, { tiles: [1], nodes: [] }, base, light)
    link.onerror?.call(link as unknown as Worker, {} as ErrorEvent)
    expect(failed.expects(tileKey(1), defaults)).toBe(false)
    const late = heldLink()
    const left = new GroundScout(Promise.resolve(late.link))
    left.dispose()
    await Promise.resolve()
    expect(late.link.ended).toBe(1)
    expect(late.sent).toHaveLength(0)
  })
})
