import type { Place, Placing } from './shadow-places'

const nothing: Placing<never> = { put: [], empty: [] }

function endOf({ start, count }: Place) {
  return start + count
}

export class LoosePlaces<Tile extends object> {
  end = 0
  used = 0
  private places = new Map<Tile, Place>()

  each() {
    return this.places.entries()
  }

  at(tile: Tile) {
    return this.places.get(tile)
  }

  inOrder() {
    return [...this.places]
      .filter(([, { count }]) => count)
      .sort((a, b) => a[1].start - b[1].start)
      .map(([tile]) => tile)
  }

  clear() {
    this.places.clear()
    this.end = 0
    this.used = 0
  }

  arrange(
    tiles: readonly Tile[],
    sizeOf: (tile: Tile) => number,
    room: number,
  ): Placing<Tile> | null {
    const wanted = new Set(tiles)
    const gone: Place[] = []
    for (const [tile, place] of this.places) {
      if (wanted.has(tile)) continue
      this.places.delete(tile)
      gone.push(place)
    }
    const fresh: { tile: Tile; count: number }[] = []
    for (const tile of wanted) if (!this.places.has(tile)) fresh.push({ tile, count: sizeOf(tile) })
    if (!gone.length && !fresh.length) return nothing
    fresh.sort((a, b) => b.count - a.count)
    const holes = this.holes()
    let tail = holes.pop()?.start ?? 0
    const put: Placing<Tile>['put'] = []
    for (const { tile, count } of fresh) {
      let best: Place | null = null
      for (const hole of holes)
        if (hole.count >= count && (!best || hole.count < best.count)) best = hole
      const start = best ? best.start : tail
      if (best) {
        best.start += count
        best.count -= count
      } else tail += count
      if (tail > room) return null
      this.places.set(tile, { start, count })
      if (count) put.push({ tile, start })
    }
    this.measure()
    return { put, empty: this.vacated(gone) }
  }

  tighten(slack: number): Placing<Tile> {
    if (this.end - this.used <= slack) return nothing
    const holes = this.holes()
    const row = [...this.places].filter(([, { count }]) => count)
    row.sort((a, b) => b[1].start - a[1].start)
    for (const [tile, place] of row) {
      const hole = holes.find(
        (hole) =>
          hole.count &&
          hole.start < place.start &&
          (hole.count >= place.count || endOf(hole) === place.start),
      )
      if (!hole) continue
      this.places.set(tile, { start: hole.start, count: place.count })
      this.measure()
      return { put: [{ tile, start: hole.start }], empty: this.vacated([place]) }
    }
    return nothing
  }

  private measure() {
    this.end = 0
    this.used = 0
    for (const place of this.places.values()) {
      this.used += place.count
      if (place.count) this.end = Math.max(this.end, endOf(place))
    }
  }

  private taken() {
    return [...this.places.values()].filter(({ count }) => count).sort((a, b) => a.start - b.start)
  }

  private holes() {
    const holes: Place[] = []
    let from = 0
    for (const place of this.taken()) {
      if (place.start > from) holes.push({ start: from, count: place.start - from })
      from = endOf(place)
    }
    holes.push({ start: from, count: 0 })
    return holes
  }

  private vacated(before: readonly Place[]) {
    const now = this.taken()
    const empty: Place[] = []
    for (const { start, count } of before) {
      let from = start
      const to = Math.min(this.end, start + count)
      for (const place of now) {
        if (endOf(place) <= from) continue
        if (place.start >= to) break
        if (place.start > from) empty.push({ start: from, count: place.start - from })
        from = endOf(place)
      }
      if (from < to) empty.push({ start: from, count: to - from })
    }
    return empty
  }
}
