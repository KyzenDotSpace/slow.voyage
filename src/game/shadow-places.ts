export interface Place {
  start: number
  count: number
}

export interface Placing<Tile> {
  put: { tile: Tile; start: number }[]
  empty: Place[]
}

export class ShadowPlaces<Tile extends object> {
  end = 0
  private places = new Map<Tile, Place>()

  each() {
    return this.places.entries()
  }

  clear() {
    this.places.clear()
    this.end = 0
  }

  arrange(tiles: readonly Tile[], sizeOf: (tile: Tile) => number, room: number): Placing<Tile> {
    const before = [...this.places.values()]
    let cursor = 0
    const row = tiles.map((tile) => {
      const held = this.places.get(tile)
      const start = held && held.start >= cursor ? held.start : -1
      const count = sizeOf(tile)
      if (start >= 0) cursor = start + count
      return { tile, start, count }
    })
    const put = new Set<(typeof row)[number]>()
    for (let index = 0; index < row.length; index++) {
      if ((row[index]?.start ?? 0) >= 0) continue
      const [from, to] = this.window(row, index, room)
      const low = this.endOf(row[from - 1])
      let need = 0
      for (let at = from; at < to; at++) need += row[at]?.count ?? 0
      const free = to < row.length ? (row[to]?.start ?? room) - low - need : 0
      let at = low
      for (let step = from; step < to; step++) {
        const entry = row[step] as (typeof row)[number]
        at += Math.floor(free / (to - from + 1))
        entry.start = at
        at += entry.count
        put.add(entry)
      }
      index = to - 1
    }
    this.places = new Map(row.map(({ tile, start, count }) => [tile, { start, count }]))
    this.end = this.endOf(row[row.length - 1])
    return {
      put: [...put].map(({ tile, start }) => ({ tile, start })),
      empty: this.vacated(before),
    }
  }

  private endOf(place?: Place) {
    return place ? place.start + place.count : 0
  }

  private window(row: readonly Place[], first: number, room: number): [number, number] {
    let last = first + 1
    while (last < row.length && (row[last]?.start ?? 0) < 0) last++
    let best: [number, number] = [0, row.length]
    let least = Number.POSITIVE_INFINITY
    let before = 0
    for (let from = first; from >= 0; from--) {
      if (from < first) before += row[from]?.count ?? 0
      if (before >= least) break
      const low = this.endOf(row[from - 1])
      let need = 0
      for (let at = from; at < last; at++) need += row[at]?.count ?? 0
      let after = 0
      for (let to = last; to <= row.length; to++) {
        if (to > last) {
          const { start, count } = row[to - 1] as Place
          need += count
          if (start >= 0) after += count
        }
        if (before + after >= least) break
        const next = row[to]
        if (next && next.start < 0) continue
        if ((next ? next.start : room) - low < need) continue
        least = before + after
        best = [from, to]
        break
      }
    }
    return best
  }

  private vacated(before: readonly Place[]) {
    const now = [...this.places.values()].filter(({ count }) => count)
    const empty: Place[] = []
    for (const { start, count } of before) {
      let from = start
      const to = Math.min(this.end, start + count)
      for (const place of now) {
        if (this.endOf(place) <= from) continue
        if (place.start >= to) break
        if (place.start > from) empty.push({ start: from, count: place.start - from })
        from = this.endOf(place)
      }
      if (from < to) empty.push({ start: from, count: to - from })
    }
    return empty
  }
}
