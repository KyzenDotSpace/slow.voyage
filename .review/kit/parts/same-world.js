import * as collision from './src/game/collision'

const { boundaryObstacle, footprints, railObstacles } = collision,
  archObstacles = collision.archObstacles ?? (() => [])

import { crossingLayout, crossingsIn, prepareCrossings } from './src/game/crossings'
import { groundLayout } from './src/game/ground-grid'
import { DrawnWorld } from './src/game/solid-drawn'
import { headless } from './src/game/solid-trials'
import { defaults, World } from './src/game/world'

headless()
const lands = process.argv[2].split(','),
  many = Number(process.argv[3] ?? 3),
  L = groundLayout.tileLength
const flat = (v, path = '', into = []) => {
  if (v && typeof v === 'object')
    for (const k of Object.keys(v).sort()) flat(v[k], `${path}.${k}`, into)
  else into.push([path, v])
  return into
}
const cases = [
  { name: 'ultra, from the front', quality: 'ultra', way: 1 },
  { name: 'ultra, from behind', quality: 'ultra', way: -1 },
  { name: 'high, from the front', quality: 'high', way: 1 },
  { name: 'high, from behind', quality: 'high', way: -1 },
  { name: 'low, from the front', quality: 'low', way: 1 },
  { name: 'low, from behind', quality: 'low', way: -1 },
  {
    name: 'low, slow computer, tunnel searched in short pieces',
    quality: 'low',
    way: 1,
    slow: true,
  },
  { name: 'high, started at the tunnel, read in shuffled order', quality: 'high', way: 0 },
  { name: 'ultra, bus, started far away', quality: 'ultra', way: 1, far: true, vehicle: 'bus' },
]
const totals = {
  plantedBy: {},
  tunnels: 0,
  ground: 0,
  solid: 0,
  planted: 0,
  differ: { ground: 0, solid: 0, planted: 0, site: 0 },
}
for (const land of lands) {
  const picks = []
  for (const seed of [42, 1, 7, 99, 226, 13]) {
    const site = crossingsIn(
      new World({ ...defaults, landscape: land, seed, traffic: 'off' }),
      0,
      60000,
    ).find((c) => c.kind === 'tunnel')
    if (site && picks.length < many) picks.push([seed, site.s])
  }
  for (const [seed, middle] of picks) {
    totals.tunnels++
    let first = null
    for (const c of cases) {
      const world = new World({
        ...defaults,
        landscape: land,
        seed,
        traffic: 'off',
        quality: c.quality,
        vehicle: c.vehicle ?? 'touring',
      })
      if (c.far) for (let s = 90000; s < 91000; s += 7) world.surface(world.road(s).x + 3, s, 0)
      if (c.slow) {
        let turns = 0
        while (!prepareCrossings(world, middle - 900, middle + 900, performance.now())) {
          turns++
          world.surface(world.road(turns).x + 5, turns, 0)
        }
      }
      if (c.way)
        for (let i = 1500; i >= 0; i -= 3) {
          const s = middle - c.way * i,
            x = world.road(s).x
          for (const d of [-9, 0, 2.13, 17]) world.surface(x + d, s, world.road(s).y + 1)
        }
      const site = crossingsIn(world, middle - 200, 400).find((k) => k.kind === 'tunnel')
      const spots = []
      for (const [face, o] of [
        [site.start, -1],
        [site.end, 1],
      ]) {
        const road = world.road(face),
          cos = Math.cos(road.yaw),
          sin = Math.sin(road.yaw)
        const at = (across, out, up, solid) =>
          spots.push({
            x: road.x + cos * across - sin * out * o,
            s: face + sin * across + cos * out * o,
            y: road.y + up,
            solid,
            yaw: road.yaw + across,
          })
        for (let out = -60; out <= 30; out += 2.5)
          for (let across = -45; across <= 45; across += 2.5)
            for (const up of [0.3, 9]) at(across, out, up, false)
        for (let out = -2; out <= 2; out += 0.25)
          for (let across = -16; across <= 16; across += 0.5) at(across, out, 0.3, false)
        for (let out = -4; out <= 4; out += 0.5)
          for (let across = -15; across <= 15; across += 1)
            for (const up of [0, 5, crossingLayout.tunnel.portal]) at(across, out, up, true)
      }
      const order = spots.map((_, i) => i)
      if (c.way < 0) order.reverse()
      if (!c.way)
        for (let i = order.length - 1; i > 0; i--) {
          const j = (i * 7919 + 13) % (i + 1)
          ;[order[i], order[j]] = [order[j], order[i]]
        }
      const ground = [],
        solid = []
      for (const i of order) {
        const p = spots[i]
        if (!p.solid) ground[i] = flat({ ...world.surface(p.x, p.s, p.y) })
        else {
          const pose = { x: p.x, s: p.s, y: p.y, yaw: p.yaw, pitch: 0, roll: 0 },
            foot = footprints.touring
          solid[i] = flat([
            archObstacles(world, pose, foot),
            railObstacles(world, pose, foot),
            boundaryObstacle(world, pose, foot),
          ])
        }
      }
      const drawn = await new DrawnWorld(world).load(),
        ids = []
      for (let id = Math.floor((site.start - 60) / L); id <= Math.floor((site.end + 60) / L); id++)
        ids.push(id)
      if (c.way < 0) ids.reverse()
      const near = (t) =>
        Math.min(Math.abs((t.s ?? t.as) - site.start), Math.abs((t.s ?? t.as) - site.end)) < 60
      const tiles = []
      for (const id of ids) tiles.push(await drawn.tile(id))
      tiles.sort((a, b) => a.id - b.id)
      const planted = tiles
        .flatMap((t) => [...t.trunks, ...t.fences])
        .filter(near)
        .map((t) => JSON.stringify(flat(t)))
        .sort()
      const now = {
        site: flat(site),
        spots: spots.map((p) => [p.x, p.s, p.y]),
        ground,
        solid,
        planted,
      }
      if (!first) {
        first = now
        totals.ground += ground.flat().length
        totals.solid += solid.flat().length
        totals.planted += planted.length
        totals.touched = (totals.touched ?? 0) + solid.filter((v) => v.length > 1).length
        continue
      }
      const differ = (kind, a, b, place) => {
        if (
          a.length !== b.length ||
          a.some((v, i) => !Object.is(v[1], b[i]?.[1]) || v[0] !== b[i]?.[0])
        ) {
          totals.differ[kind]++
          if (totals.differ[kind] <= 6) {
            const i = a.findIndex((v, k) => !Object.is(v[1], b[k]?.[1]))
            console.log(
              'DIFFERS',
              kind,
              land,
              'seed',
              seed,
              '|',
              c.name,
              '| at',
              place,
              '|',
              a[i],
              b[i],
            )
          }
        }
      }
      differ('site', first.site, now.site, site.s)
      spots.forEach((p, i) => {
        const place = now.spots[i]
        if (place.some((v, k) => !Object.is(v, first.spots[i][k]))) {
          totals.differ.site++
          return
        }
        p.solid
          ? differ('solid', first.solid[i], now.solid[i], place)
          : differ('ground', first.ground[i], now.ground[i], place)
      })
      const a = new Set(first.planted),
        b = new Set(planted),
        gone = first.planted.filter((v) => !b.has(v)),
        more = planted.filter((v) => !a.has(v))
      if (gone.length || more.length) {
        totals.differ.planted += gone.length + more.length
        totals.plantedBy[c.quality] = (totals.plantedBy[c.quality] ?? 0) + gone.length + more.length
        console.log(
          'DIFFERS planted',
          land,
          'seed',
          seed,
          '|',
          c.name,
          '| missing',
          gone.length,
          'extra',
          more.length,
          'of',
          first.planted.length,
          (gone[0] ?? more[0]).slice(0, 230),
        )
      }
    }
  }
}
console.log(
  totals.differ.ground + totals.differ.solid + totals.differ.site + totals.differ.planted
    ? 'FAIL'
    : 'PASS',
  lands.join(),
  JSON.stringify(totals),
  'worlds per tunnel',
  cases.length,
)
await Bun.write(process.env.OUT, JSON.stringify(totals))
process.exit(0)
