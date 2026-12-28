import * as THREE from 'three'
import { BufferSwap, originAhead } from './buffer-swap'
import { smoothStep } from './field'
import { slopeHeight } from './grass'
import type { GroundSampler } from './ground-sample'
import { tintTuft } from './moor'
import { nextOrigin } from './origin'
import { Draws, type World } from './world'

export const roamingLayout = {
  cell: 10,
  span: 11,
  roadsideStart: 26,
  roadsideFull: 34,
  budget: 1,
  check: 8,
  margin: 2,
  fade: { full: 26, end: 48 },
}

export interface MeadowPalette {
  base: THREE.Color
  light: THREE.Color
}

function cellSeed(column: number, row: number, seed: number) {
  return Math.imul(column, 73856093) ^ Math.imul(row, 19349663) ^ Math.imul(seed, 83492791)
}

export class RoamingMeadow {
  mesh: THREE.InstancedMesh
  private perCell: number
  private columns: Float64Array
  private rows: Float64Array
  private draws = new Draws()
  private matrix = new THREE.Matrix4()
  private position = new THREE.Vector3()
  private rotation = new THREE.Quaternion()
  private scale = new THREE.Vector3()
  private color = new THREE.Color()
  private up = new THREE.Vector3(0, 1, 0)
  private hidden = new THREE.Matrix4().makeScale(0, 0, 0)
  anchor = 0
  private next = 0
  private whole = true
  private ahead = new BufferSwap<THREE.InstancedBufferAttribute>(16)
  private blocks: Int32Array
  private filled: Uint8Array
  private levels: Float32Array
  private seen: Uint8Array
  private sight = new THREE.Frustum()
  private view = new THREE.Matrix4()
  private ball = new THREE.Sphere()
  private spans: {
    matrix: { start: number; count: number }
    color: { start: number; count: number }
  }[]
  private part: {
    slot: number
    column: number
    row: number
    index: number
    complete: boolean
  } | null = null

  constructor(
    blade: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    private world: World,
    private sampler: (s: number) => GroundSampler | null,
    public palette: MeadowPalette,
    private now = () => performance.now(),
  ) {
    const cells = roamingLayout.span * roamingLayout.span
    this.perCell = Math.max(1, Math.floor(count / cells))
    this.mesh = new THREE.InstancedMesh(blade, material, this.perCell * cells)
    this.mesh.name = 'roaming-meadow'
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.columns = new Float64Array(cells).fill(Number.NaN)
    this.rows = new Float64Array(cells).fill(Number.NaN)
    for (let index = 0; index < this.mesh.count; index++) {
      this.mesh.setMatrixAt(index, this.hidden)
      this.mesh.setColorAt(index, this.color.setRGB(1, 1, 1))
    }
    const per = this.perCell
    this.blocks = Int32Array.from({ length: cells }, (_, slot) => slot)
    this.filled = new Uint8Array(cells)
    this.levels = new Float32Array(cells * 2)
    this.seen = new Uint8Array(cells)
    this.spans = Array.from({ length: cells }, (_, slot) => ({
      matrix: { start: slot * per * 16, count: per * 16 },
      color: { start: slot * per * 3, count: per * 3 },
    }))
    this.listen(this.mesh.instanceMatrix)
  }

  private listen(matrices: THREE.InstancedBufferAttribute) {
    matrices.onUpload(() => {
      matrices.clearUpdateRanges()
      if (matrices === this.mesh.instanceMatrix) this.whole = false
    })
  }

  private sendWhole() {
    this.whole = true
    this.mesh.instanceMatrix.clearUpdateRanges()
    this.mesh.instanceColor?.clearUpdateRanges()
  }

  private send(block: number) {
    if (this.whole) return
    const span = this.spans[block]
    if (!span) return
    const per = this.perCell
    const matrices = this.mesh.instanceMatrix.updateRanges
    if (!matrices.includes(span.matrix)) {
      span.matrix.start = block * per * 16
      span.matrix.count = per * 16
      matrices.push(span.matrix)
    }
    const colors = this.mesh.instanceColor?.updateRanges
    if (colors && !colors.includes(span.color)) {
      span.color.start = block * per * 3
      span.color.count = per * 3
      colors.push(span.color)
    }
  }

