import { expect, test } from 'bun:test'
import { sceneryLayout } from './grove-sowing'
import {
  buildLead,
  buildUrgency,
  fadeToward,
  farFade,
  LodField,
  lodBias,
  lodFade,
  lodGuard,
  lodLead,
  lodView,
  swapOuter,
  swapsFar,
} from './lod-field'
import {
  nodeContains,
  nodeDistance,
  nodeKey,
  nodeSize,
  type OpenNode,
  openLayout,
  selectNodes,
} from './open-grid'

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
    (key, amount) => {
      const entry = live.get(key)
      if (entry) entry.visible = amount !== 0
    },
    (key) => {
      live.delete(key)
    },
  )
  lod.fade = 0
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
    (key, amount) => {
      const entry = live.get(key)
      if (entry) entry.visible = amount !== 0
    },
    (key) => {
      live.delete(key)
    },
  )
  lod.fade = 0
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

function drive(speed: number, lead: boolean, seconds: number, builds = 4) {
  const amounts = new Map<string, { node: OpenNode; amount: number }>()
  let time = 0
  const lod = new LodField<string>(
    openLayout,
    function* (node) {
      yield
      yield
      const key = nodeKey(node)
      amounts.set(key, { node, amount: 0 })
      return key
    },
    (key, amount) => {
      const entry = amounts.get(key)
      if (entry) entry.amount = amount
    },
    (key) => {
      amounts.delete(key)
    },
  )
  lod.clock = () => time
  const frame = 1 / 60
  let x = 0
  let s = 0
  lod.update(x, s)
  lod.work(Number.POSITIVE_INFINITY)
  lod.update(x, s)
  time += lodFade.farSeconds * 2
  lod.update(x, s)
  const covered = (px: number, ps: number) =>
    [...amounts.values()].filter((entry) => {
      const size = nodeSize(entry.node.level)
      return (
        px >= entry.node.column * size &&
        px < (entry.node.column + 1) * size &&
        ps >= entry.node.row * size &&
        ps < (entry.node.row + 1) * size
      )
    })
  let nearestArrival = Number.POSITIVE_INFINITY
  let nearestDeparture = Number.POSITIVE_INFINITY
  let worstCover = 0
  let steepest = 0
  let coarse = 0
  for (let step = 0; step < seconds * 60; step++) {
    time += frame
    s += speed * frame
    x = Math.sin(s / 900) * 200
    const before = new Map([...amounts].map(([key, entry]) => [key, entry.amount]))
    const held = new Map([...amounts].map(([key, entry]) => [key, entry.node]))
    const reach = buildLead(speed)
    lod.update(x, s, Number.NEGATIVE_INFINITY, lead ? { x, s: s + reach, reach } : null)
    for (const [key, entry] of amounts) {
      const was = before.get(key) ?? 0
      steepest = Math.max(steepest, Math.abs(Math.abs(entry.amount) - Math.abs(was)))
      if (was !== 0 || entry.amount === 0) continue
      const size = nodeSize(entry.node.level)
      const centre = covered((entry.node.column + 0.5) * size, (entry.node.row + 0.5) * size)
      const hadCover = centre.some(
        (other) => other.node !== entry.node && before.get(nodeKey(other.node)),
      )
      if (!hadCover) nearestArrival = Math.min(nearestArrival, nodeDistance(entry.node, x, s))
    }
    if (step % 20 === 0)
      for (let ahead = -300; ahead <= 1500; ahead += 60)
        for (let side = -1500; side <= 1500; side += 60) {
          if (Math.hypot(ahead, side) > 1500) continue
          const total = covered(x + side, s + ahead).reduce(
            (sum, entry) => sum + Math.abs(entry.amount),
            0,
          )
          worstCover = Math.max(worstCover, Math.abs(total - 1))
        }
    const wanted = new Map(selectNodes(x, s).map((node) => [nodeKey(node), node]))
    for (const [key, node] of held) {
      const was = before.get(key) ?? 0
      const now = amounts.get(key)?.amount ?? 0
      if (was === 0 || now !== 0) continue
      const size = nodeSize(node.level)
      const centre = covered((node.column + 0.5) * size, (node.row + 0.5) * size)
      const stillCovered = centre.some((other) => other.node !== node && other.amount !== 0)
      if (!stillCovered) nearestDeparture = Math.min(nearestDeparture, nodeDistance(node, x, s))
    }
    for (let ahead = 0; ahead <= 300; ahead += 30) {
      const under = covered(x, s + ahead).filter((entry) => entry.amount !== 0)
      const fine = [...wanted.values()].find((node) => {
        const size = nodeSize(node.level)
        return (
          x >= node.column * size &&
          x < (node.column + 1) * size &&
          s + ahead >= node.row * size &&
          s + ahead < (node.row + 1) * size
        )
      })
      if (fine && under.every((entry) => entry.node.level > fine.level)) coarse++
    }
    for (let work = 0; work < builds; work++) lod.work(performance.now() - 1)
  }
  return { nearestArrival, nearestDeparture, worstCover, steepest, coarse }
}

