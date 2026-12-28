import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  type CragColumn,
  CragShape,
  cragColumn,
  cragFootprint,
  cragged,
  cragLayout,
  cragSteps,
  fallRise,
  stoneSteps,
  waterReach,
} from './crag'
import { type Landscape, landscapeIds } from './landscapes'
import { finished } from './steps'
import {
  stretchWaterfalls,
  type Waterfall,
  waterfallGeometry,
  waterfallLayout,
  waterfallLook,
} from './waterfalls'
import { defaults, World } from './world'

const craggy = ['alpine', 'forest', 'jungle'] as const
const tones = { base: new THREE.Color('#4d6b35'), light: new THREE.Color('#7f8f4c'), grove: 0.2 }

function fallsOf(landscape: Landscape, stretches = [0, 1], seed = defaults.seed) {
  const world = new World({ ...defaults, landscape, seed })
  return {
    world,
    falls: stretches
      .flatMap((stretch) => stretchWaterfalls(world, stretch))
      .filter((fall) => !fall.cliff),
  }
}

const build = (world: World, fall: Waterfall) => finished(cragSteps(world, fall, tones, 0))

function columnsOf(world: World, fall: Waterfall) {
  const shape = new CragShape(fall, world)
  const columns: CragColumn[] = shape.stations.map((station) => cragColumn(shape, station))
  return { shape, columns }
}

function place(fall: Waterfall, ahead: number, across: number) {
  const { foot, facing } = fall
  return {
    x: foot.x + facing.x * ahead - facing.s * across,
    s: foot.s + facing.s * ahead + facing.x * across,
  }
}

test('only landscapes whose falls run down open hillsides carry a crag', () => {
  for (const landscape of landscapeIds)
    expect(cragged(new World({ ...defaults, landscape }))).toBe(
      (craggy as readonly string[]).includes(landscape),
    )
})

test.each(craggy)('%s crags with their water stay under six thousand triangles', (landscape) => {
  const { world, falls } = fallsOf(landscape, [0, 1, 2, 3, 4, 5])
  expect(falls.length).toBeGreaterThan(10)
  for (const fall of falls) {
    const crag = build(world, fall)
    const water = waterfallGeometry(world, fall, 0)
    const corners = (crag.index?.count ?? 0) + (water.index?.count ?? 0)
    expect(corners / 3).toBeLessThanOrEqual(6000)
    expect(corners / 3).toBeGreaterThan(1500)
    for (const name of ['position', 'normal', 'color', 'uv', 'roadDistance', 'bankHeight'])
      expect(Array.from(crag.getAttribute(name).array).every(Number.isFinite)).toBe(true)
  }
})

test('the same seed grows the same crag and another seed another one', () => {
  const [first, again, other] = [42, 42, 43].map((seed) => {
    const { world, falls } = fallsOf('alpine', [0], seed)
    return [...build(world, falls[0] as Waterfall).getAttribute('position').array]
  })
  expect(first).toEqual(again as number[])
  expect(first).not.toEqual(other as number[])
})

test.each(craggy)('%s falls are no higher than the hill they pour from', (landscape) => {
  const { world, falls } = fallsOf(landscape)
  for (const fall of falls) {
    expect(fall.height).toBeGreaterThanOrEqual(waterfallLayout.lowest)
    expect(fall.height).toBeLessThanOrEqual(fallRise(world, fall.foot, fall.facing))
    const behind = place(fall, -cragLayout.fit, 0)
    expect(world.height(behind.x, behind.s) - fall.foot.y).toBeGreaterThanOrEqual(
      Math.min(fall.height, waterfallLayout.lowest) - 1,
    )
  }
})

test.each(craggy)(
  '%s crags sink into the hill at the foot, the back and both ends',
  (landscape) => {
    const { world, falls } = fallsOf(landscape)
    for (const fall of falls) {
      const { shape, columns } = columnsOf(world, fall)
      const below = (column: CragColumn, index: number) => {
        const point = column.points.at(index)
        if (!point) throw new Error('an empty column')
        return point.y - shape.hill(point.ahead, column.across)
      }
      for (const column of columns) {
        expect(below(column, 0)).toBeLessThan(-0.5)
        expect(below(column, -1)).toBeLessThan(-0.5)
      }
      for (const end of [columns[0], columns.at(-1)]) {
        if (!end) throw new Error('a crag without columns')
        for (let index = 0; index < end.points.length; index++)
          expect(below(end, index)).toBeLessThan(0.5)
      }
    }
  },
)

