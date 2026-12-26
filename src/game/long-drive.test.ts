import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { crossingLayout, crossingOn } from './crossings'
import { FarShores, farCells, farShoreLayout } from './far-shores'
import { groundLayout } from './ground-grid'
import type { Landscape } from './landscapes'
import { parkedStretch } from './parked'
import { SectionBatch } from './section-batch'
import { shoreLayout } from './shores'
import { StaticGroup } from './static-group'
import { finished, remember } from './steps'
import { Terrain } from './terrain'
import { Traffic, trafficLayout } from './traffic'
import { uploads } from './upload-desk'
import { defaults, World } from './world'

const page = globalThis as { document?: unknown }
const { document: held } = page

function paper() {
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : blank),
    set: () => true,
    apply: () => blank,
  })
  const idle = () => {}
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => blank,
    addEventListener: idle,
    removeEventListener: idle,
  }
}

beforeAll(() => {
  page.document = { createElement: paper, createElementNS: paper }
})

afterAll(async () => {
  await new Promise((settle) => setTimeout(settle, 50))
  page.document = held
  uploads.clear()
})

function listed<Key, Value>(owner: object, name: string) {
  return Reflect.get(owner, name) as Map<Key, Value>
}

test.each(['forest', 'jungle'] as const)(
  'tiles that are left behind in %s are held by nothing',
  (landscape: Landscape) => {
    const world = new World({ ...defaults, landscape })
    const terrain = new Terrain(new THREE.Scene(), world, 'high', false)
    if (terrain.boulders) terrain.boulders.failed = false
    const slots = listed<THREE.Mesh, unknown>(terrain.sections, 'slots')
    const masks = listed<THREE.Mesh, unknown>(terrain.sections, 'masks')
    const steady: number[] = []
    let empty = 0
    for (let id = 3; id < 43; id++) {
      const group = new StaticGroup()
      finished(terrain.buildTile(id, groundLayout.fullRows, group))
      for (const child of group.children)
        if (child instanceof THREE.Mesh && !child.geometry.getAttribute('position')?.count) empty++
      const old = terrain.tiles.get(id - 6)
      if (old) terrain.removeTile(id - 6, old)
      while (terrain.retired.length > 2)
        terrain.disposeGroup(terrain.retired.shift() as StaticGroup)
      terrain.sections.update()
      const kept = new Set<THREE.Object3D | null>([...terrain.tiles.values(), ...terrain.retired])
      for (const mesh of slots.keys()) expect(kept.has(mesh.parent)).toBe(true)
      expect(masks.size).toBe(slots.size)
      steady.push(slots.size)
    }
    expect(empty).toBeGreaterThan(0)
    expect(Math.max(...steady.slice(20))).toBeLessThan(Math.max(...steady.slice(0, 20)) * 1.5)
  },
)

test.each([
  ['a graphics card', false],
  ['the software renderer', true],
] as const)(
  'the meadow of a tunnel tile without a blade asks for no shader program and no upload on %s',
  (_, software) => {
    const world = new World({ ...defaults, landscape: 'forest' })
    const terrain = new Terrain(new THREE.Scene(), world, 'high', software)
    if (terrain.boulders) terrain.boulders.failed = false
    const [open, tunnel] = [3, 104].map((id) => {
      const group = new StaticGroup()
      finished(terrain.buildTile(id, groundLayout.fullRows, group))
      const meadow = group.getObjectByName('meadow')
      if (!meadow) throw new Error(`tile ${id} has no meadow`)
      expect(meadow).toBe(group.userData.grass)
      const blades: THREE.InstancedMesh[] = []
      meadow.traverse((part) => {
        if (part instanceof THREE.InstancedMesh) blades.push(part)
      })
      return blades
    }) as [THREE.InstancedMesh[], THREE.InstancedMesh[]]
    expect(open.length).toBeGreaterThan(0)
    for (const mesh of open) {
      expect(mesh.count).toBeGreaterThan(0)
      expect(mesh.instanceColor).not.toBeNull()
      expect(mesh.layers.mask).toBe(1)
    }
    expect(tunnel.length).toBe(software ? 1 : 0)
    for (const mesh of tunnel) {
      expect(mesh.count).toBe(0)
      expect(mesh.layers.mask).toBe(0)
    }
  },
)

