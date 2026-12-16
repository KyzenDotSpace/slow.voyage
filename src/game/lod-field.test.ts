import { expect, test } from 'bun:test'
import { buildUrgency, LodField, lodBias } from './lod-field'
import { nodeContains, nodeKey, nodeSize, type OpenNode, openLayout } from './open-grid'

const layout = { leaf: 64, levels: 3, detail: 1.2, reach: 400 }

function field() {
  const live = new Map<string, { node: OpenNode; visible: boolean }>()
  let started = 0
  const lod = new LodField<string>(
    layout,
    function* (node) {
      started++
      yield
      yield
      const key = nodeKey(node)
      live.set(key, { node, visible: false })
      return key
    },
    (key, visible) => {
      const entry = live.get(key)
      if (entry) entry.visible = visible
    },
    (key) => {
      live.delete(key)
    },
  )
  return { lod, live, builds: () => started }
}

test('a field builds what is wanted, nearest first, and shows it on the next update', () => {
  const { lod, live } = field()
  lod.update(10, 10)
  expect(lod.pending).toBeGreaterThan(10)
  expect(lod.work(performance.now() - 1)).toBe(false)
  expect(live.size).toBe(0)
  expect(lod.work(Number.POSITIVE_INFINITY)).toBe(true)
  expect(live.size).toBe(lod.pending)
  expect([...live.values()].some((entry) => entry.visible)).toBe(false)
  expect(lod.at(10, 10)).toBe(null)
  lod.update(10, 10)
  expect(lod.pending).toBe(0)
  const shown = [...live.values()].filter((entry) => entry.visible)
  const placeholders = [...live.values()].filter((entry) => !entry.visible)
  expect(placeholders.every((entry) => entry.node.level === layout.levels - 1)).toBe(true)
  expect(lod.at(10, 10)).toBe(nodeKey({ level: 0, column: 0, row: 0 }))
  expect([...lod.visible(0)].length).toBeGreaterThan(3)
  expect([...lod.visible()].length).toBe(shown.length)
})

test('a build that takes several steps resumes where it stopped', () => {
  const { lod, live, builds } = field()
  lod.update(0, 0)
  const wanted = lod.pending
  let rounds = 0
  while (!lod.work(performance.now() - 1)) rounds++
  expect(rounds).toBeGreaterThanOrEqual(wanted)
  expect(builds()).toBe(wanted)
  expect(live.size).toBe(wanted)
})

test('startup can yield between rows and cover the first view without building hidden fallback tiles', () => {
  const { lod, live, builds } = field()
  while (!lod.prime(34, 380, -40, performance.now() - 1)) {}
  lod.update(34, 380, -40)
  expect(lod.at(34, 380)).not.toBeNull()
  expect(lod.waiting).toBe(false)
  expect(lod.covering).toBe(false)
  expect([...lod.visible()]).toHaveLength(builds())
  expect([...live.values()].every((item) => item.visible)).toBe(true)
  lod.update(34, 3800, 3380)
  expect(lod.covering).toBe(true)
})

test('ground left behind is dropped after a short wait and the rest is kept', () => {
  const { lod, live } = field()
  lod.linger = 5
  lod.update(0, 0)
  lod.work(Number.POSITIVE_INFINITY)
  lod.update(0, 0)
  const first = new Set(live.keys())
  for (let frame = 0; frame < 12; frame++) {
    lod.update(5000, 0)
    lod.work(Number.POSITIVE_INFINITY)
  }
  for (const key of first) expect(live.has(key)).toBe(false)
  expect(live.size).toBeGreaterThan(10)
  expect([...live.values()].every((entry) => entry.visible)).toBe(true)
  const settled = live.size
  for (let frame = 0; frame < 12; frame++) {
    lod.update(5000, 0)
    lod.work(Number.POSITIVE_INFINITY)
  }
  expect(live.size).toBe(settled)
  lod.clear()
  expect(live.size).toBe(0)
  expect(lod.pending).toBe(0)
})

