import * as THREE from 'three'
import { BufferSwap, originAhead } from './buffer-swap'
import { smoothStep } from './field'
import { slopeHeight } from './grass'
import type { GroundSampler } from './ground-sample'
import { nextOrigin } from './origin'
import { Draws, type World } from './world'

export const roamingLayout = {
  cell: 10,
  span: 11,
  roadsideStart: 26,
  roadsideFull: 34,
  budget: 1,
  check: 8,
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

  private send(slot: number) {
    if (this.whole) return
    const span = this.spans[slot]
    if (!span) return
    const per = this.perCell
    const matrices = this.mesh.instanceMatrix.updateRanges
    if (!matrices.includes(span.matrix)) {
      span.matrix.start = slot * per * 16
      span.matrix.count = per * 16
      matrices.push(span.matrix)
    }
    const colors = this.mesh.instanceColor?.updateRanges
    if (colors && !colors.includes(span.color)) {
      span.color.start = slot * per * 3
      span.color.count = per * 3
      colors.push(span.color)
    }
  }

  reset() {
    this.columns.fill(Number.NaN)
    this.rows.fill(Number.NaN)
    this.part = null
    this.sendWhole()
    for (let index = 0; index < this.mesh.count; index++) this.mesh.setMatrixAt(index, this.hidden)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  update(x: number, s: number, immediate = false) {
    this.follow(s)
    const { cell, span } = roamingLayout
    const half = Math.floor(span / 2)
    const centerColumn = Math.floor(x / cell)
    const centerRow = Math.floor(s / cell)
    const deadline = immediate ? Number.POSITIVE_INFINITY : performance.now() + roamingLayout.budget
    let changed = false
    for (let ring = 0; ring <= half; ring++)
      for (let row = centerRow - ring; row <= centerRow + ring; row++)
        for (let column = centerColumn - ring; column <= centerColumn + ring; column++) {
          if (Math.max(Math.abs(row - centerRow), Math.abs(column - centerColumn)) !== ring)
            continue
          const slot = (((row % span) + span) % span) * span + (((column % span) + span) % span)
          if (this.columns[slot] === column && this.rows[slot] === row) continue
          if (changed && performance.now() >= deadline) return this.finish(changed)
          changed = true
          const filled = this.fill(slot, column, row, deadline)
          this.columns[slot] = filled ? column : Number.NaN
          this.rows[slot] = filled ? row : Number.NaN
          this.send(slot)
          this.renew(slot)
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
    this.shift(live.array, shift)
    this.mesh.instanceMatrix = this.ahead.swap(live, this.mesh.count)
    if (this.mesh.instanceMatrix !== live) return this.listen(this.mesh.instanceMatrix)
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

  private renew(slot: number) {
    const { perCell, anchor } = this
    const live = this.mesh.instanceMatrix.array
    const first = slot * perCell
    this.ahead.renew([[first, perCell]], (values) => {
      values.set(live.subarray(first * 16, (first + perCell) * 16), first * 16)
      this.shift(values, this.next - anchor, first, first + perCell)
    })
  }

  private shift(values: THREE.TypedArray, shift: number, from = 0, to = this.mesh.count) {
    for (let index = from; index < to; index++)
      values[index * 16 + 14] = (values[index * 16 + 14] ?? 0) + shift
  }

  private fill(slot: number, column: number, row: number, deadline: number) {
    const { cell, roadsideStart, roadsideFull } = roamingLayout
    const { draws, part } = this
    const resumed =
      part && part.slot === slot && part.column === column && part.row === row ? part : null
    if (!resumed) draws.restart(cellSeed(column, row, this.world.settings.seed))
    const first = slot * this.perCell
    let complete = resumed?.complete ?? true
    this.part = null
    for (let index = resumed?.index ?? 0; index < this.perCell; index++) {
      if (index && index % roamingLayout.check === 0 && performance.now() >= deadline) {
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
      this.mesh.setColorAt(
        first + index,
        this.color
          .copy(this.palette.base)
          .lerp(this.palette.light, 0.12 + shade * 0.7)
          .multiplyScalar(0.88 + shade * 0.2),
      )
    }
    return complete
  }

  dispose() {
    this.ahead.drop()
    this.mesh.dispose()
  }
}
