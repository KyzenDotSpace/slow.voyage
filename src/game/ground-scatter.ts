import * as THREE from 'three'
import { tuftShade } from './canopy'
import { groundLayout } from './ground-grid'
import { nextOrigin, originLayout } from './origin'
import { type RoadLateral, type RoadSample, type Roadway, roadCoordinates } from './road'
import type { ScatterPalette, ScatterShape } from './scenes/scene'
import { receiveUnbiasedShadows } from './shadow-receiver'

export const scatterLayout = {
  reach: 24,
  dense: 10,
  near: 16,
  far: 6,
  kinds: 3,
  budget: 0.6,
  check: 8,
  step: 0.3,
  clear: 0.15,
  spread: 0.62,
  fade: 0.68,
  lowest: 0.3,
  steepest: 1.1,
  snowed: 0.7,
} as const

const shapes: Record<ScatterShape, number> = { stone: 0, twig: 1, cone: 2 }
const corners = 8
const stride = 8
const span = scatterLayout.reach * 2 + 1
const slots = span * span
const width = span + 2

export interface ScatterGround {
  sampler(s: number): { sample(x: number, s: number): number } | null
  shade(x: number, s: number): number
  kept(x: number, s: number): boolean
}

export interface ScatterWorld {
  roadway: Roadway
  road(s: number): RoadSample
  lateral?(s: number): RoadLateral
}

export interface ScatterCell {
  distance: number
  sin: number
  cover: number
}

export function scatterHash(column: number, row: number, index: number) {
  const step = originLayout.step
  const wrap = (value: number) => ((value % step) + step) % step
  let x = (Math.imul(wrap(column), 1664525) + 1013904223) | 0
  let y = (Math.imul(wrap(row), 1664525) + 1013904223) | 0
  let z = (Math.imul(index, 1664525) + 1013904223) | 0
  const mix = () => {
    x = (x + Math.imul(y, z)) | 0
    y = (y + Math.imul(z, x)) | 0
    z = (z + Math.imul(x, y)) | 0
  }
  mix()
  x ^= x >>> 16
  y ^= y >>> 16
  z ^= z >>> 16
  mix()
  return [x & 65535, x >>> 16, y & 65535, y >>> 16, z & 65535, z >>> 16].map(
    (value) => value / 65536,
  ) as [number, number, number, number, number, number]
}

function kindLimits(palette: ScatterPalette) {
  const total = palette.pieces.reduce((sum, piece) => sum + piece.share, 0)
  let reached = 0
  return palette.pieces.map((piece) => {
    reached += piece.share / total
    return reached
  })
}

export function scatterPiece(
  palette: ScatterPalette,
  halfWidth: number,
  column: number,
  row: number,
  index: number,
  cell: ScatterCell,
) {
  const [across, along, bulk, turn, pick, tone] = scatterHash(column, row, index)
  const limits = kindLimits(palette)
  const kind = pick < (limits[0] ?? 1) ? 0 : pick < (limits[1] ?? 1) ? 1 : 2
  const piece = palette.pieces[kind] as ScatterPalette['pieces'][number]
  const wide = index < palette.far
  const share = wide ? 0.35 + 0.65 * bulk : 0.7 * bulk * bulk
  let size = piece.size[0] + (piece.size[1] - piece.size[0]) * share
  const offset = { x: across - 0.5, s: along - 0.5 }
  const lateral =
    cell.distance + offset.x * Math.sqrt(1 - cell.sin * cell.sin) + offset.s * cell.sin
  if (Math.abs(lateral) - halfWidth - scatterLayout.clear < size * scatterLayout.spread) size = 0
  if (piece.under && cell.cover < 0.03 + 0.3 * ((tone * 37) % 1)) size = 0
  return {
    x: column + across,
    s: row + along,
    size,
    turn: turn * Math.PI * 2,
    kind,
    tone,
    end: wide ? scatterLayout.reach : scatterLayout.dense,
  }
}

const rings = (() => {
  const around = [-60, -5, 52, 118, 177, 238].map((degrees) => (degrees * Math.PI) / 180)
  const reach = [0.5, 0.42, 0.47, 0.5, 0.4, 0.46]
  const level = [0.14, 0.2, 0.11, 0.17, 0.21, 0.13]
  const stone = [
    [0.06, 0.36, -0.05],
    ...around.map((angle, index) => [
      Math.cos(angle) * (reach[index] ?? 0),
      level[index] ?? 0,
      -Math.sin(angle) * (reach[index] ?? 0) * 0.86,
    ]),
    [0, -0.34, 0],
  ]
  const left = [-0.5, 0.01, 0.03]
  const right = [0.5, 0.03, 0.05]
  const back = [0.08, 0, -0.045]
  const twig = [[-0.06, 0.07, 0.03], left, left, right, right, back, back, left]
  const cone = [
    [0.5, 0.13, 0],
    ...[0, 60, 120, 180, 240, 300].map((degrees) => {
      const angle = (degrees * Math.PI) / 180
      return [-0.16, 0.2 + Math.cos(angle) * 0.24, Math.sin(angle) * 0.24]
    }),
    [-0.5, 0.17, 0],
  ]
  return { stone, twig, cone }
})()

