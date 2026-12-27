import * as THREE from 'three'
import { uploads } from './upload-desk'
import { fordDepth, fordShelf } from './world'

export const shoreMap = { size: 256, cell: 3, deepest: 8, level: 3 }

export const waterEdge = {
  lift: 0.09,
  rise: 0.015,
  span: 648,
  touch: [-0.06, 0.1, 0.5],
  cut: -0.085,
  most: 49152,
  reach: [-1.75, 1.9],
  wet: 0.55,
  dry: [0.15, 0.95],
  top: [0.045, 0.085],
  line: [0.053, 4.5],
  brim: [0.055, 0.25, 0.92],
  strip: [0.6, 1.4],
  afloat: [0.25, 0.45],
  foam: [-0.5, 0.65],
  gentlest: 0.02,
  lap: 0.2,
  far: [0.35, 1.6],
  pebble: 2.6,
  mottle: 0.35,
  soil: 0.95,
  shelf: 1.1,
  shallow: [0.7, 1.7],
  pebbles: [0.15, 0.7],
  grain: [0.12, 0.45],
  still: 0.32,
  froth: 6.1,
  stone: [0.45, 0.72],
} as const

export interface BakedShore {
  data: Uint16Array<ArrayBuffer>
  levels: Float32Array<ArrayBuffer>
  strip: Uint32Array<ArrayBuffer>
  column: number
  row: number
}

export function bedDepth(height: number) {
  if (height >= 0) return 0
  const lift = (height - fordDepth) / -fordDepth
  return lift <= 0 ? shoreMap.deepest : Math.min(shoreMap.deepest, -fordShelf * Math.log(lift))
}

export function touchesShore(low: number, high: number) {
  const [under, over, steep] = waterEdge.touch
  return high > under && low < over + steep * (high - low)
}

export const shoreAhead = { lines: 2, cells: 128 }

class AheadLines {
  private lines = Array.from({ length: shoreAhead.lines }, () => ({
    line: Number.NaN,
    next: 0,
    places: new Int32Array(shoreMap.size).fill(0x7fffffff),
    heights: new Float64Array(shoreMap.size),
  }))

  find(line: number, place: number) {
    const held = this.lines[line & (shoreAhead.lines - 1)]
    const at = place & (shoreMap.size - 1)
    return held?.line === line && held.places[at] === place
      ? (held.heights[at] as number)
      : Number.NaN
  }

  fill(
    first: number,
    way: number,
    from: number,
    most: number,
    read: (l: number, p: number) => number,
  ) {
    const { size } = shoreMap
    let left = most
    for (let index = 0; index < shoreAhead.lines && left > 0; index++) {
      const line = first + index * way
      const held = this.lines[line & (shoreAhead.lines - 1)]
      if (!held) continue
      if (held.line !== line) {
        held.line = line
        held.next = 0
        held.places.fill(0x7fffffff)
      }
      for (; held.next < size && left > 0; held.next++) {
        const place: number = from + held.next
        const at = place & (size - 1)
        if (held.places[at] === place) continue
        held.heights[at] = read(line, place)
        held.places[at] = place
        left--
      }
    }
    return left
  }

  clear() {
    for (const held of this.lines) held.line = Number.NaN
  }
}

const around = [0, 0, 1, 0, 1, 1, 0, 1]

export class ShoreDepth {
  texture: THREE.DataTexture
  center = new THREE.Vector2()
  ready = false
  private adopted = false
  private whole = true
  private data = new Uint16Array(shoreMap.size * shoreMap.size * 2)
  private column = 0
  private row = 0
  private levels = new Float32Array(shoreMap.size * shoreMap.size)
  private strip = new Set<number>()
  private ring = new Float32Array(12)
  private high = new Float32Array(4)

  private rows = new AheadLines()
  private columns = new AheadLines()
  private along = 1
  private across = 1

  constructor(private height: (x: number, s: number) => number) {
    this.texture = new THREE.DataTexture(
      this.data,
      shoreMap.size,
      shoreMap.size,
      THREE.RGFormat,
      THREE.HalfFloatType,
    )
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter
    this.texture.onUpdate = () => {
      this.whole = false
    }
    this.texture.needsUpdate = true
  }