test('at 160 km/h new ground only arrives far beyond view and every swap cross-fades without a gap', () => {
  const speed = 160 / 3.6
  const { nearestArrival, nearestDeparture, worstCover, steepest, coarse } = drive(
    speed,
    true,
    20,
    1,
  )
  expect(nearestArrival).toBeGreaterThan(lodView.arrival)
  expect(nearestDeparture).toBeGreaterThan(lodView.departure)
  expect(worstCover).toBeLessThan(0.15)
  expect(steepest).toBeLessThanOrEqual(1 / 60 / lodFade.seconds + 1e-9)
  expect(coarse).toBe(0)
}, 60000)

test('building ahead of the car keeps fine detail ready where a late build would hold coarse ground', () => {
  const speed = 160 / 3.6
  expect(buildLead(speed)).toBeCloseTo(speed * lodLead.seconds, 6)
  expect(buildLead(1)).toBe(lodLead.least)
  expect(buildLead(200)).toBe(lodLead.most)
  expect(buildLead(0)).toBe(0)
  expect(drive(speed, false, 20, 1).coarse).toBeGreaterThan(100)
}, 60000)

test('a node on the split line does not flip back and forth as the car rocks across it', () => {
  const x = 40
  let edge = 0
  for (let s = 200; s < 4000; s += 0.5) {
    const here = selectNodes(x, s).map(nodeKey).sort().join()
    const next = selectNodes(x, s + 0.5)
      .map(nodeKey)
      .sort()
      .join()
    if (here !== next) {
      edge = s
      break
    }
  }
  expect(edge).toBeGreaterThan(0)
  const { lod, live } = field()
  lod.layout = openLayout
  const visibleKeys = () =>
    [...live.entries()]
      .filter(([, entry]) => entry.visible)
      .map(([key]) => key)
      .sort()
      .join()
  lod.update(x, edge + 3)
  lod.work(Number.POSITIVE_INFINITY)
  lod.update(x, edge + 3)
  let changes = 0
  let last = visibleKeys()
  for (let frame = 0; frame < 80; frame++) {
    lod.update(x, frame % 2 ? edge + 3 : edge - 2)
    lod.work(Number.POSITIVE_INFINITY)
    lod.update(x, frame % 2 ? edge + 3 : edge - 2)
    const now = visibleKeys()
    if (now !== last) changes++
    last = now
  }
  expect(changes).toBeLessThanOrEqual(1)
})

test('fading in and fading out keep complementary pixels and settle at the ends', () => {
  for (let amount = 0; amount <= 1; amount += 0.1) {
    const showing = fadeToward(amount, true, 0.1)
    expect(showing).toBeGreaterThanOrEqual(amount)
  }
  expect(fadeToward(0, false, 0.2)).toBe(0)
  expect(fadeToward(1, true, 0.2)).toBe(1)
  expect(fadeToward(1, false, 0.25)).toBeCloseTo(-0.75, 9)
  expect(fadeToward(-0.1, false, 0.25)).toBe(0)
  expect(fadeToward(-0.75, true, 0.25)).toBeCloseTo(1, 9)
  const kept = (lodFade: number, dither: number) =>
    lodFade >= 0 ? dither < lodFade : dither >= 1 + lodFade
  for (let incoming = 0.0625; incoming < 1; incoming += 0.0625)
    for (let dither = 0; dither < 1; dither += 0.01)
      expect(kept(incoming, dither) !== kept(incoming - 1, dither)).toBe(true)
})

test('ground under the car is finished at once, the rest of the guard over several frames, never restarted', () => {
  const { lod, live, builds } = field()
  lod.guard = lodGuard.reach
  const budget = lodGuard.budget
  lodGuard.budget = 0
  lod.update(10, 10)
  const under = nodeKey({
    level: 0,
    column: Math.floor(10 / layout.leaf),
    row: Math.floor(10 / layout.leaf),
  })
  expect(live.has(under)).toBe(true)
  let frames = 1
  let most = 0
  for (; frames < 500; frames++) {
    const before = live.size
    lod.update(10, 10)
    most = Math.max(most, live.size - before)
    if (!lod.covering && live.size === before) break
  }
  lodGuard.budget = budget
  expect(most).toBe(1)
  expect(frames).toBeGreaterThan(2)
  expect(builds()).toBe(live.size)
  lod.guard = 0
})