const shades = {
  stone: [1, 0.8, 0.86, 0.76, 0.82, 0.86, 0.78, 0.12],
  twig: [1, 0.72, 0.72, 0.78, 0.78, 0.5, 0.5, 0.72],
  cone: [0.95, 1, 0.8, 0.5, 0.4, 0.5, 0.8, 0.6],
}

export function scatterShapes() {
  const count = scatterLayout.near * corners
  const position = new Float32Array(count * 3)
  const twig = new Float32Array(count * 3)
  const cone = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  const piece = new Float32Array(count * 2)
  const index: number[] = []
  for (let number = 0; number < scatterLayout.near; number++) {
    const first = number * corners
    for (let corner = 0; corner < corners; corner++) {
      const at = first + corner
      position.set(rings.stone[corner] ?? [], at * 3)
      twig.set(rings.twig[corner] ?? [], at * 3)
      cone.set(rings.cone[corner] ?? [], at * 3)
      color.set(
        [shades.stone[corner] ?? 1, shades.twig[corner] ?? 1, shades.cone[corner] ?? 1],
        at * 3,
      )
      piece.set([number, corner === 0 ? 1 : corner === corners - 1 ? 0 : 0.35], at * 2)
    }
    for (let side = 0; side < 6; side++) {
      const here = first + 1 + side
      const next = first + 1 + ((side + 1) % 6)
      index.push(first, here, next, first + 7, next, here)
    }
  }
  return {
    index: new THREE.Uint16BufferAttribute(index, 1),
    position: new THREE.BufferAttribute(position, 3),
    scatterTwig: new THREE.BufferAttribute(twig, 3),
    scatterCone: new THREE.BufferAttribute(cone, 3),
    color: new THREE.BufferAttribute(color, 3),
    scatterPiece: new THREE.BufferAttribute(piece, 2),
  }
}

const vertexHead = `attribute vec3 scatterTwig;
attribute vec3 scatterCone;
attribute vec2 scatterPiece;
attribute vec4 scatterSpot;
attribute vec4 scatterLie;
uniform vec4 scatterView;
uniform float scatterFrost;
uniform vec3 scatterLimits;
uniform vec4 scatterForms[${scatterLayout.kinds}];
uniform vec4 scatterDark[${scatterLayout.kinds}];
uniform vec3 scatterLight[${scatterLayout.kinds}];
void scatterMix(inout uvec3 v) {
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
}
uvec3 scatterHash(vec2 cell, float index) {
  uvec3 v = uvec3(uvec2(mod(cell, ${originLayout.step.toFixed(1)}) + 0.5), uint(index + 0.5)) * 1664525u + 1013904223u;
  scatterMix(v);
  v ^= v >> 16u;
  scatterMix(v);
  return v;
}
`