test('a shape that is thrown away before it was ever shown leaves the batch too', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const material = new THREE.MeshStandardMaterial()
  for (let at = 0; at < 200; at++) {
    const group = new StaticGroup()
    const shown = new THREE.Mesh(new THREE.PlaneGeometry(), material)
    const blank = new THREE.Mesh(new THREE.BufferGeometry(), material)
    const swapped = new THREE.Mesh(new THREE.BufferGeometry(), material)
    for (const mesh of [shown, blank, swapped]) {
      group.add(mesh)
      batch.adopt(mesh)
    }
    scene.add(group)
    batch.update()
    swapped.geometry = new THREE.BufferGeometry()
    batch.update()
    scene.remove(group)
    for (const mesh of [shown, blank, swapped]) mesh.geometry.dispose()
    batch.update()
    expect(batch.adopted).toBe(0)
  }
  batch.dispose()
})

test('far villages that lie far behind are forgotten, and those in reach stay', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const far = new FarShores(world)
  const villages = listed<string, unknown>(far, 'villages')
  const houses = listed<string, unknown>(far, 'houses')
  const { cell } = shoreLayout
  const { reach } = farShoreLayout
  const most = (2 * Math.ceil(reach / cell) + 5) ** 2
  let passed = 0
  for (let s = 3000; s < 60_000; s += farShoreLayout.moved * 8) {
    const { x } = world.road(s)
    do far.update(x, s, [], 256)
    while (!far.settled)
    far.update(x, s, [], 256)
    passed += farCells(x, s).length
    for (const [column, row] of farCells(x, s)) expect(villages.has(`${column}/${row}`)).toBe(true)
    expect(villages.size).toBeLessThanOrEqual(most)
    for (const key of houses.keys()) expect(villages.has(key)).toBe(true)
  }
  expect(passed).toBeGreaterThan(most * 2)
  far.dispose()
})

function mapsMade(work: () => void) {
  const made: Map<unknown, unknown>[] = []
  const Plain = globalThis.Map
  class Watched<Key, Value> extends Plain<Key, Value> {
    constructor(entries?: Iterable<readonly [Key, Value]> | null) {
      super(entries)
      made.push(this)
    }
  }
  globalThis.Map = Watched as MapConstructor
  try {
    work()
  } finally {
    globalThis.Map = Plain
  }
  return Math.max(...made.map(({ size }) => size))
}

test('only so many tunnels and bridges are remembered', () => {
  const world = new World({ ...defaults, landscape: 'desert' })
  const { remembered } = crossingLayout
  const most = mapsMade(() => {
    for (let stretch = 1; stretch < remembered * 3; stretch++) crossingOn(world, stretch)
  })
  expect(most).toBe(remembered)
})

test('only so many stretches with parked cars are remembered', () => {
  const world = new World({ ...defaults, landscape: 'desert', seed: 77 })
  const most = mapsMade(() => {
    for (let index = 0; index < 700; index++) parkedStretch(world, index)
  })
  expect(most).toBeGreaterThan(200)
  expect(most).toBeLessThanOrEqual(257)
})

test('only so many bends are remembered by the traffic', () => {
  const bends = new Map<number, number>()
  const traffic = { bends, world: new World(defaults) }
  let most = 0
  for (let index = 0; index < 9000; index++) {
    Traffic.prototype.curvature.call(traffic as never, index * trafficLayout.grid)
    most = Math.max(most, bends.size)
  }
  expect(most).toBeGreaterThan(3900)
  expect(most).toBeLessThanOrEqual(4001)
})

test('a memory with a limit drops the oldest entry and never passes the limit', () => {
  const memory = new Map<number, number>()
  for (let key = 0; key < 1000; key++) {
    expect(remember(memory, key, key * 2, 64)).toBe(key * 2)
    expect(memory.size).toBeLessThanOrEqual(64)
  }
  expect([...memory.keys()]).toEqual(Array.from({ length: 64 }, (_, at) => 936 + at))
})