test('leaves expected nodes alone until they stop being expected', () => {
  const { lod, live } = field()
  const waited = nodeKey(selectNodes(34, 380, layout, -40)[0] as OpenNode)
  let coming = true
  const prime = () =>
    lod.prime(34, 380, -40, Number.POSITIVE_INFINITY, (node) => coming && nodeKey(node) === waited)
  expect(prime()).toBe(false)
  expect(live.size).toBeGreaterThan(0)
  expect(live.has(waited)).toBe(false)
  coming = false
  expect(prime()).toBe(true)
  expect(live.has(waited)).toBe(true)
})

test('where the road section covers the ground, the square under the car is spread over frames too', () => {
  const { lod, live, builds } = field()
  lod.guard = lodGuard.reach
  lod.under = Number.NEGATIVE_INFINITY
  const budget = lodGuard.budget
  lodGuard.budget = 0
  lod.update(10, 10)
  expect(live.size).toBe(0)
  lod.update(10, 10)
  lod.update(10, 10)
  lod.update(10, 10)
  expect(live.size).toBe(1)
  lod.under = lodGuard.under
  lod.update(200, 200)
  const leaf = Math.floor(200 / layout.leaf)
  expect(live.has(nodeKey({ level: 0, column: leaf, row: leaf }))).toBe(true)
  lodGuard.budget = budget
  expect(builds()).toBeGreaterThanOrEqual(live.size)
  lod.guard = 0
})

test('far squares swap detail slowly together and near ones quickly', () => {
  const whole = { level: 3, column: 0, row: 0 }
  const parts = new Set(['2/0/0', '2/1/0', '2/0/1', '1/2/2'])
  const levels = openLayout.levels
  expect(swapOuter(whole, parts, levels).level).toBe(3)
  for (const node of [
    { level: 2, column: 0, row: 0 },
    { level: 1, column: 2, row: 2 },
  ])
    expect(swapOuter(node, new Set([nodeKey(whole)]), levels).level).toBe(3)
  expect(swapOuter({ level: 0, column: 3, row: 5 }, new Set(['1/1/2']), levels).level).toBe(1)
  expect(lodFade.farSeconds).toBeGreaterThan(2)
  expect([0, 1, 2, 3].map((level) => swapsFar(level, openLayout))).toEqual([
    false,
    false,
    true,
    true,
  ])
  expect([0, 1].map((level) => swapsFar(level, sceneryLayout))).toEqual([false, true])
})

test('ground that is built late never lets the sky through while it changes detail', () => {
  const holes = (speed: number, pause: number, seconds: number) => {
    const amounts = new Map<string, number>()
    let time = 0
    const lod = new LodField<string>(
      openLayout,
      function* (node) {
        yield
        return nodeKey(node)
      },
      (key, amount) => {
        amounts.set(key, amount)
      },
      (key) => {
        amounts.delete(key)
      },
    )
    lod.guard = lodGuard.reach
    lod.rear = 2
    lod.clock = () => time
    let s = 0
    let x = 0
    const look = () =>
      lod.update(x, s, Number.NEGATIVE_INFINITY, {
        x,
        s: s + buildLead(speed),
        reach: buildLead(speed),
      })
    look()
    lod.work(Number.POSITIVE_INFINITY)
    look()
    time += lodFade.farSeconds * 2
    look()
    let worst = 0
    let slow = 0
    for (let frame = 0; frame < seconds * 60; frame++) {
      time += 1 / 60
      s += speed / 60
      x = Math.sin(s / 300) * 150
      look()
      if (frame % pause === 0) lod.work(performance.now() - 1)
      if (frame % 6) continue
      if (lod.fading) slow++
      for (let ahead = -290; ahead <= 700; ahead += 62)
        for (let side = -500; side <= 500; side += 62) {
          let rising = 0
          let falling = 0
          for (let level = 0; level < openLayout.levels; level++) {
            const size = nodeSize(level)
            const column = Math.floor((x + side) / size)
            const row = Math.floor((s + ahead) / size)
            const amount = amounts.get(nodeKey({ level, column, row })) ?? 0
            rising = Math.max(rising, amount)
            falling = Math.max(falling, -amount)
          }
          worst = Math.max(worst, 1 - rising - falling)
        }
    }
    expect(slow).toBeGreaterThan(20)
    return worst
  }
  expect(holes(28, 6, 20)).toBeLessThan(1e-6)
  expect(holes(45, 6, 20)).toBeLessThan(1e-6)
  expect(holes(60, 12, 20)).toBeLessThan(1e-6)
  expect(lodFade.farRoom).toBeGreaterThan(45 * lodFade.farSeconds)
}, 60000)