const vertexBody = `uvec3 scatterBits = scatterHash(floor(vec2(scatterSpot.x, -scatterSpot.z)), scatterPiece.x);
vec3 scatterLow = vec3(scatterBits & 65535u) / 65536.0;
vec3 scatterHigh = vec3(scatterBits >> 16u) / 65536.0;
int scatterKind = scatterLow.z < scatterLimits.x ? 0 : scatterLow.z < scatterLimits.y ? 1 : 2;
vec4 scatterForm = scatterForms[scatterKind];
vec4 scatterBase = scatterDark[scatterKind];
float scatterTone = scatterHigh.z;
bool scatterWide = scatterPiece.x < scatterView.w - 0.5;
float scatterSize = mix(scatterForm.x, scatterForm.y, scatterWide ? 0.35 + 0.65 * scatterLow.y : 0.7 * scatterLow.y * scatterLow.y);
vec2 scatterOffset = vec2(scatterLow.x, scatterHigh.x) - 0.5;
float scatterEdge = abs(scatterLie.z + scatterOffset.x * sqrt(1.0 - scatterLie.w * scatterLie.w) + scatterOffset.y * scatterLie.w) - scatterView.z;
float scatterCover = scatterSpot.w;
scatterSize *= step(scatterSize * ${scatterLayout.spread.toFixed(2)}, scatterEdge) * step(0.0, scatterCover);
scatterSize *= step(scatterBase.w * (0.03 + 0.3 * fract(scatterTone * 37.0)), scatterCover);
scatterSize *= step(scatterFrost * ${scatterLayout.snowed.toFixed(2)}, fract(scatterTone * 91.0));
float scatterEnd = scatterWide ? ${scatterLayout.reach.toFixed(1)} : ${scatterLayout.dense.toFixed(1)};
vec2 scatterAway = scatterSpot.xz + vec2(scatterOffset.x, -scatterOffset.y) - scatterView.xy;
scatterSize *= 1.0 - smoothstep(scatterEnd * ${scatterLayout.fade.toFixed(2)}, scatterEnd, length(scatterAway));
vec3 scatterShape = scatterForm.w < 0.5 ? position : scatterForm.w < 1.5 ? scatterTwig : scatterCone;
float scatterGrain = scatterForm.w < 0.5 ? color.x : scatterForm.w < 1.5 ? color.y : color.z;
float scatterTurn = scatterHigh.y * 6.2831853;
scatterShape.y *= scatterForm.z;
scatterShape.z *= 0.75 + 0.5 * fract(scatterTone * 13.0);
vec2 scatterAim = vec2(cos(scatterTurn), sin(scatterTurn));
vec3 scatterPlace = vec3(scatterAim.x * scatterShape.x + scatterAim.y * scatterShape.z, scatterShape.y, scatterAim.x * scatterShape.z - scatterAim.y * scatterShape.x) * scatterSize;
scatterPlace.xz += vec2(scatterOffset.x, -scatterOffset.y);
scatterPlace.y += dot(scatterLie.xy, scatterPlace.xz);
scatterPlace += scatterSpot.xyz;
vColor = vec4(mix(scatterBase.rgb, scatterLight[scatterKind], scatterTone) * scatterGrain * max(0.2, 1.0 - max(scatterCover, 0.0) * ${tuftShade.depth.toFixed(2)}), 1.0);
vColor.rgb = mix(vColor.rgb, vec3(0.82, 0.86, 0.9), min(1.0, scatterFrost * 1.4) * scatterPiece.y);
`