  private send(from: number, to: number) {
    const { size } = shoreMap
    if (!this.whole)
      for (let row = from; row < to; row++)
        this.texture.addUpdateRange((this.slot(0, row) / 2) * 4, size * 4)
    this.texture.needsUpdate = true
  }

  private sendWhole() {
    this.whole = true
    this.texture.clearUpdateRanges()
    this.texture.needsUpdate = true
  }

  reset() {
    this.ready = false
    this.rows.clear()
    this.columns.clear()
  }

  foresee(cells = shoreAhead.cells) {
    if (!this.ready) return
    const half = shoreMap.size / 2
    const { row, column, along, across } = this
    const left = this.rows.fill(
      along > 0 ? row + half : row - half - 1,
      along,
      column - half,
      cells,
      this.readRow,
    )
    this.columns.fill(
      across > 0 ? column + half : column - half - 1,
      across,
      row - half,
      left,
      this.readColumn,
    )
  }

  private measure(column: number, row: number) {
    const { cell } = shoreMap
    return this.height((column + 0.5) * cell, (row + 0.5) * cell)
  }

  private readRow = (row: number, column: number) => this.measure(column, row)

  private readColumn = (column: number, row: number) => this.measure(column, row)

  baked(): BakedShore {
    const { data, levels, column, row } = this
    return { data, levels, strip: Uint32Array.from(this.strip), column, row }
  }

  adopt({ data, levels, strip, column, row }: BakedShore) {
    this.data.set(data)
    this.levels.set(levels)
    this.strip = new Set(strip)
    this.column = column
    this.row = row
    this.ready = true
    this.adopted = true
    this.sendWhole()
  }

  private slot(column: number, row: number) {
    const { size } = shoreMap
    return 2 * ((((row % size) + size) % size) * size + (((column % size) + size) % size))
  }

  private write(column: number, row: number) {
    const { level } = shoreMap
    let height = this.rows.find(row, column)
    if (Number.isNaN(height)) height = this.columns.find(column, row)
    if (Number.isNaN(height)) height = this.measure(column, row)
    const at = this.slot(column, row)
    this.data[at] = THREE.DataUtils.toHalfFloat(bedDepth(height))
    this.levels[at / 2] = Math.max(-level, Math.min(level, height))
    this.data[at + 1] = THREE.DataUtils.toHalfFloat(this.levels[at / 2] ?? 0)
    this.trace(column, row)
    this.trace(column - 1, row)
    this.trace(column, row - 1)
    this.trace(column - 1, row - 1)
  }

  private trace(column: number, row: number) {
    const { levels } = this
    const a = levels[this.slot(column, row) / 2] ?? 0
    const b = levels[this.slot(column + 1, row) / 2] ?? 0
    const c = levels[this.slot(column, row + 1) / 2] ?? 0
    const d = levels[this.slot(column + 1, row + 1) / 2] ?? 0
    const cell = this.slot(column, row) / 2
    if (touchesShore(Math.min(a, b, c, d), Math.max(a, b, c, d))) this.strip.add(cell)
    else this.strip.delete(cell)
  }