test('the first picture stands whole at once, and later swaps of far land stay slow', () => {
  let now = 0
  const amounts = new Map<string, number>()
  const lod = new LodField<string>(
    openLayout,
    function* (node) {
      yield
      return nodeKey(node)
    },
    (key, amount) => amounts.set(key, amount),
    (key) => amounts.delete(key),
  )
  lod.guard = lodGuard.reach
  lod.clock = () => now
  const between = () => [...amounts.values()].filter((amount) => amount % 1 !== 0).length
  const open = (s: number) => {
    lod.update(0, s)
    lod.work(Number.POSITIVE_INFINITY)
    now += 1 / 60
    lod.update(0, s)
  }
  open(0)
  expect(lod.pending).toBe(0)
  expect(between()).toBe(0)
  let slowest = 0
  let since = now
  for (let s = 0; s < 1200; s++) {
    open(s)
    if (between() === 0) since = now
    slowest = Math.max(slowest, now - since)
  }
  expect(slowest).toBeGreaterThan(lodFade.farSeconds - 0.1)
  lod.clear()
  amounts.clear()
  open(5000)
  expect(between()).toBe(0)
})

test('trees that change late, close to the car, change as fast as near ones', () => {
  const longest = (late: number) => {
    let now = 0
    const amounts = new Map<string, number>()
    const lod = new LodField<string>(
      sceneryLayout,
      function* (node) {
        yield
        return nodeKey(node)
      },
      (key, amount) => amounts.set(key, amount),
      (key) => amounts.delete(key),
    )
    lod.clock = () => now
    lod.update(0, 0)
    lod.work(Number.POSITIVE_INFINITY)
    lod.update(0, 0)
    const since = new Map<string, number>()
    let slowest = 0
    for (let s = 0; s < 1024; s++) {
      now += 1 / 55
      if (s % late === late - 1) lod.work(Number.POSITIVE_INFINITY)
      lod.update(0, s)
      for (const [key, amount] of amounts) {
        const [level = 0, column = 0, row = 0] = key.split('/').map(Number)
        const near = nodeDistance({ level, column, row }, 0, s, sceneryLayout.leaf) < 150
        if (amount % 1 === 0 || !near) since.delete(key)
        else since.set(key, since.get(key) ?? now)
        slowest = Math.max(slowest, now - (since.get(key) ?? now))
      }
    }
    return slowest
  }
  expect(longest(1)).toBe(0)
  expect(longest(512)).toBeGreaterThan(0)
  expect(longest(512)).toBeLessThan(lodFade.seconds + 0.1)
})

test('the thinner woodland of low quality fills in more slowly, and still in time at high speed', () => {
  for (const speed of [0, 28, 45, 90]) expect(farFade(false, speed)).toBe(lodFade.farSeconds)
  expect(farFade(true, 0)).toBe(lodFade.lightSeconds)
  expect(farFade(true, 28)).toBe(lodFade.lightSeconds)
  expect(farFade(true, 50)).toBeCloseTo(lodFade.farRoom / 50)
  expect(farFade(true, 90)).toBe(lodFade.farSeconds)
  const longest = (far: number) => {
    let now = 0
    let slowest = 0
    let since = 0
    let worst = 0
    const amounts = new Map<string, number>()
    const lod = new LodField<string>(
      sceneryLayout,
      function* (node) {
        yield
        return nodeKey(node)
      },
      (key, amount) => amounts.set(key, amount),
      (key) => amounts.delete(key),
    )
    lod.clock = () => now
    lod.far = far
    for (let frame = 0; frame < 1800; frame++) {
      const s = (frame * 28) / 60
      lod.update(0, s)
      lod.work(Number.POSITIVE_INFINITY)
      now += 1 / 60
      lod.update(0, s)
      const held = [...amounts.values()]
      if (held.every((amount) => amount % 1 === 0)) since = now
      slowest = Math.max(slowest, now - since)
      const own = [0, 1, 2].map((level) => {
        const size = nodeSize(level, sceneryLayout.leaf)
        return amounts.get(nodeKey({ level, column: 0, row: Math.floor((s + 400) / size) })) ?? 0
      })
      worst = Math.max(worst, 1 - Math.max(0, ...own) - Math.max(0, ...own.map((one) => -one)))
    }
    expect(worst).toBeLessThan(1e-6)
    return slowest
  }
  expect(longest(lodFade.lightSeconds)).toBeGreaterThan(longest(lodFade.farSeconds) + 1)
})