test.each(craggy)('%s crags have ledges, cracks and an uneven top', (landscape) => {
  const { world, falls } = fallsOf(landscape)
  for (const fall of falls) {
    const { shape, columns } = columnsOf(world, fall)
    expect(shape.stations.filter((station) => station.crack).length).toBeGreaterThan(4)
    expect(shape.beds.length).toBeGreaterThan(6)
    const crests = columns
      .filter((column) => shape.outward(column.across) < 0.6)
      .map((column) => column.crest)
    expect(Math.max(...crests) - Math.min(...crests)).toBeGreaterThan(1)
    const front = (y: number) => {
      const reach = shape.stations
        .filter((station) => Math.abs(station.across) < fall.width * 1.6)
        .map((station) => shape.face(station.across, y, station))
      return reach.reduce((sum, value) => sum + value, 0) / reach.length
    }
    expect(front(0)).toBeGreaterThan(front(fall.height) + 2)
  }
})

test.each(craggy)(
  '%s water lies on the worn channel, never far off it or inside it',
  (landscape) => {
    const { world, falls } = fallsOf(landscape)
    const ray = new THREE.Raycaster()
    for (const fall of falls.slice(0, 6)) {
      const mesh = new THREE.Mesh(
        build(world, fall),
        new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      )
      const water = waterfallGeometry(world, fall, 0)
      const at = water.getAttribute('position')
      const uv = water.getAttribute('uv')
      const flow = water.getAttribute('fallFlow')
      const out = new THREE.Vector3(fall.facing.x, 0, -fall.facing.s)
      let read = 0
      for (let index = 0; index < at.count; index++) {
        const u = uv.getX(index)
        if (
          flow.getZ(index) > 0.5 ||
          u < waterfallLook.sheet ||
          u >= waterfallLook.sheet * 1.6 ||
          !uv.getY(index)
        )
          continue
        const from = new THREE.Vector3().fromBufferAttribute(at, index).addScaledVector(out, 9)
        ray.set(from, out.clone().negate())
        const hit = ray.intersectObject(mesh)[0]
        if (!hit) throw new Error('no rock behind the water')
        expect(hit.distance - 9).toBeGreaterThan(0)
        expect(hit.distance - 9).toBeLessThan(0.65)
        read++
      }
      expect(read).toBeGreaterThan(40)
    }
  },
)

test.each(craggy)('%s cars meet the rock where it is seen', (landscape) => {
  const { world, falls } = fallsOf(landscape)
  const ray = new THREE.Raycaster()
  for (const fall of falls.slice(0, 6)) {
    const mesh = new THREE.Mesh(
      build(world, fall),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    )
    const solids = cragFootprint(fall, world)
    expect(solids.length).toBeLessThan(120)
    for (const solid of solids) expect(solid.material).toBe('rock')
    const { columns } = columnsOf(world, fall)
    const out = new THREE.Vector3(fall.facing.x, 0, -fall.facing.s)
    let read = 0
    const edges = columns.flatMap(({ across, crack, front, back }) =>
      crack
        ? []
        : [front, back].flatMap((ahead) => (ahead === null ? [] : [place(fall, ahead, across)])),
    )
    for (const solid of solids)
      if (solid.rise === undefined) {
        const nearest = Math.min(
          ...edges.map((edge) => Math.hypot(edge.x - solid.x, edge.s - solid.s)),
        )
        expect(Math.abs(nearest - solid.radius)).toBeLessThan(0.75)
      }
    for (const { across, crack, front } of columns) {
      if (front === null || crack) continue
      const edge = place(fall, front, across)
      const held = Math.min(
        ...solids.map((solid) => Math.hypot(solid.x - edge.x, solid.s - edge.s) - solid.radius),
      )
      expect(held).toBeLessThan(0.5)
      const seat = place(fall, front, across)
      const seen = [-0.06, 0.06].flatMap((beside) => {
        const from = place(fall, front + 1.5, across + beside)
        return [0.4, 0.6, 0.8, 1].flatMap((lift) => {
          ray.set(
            new THREE.Vector3(from.x, world.height(seat.x, seat.s) + lift, -from.s),
            out.clone().negate(),
          )
          return ray.intersectObject(mesh)[0]?.distance ?? []
        })
      })
      expect(Math.min(...seen)).toBeLessThan(2.4)
      read++
    }
    expect(read).toBeGreaterThan(20)
  }
})

test('the solids built beside the rock match those read without it', () => {
  const { world, falls } = fallsOf('forest', [0])
  const fall = falls[0] as Waterfall
  const alone = cragFootprint({ ...fall }, world)
  build(world, fall)
  expect(cragFootprint(fall, world)).toEqual(alone)
})