  outline(sheet: THREE.BufferGeometry) {
    const { size, cell } = shoreMap
    const { levels, ring, high } = this
    const { most, cut } = waterEdge
    const position = sheet.getAttribute('position') as THREE.BufferAttribute
    const corners = position.array
    const { itemSize } = position
    const half = size / 2
    const reach = waterEdge.span / 2 / cell
    const west = half - (((this.column % size) + size) % size) + size
    const south = half - (((this.row % size) + size) % size) + size
    let used = 0
    for (const at of this.strip) {
      const column = at % size
      const row = (at - column) / size
      const left = ((column + west) % size) - half
      const near = ((row + south) % size) - half
      if (left < -reach || left >= reach || near < -reach || near >= reach) continue
      if (used + 12 > most) break
      const east = column + 1 === size ? at + 1 - size : at + 1
      const up = row + 1 === size ? -row * size : size
      high[0] = levels[at] ?? 0
      high[1] = levels[east] ?? 0
      high[2] = levels[east + up] ?? 0
      high[3] = levels[at + up] ?? 0
      let count = 0
      for (let side = 0; side < 4; side++) {
        const next = (side + 1) & 3
        const from = high[side] ?? 0
        const to = high[next] ?? 0
        const x = left + (around[side * 2] ?? 0)
        const y = near + (around[side * 2 + 1] ?? 0)
        if (from > cut) {
          ring[count++] = x * cell
          ring[count++] = y * cell
        }
        if (from > cut !== to > cut) {
          const share = (cut - from) / (to - from)
          ring[count++] = (x + (left + (around[next * 2] ?? 0) - x) * share) * cell
          ring[count++] = (y + (near + (around[next * 2 + 1] ?? 0) - y) * share) * cell
        }
      }
      for (let tip = 2; tip < count - 2; tip += 2) {
        const start = used * itemSize
        corners[start] = ring[0] ?? 0
        corners[start + 1] = ring[1] ?? 0
        corners[start + itemSize] = ring[tip] ?? 0
        corners[start + itemSize + 1] = ring[tip + 1] ?? 0
        corners[start + itemSize * 2] = ring[tip + 2] ?? 0
        corners[start + itemSize * 2 + 1] = ring[tip + 3] ?? 0
        used += 3
      }
    }
    sheet.setDrawRange(0, used)
    if (!used) return
    position.clearUpdateRanges()
    position.addUpdateRange(0, used * itemSize)
    uploads.spend(used * itemSize * corners.BYTES_PER_ELEMENT)
    position.needsUpdate = true
  }

  near(x: number, s: number) {
    const { cell } = shoreMap
    return (
      this.ready &&
      !this.adopted &&
      Math.abs(Math.floor(x / cell) - this.column) <= shoreAhead.lines &&
      Math.abs(Math.floor(s / cell) - this.row) <= shoreAhead.lines
    )
  }

  update(x: number, s: number) {
    const { size, cell } = shoreMap
    const half = size / 2
    const column = Math.floor(x / cell)
    const row = Math.floor(s / cell)
    this.center.set((column + 0.5) * cell, (row + 0.5) * cell)
    const across = column - this.column
    const along = row - this.row
    const { adopted } = this
    this.adopted = false
    if (this.ready && !across && !along) return adopted
    if (!this.ready || Math.abs(across) >= half || Math.abs(along) >= half) {
      this.sendWhole()
      for (let r = row - half; r < row + half; r++)
        for (let c = column - half; c < column + half; c++) this.write(c, r)
    } else {
      const columns =
        across > 0 ? [this.column + half, column + half] : [column - half, this.column - half]
      for (let c = columns[0] ?? 0; c < (columns[1] ?? 0); c++)
        for (let r = row - half; r < row + half; r++) this.write(c, r)
      const rows = along > 0 ? [this.row + half, row + half] : [row - half, this.row - half]
      for (let r = rows[0] ?? 0; r < (rows[1] ?? 0); r++)
        for (let c = column - half; c < column + half; c++) this.write(c, r)
      if (across) {
        this.sendWhole()
        uploads.spend(this.data.byteLength)
      } else this.send(rows[0] ?? 0, rows[1] ?? 0)
    }
    if (across) this.across = Math.sign(across)
    if (along) this.along = Math.sign(along)
    this.column = column
    this.row = row
    this.ready = true
    return true
  }

  depthAt(x: number, s: number) {
    return this.read(x, s, 0)
  }

  levelAt(x: number, s: number) {
    return this.read(x, s, 1)
  }

  private read(x: number, s: number, channel: number) {
    const { cell } = shoreMap
    const at = this.slot(Math.floor(x / cell), Math.floor(s / cell))
    return THREE.DataUtils.fromHalfFloat(this.data[at + channel] ?? 0)
  }

  dispose() {
    this.texture.dispose()
  }
}