export function scatterMaterial(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
  })
  material.name = 'ground-scatter'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead}`)
      .replace('#include <color_vertex>', vertexBody)
      .replace('#include <begin_vertex>', 'vec3 transformed = scatterPlace;')
  }
  material.customProgramCacheKey = () => 'ground-scatter'
  receiveUnbiasedShadows(material)
  return material
}

const discs = (() => {
  const { reach, dense } = scatterLayout
  const cells: { column: number; row: number; away: number }[] = []
  const grade = new Uint8Array(width * width)
  const half = (width - 1) / 2
  for (let row = -reach; row <= reach; row++)
    for (let column = -reach; column <= reach; column++) {
      const away = Math.hypot(Math.max(0, Math.abs(column) - 1), Math.max(0, Math.abs(row) - 1))
      if (away >= reach) continue
      cells.push({ column, row, away })
      grade[(row + half) * width + column + half] = away < dense ? 2 : 1
    }
  cells.sort((a, b) => a.away - b.away)
  const near = cells.filter((cell) => cell.away < dense).length
  return { cells, grade, half, near, far: cells.length - near }
})()

export const scatterCells = { near: discs.near, far: discs.far }

function gradeAt(column: number, row: number) {
  const { half, grade } = discs
  if (Math.abs(column) > half || Math.abs(row) > half) return 0
  return grade[(row + half) * width + column + half] ?? 0
}

function turned(value: number) {
  return ((value % span) + span) % span
}

export class ScatterRing {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>
  buffer: THREE.InstancedInterleavedBuffer
  written = 0
  private free: number[]
  private range = { start: 0, count: 0 }

  constructor(
    name: string,
    parts: ReturnType<typeof scatterShapes>,
    material: THREE.MeshStandardMaterial,
    public cells: number,
    pieces: number,
  ) {
    const geometry = new THREE.InstancedBufferGeometry()
    const { index, ...attributes } = parts
    geometry.setIndex(index)
    for (const [key, attribute] of Object.entries(attributes)) geometry.setAttribute(key, attribute)
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(cells * stride), stride)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('scatterSpot', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0))
    geometry.setAttribute('scatterLie', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4))
    geometry.instanceCount = cells
    geometry.setDrawRange(0, pieces * 36)
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.name = name
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    this.free = Array.from({ length: cells }, (_, slot) => cells - 1 - slot)
    this.empty()
  }

  get pieces() {
    return this.mesh.geometry.drawRange.count / 36
  }

  empty() {
    const { array } = this.buffer
    array.fill(0)
    for (let slot = 0; slot < this.cells; slot++) array[slot * stride + 3] = -1
    this.free.length = 0
    for (let slot = this.cells - 1; slot >= 0; slot--) this.free.push(slot)
    this.send(0, this.cells)
  }

  claim() {
    return this.free.pop() as number
  }

  release(slot: number) {
    this.buffer.array[slot * stride + 3] = -1
    this.free.push(slot)
    this.send(slot, 1)
  }

  write(slot: number, cells: Float32Array, cell: number) {
    const { array } = this.buffer
    for (let place = 0; place < stride; place++)
      array[slot * stride + place] = cells[cell * stride + place] as number
    this.written++
    this.send(slot, 1)
  }

  shift(by: number) {
    const { array } = this.buffer
    for (let slot = 0; slot < this.cells; slot++)
      array[slot * stride + 2] = (array[slot * stride + 2] as number) + by
    this.send(0, this.cells)
  }

  private send(slot: number, count: number) {
    const { range, buffer } = this
    const start = slot * stride
    const end = start + count * stride
    if (buffer.updateRanges.length) {
      const last = Math.max(range.start + range.count, end)
      range.start = Math.min(range.start, start)
      range.count = last - range.start
    } else {
      range.start = start
      range.count = count * stride
      buffer.updateRanges.push(range)
    }
    buffer.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

export class GroundScatter {
  group = new THREE.Group()
  near: ScatterRing | null = null
  far: ScatterRing | null = null
  material: THREE.MeshStandardMaterial | null = null
  sampled = 0
  held = false
  private anchor = 0
  private column = Number.NaN
  private row = Number.NaN
  private cells = new Float32Array(0)
  private columns = new Int32Array(0)
  private rows = new Int32Array(0)
  private places = new Int16Array(0)
  private ready = new Uint8Array(0)
  private waiting: number[] = []
  private uniforms = {
    scatterView: { value: new THREE.Vector4() },
    scatterFrost: { value: 0 },
    scatterLimits: { value: new THREE.Vector3(1, 1, 1) },
    scatterForms: {
      value: Array.from({ length: scatterLayout.kinds }, () => new THREE.Vector4()),
    },
    scatterDark: { value: Array.from({ length: scatterLayout.kinds }, () => new THREE.Vector4()) },
    scatterLight: { value: Array.from({ length: scatterLayout.kinds }, () => new THREE.Color()) },
  }

  constructor(
    private world: ScatterWorld,
    private ground: ScatterGround,
    frost: { value: number } = { value: 0 },
  ) {
    this.group.name = 'ground-scatter'
    this.uniforms.scatterFrost = frost
  }

  use(palette: ScatterPalette | null | undefined) {
    this.clear()
    if (!palette) return
    const limits = kindLimits(palette)
    this.uniforms.scatterLimits.value.set(limits[0] ?? 1, limits[1] ?? 1, 1)
    this.uniforms.scatterView.value.z = this.world.roadway.halfWidth + scatterLayout.clear
    this.uniforms.scatterView.value.w = palette.far
    const tone = new THREE.Color()
    for (const [kind, piece] of palette.pieces.entries()) {
      this.uniforms.scatterForms.value[kind]?.set(...piece.size, piece.tall, shapes[piece.shape])
      tone.set(piece.dark)
      this.uniforms.scatterDark.value[kind]?.set(tone.r, tone.g, tone.b, piece.under ? 1 : 0)
      this.uniforms.scatterLight.value[kind]?.set(piece.light)
    }
    this.material ??= scatterMaterial(this.uniforms)
    const parts = scatterShapes()
    this.near = new ScatterRing(
      'ground-scatter-near',
      parts,
      this.material,
      discs.near,
      palette.near,
    )
    this.far = new ScatterRing('ground-scatter-far', parts, this.material, discs.far, palette.far)
    this.cells = new Float32Array(slots * stride)
    this.columns = new Int32Array(slots)
    this.rows = new Int32Array(slots)
    this.places = new Int16Array(slots)
    this.ready = new Uint8Array(slots)
    this.group.add(this.near.mesh, this.far.mesh)
  }

  reset() {
    this.column = this.row = Number.NaN
  }

  update(x: number, s: number, immediate = false) {
    if (!this.near || !this.far || !this.group.visible) return
    this.follow(s)
    this.uniforms.scatterView.value.x = x
    this.uniforms.scatterView.value.y = this.anchor - s
    const column = Math.floor(x)
    const row = Math.floor(s)
    this.near.mesh.visible = this.far.mesh.visible = !this.held
    if (column !== this.column || row !== this.row) this.move(this.near, this.far, column, row)
    if (this.waiting.length) this.fill(this.near, this.far, immediate)
  }

  private follow(s: number) {
    const next = nextOrigin(this.anchor, s)
    if (next === this.anchor) return
    const shift = next - this.anchor
    this.anchor = next
    this.group.position.z = -next
    for (let place = 2; place < this.cells.length; place += stride)
      this.cells[place] = (this.cells[place] as number) + shift
    this.near?.shift(shift)
    this.far?.shift(shift)
  }

  private move(near: ScatterRing, far: ScatterRing, column: number, row: number) {
    const right = column - this.column
    const ahead = row - this.row
    const fresh = !(Math.abs(right) < span && Math.abs(ahead) < span)
    if (fresh) {
      near.empty()
      far.empty()
      this.waiting.length = 0
    } else
      for (const cell of discs.cells) {
        const was = gradeAt(cell.column, cell.row)
        const now = gradeAt(cell.column - right, cell.row - ahead)
        if (was === now) continue
        const at = turned(this.row + cell.row) * span + turned(this.column + cell.column)
        const ring = was === 2 ? near : far
        ring.release(this.places[at] as number)
        if (!now) this.ready[at] = 0
      }
    for (const cell of discs.cells) {
      const now = gradeAt(cell.column, cell.row)
      const was = fresh ? 0 : gradeAt(cell.column + right, cell.row + ahead)
      if (was === now) continue
      const at = turned(row + cell.row) * span + turned(column + cell.column)
      const ring = now === 2 ? near : far
      const place = ring.claim()
      this.places[at] = place
      if (!was) {
        this.columns[at] = column + cell.column
        this.rows[at] = row + cell.row
        this.ready[at] = 0
        this.waiting.push(at)
      } else if (this.ready[at]) ring.write(place, this.cells, at)
    }
    this.column = column
    this.row = row
  }

  private fill(near: ScatterRing, far: ScatterRing, immediate: boolean) {
    const deadline = immediate ? Number.POSITIVE_INFINITY : performance.now() + scatterLayout.budget
    const { waiting } = this
    let kept = 0
    let tile = Number.NaN
    let sampler: ReturnType<ScatterGround['sampler']> = null
    let next = 0
    for (let done = 0; next < waiting.length; next++) {
      const at = waiting[next] as number
      const column = this.columns[at] as number
      const row = this.rows[at] as number
      const grade = gradeAt(column - this.column, row - this.row)
      if (!grade || this.ready[at]) continue
      const strip = Math.floor(row / groundLayout.tileLength)
      if (strip !== tile) {
        tile = strip
        sampler = this.ground.sampler(row + 0.5)
      }
      if (!sampler) {
        waiting[kept++] = at
        continue
      }
      if (done && done % scatterLayout.check === 0 && performance.now() >= deadline) break
      done++
      this.sample(at, column + 0.5, row + 0.5, sampler)
      const ring = grade === 2 ? near : far
      ring.write(this.places[at] as number, this.cells, at)
    }
    while (next < waiting.length) waiting[kept++] = waiting[next++] as number
    waiting.length = kept
  }

  private sample(
    at: number,
    x: number,
    s: number,
    sampler: { sample(x: number, s: number): number },
  ) {
    const { step, lowest, steepest } = scatterLayout
    const west = sampler.sample(x - step, s)
    const east = sampler.sample(x + step, s)
    const south = sampler.sample(x, s - step)
    const north = sampler.sample(x, s + step)
    const height = (west + east + south + north) / 4
    const slopeX = (east - west) / (step * 2)
    const slopeZ = (south - north) / (step * 2)
    const { road, distance } = roadCoordinates(this.world, x, s)
    const bare = height < lowest || Math.hypot(slopeX, slopeZ) > steepest || this.ground.kept(x, s)
    const first = at * stride
    const { cells } = this
    cells[first] = x
    cells[first + 1] = height
    cells[first + 2] = this.anchor - s
    cells[first + 3] = bare ? -1 : this.ground.shade(x, s)
    cells[first + 4] = slopeX
    cells[first + 5] = slopeZ
    cells[first + 6] = distance
    cells[first + 7] = Math.sin(road.yaw)
    this.ready[at] = 1
    this.sampled++
  }

  private clear() {
    this.near?.dispose()
    this.far?.dispose()
    this.near = this.far = null
    this.waiting.length = 0
    this.reset()
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
    this.material?.dispose()
    this.material = null
  }
}