  reset() {
    this.columns.fill(Number.NaN)
    this.rows.fill(Number.NaN)
    this.filled.fill(0)
    this.part = null
    this.ahead.drop()
    this.sendWhole()
    for (let index = 0; index < this.capacity; index++) this.mesh.setMatrixAt(index, this.hidden)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  update(x: number, s: number, immediate = false) {
    this.follow(s)
    const { cell, span } = roamingLayout
    const half = Math.floor(span / 2)
    const centerColumn = Math.floor(x / cell)
    const centerRow = Math.floor(s / cell)
    const deadline = immediate ? Number.POSITIVE_INFINITY : this.now() + roamingLayout.budget
    let changed = false
    for (let ring = 0; ring <= half; ring++)
      for (let row = centerRow - ring; row <= centerRow + ring; row++)
        for (let column = centerColumn - ring; column <= centerColumn + ring; column++) {
          if (Math.max(Math.abs(row - centerRow), Math.abs(column - centerColumn)) !== ring)
            continue
          const slot = (((row % span) + span) % span) * span + (((column % span) + span) % span)
          if (this.columns[slot] === column && this.rows[slot] === row) continue
          if (changed && this.now() >= deadline) return this.finish(changed)
          changed = true
          const filled = this.fill(slot, column, row, deadline)
          this.columns[slot] = filled ? column : Number.NaN
          this.rows[slot] = filled ? row : Number.NaN
          const block = this.blocks[slot] as number
          this.send(block)
          this.renew(block)
        }
    return this.finish(changed)
  }

  private finish(changed: boolean) {
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    }
    return changed
  }

  private follow(s: number) {
    const next = nextOrigin(this.anchor, s)
    if (next === this.anchor) return this.prepare(s)
    const shift = next - this.anchor
    this.anchor = next
    this.mesh.position.z = -next
    const live = this.mesh.instanceMatrix
    const twin = this.ahead.take(live, next)
    if (twin) {
      this.mesh.instanceMatrix = twin
      return this.listen(twin)
    }
    this.shift(live.array, shift)
    this.sendWhole()
    live.needsUpdate = true
  }

  private prepare(s: number) {
    const next = originAhead(this.anchor, s)
    if (next === this.anchor) return
    this.next = next
    this.ahead.prepare(this.mesh.instanceMatrix, next, (values) =>
      this.shift(values, next - this.anchor),
    )
  }

  private renew(block: number) {
    const { perCell, anchor } = this
    const live = this.mesh.instanceMatrix.array
    const first = block * perCell
    this.ahead.renew([[first, perCell]], (values) => {
      values.set(live.subarray(first * 16, (first + perCell) * 16), first * 16)
      this.shift(values, this.next - anchor, first, first + perCell)
    })
  }

  private shift(values: THREE.TypedArray, shift: number, from = 0, to = this.capacity) {
    for (let index = from; index < to; index++)
      values[index * 16 + 14] = (values[index * 16 + 14] ?? 0) + shift
  }

  private get capacity() {
    return this.perCell * this.blocks.length
  }

  private sees(slot: number) {
    if (!this.filled[slot]) return false
    const { cell, margin } = roamingLayout
    const { columns, rows, levels, ball, part } = this
    const column = columns[slot] as number
    const row = rows[slot] as number
    if (Number.isNaN(column) || part?.slot === slot) return true
    const low = levels[slot * 2] as number
    const high = levels[slot * 2 + 1] as number
    ball.center.set((column + 0.5) * cell, (low + high) / 2, -(row + 0.5) * cell)
    ball.radius = Math.hypot(cell / 2, cell / 2, (high - low) / 2) + margin
    return this.sight.intersectsSphere(ball)
  }

  private swap(first: number, other: number) {
    const swapped = (values: THREE.TypedArray, size: number) => {
      const length = this.perCell * size
      const a = first * length
      const b = other * length
      for (let at = 0; at < length; at++) {
        const held = values[a + at] as number
        values[a + at] = values[b + at] as number
        values[b + at] = held
      }
    }
    swapped(this.mesh.instanceMatrix.array, 16)
    if (this.mesh.instanceColor) swapped(this.mesh.instanceColor.array, 3)
    this.send(first)
    this.send(other)
    this.renew(first)
    this.renew(other)
  }

