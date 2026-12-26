import { expect, test } from 'bun:test'
import { type Placing, ShadowPlaces } from './shadow-places'
import { random } from './world'

type Tile = { name: number; size: number }

const room = 512

function laid(rows: number[], { put, empty }: Placing<Tile>) {
  for (const { start, count } of empty) rows.fill(0, start, start + count)
  for (const { tile, start } of put) rows.fill(tile.name, start, start + tile.size)
  return (
    empty.reduce((sum, { count }) => sum + count, 0) +
    put.reduce((sum, { tile }) => sum + tile.size, 0)
  )
}

test('tiles keep their order and their places while others come, go and return', () => {
  const rng = random(11)
  const places = new ShadowPlaces<Tile>()
  const all = Array.from({ length: 40 }, (_, index) => ({
    name: index + 1,
    size: Math.floor(rng() * 12),
  }))
  let shown: Tile[] = []
  const rows = new Array<number>(room).fill(0)
  let sent = 0
  let whole = 0
  for (let round = 0; round < 600; round++) {
    const tile = all[Math.floor(rng() * all.length)] as Tile
    if (shown.includes(tile)) shown = shown.filter((other) => other !== tile)
    else shown.splice(rng() < 0.7 ? shown.length : Math.floor(rng() * shown.length), 0, tile)
    const placing = places.arrange(shown, ({ size }) => size, room)
    sent += laid(rows, placing)
    const expected = shown.flatMap(({ name, size }) => new Array<number>(size).fill(name))
    whole += expected.length
    expect(rows.slice(0, places.end).filter(Boolean)).toEqual(expected)
  }
  expect(sent).toBeLessThan(whole / 2)
})

test('a full row still finds place for one more by moving the least', () => {
  const places = new ShadowPlaces<Tile>()
  const tiles = Array.from({ length: 50 }, (_, index) => ({ name: index + 1, size: 10 }))
  const rows = new Array<number>(room).fill(0)
  const size = (tile: Tile) => tile.size
  laid(rows, places.arrange(tiles, size, room))
  const late = { name: 60, size: 12 }
  tiles.splice(45, 0, late)
  const placing = places.arrange(tiles, size, room)
  laid(rows, placing)
  expect(placing.put.length).toBe(6)
  expect(places.end).toBe(512)
  expect(rows).toEqual(tiles.flatMap(({ name, size }) => new Array<number>(size).fill(name)))
})