test('building a crag pauses often and reads little ground between pauses', () => {
  for (const landscape of craggy) {
    const { world, falls } = fallsOf(landscape, [0])
    for (const fall of falls) {
      let reads = 0
      const height = world.height.bind(world)
      world.height = (x, s) => {
        reads++
        return height(x, s)
      }
      const steps = cragSteps(world, fall, tones, 0)
      let pauses = 0
      let most = 0
      for (let step = steps.next(); !step.done; step = steps.next()) {
        most = Math.max(most, reads)
        reads = 0
        pauses++
      }
      world.height = height
      expect(pauses).toBeGreaterThan(30)
      expect(most).toBeLessThan(200)
    }
  }
})

test.each(craggy)('%s water runs down to the ground at the pool', (landscape) => {
  const { world, falls } = fallsOf(landscape, [0, 1, 2, 3])
  for (const fall of falls) {
    const water = waterfallGeometry(world, fall, 0)
    const at = water.getAttribute('position')
    const uv = water.getAttribute('uv')
    const flow = water.getAttribute('fallFlow')
    let read = 0
    for (let index = 0; index < at.count; index++) {
      if (uv.getX(index) < waterfallLook.sheet || flow.getZ(index) >= 0.5) continue
      if (Math.abs(flow.getZ(index) - waterfallLook.share) > 1e-5) continue
      const ground = world.height(at.getX(index), -at.getZ(index))
      expect(at.getY(index) - ground).toBeLessThan(0.15)
      read++
    }
    expect(read).toBe(10)
  }
})

test.each(craggy)('%s stones keep clear of the water that lands', (landscape) => {
  const { world, falls } = fallsOf(landscape, [0, 1, 2, 3])
  let laid = 0
  for (const fall of falls) {
    const { shape, columns } = columnsOf(world, fall)
    for (const stone of finished(stoneSteps(shape, columns, world))) {
      const dx = stone.x - fall.foot.x
      const ds = stone.s - fall.foot.s
      const ahead = dx * fall.facing.x + ds * fall.facing.s
      const across = Math.abs(-dx * fall.facing.s + ds * fall.facing.x)
      const beside = across >= fall.width * 0.7 + stone.size * 1.7 - 1e-6
      expect(beside || ahead >= fall.width * 1.9 + stone.size - 1e-6).toBe(true)
      laid++
    }
  }
  expect(laid / falls.length).toBeGreaterThan(20)
})

test.each(craggy)('%s channels step down in ledges behind the water', (landscape) => {
  const { world, falls } = fallsOf(landscape)
  for (const fall of falls) {
    const { shape } = columnsOf(world, fall)
    let ledges = 0
    for (const bed of shape.beds) {
      if (bed <= 0 || bed >= fall.height * 0.8) continue
      const gap = (y: number) => waterReach(fall.height, y, shape.drop) - shape.face(0, y)
      expect(gap(bed + 0.02)).toBeGreaterThan(0.1)
      if (Math.abs(gap(bed + 0.02) - gap(bed - 0.02)) > 0.04) ledges++
    }
    expect(ledges).toBeGreaterThan(1)
  }
})

test('the arrays of a crag hold exactly what is drawn', () => {
  const { world, falls } = fallsOf('alpine', [0])
  for (const fall of falls) {
    const crag = build(world, fall)
    const { count } = crag.getAttribute('position')
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['color', 3],
      ['uv', 2],
      ['roadDistance', 1],
      ['bankHeight', 1],
      ['groveCover', 1],
    ] as const)
      expect(crag.getAttribute(name).array.length).toBe(count * size)
    const corners = crag.index?.array ?? []
    expect(crag.groups).toEqual([{ start: 0, count: corners.length, materialIndex: 0 }])
    expect(Math.max(...corners)).toBe(count - 1)
    expect(count).toBeLessThan(65536)
  }
})

test.each(craggy)('%s mist hangs before the rock and starts in the ground', (landscape) => {
  const { world, falls } = fallsOf(landscape)
  for (const fall of falls) {
    const water = waterfallGeometry(world, fall, 0)
    const at = water.getAttribute('position')
    const flow = water.getAttribute('fallFlow')
    const { columns, rows } = waterfallLook.mist
    const sheet = (columns + 1) * (rows + 1)
    const from = at.count - sheet
    for (let index = from; index < at.count; index++) {
      const dx = at.getX(index) - fall.foot.x
      const ds = -at.getZ(index) - fall.foot.s
      expect(dx * fall.facing.x + ds * fall.facing.s).toBeCloseTo(waterfallLook.spray.ahead, 2)
    }
    for (let index = at.count - sheet * 4; index < at.count; index++) {
      expect(flow.getZ(index)).toBe(1)
      if ((index - from + sheet * 3) % (rows + 1) !== 0) continue
      expect(at.getY(index) - world.height(at.getX(index), -at.getZ(index))).toBeLessThan(0.05)
    }
  }
})