  cull(camera: THREE.Camera) {
    this.view.compose(camera.position, camera.quaternion, camera.scale).invert()
    this.view.premultiply(camera.projectionMatrix)
    this.sight.setFromProjectionMatrix(this.view)
    const { blocks, seen } = this
    let shown = 0
    for (let slot = 0; slot < blocks.length; slot++) {
      seen[slot] = this.sees(slot) ? 1 : 0
      shown += seen[slot] as number
    }
    let changed = false
    let spare = 0
    for (let slot = 0; slot < blocks.length; slot++) {
      if (!seen[slot] || (blocks[slot] as number) < shown) continue
      while (seen[spare] || (blocks[spare] as number) >= shown) spare++
      const from = blocks[slot] as number
      const to = blocks[spare] as number
      this.swap(to, from)
      blocks[slot] = to
      blocks[spare] = from
      changed = true
    }
    this.mesh.count = shown * this.perCell
    if (changed) this.finish(true)
  }

  private fill(slot: number, column: number, row: number, deadline: number) {
    const { cell, roadsideStart, roadsideFull } = roamingLayout
    const { draws, part } = this
    const resumed =
      part && part.slot === slot && part.column === column && part.row === row ? part : null
    if (!resumed) draws.restart(cellSeed(column, row, this.world.settings.seed))
    const first = (this.blocks[slot] as number) * this.perCell
    let complete = resumed?.complete ?? true
    if (!resumed) this.filled[slot] = 0
    this.part = null
    for (let index = resumed?.index ?? 0; index < this.perCell; index++) {
      if (index && index % roamingLayout.check === 0 && this.now() >= deadline) {
        this.part = { slot, column, row, index, complete }
        return false
      }
      const x = (column + draws.next()) * cell
      const s = (row + draws.next()) * cell
      const keep = draws.next()
      const turn = draws.next() * Math.PI * 2
      const width = 0.8 + draws.next() * 0.8
      const height = 0.55 + draws.next() * 0.65
      const shade = draws.next()
      const offset = Math.abs(x - this.world.lateral(s).x)
      const density = smoothStep(
        Math.min(1, Math.max(0, (offset - roadsideStart) / (roadsideFull - roadsideStart))),
      )
      const ground = keep < density ? this.sampler(s) : null
      if (keep < density && !ground) complete = false
      const elevation = ground?.sample(x, s) ?? 0
      if (!ground || elevation < 0.3 || ground.normal.y < 0.65) {
        this.mesh.setMatrixAt(first + index, this.hidden)
        continue
      }
      if (this.filled[slot]) {
        this.levels[slot * 2] = Math.min(this.levels[slot * 2] as number, elevation)
        this.levels[slot * 2 + 1] = Math.max(this.levels[slot * 2 + 1] as number, elevation)
      } else {
        this.filled[slot] = 1
        this.levels[slot * 2] = this.levels[slot * 2 + 1] = elevation
      }
      this.rotation.setFromAxisAngle(this.up, turn)
      this.matrix.compose(
        this.position.set(x, elevation - 0.025, this.anchor - s),
        this.rotation,
        this.scale.set(width, height * slopeHeight(ground.normal.y), width),
      )
      const values = this.matrix.elements
      const xSlope = -ground.normal.x / ground.normal.y
      const zSlope = -ground.normal.z / ground.normal.y
      values[1] = xSlope * values[0] + zSlope * values[2]
      values[9] = xSlope * values[8] + zSlope * values[10]
      this.mesh.setMatrixAt(first + index, this.matrix)
      this.color
        .copy(this.palette.base)
        .lerp(this.palette.light, 0.12 + shade * 0.7)
        .multiplyScalar(0.88 + shade * 0.2)
      this.mesh.setColorAt(
        first + index,
        tintTuft(this.color, this.world, x, s, elevation, ground.normal.y),
      )
    }
    return complete
  }

  dispose() {
    this.ahead.drop()
    this.mesh.dispose()
  }
}