test('ground behind the retire line is dropped after it lingers and is never rebuilt', () => {
  const { lod, live, builds } = field()
  lod.linger = 3
  lod.update(0, 1000)
  lod.work(Number.POSITIVE_INFINITY)
  lod.update(0, 1000)
  const everything = live.size
  expect(
    [...live.values()].some((entry) => (entry.node.row + 1) * 64 * 2 ** entry.node.level <= 900),
  ).toBe(true)
  for (let frame = 0; frame < 6; frame++) {
    lod.update(0, 1000, 900)
    lod.work(Number.POSITIVE_INFINITY)
  }
  expect(live.size).toBeLessThan(everything)
  for (const entry of live.values())
    expect((entry.node.row + 1) * 64 * 2 ** entry.node.level).toBeGreaterThan(900)
  const built = builds()
  lod.update(0, 1000, 900)
  expect(lod.pending).toBe(0)
  expect(builds()).toBe(built)
  expect(lod.held).toBe(live.size)
})

test('what lies ahead is built before what the car has passed', () => {
  const ahead = { level: 0, column: 0, row: 20 }
  const passed = { level: 0, column: 0, row: 11 }
  const s = 16 * 64
  expect(buildUrgency(ahead, 32, s, 64)).toBeLessThan(buildUrgency(passed, 32, s, 64))
  expect(buildUrgency(passed, 32, s, 64)).toBeCloseTo(
    buildUrgency(ahead, 32, s, 64) * lodBias.behind,
    9,
  )
  const beside = { level: 0, column: 3, row: 16 }
  expect(buildUrgency(beside, 32, s + 1, 64)).toBeLessThan(buildUrgency(ahead, 32, s + 1, 64))
})

test('ground never shows a hole or an overlap when the car outruns the builder', () => {
  const live = new Map<string, { node: OpenNode; visible: boolean }>()
  const lod = new LodField<string>(
    openLayout,
    function* (node) {
      yield
      const key = nodeKey(node)
      live.set(key, { node, visible: false })
      return key
    },
    (key, visible) => {
      const entry = live.get(key)
      if (entry) entry.visible = visible
    },
    (key) => {
      live.delete(key)
    },
  )
  let x = 0
  let s = 0
  lod.update(x, s)
  lod.work(Number.POSITIVE_INFINITY)
  let worst = 0
  for (let frame = 0; frame < 900; frame++) {
    s += 12
    x = Math.sin(frame / 90) * 300
    lod.update(x, s)
    const shown = [...live.values()].filter((entry) => entry.visible).map((entry) => entry.node)
    for (const a of shown) for (const b of shown) expect(nodeContains(a, b)).toBe(false)
    let holes = 0
    for (let ahead = -400; ahead <= 2300; ahead += 100)
      for (let side = -2300; side <= 2300; side += 100) {
        if (Math.hypot(ahead, side) > 2300) continue
        const px = x + side
        const ps = s + ahead
        const over = shown.filter((node) => {
          const size = nodeSize(node.level)
          return (
            px >= node.column * size &&
            px < (node.column + 1) * size &&
            ps >= node.row * size &&
            ps < (node.row + 1) * size
          )
        })
        if (over.length !== 1) holes++
      }
    worst = Math.max(worst, holes)
    lod.work(performance.now() - 1)
  }
  expect(worst).toBe(0)
})

test('a field says when it still has a hole to cover and when anything is left to build', () => {
  const { lod } = field()
  lod.update(0, 0)
  expect(lod.waiting).toBe(true)
  lod.work(Number.POSITIVE_INFINITY)
  expect(lod.waiting).toBe(false)
  lod.update(0, 0)
  expect(lod.covering).toBe(false)
  lod.update(0, 5000)
  expect(lod.covering).toBe(true)
  expect(lod.waiting).toBe(true)
  while (lod.covering) lod.work(performance.now() - 1)
  expect(lod.waiting).toBe(true)
  lod.work(Number.POSITIVE_INFINITY)
  expect(lod.waiting).toBe(false)
})
