import { expect, test } from 'bun:test'
import { LoosePlaces } from './loose-places'
import type { Placing } from './shadow-places'
import { random } from './world'

type Tile = { name: number; size: number }

const room = 512
const size = (tile: Tile) => tile.size

function laid(rows: number[], { put, empty }: Placing<Tile>) {
  for (const { start, count } of empty) rows.fill(0, start, start + count)
  for (const { tile, start } of put) rows.fill(tile.name, start, start + tile.size)
  return (
    empty.reduce((sum, { count }) => sum + count, 0) +
    put.reduce((sum, { tile }) => sum + tile.size, 0)
  )
}

function counted(rows: readonly number[]) {
  const counts = new Map<number, number>()
  for (const name of rows) if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  return counts
}

test('tiles stay where they are while others come and go, and only what changed is written', () => {
  const rng = random(11)
  const places = new LoosePlaces<Tile>()
  const all = Array.from({ length: 40 }, (_, index) => ({
    name: index + 1,
    size: Math.floor(rng() * 12),
  }))
  let shown: Tile[] = []
  const rows = new Array<number>(room).fill(0)
  for (let round = 0; round < 1200; round++) {
    const before = [...rows]
    const tile = all[Math.floor(rng() * all.length)] as Tile
    if (shown.includes(tile)) shown = shown.filter((other) => other !== tile)
    else shown.splice(Math.floor(rng() * shown.length), 0, tile)
    const placing = places.arrange(shown, size, room) as Placing<Tile>
    expect(laid(rows, placing)).toBeLessThanOrEqual(tile.size)
    const seen = rows.slice(0, places.end)
    expect(counted(seen)).toEqual(
      new Map(shown.filter(size).map(({ name, size }) => [name, size] as const)),
    )
    for (const [at, name] of seen.entries())
      if (name !== tile.name && before[at] !== tile.name) expect(name).toBe(before[at] as number)
    expect(places.used).toBe(shown.reduce((sum, { size }) => sum + size, 0))
  }
})

test('quiet frames close the gaps one tile at a time and never lose or double a tile', () => {
  const rng = random(5)
  const places = new LoosePlaces<Tile>()
  const tiles = Array.from({ length: 60 }, (_, index) => ({
    name: index + 1,
    size: 3 + Math.floor(rng() * 5),
  }))
  const rows = new Array<number>(room).fill(0)
  laid(rows, places.arrange(tiles, size, room) as Placing<Tile>)
  const kept = tiles.filter((_, index) => index % 3 === 2)
  laid(rows, places.arrange(kept, size, room) as Placing<Tile>)
  const slack = 10
  expect(places.end - places.used).toBeGreaterThan(slack * 4)
  let moves = 0
  for (; places.end - places.used > slack; moves++) {
    const placing = places.tighten(slack)
    expect(placing.put.length).toBe(1)
    expect(laid(rows, placing)).toBeLessThanOrEqual(7 * 2)
    expect(counted(rows.slice(0, places.end))).toEqual(
      new Map(kept.map(({ name, size }) => [name, size] as const)),
    )
    expect(moves).toBeLessThan(200)
  }
  expect(moves).toBeGreaterThan(1)
  expect(places.tighten(slack)).toEqual({ put: [], empty: [] })
})

test('a row without a gap that is large enough says so, and fits once it is laid anew', () => {
  const places = new LoosePlaces<Tile>()
  const tiles = Array.from({ length: 50 }, (_, index) => ({ name: index + 1, size: 10 }))
  places.arrange(tiles, size, 500)
  const kept = tiles.filter((_, index) => index % 2)
  const large = { name: 60, size: 40 }
  expect(places.arrange([...kept, large], size, 500)).toBeNull()
  places.clear()
  expect(places.arrange([...kept, large], size, 500)?.put.length).toBe(26)
  expect(places.end).toBe(290)
})
