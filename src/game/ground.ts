import * as THREE from 'three'
import { dressCanyon } from './canyon-rock'
import { boreReach, type Crossing, crossingAt, crossingLayout, crossingSpan } from './crossings'
import { desertGround } from './desert-surface'
import { farGround, farGroundShader } from './far-ground'
import {
  fieldKeptShader,
  fieldNoiseLayout,
  fieldNoisePixels,
  fieldNoiseShader,
  fieldPartsShader,
} from './field-noise'
import { dressFjord } from './fjord-surface'
import { sharpness } from './graphics'
import { bareSeason, groundBlocks, noSnowLine, sheerSlope } from './ground-blocks'
import { groundLayout, groundOffsets } from './ground-grid'
import { lightFromCorners } from './known-place'
import { type Landscape, landscapeProfiles, seasonLook } from './landscapes'
import { dressMoor, MoorField, moorTones, moorUniforms } from './moor'
import { moorGround } from './moor-surface'
import { openLayout } from './open-grid'
import { originSteps } from './origin'
import { plainLight } from './plain-light'
import { RoadFrame, type RoadSample, roadCoordinates, roadLevel } from './road'
import { loadGroundDetail, loadRockSurface } from './rock'
import { chooseBlocks } from './shader-choice'
import { slightTilts } from './slight-tilt'
import { slowClouds } from './slow-clouds'
import { finished, type Steps } from './steps'
import { woodlandCoverage } from './woodland'
import {
  clamp,
  random,
  type Season,
  type Settings,
  shoreHeight,
  type Weather,
  type World,
} from './world'

export { sheerSlope }

export function groundGeometry(
  world: World,
  start: number,
  base: THREE.Color,
  light: THREE.Color,
  rows: number = groundLayout.fullRows,
) {
  return finished(groundRows(world, start, base, light, rows, Number.POSITIVE_INFINITY))
}

export function edgeSkirt(ground: THREE.BufferGeometry, rows: number) {
  const line = rows + 1
  const columns = ground.getAttribute('position').count / line
  const skirt = new THREE.BufferGeometry()
  for (const name in ground.attributes) {
    const attribute = ground.getAttribute(name)
    const size = attribute.itemSize
    const values = new Float32Array(line * 4 * size)
    for (let index = 0; index < line * 2; index++) {
      const vertex = index < line ? index * columns : (index - line) * columns + columns - 1
      for (let part = 0; part < size; part++) {
        const value = attribute.array[vertex * size + part] ?? 0
        values[index * 2 * size + part] = value
        values[(index * 2 + 1) * size + part] =
          name === 'position' && part === 1 ? value - openLayout.skirt : value
      }
    }
    skirt.setAttribute(name, new THREE.BufferAttribute(values, size))
  }
  const indices = indexRoom(line * 4, rows * 12)
  let filled = 0
  for (let row = 0; row < rows; row++) {
    const left = row * 2
    const right = (line + row) * 2
    for (const corner of [left, left + 1, left + 2, left + 2, left + 1, left + 3])
      indices[filled++] = corner
    for (const corner of [right, right + 2, right + 1, right + 2, right + 3, right + 1])
      indices[filled++] = corner
  }
  skirt.setIndex(new THREE.BufferAttribute(indices, 1))
  return skirt
}

class Sheet {
  readonly position: Float32Array
  readonly normal: Float32Array
  readonly color: Float32Array
  readonly uv: Float32Array
  readonly roadDistance: Float32Array
  readonly groveCover: Float32Array
  readonly bankHeight: Float32Array

  constructor(
    readonly room: number,
    from?: Sheet,
  ) {
    this.position = new Float32Array(room * 3)
    this.normal = new Float32Array(room * 3)
    this.color = new Float32Array(room * 3)
    this.uv = new Float32Array(room * 2)
    this.roadDistance = new Float32Array(room)
    this.groveCover = new Float32Array(room)
    this.bankHeight = new Float32Array(room)
    if (from) for (const [name] of sheetParts) this[name].set(from[name])
  }
}

const sheetParts = [
  ['position', 3],
  ['normal', 3],
  ['color', 3],
  ['uv', 2],
  ['roadDistance', 1],
  ['groveCover', 1],
  ['bankHeight', 1],
] as const

export const sheetPool = { kept: 4 }

const spareSheets = new Map<number, Sheet[]>()

const lent = new WeakMap<THREE.BufferGeometry, Sheet>()

export function returnSheet(geometry: THREE.BufferGeometry) {
  const sheet = lent.get(geometry)
  if (!sheet) return
  lent.delete(geometry)
  let spare = spareSheets.get(sheet.room)
  if (!spare) {
    spare = []
    spareSheets.set(sheet.room, spare)
  }
  if (spare.length < sheetPool.kept) spare.push(sheet)
}

class Rough {
  readonly heights: Float64Array
  readonly besides: Float64Array
  readonly buried: Uint8Array

  constructor(
    readonly room: number,
    from?: Rough,
  ) {
    this.heights = new Float64Array(room)
    this.besides = new Float64Array(room)
    this.buried = new Uint8Array(room)
    if (!from) return
    this.heights.set(from.heights)
    this.besides.set(from.besides)
    this.buried.set(from.buried)
  }
}

const roughs: Rough[] = []

function measure(
  height: (x: number) => number,
  columns: readonly number[],
  into: number[],
  from: number,
  to: number,
) {
  for (let i = from; i < to; i++) into[i] = height(columns[i] as number)
}

function takeRough(room: number) {
  const kept = roughs.pop()
  return kept && kept.room >= room ? kept : new Rough(room)
}

export class GroundWriter {
  count = 0
  span = 0.2
  private color = new THREE.Color()
  private normal = new THREE.Vector3()
  private shore: THREE.Color
  private snow = new THREE.Color('#dae0dc')
  private sheet: Sheet
  private rough: Rough
  private frame = new RoadFrame()
  private moor: MoorField | null

  constructor(
    private world: World,
    private base: THREE.Color,
    private light: THREE.Color,
    private anchor: number,
    vertices = 1,
  ) {
    this.shore = new THREE.Color(world.settings.season === 'winter' ? '#dde3dc' : '#c5c1a3')
    this.sheet = spareSheets.get(vertices)?.pop() ?? new Sheet(vertices)
    this.rough = takeRough(vertices)
    this.moor = moorTones(world.settings) ? MoorField.of(world) : null
  }

  private forward: number[] = []
  private backward: number[] = []
  private forwardAt = Number.NaN
  private columns?: readonly number[]
  private tunnel: Crossing | null = null

  row(s: number, road: RoadSample, columns: readonly number[], offsets?: readonly number[]) {
    finished(this.rowSteps(s, road, columns, offsets))
  }

  *rowSteps(
    s: number,
    road: RoadSample,
    columns: readonly number[],
    offsets?: readonly number[],
    batch = Number.POSITIVE_INFINITY,
  ): Steps<void> {
    const span = this.span
    const ahead = this.world.heightRow(s + span)
    const height = this.world.heightRow(s, road)
    const width = columns.length
    const slice = Math.min(batch, width)
    const previous = this.forward
    this.forward = this.backward
    this.backward = previous
    if (offsets || this.columns !== columns || this.forwardAt !== s - span) {
      const behind = this.world.heightRow(s - span)
      for (let from = 0; from < width; from += slice) {
        measure(behind, columns, this.backward, from, Math.min(width, from + slice))
        if (slice < width) yield
      }
    }
    for (let from = 0; from < width; from += slice) {
      measure(ahead, columns, this.forward, from, Math.min(width, from + slice))
      if (slice < width) yield
    }
    this.forwardAt = s + span
    this.columns = columns
    if (this.count + width > this.sheet.room) this.grow(this.count + width)
    const site = crossingAt(this.world, s, groundLayout.reach)
    this.tunnel = site?.kind === 'tunnel' ? site : null
    for (let from = 0; from < width; from += slice) {
      if (from) yield
      this.lay(s, road, height, columns, offsets, from, Math.min(width, from + slice))
    }
  }

  private lay(
    s: number,
    road: RoadSample,
    height: (x: number) => number,
    columns: readonly number[],
    offsets: readonly number[] | undefined,
    from: number,
    to: number,
  ) {
    const span = this.span
    let edge = Number.NaN
    let right = 0
    for (let i = from; i < to; i++) {
      const x = columns[i] as number
      const left = edge === x - span ? right : height(x - span)
      edge = x + span
      right = height(edge)
      const rise = (this.forward[i] ?? 0) - (this.backward[i] ?? 0)
      this.normal.set(-(right - left) / (2 * span), 1, rise / (2 * span)).normalize()
      this.rough.heights[this.count] = height(x)
      this.vertex(s, road, columns, offsets, i)
    }
  }

  private grow(count: number) {
    const room = Math.max(count, this.sheet.room * 2)
    this.sheet = new Sheet(room, this.sheet)
    this.rough = new Rough(room, this.rough)
  }

  private vertex(
    s: number,
    road: RoadSample,
    columns: readonly number[],
    offsets: readonly number[] | undefined,
    column: number,
  ) {
    const world = this.world
    const settings = world.settings
    const profile = landscapeProfiles[settings.landscape]
    const { sheet, rough, normal } = this
    const index = this.count++
    const at = index * 3
    const x = columns[column] as number
    const distance = offsets?.[column] ?? x - road.x
    const elevation = rough.heights[index] as number
    sheet.position[at] = x
    sheet.position[at + 1] = elevation
    sheet.position[at + 2] = this.anchor - s
    sheet.normal[at] = normal.x
    sheet.normal[at + 1] = normal.y
    sheet.normal[at + 2] = normal.z
    const frame = Math.abs(distance) < 20 ? roadCoordinates(world, x, s, road, this.frame) : null
    const away = Math.abs(frame ? frame.distance : distance)
    const across = away - world.roadway.halfWidth
    const buried = !!this.tunnel && crossingSpan(this.tunnel, frame ? frame.s : s)
    rough.buried[index] = buried ? 1 : 0
    rough.besides[index] = away
    sheet.roadDistance[index] = buried ? Math.max(across, crossingLayout.clearing.tunnel) : across
    sheet.bankHeight[index] =
      elevation - (frame ? roadLevel(frame.road, frame.distance, world.roadway) : road.y)
    sheet.uv[index * 2] = x / 7
    sheet.uv[index * 2 + 1] = s / 7 - Math.floor(this.anchor / 7)
    const variation =
      0.32 + Math.sin(x * 0.038 + s * 0.017) * 0.14 + Math.cos(x * 0.08 - s * 0.08) * 0.055
    const color = this.color.copy(this.base).lerp(this.light, variation)
    if (elevation < shoreHeight && profile.shore)
      color.lerp(this.shore, clamp((shoreHeight - elevation) / 1.5, 0, 1))
    if (profile.snowLine !== null && elevation > profile.snowLine)
      color.lerp(
        this.snow,
        clamp((elevation - profile.snowLine) / 80, 0, 1) *
          clamp((normal.y - snowHold.steep[0]) / (snowHold.steep[1] - snowHold.steep[0]), 0, 1),
      )
    if (this.moor) this.moor.write(sheet.color, at, x, s, elevation, normal.y, this.span, road)
    else color.toArray(sheet.color, at)
    let forest = 0
    if (profile.woodland && elevation > 0.7) {
      const verge = clamp((Math.abs(distance) - 45) / 30, 0, 1)
      const treeLine =
        profile.treeLine === null ? 1 : clamp((profile.treeLine - elevation) / 60, 0, 1)
      if (verge && treeLine)
        forest = woodlandCoverage(x, s, settings.seed, settings.landscape) * verge * treeLine
    }
    sheet.groveCover[index] = forest
  }

  opensBore(first: number, columns: number) {
    const { buried, besides } = this.rough
    const second = first + 1
    const third = first + columns
    const fourth = third + 1
    const inside = buried[first]
    if (buried[second] === inside && buried[third] === inside && buried[fourth] === inside)
      return false
    const reach = boreReach(this.world)
    return (
      (besides[first] ?? 0) <= reach ||
      (besides[second] ?? 0) <= reach ||
      (besides[third] ?? 0) <= reach ||
      (besides[fourth] ?? 0) <= reach
    )
  }

  heightAt(index: number) {
    return this.rough.heights[index] ?? 0
  }

  lower(index: number, height: number) {
    const lowered = Math.min(this.heightAt(index), height)
    this.rough.heights[index] = lowered
    this.sheet.position[index * 3 + 1] = lowered
  }

  skirt(index: number, drop: number) {
    if (this.count >= this.sheet.room) this.grow(this.count + 1)
    const { sheet, rough } = this
    const to = this.count++
    for (let part = 0; part < 3; part++) {
      sheet.position[to * 3 + part] = sheet.position[index * 3 + part] ?? 0
      sheet.normal[to * 3 + part] = sheet.normal[index * 3 + part] ?? 0
      sheet.color[to * 3 + part] = sheet.color[index * 3 + part] ?? 0
    }
    const height = (rough.heights[index] ?? 0) - drop
    rough.heights[to] = height
    sheet.position[to * 3 + 1] = height
    sheet.uv[to * 2] = sheet.uv[index * 2] ?? 0
    sheet.uv[to * 2 + 1] = sheet.uv[index * 2 + 1] ?? 0
    sheet.roadDistance[to] = sheet.roadDistance[index] ?? 0
    sheet.groveCover[to] = sheet.groveCover[index] ?? 0
    sheet.bankHeight[to] = sheet.bankHeight[index] ?? 0
  }

  geometry(indices: Uint16Array | Uint32Array | number[]) {
    const { count, sheet } = this
    const ground = new THREE.BufferGeometry()
    const exact = sheet.room === count
    for (const [name, size] of sheetParts)
      ground.setAttribute(
        name,
        new THREE.BufferAttribute(exact ? sheet[name] : sheet[name].slice(0, count * size), size),
      )
    if (exact) lent.set(ground, sheet)
    ground.setIndex(Array.isArray(indices) ? indices : new THREE.BufferAttribute(indices, 1))
    if (roughs.length < sheetPool.kept) roughs.push(this.rough)
    return ground
  }
}

export function indexRoom(vertices: number, room: number) {
  return vertices > 65535 ? new Uint32Array(room) : new Uint16Array(room)
}

export function* groundRows(
  world: World,
  start: number,
  base: THREE.Color,
  light: THREE.Color,
  rows: number,
  batch: number,
  columnBatch = Number.POSITIVE_INFINITY,
): Steps<THREE.BufferGeometry> {
  const offsets = groundOffsets(world.roadway)
  const columns = offsets.length
  const vertices = (rows + 1) * columns
  const writer = new GroundWriter(world, base, light, start, vertices)
  const indices = indexRoom(vertices, rows * (columns - 1) * 6)
  const line = new Array<number>(columns).fill(0)
  let filled = 0
  for (let row = 0; row <= rows; row++) {
    if (row && row % batch === 0) yield
    const s = start + (row * groundLayout.tileLength) / rows
    const road = world.road(s)
    for (let col = 0; col < columns; col++) line[col] = road.x + (offsets[col] as number)
    yield* writer.rowSteps(s, road, line, offsets, columnBatch)
    if (!row) continue
    for (let col = 0; col < columns - 1; col++) {
      const n = (row - 1) * columns + col
      if (writer.opensBore(n, columns)) continue
      indices[filled] = n
      indices[filled + 1] = n + 1
      indices[filled + 2] = n + columns
      indices[filled + 3] = n + 1
      indices[filled + 4] = n + columns + 1
      indices[filled + 5] = n + columns
      filled += 6
    }
  }
  yield
  return writer.geometry(filled === indices.length ? indices : indices.slice(0, filled))
}

export const rockFacing = { sharpness: 12, farScale: 0.17, farShare: 0.8, farFrom: 25, farTo: 140 }
export const stoneMean = 0.25
export const sandLook = { rippleFrequency: 44, rippleHeight: 0.006, rippleNear: 14, rippleFar: 48 }
export const shoreFoam: { open: number; peat: number } = { open: 0.4, peat: 0.06 }
export const groundBreakup = {
  scrub: [0.62, 0.66, 0.52],
  pavement: [0.74, 0.7, 0.66],
  frost: [0.86, 0.88, 0.9],
  winter: 0.45,
} as const
export const patchwork = {
  broad: 0.6,
  dry: [0.51, 0.64],
  lush: [0.39, 0.48],
  lushTint: [0.74, 0.8, 0.76],
  earth: [0.6, 0.74],
  grain: 0.44,
  gritGain: 2.5,
  grit: 0.6,
  gritRelief: 0.6,
} as const
export const verge = {
  width: 0.5,
  rag: 0.7,
  ragScale: 0.85,
  fray: 0.3,
  frayScale: 3.7,
  tuft: 0.12,
  tuftScale: 13,
  tuftReach: 0.22,
  grain: 0.6,
  grainScale: 1.9,
  stone: 0.34,
  stoneScale: 9,
  pebble: 0.9,
  pebbleScale: 0.42,
  tone: 0.74,
  sandLift: 0.3,
  apron: 1.5,
  wander: 0.8,
}
export const vergeReach =
  verge.width + verge.wander + (verge.rag + verge.fray + verge.tuft) / 2 + 0.09 + verge.apron

export function vergeStart(s: number) {
  return verge.wander * (0.5 + 0.5 * Math.sin(s * 0.9 + Math.sin(s * 0.23) * 2))
}

export function rockShares(x: number, y: number, z: number) {
  const length = Math.hypot(x, y, z) || 1
  const shares = [x, y, z].map((part) => Math.abs(part / length) ** rockFacing.sharpness)
  const total = shares.reduce((sum, share) => sum + share, 0) || 1
  return shares.map((share) => share / total)
}

export function groundTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Ground texture canvas is unavailable')
  const pixels = context.createImageData(256, 256)
  const rng = random(871)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = 222 + rng() * 33
    pixels.data.set([value, value, value, 255], i)
  }
  context.putImageData(pixels, 0, 0)
  for (let i = 0; i < 6500; i++) {
    const value = 165 + rng() * 65
    context.strokeStyle = `rgb(${value} ${value} ${value} / 0.18)`
    context.lineWidth = 0.4 + rng() * 0.6
    const x = rng() * 256,
      y = rng() * 256
    context.beginPath()
    context.moveTo(x, y)
    const angle = rng() * Math.PI * 2
    const length = 3 + rng() * 9
    const bend = (rng() - 0.5) * 5
    context.quadraticCurveTo(
      x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend,
      y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    )
    context.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = sharpness(8)
  return texture
}
export const meadowNoise = `
uniform sampler2D fieldNoiseMap;
uniform sampler2D fieldDetailMap;
uniform float fieldDetail;
uniform float fieldFarBump;
${fieldNoiseShader}
float fieldMeadowAt(vec2 p, vec2 perMetre) {
  return smoothstep(0.28, 0.68, fieldVariationAt(p * 0.35 + vec2(41.7, 93.2), perMetre * 0.35));
}
`
function meadowNoiseTexture() {
  const { size } = fieldNoiseLayout
  const texture = new THREE.DataTexture(new Uint8Array(size * size), size, size, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
export const strataLook = {
  bed: 1.7,
  dip: 0.06,
  warp: 9,
  parting: 0.24,
  swell: 3,
  package: 6.5,
  cool: '0.8, 0.86, 0.95',
  warm: '1.3, 1.1, 0.86',
} as const

export const cutLook = {
  bed: 0.55,
  dip: 0.05,
  warp: 1.2,
  climb: 1.5,
  earth: 0.4,
  green: [0.02, 0.1],
  olive: [0.8, 1.2],
  parting: 0.22,
  partingShade: 0.5,
  lip: 0.18,
  under: 0.32,
  joint: 0.55,
  jointWidth: 0.045,
  jointShade: 0.6,
  mossScale: 0.45,
  mossUp: [0.5, 0.85],
  moss: 0.85,
  detail: [60, 90],
} as const

export function farReliefBump(quality: Settings['quality']) {
  return quality === 'low' ? 0 : 1
}

export const undergrowthLook = {
  patch: 0.09,
  fleck: 0.6,
  litter: [0.72, 0.66, 0.56],
  leaf: [0.92, 1.12, 0.82],
} as const

export const farRelief = {
  from: 320,
  to: 900,
  steep: [0.22, 0.5],
  wide: 0.45,
  narrow: 1.4,
  stretch: 0.25,
  ledge: 0.55,
  bend: 60,
  depth: 16,
  shade: 0.45,
  lift: 0.14,
  snowRise: 25,
  snowSpread: 45,
  couloir: 0.85,
  bumpFade: [900, 1600],
  blend: 0.2,
} as const
export const farCrag = {
  from: 620,
  to: 780,
  fade: [1400, 2200],
  steep: [0.4, 0.75],
  across: 40,
  along: 3.5,
  fine: 10,
  streak: 5.5,
  fall: 13,
  line: [0.72, 0.9],
  grain: 2.6,
  step: 26,
  wander: 1.6,
  shade: 0.9,
  lift: 0.5,
  ledge: 0.35,
  depth: 22,
  nightSnow: 0.4,
  nightReach: [260, 650],
  tear: 0.8,
} as const
export const farRange = {
  from: 450,
  to: 1100,
  layer: { near: 700, far: 2600, least: 0.4, most: 1 },
  rise: { base: 30, top: 220, low: 1.3, high: 0.5 },
  sky: { closed: 0.5, bright: 1.3, open: [0.3, 0.95] },
  lean: [0.55, 1.5],
  steep: { slope: [0.3, 0.65], rock: [0.32, 0.38, 0.5], bare: 1 },
  rib: { steep: [0.35, 0.65], crest: [0.56, 0.8], white: [0.5, 0.72], tone: 0.42, share: 0.9 },
  hollow: 0.45,
} as const

export const farVeil: Record<Weather, number> = {
  clear: 0,
  overcast: 1,
  rain: 1,
  storm: 1,
  fog: 0,
}
export const farMurk: Record<Weather, number> = {
  clear: 0,
  overcast: 0,
  rain: 1,
  storm: 1,
  fog: 1,
}
export const snowHaze = {
  below: 20,
  white: [0.16, 0.32],
  haze: [0.42, 0.55],
  reach: [1000, 1600],
  tone: 0.42,
} as const
export const farThin: Record<Weather, number> = {
  clear: 0,
  overcast: 1,
  rain: 0.2,
  storm: 0.15,
  fog: 0,
}

export function farFog(chunk: string) {
  const { near, far, least, most } = farRange.layer
  return chunk.replace(
    'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    `float farLayer = mix(${least.toFixed(2)}, ${most.toFixed(2)}, smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, fieldReach));
	float farBase = mix(${farRange.rise.low.toFixed(2)}, ${farRange.rise.high.toFixed(2)}, smoothstep(${farRange.rise.base.toFixed(1)}, ${farRange.rise.top.toFixed(1)}, fieldHeight));
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, clamp( fogFactor * mix(1.0, farLayer * mix(1.0, farBase, fieldThin), farVeiled), 0.0, 1.0 ) );`,
  )
}

export const snowScour = { scale: 0.012, warp: 18, calm: 0.4, exposed: 1.4 } as const
export const snowHold = { from: 0.1, to: 0.3, steep: [0.55, 0.8] } as const

export const sheerLook = {
  span: 2.5,
  reach: 6,
  soft: 0.42,
  rag: 0.36,
  ragReach: 0.33,
  turn: [0.04, 0.96],
  ragScale: 0.9,
  farDrop: 0.18,
  snowFrom: 140,
  snowFull: 230,
  near: 120,
  far: 450,
  bare: 0.999,
  lift: 1.05,
  fill: 2,
  cliffGreen: 0.5,
  gully: 0.4,
  green: 240,
  moss: 0.8,
  cling: 0.7,
  fold: 14,
  dip: 0.17,
  fineNear: 160,
  fineFar: 420,
  channel: [0.011, 0.0016],
  channelDepth: 0.34,
  broad: 0.0045,
  middle: 0.016,
  tone: 0.6,
} as const

export const meadowSpread = {
  afar: [140, 900],
  macro: 0.36,
  damp: [0.87, 0.93, 0.9],
  parched: [1.1, 1.05, 0.88],
  near: 0.3,
  far: 0.45,
  olive: [1.06, 1.0, 0.84],
  hill: 0.55,
  grey: 0.12,
  hazed: 0.06,
} as const

export const meadowSward = {
  from: [25, 70],
  to: [600, 1400],
  clump: 0.26,
  graze: 0.2,
  sheen: 0.4,
} as const

function vector(values: readonly number[]) {
  return `vec3(${values.map((value) => value.toFixed(3)).join(', ')})`
}

export const nearGround = {
  fineHandover: [45, 70],
  handover: [220, 300],
  broadHandover: [400, 500],
  sheerHandover: [90, 125],
  hueFrom: 145,
  hue: [170, 260],
  bankReach: 60,
  axis: 0.04,
} as const

export const groundSettle = {
  pixel: 0.0009,
  variation: 12,
  variationMiddle: 80,
  meadow: 34,
  macro: 16,
  clump: 16,
  fold: 6,
  hearth: 70,
  grit: 20,
  gritMiddle: 80,
  speckle: [26, 2.5, 0.25],
  sward: 3.6,
  bump: 0.12,
  far: 1,
  scree: 0.16,
  screeStone: 1,
  screeRubble: 0.45,
  rubble: [160, 220],
  rag: 13,
  grain: [3, 0.3, 0.015],
  warp: [0.4, 0.2],
  rockClose: 0.09,
  rockColour: 0.5,
  rockRelief: 0.2,
  crust: 3.3,
  scud: 40,
  farBroad: 26,
  farFine: 6,
  bankPebble: 1.1,
  gravelFray: 0.8,
  gravelTuft: 0.23,
  gravelStone: 0.33,
  gravelGrain: 0.035,
  gravelPebble: 0.08,
  detailMean: 0.6129,
  rockMean: [0.2311, 0.147, 0.0838],
  reliefMean: [0.4998, 0.502, 0.9752],
} as const

function along(scale: number) {
  return `vec2(0.0, ${scale.toFixed(4)})`
}

function shifted(scale: number, x: number, y: number) {
  return `fieldPosition * ${scale.toFixed(4)} + vec2(${x.toFixed(1)}, ${y.toFixed(1)})`
}

const wideMeadow = `${shifted(0.35, 41.7, 93.2)}, ${along(0.35)}`
const wideMacro = `${shifted(meadowSpread.macro, 63.1, 27.7)}, ${along(meadowSpread.macro)}`
const wideGrit = `${shifted(0.83, 5.1, 33.7)}, ${along(0.83)}`
const wideHearth = `${shifted(0.052, 17, 63)}, ${along(0.052)}`
const wideFault = `fieldPosition * 0.036 + vec2(fieldHeight * 0.004, 3.7), ${along(0.036)}`
const wideSpeckle = `${shifted(11, 3.1, 8.7)}, ${along(11)}`
const wideWarp = `fieldPosition * 4.0, ${along(4)}`
const wideRag = `fieldPosition * ${sheerLook.ragScale.toFixed(2)} + vec2(fieldHeight * 0.7, 5.3), ${along(sheerLook.ragScale)}`
const wideBank = `${shifted(2.4, 19.1, 3.7)} + vec2(fieldHeight * ${cutLook.climb.toFixed(1)}), ${along(2.4)}`
const [, [, middleWeight], [, fineWeight]] = fieldNoiseLayout.octaves
const patchDetail = Math.hypot(middleWeight, fineWeight)

function sheerTurn(share: string) {
  const [low, high] = sheerLook.turn
  return `clamp((${share} - ${low.toFixed(2)}) / ${(high - low).toFixed(2)}, 0.0, 1.0)`
}

type Stretch = readonly [number, number]

function sheerFront([wide, tall]: Stretch, offset: string) {
  return `sheerAt(vec2(fieldPosition.x, fieldHeight) * vec2(${wide.toFixed(4)}, ${tall.toFixed(4)}) + ${offset}, vec2(0.0))`
}

function sheerFlank([wide, tall]: Stretch, offset: string) {
  return `sheerAt(vec2(fieldPosition.y, fieldHeight) * vec2(${wide.toFixed(4)}, ${tall.toFixed(4)}) + ${offset}, vec2(${wide.toFixed(4)}, 0.0))`
}

function sheerPair(stretch: Stretch, offset: string, share: string) {
  return `mix(${sheerFront(stretch, offset)}, ${sheerFlank(stretch, offset)}, ${share})`
}

const sheerRead = `float sheerAt(vec2 q, vec2 perMetre) {
  return texture2D(fieldNoiseMap, q / ${fieldNoiseLayout.size.toFixed(1)} + originCarry(perMetre / ${fieldNoiseLayout.size.toFixed(1)})).r;
}`

export const nearestSight = 0.1

const wideVaryings = `centroid varying vec4 fieldWideNear;
centroid varying vec4 fieldWideRock;
centroid varying vec4 fieldWideBroad;
centroid varying vec4 fieldWideCover;
centroid varying vec4 fieldWideFace;
centroid varying vec4 fieldWideSheer;
varying float fieldWideChannel;`

const wideVariation = 'fieldPosition, vec2(0.0, 1.0)'

function smoothed([from, to]: readonly [number, number], reach: string) {
  return `smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, ${reach})`
}

function lessened(octave: string, gone: string) {
  return `(${gone} < 1.0 ? ${octave} * (1.0 - ${gone}) : 0.0)`
}

const wideDirt = `${shifted(3.1, 23, 5)}, ${along(3.1)}`
const wideApron = `${shifted(5.3, 61, 17)}, ${along(5.3)}`

const wideVertex = `float wideReach = length(cameraPosition - vec3(fieldPosition.x, fieldHeight, fieldPosition.y));
float wideAway = ${smoothed(nearGround.handover, 'wideReach')};
float wideOut = ${smoothed(nearGround.broadHandover, 'wideReach')};
fieldWideNear = vec4(
  fieldCoarseAt(${wideVariation}) + ${lessened(`fieldMiddleAt(${wideVariation})`, 'wideOut')},
  fieldBroadAt(${wideMeadow}) + ${lessened(`fieldFineAt(${wideMeadow})`, 'wideAway')},
  fieldBroadAt(${wideMacro}) + ${lessened(`fieldFineAt(${wideMacro})`, 'wideAway')},
  fieldCoarseAt(${wideGrit}) + ${lessened(`fieldMiddleAt(${wideGrit})`, 'wideOut')});
fieldWideRock = vec4(fieldGrainAt(${wideHearth}), fieldGrainAt(${wideFault}), fieldCoarseAt(${wideSpeckle}), fieldCoarseAt(${wideWarp}) + ${lessened(`fieldMiddleAt(${wideWarp})`, 'wideAway')});
fieldWideSheer = vec4(0.5);
fieldWideChannel = 0.5;
fieldWideBroad = vec4(
  fieldVariationAt(${shifted(0.13, 17.3, 61.9)}, ${along(0.13)}),
  fieldVariationAt(${shifted(0.021, 140.2, 9.4)}, ${along(0.021)}),
  fieldVariationAt(${shifted(0.046, 71.3, 12.9)}, ${along(0.046)}),
  fieldGrainAt(fieldPosition * 0.011, ${along(0.011)}));
fieldWideCover = vec4(0.5);
if (fieldSand > 0.0) fieldWideCover.x = fieldVariationAt(${shifted(0.19, 91, 12)}, ${along(0.19)});
else if (fieldUndergrowth > 0.0) fieldWideCover.x = fieldVariationAt(${shifted(undergrowthLook.patch, 41.3, 7.9)}, ${along(undergrowthLook.patch)});
if (fieldFrost > 0.0 || fieldSnowLine < 9000.0) {
  fieldWideCover.y = fieldVariationAt(${shifted(snowScour.scale, 5.1, 33.7)}, ${along(snowScour.scale)});
  fieldWideCover.z = fieldVariationAt(${shifted(0.031, 9.7, 2.3)}, ${along(0.031)});
}
fieldWideFace = vec4(0.5);
if (fieldSheer < 1.0) {
  vec3 wideFacing = pow(abs(fieldNormal), vec3(${rockFacing.sharpness.toFixed(1)}));
  float wideSide = clamp(wideFacing.x / dot(wideFacing, vec3(1.0)), 0.0, 1.0);
  fieldWideCover.x = ${sheerPair([sheerLook.broad, sheerLook.broad], 'vec2(5.0, 33.0)', 'wideSide')} * 0.6
    + ${sheerPair([sheerLook.middle, sheerLook.middle], 'vec2(61.0, 2.0)', 'wideSide')} * 0.4;
  float strataLift = fieldHeight + (fieldVariationAt(${shifted(0.017, 41, 3)}, ${along(0.017)}) - 0.5) * ${strataLook.warp.toFixed(1)} + fieldPosition.x * ${strataLook.dip.toFixed(3)};
  fieldWideChannel = ${sheerFront(sheerLook.channel, 'vec2(29.0, 47.0)')};
  fieldWideSheer.z = ${sheerFlank(sheerLook.channel, 'vec2(29.0, 47.0)')};
  if (wideReach < ${(nearGround.sheerHandover[1] * 2).toFixed(1)}) {
    float wideTurn = ${sheerTurn('wideFacing.x / dot(wideFacing, vec3(1.0))')};
    fieldWideSheer.x = ${sheerPair([0.07, 0.006], 'vec2(57.0, 23.0)', 'wideTurn')};
    fieldWideSheer.y = ${sheerPair([0.035, 0.035], 'vec2(11.0, 5.0)', 'wideTurn')};
  }
  fieldWideSheer.w = wideReach < ${nearGround.hueFrom.toFixed(1)} ? fieldBroadAt(${wideRag}) : fieldBroadAt(fieldPosition * 0.004 + vec2(27.0, fieldHeight * 0.003), ${along(0.004)});
  fieldWideFace.x = strataLift - fieldHeight;
  fieldWideFace.y = fieldVariationAt(vec2(strataLift * 0.045, 13.0), vec2(0.0));
} else if (wideReach < ${(nearGround.fineHandover[1] * 1.5).toFixed(1)}) {
  fieldWideSheer = vec4(fieldFineAt(${wideGrit}), fieldMiddleAt(${wideSpeckle}), 0.0, 0.0);
  if (fieldRoadDistance < ${(vergeReach + 2).toFixed(1)}) fieldWideFace.xy = vec2(fieldBroadAt(${wideDirt}), fieldBroadAt(${wideApron}));
}
if (fieldRoadDistance < ${nearGround.bankReach.toFixed(1)}) {
  fieldWideFace.z = fieldVariationAt(${shifted(0.06, 7, 29)}, ${along(0.06)});
  fieldWideFace.w = fieldVariationAt(${shifted(cutLook.mossScale, 11, 43)}, ${along(cutLook.mossScale)});
  fieldWideCover.w = fieldBroadAt(${wideBank});
}`

function sheerHanded(near: string, place: string) {
  return `(sheerAway > 0.0 ? mix(${near}, sheerOn(sheerPoint, ${place}, sheerSide), sheerAway) : ${near})`
}

function handedOver(near: string, exact: string) {
  return `(fieldAway > 0.0 ? mix(${near}, ${exact}, fieldAway) : ${near})`
}

function finelyHanded(near: string, exact: string) {
  return `mix(${near}, fieldLate > 0.0 ? ${exact} : 0.0, fieldLate)`
}

function regained(near: string, octave: string, share: string) {
  return `(${near} + (${share} > 0.0 ? ${octave} * ${share} : 0.0))`
}

function bothSides(front: string, flank: string, share: string) {
  return `(${share} <= 0.0 ? ${front} : ${share} >= 1.0 ? ${flank} : mix(${front}, ${flank}, ${share}))`
}

function kept(part: 'Grain' | 'Coarse' | 'Middle' | 'Fine', place: string, from: number) {
  return `field${part}Kept(${place}, ${from.toFixed(3)})`
}

function detailKept(uv: string, from: number) {
  return `fieldDetailKept(fieldDetailMap, ${uv}, ${from.toFixed(3)}, ${groundSettle.detailMean.toFixed(4)})`
}

function stoneKept(uv: string, from: number, mean: number) {
  return `stoneKept(${uv}, ${from.toFixed(3)}, ${mean.toFixed(4)})`
}

function fieldUniforms(rock: ReturnType<typeof loadRockSurface>) {
  return {
    fieldNoiseMap: { value: meadowNoiseTexture() },
    fieldDetailMap: { value: loadGroundDetail() },
    fieldDetail: { value: 1 },
    fieldFarBump: { value: 1 },
    fieldVeil: { value: 0 },
    fieldThin: { value: 0 },
    fieldMurk: { value: 0 },
    fieldNight: { value: 0 },
    fieldCrag: { value: 0 },
    fieldDryGrass: { value: new THREE.Color() },
    fieldDryness: { value: 0 },
    fieldPatchwork: { value: 0 },
    fieldPatchGrit: { value: 0 },
    fieldMeadowShade: { value: new THREE.Color() },
    fieldUndergrowth: { value: 0 },
    fieldRock: { value: new THREE.Color() },
    fieldSoil: { value: new THREE.Color() },
    fieldGravel: { value: new THREE.Color() },
    fieldScrubTint: { value: new THREE.Color() },
    fieldBreakup: { value: 1 },
    fieldSand: { value: 0 },
    fieldSheer: { value: sheerSlope() },
    fieldFrost: { value: 0 },
    fieldSnowLine: { value: noSnowLine },
    fieldThaw: { value: new THREE.Color() },
    fieldFoam: { value: shoreFoam.open },
    fieldRockMap: { value: rock.normal },
    fieldRockColorMap: { value: rock.albedo },
    fieldRockLayers: { value: 2 },
    fieldStoneMap: { value: null as THREE.Texture | null },
    ...moorUniforms(),
  }
}

export class MeadowMaterial extends THREE.MeshStandardMaterial {
  rock: ReturnType<typeof loadRockSurface>
  fieldUniforms: ReturnType<typeof fieldUniforms>
  corridorSpan = { value: new THREE.Vector2(1, 0) }
  private open: boolean
  private land: { landscape: Landscape; season: Season; worn: MeadowMaterial[] }
  constructor(
    texture: THREE.Texture,
    settings: Settings,
    software: boolean,
    corridor?: MeadowMaterial,
  ) {
    super({
      map: texture,
      bumpMap: software ? null : texture,
      bumpScale: 0.02,
      vertexColors: true,
      roughness: 1,
    })
    this.open = corridor !== undefined
    this.land = corridor?.land ?? {
      landscape: settings.landscape,
      season: settings.season,
      worn: [],
    }
    this.land.worn.push(this)
    this.rock = corridor?.rock ?? loadRockSurface()
    this.fieldUniforms = corridor?.fieldUniforms ?? fieldUniforms(this.rock)
    if (software) this.defines = { ...this.defines, FIELD_PLAIN: '' }
    if (this.open) this.defines = { ...this.defines, FIELD_OPEN: '' }
    this.normalMap = software ? null : this.fieldUniforms.fieldRockMap.value
    this.fieldUniforms.fieldRockLayers.value = software ? 1 : 2
    this.fieldUniforms.fieldDetail.value = software ? 0 : 1
    this.setAppearance(settings)
    this.onBeforeCompile = (shader) => {
      this.write(shader)
      this.dress(shader, software)
      chooseBlocks(shader, groundBlocks(this.land.landscape, software, this.land.season))
    }
  }
  dress(shader: { fragmentShader: string }, software = false) {
    const { landscape } = this.land
    dressCanyon(landscape, shader)
    if (landscape === 'desert') desertGround(shader)
    dressFjord(landscape, shader, software)
    if (moorTones(this.land)) moorGround(shader)
  }
  write(shader: THREE.WebGLProgramParametersWithUniforms) {
    Object.assign(shader.uniforms, this.fieldUniforms, {
      corridorSpan: this.corridorSpan,
      farGround,
      originSteps,
    })
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute float roadDistance;
attribute float groveCover;
attribute float bankHeight;
#ifdef FIELD_OPEN
attribute float corridorOffset;
varying float fieldCorridorOffset;
${farGroundShader}
#endif
varying vec2 fieldPosition;
varying vec3 fieldNormal;
varying float fieldHeight;
varying float fieldBankHeight;
centroid varying float fieldRoadDistance;
centroid varying float fieldGroveCover;
centroid varying float fieldSlope;
${wideVaryings}
uniform sampler2D fieldNoiseMap;
uniform float fieldSand;
uniform float fieldSheer;
uniform float fieldFrost;
uniform float fieldSnowLine;
uniform float fieldUndergrowth;
${fieldNoiseShader}
${fieldPartsShader}
${sheerRead}`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
fieldPosition = (modelMatrix * vec4(position, 1.0)).xz;
fieldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
fieldHeight = (modelMatrix * vec4(position, 1.0)).y;
fieldBankHeight = bankHeight;
fieldRoadDistance = roadDistance;
fieldGroveCover = groveCover;
fieldSlope = clamp((1.0 - abs(fieldNormal.y)) * 2.0, 0.0, 1.0);
${wideVertex}
#ifdef FIELD_OPEN
fieldCorridorOffset = corridorOffset;
transformed.y -= farSunk(vec3(fieldPosition.x, fieldHeight, fieldPosition.y));
#endif`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec2 fieldPosition;
varying vec3 fieldNormal;
varying float fieldHeight;
varying float fieldBankHeight;
centroid varying float fieldRoadDistance;
centroid varying float fieldGroveCover;
centroid varying float fieldSlope;
${wideVaryings}
#ifdef FIELD_OPEN
varying float fieldCorridorOffset;
uniform vec2 corridorSpan;
#endif
uniform vec3 fieldDryGrass;
uniform float fieldDryness;
uniform float fieldPatchwork;
uniform float fieldPatchGrit;
uniform vec3 fieldMeadowShade;
uniform float fieldUndergrowth;
uniform vec3 fieldRock;
uniform vec3 fieldSoil;
uniform vec3 fieldGravel;
uniform vec3 fieldScrubTint;
uniform float fieldBreakup;
uniform float fieldSand;
uniform float fieldSheer;
uniform float fieldFrost;
uniform float fieldVeil;
uniform float fieldThin;
uniform float fieldMurk;
uniform float fieldNight;
uniform float fieldCrag;
uniform float fieldSnowLine;
uniform vec3 fieldThaw;
uniform float fieldFoam;
uniform sampler2D fieldRockMap;
uniform sampler2D fieldRockColorMap;
uniform float fieldRockLayers;
${meadowNoise}
${fieldPartsShader}
${fieldKeptShader}
${sheerRead}
float sheerOn(vec3 point, vec2 scale, vec2 offset, float side) {
  float value = 0.0;
  if (side > 0.0) value += sheerAt(point.zy * scale + offset, vec2(scale.x, 0.0)) * side;
  if (side < 1.0) value += sheerAt(point.xy * scale + offset, vec2(0.0)) * (1.0 - side);
  return value;
}
float pow5(float x) { return pow4(x) * x; }
${slightTilts()}
float farReliefAt(vec2 p, vec2 perMetre, float from) {
  return fieldBroadAt(p, perMetre) + fieldFineKept(p, perMetre, from);
}
uniform sampler2D fieldStoneMap;
float stoneAt(vec2 uv) {
  return clamp(texture2D(fieldStoneMap, uv).g * ${(1 / stoneMean / 2).toFixed(3)}, 0.0, 1.0);
}
float stoneKept(vec2 uv, float from, float mean) {
  float kept = fieldKept(fieldSharp, from);
  return kept > 0.0 ? mix(mean, stoneAt(uv), kept) : mean;
}
float fieldRockFar = 0.0;
vec3 rockMapAt(sampler2D surfaceMap, vec2 uv, vec2 perMetre, vec3 mean, float from) {
  float gone = fieldRockLayers > 1.0 ? fieldRockFar * (1.0 - fieldKept(fieldSharp, from)) : 0.0;
  vec3 surface = gone < 1.0 ? mix(texture2D(surfaceMap, uv + originCarry(perMetre)).rgb, mean, gone) : mean;
  if (fieldRockLayers > 1.0) {
    float close = fieldKept(fieldSharp, ${groundSettle.rockClose.toFixed(3)});
    if (fieldRockFar < 1.0) surface = mix(surface, close > 0.0 ? mix(mean, texture2D(surfaceMap, uv * 2.13 + vec2(0.27, 0.69) + originCarry(perMetre * 2.13)).rgb, close) : mean, 0.35 * (1.0 - fieldRockFar));
    if (fieldRockFar > 0.0) surface = mix(surface, texture2D(surfaceMap, uv * ${rockFacing.farScale.toFixed(2)} + vec2(0.61, 0.13) + originCarry(perMetre * ${rockFacing.farScale.toFixed(2)})).rgb, ${rockFacing.farShare.toFixed(2)} * fieldRockFar);
  }
  return surface;
}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
#ifdef FIELD_OPEN
if (abs(gl_FragCoord.w - ${(0.5 / nearestSight).toFixed(1)}) > ${(0.5 / nearestSight).toFixed(1)} || abs(fieldCorridorOffset) < ${(groundLayout.reach - openLayout.overlap).toFixed(1)} && -fieldPosition.y > corridorSpan.x && -fieldPosition.y < corridorSpan.y) discard;
#endif
float fieldReach = length(vViewPosition);
float fieldAway = ${smoothed(nearGround.handover, 'fieldReach')};
float fieldOut = ${smoothed(nearGround.broadHandover, 'fieldReach')};
vec3 footPlace = vec3(fieldPosition.x, fieldHeight, fieldPosition.y);
vec3 footAcross = dFdx(footPlace);
vec3 footDown = dFdy(footPlace);
float footLeast = fieldReach * ${groundSettle.pixel.toFixed(4)};
vec2 flats = vec2(dot(footAcross.xz, footAcross.xz), dot(footDown.xz, footDown.xz));
vec2 spans = flats + vec2(footAcross.y * footAcross.y, footDown.y * footDown.y);
fieldFoot = max(footLeast, sqrt(max(flats.x, flats.y)));
fieldSharp = max(footLeast, sqrt(max(min(spans.x, spans.y), max(spans.x, spans.y) / 64.0)));
float fieldLate = fieldSheer < 1.0 ? 1.0 : ${smoothed(nearGround.fineHandover, 'fieldReach')};
float fieldVariationFine = ${kept('Fine', wideVariation, groundSettle.variation)};
float fieldVariation = ${regained('fieldWideNear.x', kept('Middle', wideVariation, groundSettle.variationMiddle), 'fieldOut')} + fieldVariationFine;
float fieldDrift = fieldWideBroad.x;
float rockBlend = smoothstep(0.15, 0.54, fieldSlope + (fieldDrift - 0.5)*0.18) * smoothstep(0.14, 0.56, fieldVariation);
rockBlend = max(rockBlend,smoothstep(0.37,0.69,fieldSlope));
float cutFace = smoothstep(0.06, 0.32, fieldSlope)
  * (1.0 - smoothstep(6.0, 13.0, fieldRoadDistance))
  * smoothstep(0.15, 1.8, fieldBankHeight);
float bankPatch = 0.0;
float cutSoft = 1.0 - smoothstep(0.3, 0.75, fieldSlope);
float grassPocket = 0.0;
if (cutFace > 0.0) {
  bankPatch = ${handedOver('fieldWideCover.w', `fieldBroadAt(${wideBank})`)} + ${kept('Fine', wideBank, 5)};
  grassPocket = cutSoft * smoothstep(0.25, 0.55, bankPatch);
  cutFace *= 1.0 - grassPocket * 0.88;
}
rockBlend = max(rockBlend, cutFace);
float sheerFace = 0.0;
float sheerAway = ${smoothed(nearGround.sheerHandover, 'fieldReach')};
float sheerFar = 0.0;
if (fieldSheer < 1.0) {
  float sheerDistant = smoothstep(${sheerLook.near.toFixed(1)}, ${sheerLook.far.toFixed(1)}, fieldReach);
  float sheerEdge = fieldSheer - ${sheerLook.farDrop.toFixed(2)} * sheerDistant;
  float sheerRagged = ${sheerLook.rag.toFixed(2)} * (1.0 - sheerDistant);
  float sheerFoot = sheerEdge - ${sheerLook.soft.toFixed(2)};
  float sheerRag = 0.0;
  if (fieldSlope > sheerFoot - sheerRagged * ${sheerLook.ragReach.toFixed(2)} && fieldSlope < sheerEdge + sheerRagged * ${sheerLook.ragReach.toFixed(2)}) {
    sheerRag = clamp((sheerAway > 0.0 ? mix(fieldWideSheer.w, fieldBroadAt(${wideRag}), sheerAway) : fieldWideSheer.w) + ${kept('Fine', wideRag, groundSettle.rag)} - 0.5, -${sheerLook.ragReach.toFixed(2)}, ${sheerLook.ragReach.toFixed(2)});
  }
  sheerFace = smoothstep(sheerFoot, sheerEdge, fieldSlope + sheerRag * sheerRagged);
  sheerFar = sheerFace * sheerDistant;
  rockBlend = max(rockBlend, sheerFace);
}
bool fieldSnowy = fieldFrost > 0.0 || fieldSnowLine < ${noSnowLine.toFixed(1)} && fieldHeight > fieldSnowLine - 30.0;
bool fieldBuried = fieldFrost >= 0.001 && rockBlend <= 0.0;
vec3 rockWeights = rockBlend > 0.0 ? pow(abs(normalize(fieldNormal)), vec3(${rockFacing.sharpness.toFixed(1)})) : vec3(0.0, 1.0, 0.0);
if (rockBlend > 0.0) rockWeights /= dot(rockWeights, vec3(1.0));
vec3 sheerPoint = vec3(fieldPosition.x, fieldHeight, fieldPosition.y);
float sheerSide = ${sheerTurn('rockWeights.x')};
float sheerFine = 1.0 - smoothstep(${sheerLook.fineNear.toFixed(1)}, ${sheerLook.fineFar.toFixed(1)}, fieldReach);
float sheerGully = 0.0;
float sheerTuft = 0.5;
float sheerClump = 0.5;
float sheerGreen = 0.0;
if (sheerFace > 0.0) {
  float sheerSeep = sheerFine > 0.0 ? ${sheerHanded('fieldWideSheer.x', 'vec2(0.07, 0.006), vec2(57.0, 23.0)')} : 0.5;
  float sheerChannel = mix(fieldWideChannel, fieldWideSheer.z, sheerSide);
  if (fieldOut > 0.0) sheerChannel = mix(sheerChannel, sheerOn(sheerPoint, vec2(${sheerLook.channel.map((value) => value.toFixed(4)).join(', ')}), vec2(29.0, 47.0), sheerSide), fieldOut);
  sheerGully = max(smoothstep(0.56, 0.78, sheerSeep) * sheerFine, smoothstep(0.5, 0.74, sheerChannel) * ${(sheerLook.channelDepth / sheerLook.gully).toFixed(2)});
  float sheerLow = (1.0 - smoothstep(${(sheerLook.green - 80).toFixed(1)}, ${sheerLook.green.toFixed(1)}, fieldHeight)) * (1.0 - fieldFrost);
  if (sheerFine > 0.0) sheerClump = mix(0.5, sheerOn(sheerPoint, vec2(0.4), vec2(3.0, 41.0), sheerSide), sheerFine);
  if (sheerLow > 0.0 || fieldFrost > 0.0) sheerTuft = sheerOn(sheerPoint, vec2(0.09), vec2(71.0, 5.0), sheerSide) * 0.7 + sheerClump * 0.3;
  sheerGreen = smoothstep(0.52, 0.64, sheerTuft + sheerGully * 0.25) * mix(${sheerLook.cliffGreen.toFixed(2)}, 1.0, 1.0 - smoothstep(0.86, 1.0, fieldSlope)) * sheerLow;
}
float earthBlend = cutFace * cutSoft * bankPatch;
float cutRock = cutFace * (1.0 - sheerFace) * (1.0 - earthBlend) * (1.0 - smoothstep(${cutLook.detail[0].toFixed(1)}, ${cutLook.detail[1].toFixed(1)}, fieldReach));
float cutMoss = 0.0;
vec3 cutLayers = vec3(1.0);
if (cutRock > 0.0) {
  float cutUp = smoothstep(${cutLook.mossUp[0].toFixed(2)}, ${cutLook.mossUp[1].toFixed(2)}, normalize(fieldNormal).y);
  float cutMossy = fieldWideFace.w * 0.7 + cutUp * 0.45;
  float cutGreen = smoothstep(${cutLook.green[0].toFixed(2)}, ${cutLook.green[1].toFixed(2)}, 1.0 - max(fieldRock.r * ${cutLook.olive[0].toFixed(1)}, fieldRock.b * ${cutLook.olive[1].toFixed(1)}) / max(fieldRock.g, 0.001));
  float cutBare = 1.0 - max(max(cutGreen, grassPocket), max(smoothstep(0.0, ${cutLook.earth.toFixed(2)}, earthBlend), smoothstep(0.55, 0.75, cutMossy)));
  float cutGaps = 0.0;
  if (cutBare > 0.0) {
    float cutLift = fieldHeight + (fieldWideFace.z - 0.5) * ${cutLook.warp.toFixed(2)} + fieldPosition.x * ${cutLook.dip.toFixed(3)};
    float cutCourse = cutLift / ${cutLook.bed.toFixed(2)};
    float cutIndex = floor(cutCourse);
    float cutInside = fract(cutCourse);
    float cutHash = fract(sin(cutIndex * 12.9898 + 4.1) * 43758.5453);
    float cutFade = 1.0 - smoothstep(0.25, 0.8, fwidth(cutCourse));
    float cutParting = 1.0 - smoothstep(0.0, ${cutLook.parting.toFixed(2)}, cutInside);
    float cutLip = smoothstep(1.0 - ${cutLook.lip.toFixed(2)}, 1.0, cutInside);
    vec2 cutAlong = vec2((fieldPosition.x + fieldPosition.y) * ${cutLook.joint.toFixed(2)}, cutIndex * 1.37 + cutHash * 5.0);
    float cutJointNoise = cutHash >= 0.35 && cutFade > 0.0 ? fieldVariationAt(cutAlong, vec2(${cutLook.joint.toFixed(2)}, 0.0)) : 0.0;
    float cutJoint = (1.0 - smoothstep(0.0, ${cutLook.jointWidth.toFixed(3)}, abs(cutJointNoise - 0.5))) * cutFade;
    vec3 cutTint = mix(vec3(${strataLook.cool}), vec3(${strataLook.warm}), cutHash * 0.6 + fieldDrift * 0.4) * (0.9 + cutHash * 0.2);
    vec3 cutShade = cutTint * (1.0 - ${cutLook.partingShade.toFixed(2)} * cutParting) * (1.0 - ${cutLook.jointShade.toFixed(2)} * cutJoint) * (1.0 + ${cutLook.under.toFixed(2)} * cutLip);
    cutLayers = mix(vec3(1.0), cutShade, cutRock * cutFade * cutBare);
    cutGaps = (cutParting + cutJoint) * cutBare;
  }
  cutMoss = smoothstep(0.55, 0.75, cutMossy + cutGaps * 0.2) * (1.0 - fieldFrost) * cutRock;
}
bool fieldMossy = sheerGreen > 0.0 || cutMoss > 0.0;
bool fieldSeen = rockBlend < 1.0 || fieldMossy;
bool fieldCovered = fieldBuried || !fieldSeen;
float dryBlend = smoothstep(0.35, 0.7, fieldVariation) * fieldDryness;
diffuseColor.rgb = mix(diffuseColor.rgb, fieldDryGrass * sampledDiffuseColor.rgb, dryBlend);
float fieldMeadowOut = fieldSeen ? fieldAway : 0.0;
diffuseColor.rgb *= mix(vec3(1.0), fieldMeadowShade, smoothstep(0.28, 0.68, ${regained('fieldWideNear.y', kept('Fine', wideMeadow, groundSettle.meadow), 'fieldMeadowOut')}));
diffuseColor.rgb *= 0.78 + fieldVariation * 0.4;
float fieldClose = (1.0 - smoothstep(18.0, 80.0, fieldReach)) * fieldDetail;
float fieldFar = smoothstep(30.0, 90.0, fieldReach) * (1.0 - smoothstep(260.0, 520.0, fieldReach)) * fieldDetail;
#ifndef FIELD_PLAIN
float fieldGrain = ${groundSettle.detailMean.toFixed(4)};
if (fieldClose > 0.0 && !fieldCovered) {
  fieldGrain = texture2D(fieldDetailMap, fieldPosition * 0.42 + originCarry(vec2(0.0, 0.42))).g * 0.6 + texture2D(fieldDetailMap, fieldPosition * 0.11 + vec2(0.37, 0.61) + originCarry(vec2(0.0, 0.11))).g * 0.4;
  diffuseColor.rgb *= mix(1.0, 0.45 + fieldGrain * 1.1, fieldClose * 0.75);
}
if (fieldFar > 0.0 && !fieldCovered) {
  diffuseColor.rgb *= mix(1.0, 0.62 + ${detailKept('fieldPosition * 0.031 + vec2(0.13, 0.71) + originCarry(vec2(0.0, 0.031))', groundSettle.far)} * 0.76, fieldFar * 0.6);
}
#endif
diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift);
if (!fieldCovered) diffuseColor.rgb *= 0.93 + (${handedOver('fieldWideRock.z', kept('Coarse', wideSpeckle, groundSettle.speckle[0]))} + ${finelyHanded('fieldWideSheer.y', kept('Middle', wideSpeckle, groundSettle.speckle[1]))} + ${kept('Fine', wideSpeckle, groundSettle.speckle[2])}) * 0.14;
float fieldLush = smoothstep(0.3, 0.7, fieldWideBroad.y);
diffuseColor.rgb *= mix(vec3(1.08, 0.98, 0.8), vec3(0.9, 1.0, 0.93), fieldLush);
float fieldAfar = smoothstep(${meadowSpread.afar[0].toFixed(1)}, ${meadowSpread.afar[1].toFixed(1)}, fieldReach);
float fieldHill = smoothstep(0.06, 0.34, fieldSlope) * 0.7 + smoothstep(25.0, 160.0, fieldHeight) * 0.3;
float fieldMacro = ${regained('fieldWideNear.z', kept('Fine', wideMacro, groundSettle.macro), 'fieldMeadowOut')};
diffuseColor.rgb *= mix(vec3(1.0), mix(${vector(meadowSpread.damp)}, ${vector(meadowSpread.parched)}, fieldMacro), ${meadowSpread.near.toFixed(2)} + fieldAfar * ${meadowSpread.far.toFixed(2)});
diffuseColor.rgb *= mix(vec3(1.0), ${vector(meadowSpread.olive)}, fieldHill * ${meadowSpread.hill.toFixed(2)} * (1.0 - fieldFrost) * (1.0 - fieldSand));
float fieldSward = 1.0 - fieldFrost;
float fieldScree = 0.0;
float sandRelief = 0.0;
#ifndef FIELD_PLAIN
bool fieldFolded = fieldSeen || sheerFace < 1.0 && fieldReach > ${rockFacing.farFrom.toFixed(1)};
float fieldPatch = 1.0 - fieldDrift;
float fieldClump = fieldWideBroad.w * 0.6
  + (fieldFolded ? ${kept('Grain', 'fieldPosition * 0.23 + vec2(31.0, 7.0), vec2(0.0, 0.23)', groundSettle.clump)} : 0.5) * 0.4;
float fieldHearth = fieldFolded ? ${handedOver('fieldWideRock.x', kept('Grain', wideHearth, groundSettle.hearth))} : 0.5;
float fieldFold = fieldFolded && fieldReach > ${rockFacing.farFrom.toFixed(1)} ? ${kept('Grain', 'fieldPosition*0.47+fieldHearth*1.7,vec2(0.0,0.47)', groundSettle.fold)} : 0.5;
float middleGround=smoothstep(30.0,105.0,fieldReach)*(1.0-smoothstep(520.0,1100.0,fieldReach));
if (middleGround > 0.0) {
float fieldRough = smoothstep(0.38,0.74,fieldHearth*0.51+fieldClump*0.24+fieldFold*0.25);
diffuseColor.rgb *= mix(vec3(1.0),mix(vec3(0.64,0.67,0.61),vec3(1.21,1.14,1.03),fieldRough),middleGround);
}
float fieldScrub = smoothstep(0.5, 0.6, fieldPatch * 0.5 + fieldClump * 0.4 + fieldVariation * 0.1);
diffuseColor.rgb *= mix(vec3(1.0), fieldScrubTint, fieldScrub * fieldBreakup);
float fieldStraw = smoothstep(0.52, 0.64, fieldDrift * 0.45 + fieldClump * 0.4 + (1.0 - fieldVariation) * 0.15);
if (fieldStraw > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, fieldDryGrass * sampledDiffuseColor.rgb * 0.92, fieldStraw * (0.2 + fieldDryness * 0.5) * fieldBreakup);
float fieldAltitude = smoothstep(30.0, 150.0, fieldHeight + (fieldPatch - 0.5) * 60.0);
if (fieldAltitude > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldDryGrass, fieldSoil, 0.35) * sampledDiffuseColor.rgb * 0.85, fieldAltitude * 0.4 * fieldBreakup);
if (fieldSlope > 0.1 && fieldSlope < 0.6 && fieldPatch > 0.5) {
float fieldStep = fieldHeight * 5.5 + fieldClump * 7.0;
float fieldTerrace = smoothstep(0.55, 0.95, sin(fieldStep) * 0.5 + 0.5)
  * smoothstep(0.1, 0.22, fieldSlope) * (1.0 - smoothstep(0.45, 0.6, fieldSlope))
  * (1.0 - smoothstep(0.6, 1.6, fwidth(fieldStep))) * smoothstep(0.5, 0.64, fieldPatch);
diffuseColor.rgb *= 1.0 - fieldTerrace * 0.12 * fieldBreakup;
}
if (fieldSlope > 0.2) {
float fieldLoose = clamp((fieldClump * 0.6 + fieldPatch * 0.4 - 0.5) * 2.4 + 0.5, 0.0, 1.0);
fieldScree = smoothstep(0.0, 0.12, fieldSlope - mix(0.56, 0.2, fieldLoose)) * fieldBreakup;
}
#endif
float fieldWorn = fieldWideBroad.z * 0.72
  + (fieldSlope < 0.42 || fieldSnowy ? ${regained('fieldWideNear.w', kept('Middle', wideGrit, groundSettle.gritMiddle), 'fieldOut')} + ${finelyHanded('fieldWideSheer.x', kept('Fine', wideGrit, groundSettle.grit))} : fieldWideNear.w + 0.06) * 0.28;
float fieldBare = smoothstep(0.6, 0.74, fieldWorn) * (1.0 - smoothstep(0.18, 0.42, fieldSlope)) * (1.0 - fieldLush * 0.6);
if (fieldBare > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * 1.15, fieldBare * 0.72);
if (fieldPatchwork > 0.0) {
  float patchBroad = fieldOut > 0.0 ? mix(fieldWideBroad.w, fieldGrainAt(fieldPosition * 0.011, ${along(0.011)}), fieldOut) : fieldWideBroad.w;
  float patchFine = patchBroad * ${patchwork.broad.toFixed(2)} + fieldVariationFine * ${(patchDetail / fineWeight).toFixed(4)} + ${((1 - patchwork.broad - patchDetail) / 2).toFixed(4)};
  float patchMix = fieldMacro * 0.4 + fieldDrift * 0.2 + patchFine * 0.4;
  float patchDry = smoothstep(${patchwork.dry[0].toFixed(2)}, ${patchwork.dry[1].toFixed(2)}, patchMix) * (1.0 - fieldFrost);
  float patchLush = 1.0 - smoothstep(${patchwork.lush[0].toFixed(2)}, ${patchwork.lush[1].toFixed(2)}, patchMix);
  float patchEarth = smoothstep(${patchwork.earth[0].toFixed(2)}, ${patchwork.earth[1].toFixed(2)}, patchFine + (fieldWorn - 0.5) * 0.5) * (1.0 - smoothstep(0.25, 0.5, fieldSlope)) * (1.0 - fieldFrost);
  vec3 patchTone = mix(fieldDryGrass, fieldSoil, patchEarth) * sampledDiffuseColor.rgb * (${(1 - patchwork.grain / 2).toFixed(2)} + patchFine * ${patchwork.grain.toFixed(2)});
  diffuseColor.rgb = mix(diffuseColor.rgb, patchTone, max(patchDry, patchEarth) * fieldPatchwork);
  diffuseColor.rgb *= mix(vec3(1.0), ${vector(patchwork.lushTint)}, patchLush * fieldPatchwork);
  fieldSward *= 1.0 - patchEarth * fieldPatchwork;
#ifndef FIELD_PLAIN
  if (fieldClose * fieldPatchGrit > 0.0) {
    float patchGrit = clamp(0.5 + (fieldGrain - ${groundSettle.detailMean.toFixed(4)}) * ${patchwork.gritGain.toFixed(2)}, 0.0, 1.0);
    float patchGritShare = fieldClose * fieldPatchwork * fieldPatchGrit;
    diffuseColor.rgb *= mix(1.0, ${(1 - patchwork.grit / 2).toFixed(2)} + patchGrit * ${patchwork.grit.toFixed(2)}, patchGritShare);
    sandRelief += patchGrit * patchGritShare * ${patchwork.gritRelief.toFixed(2)};
  }
#endif
}
#ifndef FIELD_PLAIN
if (fieldSand > 0.0) {
  float sandNear = 1.0 - smoothstep(${sandLook.rippleNear.toFixed(1)}, ${sandLook.rippleFar.toFixed(1)}, fieldReach);
  float sandOpen = sandNear * (1.0 - fieldScrub) * (1.0 - smoothstep(0.2, 0.45, fieldSlope)) * fieldSand;
  if (sandOpen > 0.0) {
    float sandPhase = dot(fieldPosition, vec2(0.8, 0.6)) * ${sandLook.rippleFrequency.toFixed(1)} + originPhase(0.6 * ${sandLook.rippleFrequency.toFixed(1)})
      + fieldVariationAt(fieldPosition * 9.0 + vec2(3.0, 77.0), vec2(0.0, 9.0)) * 6.0 + fieldClump * 9.0;
    sandOpen *= 1.0 - smoothstep(0.5, 1.8, fwidth(sandPhase));
    float sandCrest = sin(sandPhase) * 0.5 + 0.5;
    sandRelief = sandCrest * sandCrest * sandOpen;
    diffuseColor.rgb *= 1.0 - (1.0 - sandCrest) * sandOpen * 0.09;
  }
  float sandLee = dot(normalize(fieldNormal.xz + vec2(1e-4)), vec2(0.8, 0.6)) * smoothstep(0.02, 0.2, fieldSlope);
  diffuseColor.rgb *= 1.0 + sandLee * 0.07 * fieldSand;
  float sandLitter = fieldScrub * (1.0 - smoothstep(60.0, 240.0, fieldReach)) * fieldSand;
  if (sandLitter > 0.0) diffuseColor.rgb *= mix(1.0, 0.55 + stoneAt(fieldPosition * 0.13 + originCarry(vec2(0.0, 0.13))) * 0.9, sandLitter * 0.85);
  float sandDrift = smoothstep(0.42, 0.68, fieldWideCover.x);
  diffuseColor.rgb *= mix(vec3(0.93, 0.91, 0.88), vec3(1.07, 1.05, 1.0), sandDrift) * fieldSand + (1.0 - fieldSand);
}
if (fieldScree > 0.0 && !fieldCovered) {
  float screeGrain = ${detailKept('fieldPosition * 0.19 + vec2(0.71, 0.23) + originCarry(vec2(0.0, 0.19))', groundSettle.scree)};
  float screeStone = ${kept('Grain', 'fieldPosition * 2.9 + vec2(3.0, 41.0), vec2(0.0, 2.9)', groundSettle.screeStone)};
  float screeNear = 1.0 - ${smoothed(groundSettle.rubble, 'fieldReach')};
  float screeRubble = screeNear > 0.0 ? mix(0.5, ${stoneKept('fieldPosition * 0.07 + originCarry(vec2(0.0, 0.07))', groundSettle.screeRubble, 0.5)}, screeNear) : 0.5;
  vec3 screeTone = mix(fieldSoil, fieldRock, smoothstep(0.35, 0.75, screeStone) * 0.6) * sampledDiffuseColor.rgb * (0.5 + screeGrain * 0.45 + screeRubble * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, screeTone, fieldScree * (0.45 + screeGrain * 0.5));
}
#endif
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.87 - fieldHill * ${meadowSpread.grey.toFixed(2)} - fieldAfar * ${meadowSpread.hazed.toFixed(2)});
fieldSward *= (1.0 - fieldBare * 0.72) * (1.0 - fieldScree) * (1.0 - fieldSand);
vec3 sheerGround = diffuseColor.rgb;
vec3 rockAxes = max(rockWeights - ${nearGround.axis.toFixed(2)}, vec3(0.0));
if (rockBlend > 0.0) rockAxes /= dot(rockAxes, vec3(1.0));
vec2 rockUvX = vec2(0.0);
vec2 rockUvY = vec2(0.0);
vec2 rockUvZ = vec2(0.0);
vec2 rockRateX = vec2(1.0 / 3.6, 0.0);
const vec2 rockRateY = vec2(0.0, 1.0 / 3.6);
const vec2 rockRateZ = vec2(0.0);
if (rockBlend > 0.0) {
  fieldRockFar = smoothstep(${rockFacing.farFrom.toFixed(1)}, ${rockFacing.farTo.toFixed(1)}, fieldReach);
  float rockGrain = ${groundSettle.grain.map((from, at) => kept((['Coarse', 'Middle', 'Fine'] as const)[at] ?? 'Fine', 'fieldPosition * 80.0, vec2(0.0, 80.0)', from)).join(' + ')};
  float rockWarp = sheerFar >= ${sheerLook.bare.toFixed(3)} ? 0.0 : (${regained('fieldWideRock.w', kept('Middle', wideWarp, groundSettle.warp[0]), 'fieldAway')} + ${kept('Fine', wideWarp, groundSettle.warp[1])} - 0.5) * 0.2;
  rockUvX = vec2(fieldPosition.y, fieldHeight) / 3.6 + rockWarp;
  rockUvY = fieldPosition / 3.6 + rockWarp;
  rockUvZ = vec2(fieldPosition.x, fieldHeight) / 3.6 + rockWarp;
  if (fieldSheer < 1.0 && sheerFar < ${sheerLook.bare.toFixed(3)}) {
    float sheerDip = fieldHeight * ${sheerLook.dip.toFixed(2)};
    float sheerFoldX = sheerDip;
    float sheerFoldZ = sheerDip;
    if (rockAxes.x > 0.0) sheerFoldX += (sheerAt(sheerPoint.zy * 0.02 + vec2(91.0, 7.0), vec2(0.02, 0.0)) - 0.5) * ${sheerLook.fold.toFixed(1)};
    if (rockAxes.z > 0.0) sheerFoldZ += (sheerAt(sheerPoint.xy * 0.02 + vec2(91.0, 7.0), vec2(0.0)) - 0.5) * ${sheerLook.fold.toFixed(1)};
    rockUvX = vec2(fieldHeight, fieldPosition.y + sheerFoldX) / 3.6 + rockWarp;
    rockRateX = vec2(0.0, 1.0 / 3.6);
    rockUvZ = vec2(fieldHeight, fieldPosition.x + sheerFoldZ) / 3.6 + rockWarp;
  }
  vec3 rockAlbedo = vec3(0.2314, 0.1465, 0.0838);
  if (sheerFar < ${sheerLook.bare.toFixed(3)}) {
    const vec3 rockMean = ${vector(groundSettle.rockMean)};
    vec3 rockTexture = vec3(0.0);
    if (rockAxes.x > 0.0) rockTexture += rockMapAt(fieldRockColorMap, rockUvX, rockRateX, rockMean, ${groundSettle.rockColour.toFixed(3)}) * rockAxes.x;
    if (rockAxes.y > 0.0) rockTexture += rockMapAt(fieldRockColorMap, rockUvY, rockRateY, rockMean, ${groundSettle.rockColour.toFixed(3)}) * rockAxes.y;
    if (rockAxes.z > 0.0) rockTexture += rockMapAt(fieldRockColorMap, rockUvZ, rockRateZ, rockMean, ${groundSettle.rockColour.toFixed(3)}) * rockAxes.z;
    rockAlbedo = mix(rockTexture, rockAlbedo, sheerFar);
  }
  vec3 rockColor = mix(fieldRock, fieldSoil, earthBlend) * rockAlbedo / vec3(0.2314, 0.1465, 0.0838) * (0.8 + rockGrain * 0.2);
  float fault=${handedOver('fieldWideRock.y', `fieldGrainAt(${wideFault})`)};
  float bedding = fieldHeight * 0.26 + fieldPosition.x * 0.052 + fieldPosition.y * 0.036 + originPhase(0.036) + fieldVariation * 4.0 + rockGrain * 0.7 + fault*6.3;
  float shale = smoothstep(0.38,0.91,sin(bedding)+0.18*sin(bedding*3.0))*(1.0-smoothstep(0.35,1.55,fwidth(bedding)));
  rockColor *= mix(vec3(0.72,0.77,0.81), vec3(1.14,1.07,0.97),fieldDrift) * (0.78+mix(fault,0.5,sheerFace)*0.44-0.11*shale);
#ifndef FIELD_PLAIN
  float faceWeight=fieldRockFar*smoothstep(0.08,0.48,fieldSlope)*(1.0-sheerFace);
  if (faceWeight > 0.0) {
    float cleft = abs(fieldGrainAt(fieldPosition*vec2(0.063,0.048)+vec2(fieldHeight*0.008+fault,fieldHeight*0.003),vec2(0.0,0.048))-0.49);
    float rib = smoothstep(0.02,0.21,cleft + (fieldFold-0.5)*0.08);
    float spine=fieldGrainAt(fieldPosition*0.014+vec2(fieldHeight*0.006+fieldClump*0.36,fieldHeight*0.0017),vec2(0.0,0.014));
    float seam=abs(spine-0.48+(fault-0.5)*0.27);
    float fissure=1.0-smoothstep(0.018,0.14,seam);
    rockColor *= mix(1.0,(0.68+0.50*rib)*(1.16-0.44*fissure),faceWeight);
  }
#endif
  if (cutRock > 0.0) {
    rockColor *= cutLayers;
    rockColor = mix(rockColor, sheerGround * ${cutLook.moss.toFixed(2)} / max(sampledDiffuseColor.rgb, vec3(0.05)), cutMoss);
  }
  if (sheerFace > 0.0) {
    float sheerSlab = ${sheerHanded('fieldWideSheer.y', 'vec2(0.035), vec2(11.0, 5.0)')} * 0.55
      + sheerOn(sheerPoint, vec2(0.12), vec2(37.0, 61.0), sheerSide) * 0.3
      + sheerClump * 0.15;
    float sheerStreak = sheerFine > 0.0 ? mix(0.5, sheerOn(sheerPoint, vec2(0.45, 0.035), vec2(13.0, 71.0), sheerSide), sheerFine) : 0.5;
    float sheerBroad = fieldWideCover.x;
    rockColor *= mix(1.0, (0.7 + sheerSlab * 0.6) * (0.9 + sheerStreak * 0.2) * (1.0 - sheerGully * ${sheerLook.gully.toFixed(2)}) * (${(1 - sheerLook.tone / 2).toFixed(2)} + sheerBroad * ${sheerLook.tone.toFixed(2)}), sheerFace);
    rockColor *= mix(vec3(1.0), vec3(0.9, 0.95, 1.04), sheerGully * sheerFar);
    float strataLift = fieldHeight + fieldWideFace.x;
    float strataCourse = strataLift / ${strataLook.bed.toFixed(2)} + (fieldWideFace.y - 0.5) * ${strataLook.swell.toFixed(1)};
    float strataPackage = fract(sin(floor(strataLift / ${strataLook.package.toFixed(1)} + 0.3) * 31.7) * 43758.5453);
    float strataIndex = floor(strataCourse);
    float strataHash = fract(sin(strataIndex * 12.9898 + 4.1) * 43758.5453);
    float strataHashNext = fract(sin(strataIndex * 78.233 + 1.7) * 43758.5453);
    float strataInside = fract(strataCourse);
    float strataParting = (1.0 - smoothstep(0.0, 0.08 + strataHashNext * 0.1, min(strataInside, 1.0 - strataInside))) * (0.3 + 0.7 * step(0.6, strataHashNext));
    float strataFade = 1.0 - smoothstep(0.2, 0.7, fwidth(strataCourse));
    vec3 strataTint = mix(vec3(${strataLook.cool}), vec3(${strataLook.warm}), mix(strataHash, strataPackage, 0.65)) * (0.86 + mix(strataHashNext, strataPackage, 0.5) * 0.28);
    rockColor *= mix(vec3(1.0), strataTint * (1.0 - ${strataLook.parting.toFixed(2)} * strataParting), sheerFace * strataFade);
    rockColor = mix(rockColor, sheerGround * ${sheerLook.moss.toFixed(2)} / max(sampledDiffuseColor.rgb, vec3(0.05)), sheerGreen);
    float sheerHued = sheerFar * ${smoothed(nearGround.hue, 'fieldReach')};
    if (sheerHued > 0.0) {
      float sheerHue = fieldWideSheer.w + 0.06;
      rockColor *= mix(vec3(1.0), mix(vec3(0.96, 0.99, 1.03), vec3(1.03, 1.0, 0.95), sheerHue), sheerHued);
    }
    rockColor *= mix(1.0, ${sheerLook.lift.toFixed(2)}, sheerFace);
    if (fieldFrost > 0.0) {
      float sheerHigh = smoothstep(${sheerLook.snowFrom.toFixed(1)}, ${sheerLook.snowFull.toFixed(1)}, fieldHeight + (sheerSlab - 0.5) * 160.0);
      float sheerHold = 1.0 - smoothstep(0.75, 1.0, fieldSlope - sheerTuft * 0.2);
      float sheerCling = smoothstep(0.5, 0.66, sheerTuft + sheerStreak * 0.2 - sheerGully * 0.3) * ${sheerLook.cling.toFixed(2)};
      float sheerSnow = max(sheerHigh * max(sheerHold, sheerCling * 1.4), smoothstep(${(sheerLook.snowFrom * 0.35).toFixed(1)}, ${sheerLook.snowFrom.toFixed(1)}, fieldHeight) * sheerCling) * fieldFrost;
      rockColor = mix(rockColor, fieldDryGrass, clamp(sheerSnow, 0.0, 1.0) * sheerFace);
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, rockColor * sampledDiffuseColor.rgb, rockBlend);
}
fieldSward *= 1.0 - rockBlend;
if (fieldRoadDistance < ${vergeReach.toFixed(2)} && !(fieldBuried && fieldReach < ${meadowSward.from[0].toFixed(1)})) {
#ifdef FIELD_PLAIN
  float gravelBlend = 1.0 - smoothstep(0.05, 0.85, fieldRoadDistance + (fieldVariation - 0.5) * 0.35);
  vec3 gravelTone = fieldGravel * sampledDiffuseColor.rgb * ${verge.tone.toFixed(2)};
#else
  float gravelAlong = -fieldPosition.y;
  float gravelWidth = ${verge.width.toFixed(2)} + ${verge.wander.toFixed(2)} * (0.5 + 0.5 * sin(gravelAlong * 0.9 + originPhase(-0.9) + sin(gravelAlong * 0.23 + originPhase(-0.23)) * 2.0));
  float gravelRag = fieldGrainAt(fieldPosition * ${verge.ragScale.toFixed(2)}, vec2(0.0, ${verge.ragScale.toFixed(2)})) - 0.5;
  float gravelNear = fieldRoadDistance + gravelRag * ${verge.rag.toFixed(2)} - gravelWidth;
  float gravelFray = gravelNear < ${(verge.apron + verge.fray).toFixed(2)} ? fieldGrainKept(fieldPosition * ${verge.frayScale.toFixed(2)}, vec2(0.0, ${verge.frayScale.toFixed(2)}), ${groundSettle.gravelFray.toFixed(3)}) - 0.5 : 0.0;
  gravelNear += gravelFray * ${verge.fray.toFixed(2)};
  float gravelTuft = gravelNear > ${(-verge.tuftReach).toFixed(2)} && gravelNear < ${verge.tuftReach.toFixed(2)} ? fieldGrainKept(fieldPosition * ${verge.tuftScale.toFixed(1)}, vec2(0.0, ${verge.tuftScale.toFixed(1)}), ${groundSettle.gravelTuft.toFixed(3)}) - 0.5 : 0.0;
  float gravelEdge = gravelNear + gravelTuft * ${verge.tuft.toFixed(2)};
  float gravelBlend = 1.0 - smoothstep(-0.07, 0.09, gravelEdge);
  vec3 gravelTone = vec3(0.0);
  if (!fieldBuried && gravelEdge < ${verge.apron.toFixed(2)}) {
    float gravelGrain = ${detailKept(`fieldPosition * ${verge.grainScale.toFixed(2)} + originCarry(vec2(0.0, ${verge.grainScale.toFixed(2)}))`, groundSettle.gravelGrain)};
    if (gravelBlend > 0.0) {
      float gravelStone = fieldGrainKept(fieldPosition * ${verge.stoneScale.toFixed(1)}, vec2(0.0, ${verge.stoneScale.toFixed(1)}), ${groundSettle.gravelStone.toFixed(3)});
      float gravelPebble = ${stoneKept(`fieldPosition * ${verge.pebbleScale.toFixed(2)} + originCarry(vec2(0.0, ${verge.pebbleScale.toFixed(2)}))`, groundSettle.gravelPebble, 0.5214)};
      float gravelDirt = smoothstep(0.35, 0.7, ${finelyHanded('fieldWideFace.x', `fieldBroadAt(${wideDirt})`)} + fieldFineAt(${wideDirt}));
      gravelTone = mix(fieldGravel * ${verge.tone.toFixed(2)}, fieldSoil * 0.8, 0.12 + gravelDirt * 0.55) * (1.0 + fieldSand * ${verge.sandLift.toFixed(2)}) * sampledDiffuseColor.rgb
        * (${(1 - verge.grain / 2).toFixed(2)} + gravelGrain * ${verge.grain.toFixed(2)})
        * (${(1 - verge.stone / 2).toFixed(2)} + gravelStone * ${verge.stone.toFixed(2)})
        * (${(1 - verge.pebble / 2).toFixed(2)} + gravelPebble * ${verge.pebble.toFixed(2)});
    }
    if (gravelBlend < 1.0) {
      float apronNoise = ${finelyHanded('fieldWideFace.y', `fieldBroadAt(${wideApron})`)} + gravelFray * 0.35;
      if (apronNoise > 0.2 && apronNoise < 0.6) apronNoise += fieldFineAt(${wideApron});
      float gravelApron = (1.0 - smoothstep(0.0, ${verge.apron.toFixed(2)}, gravelEdge))
        * smoothstep(0.32, 0.6, apronNoise);
      diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * (0.62 + gravelGrain * 0.55), gravelApron * 0.6);
    }
  }
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, gravelTone, gravelBlend);
  fieldSward *= 1.0 - gravelBlend;
}
float cragFar = 0.0;
float crag = 0.0;
float cragValue = 0.5;
float cragBroad = 0.5;
float cragFine = 0.5;
float cragStep = 0.5;
float cragPatch = 0.0;
float cragLine = 0.0;
float cragRun = 0.5;
float cragGrain = 0.5;
float fieldPack = 0.0;
#ifndef FIELD_PLAIN
cragFar = fieldCrag * smoothstep(${farCrag.from.toFixed(1)}, ${farCrag.to.toFixed(1)}, fieldReach) * (1.0 - smoothstep(${farCrag.fade[0].toFixed(1)}, ${farCrag.fade[1].toFixed(1)}, fieldReach));
if (cragFar > 0.0) {
  float cragSide = smoothstep(-${farRelief.blend.toFixed(2)}, ${farRelief.blend.toFixed(2)}, abs(fieldNormal.x) - abs(fieldNormal.z));
  vec2 cragFront = vec2(fieldPosition.x, fieldHeight / ${farCrag.along.toFixed(1)});
  vec2 cragFlank = vec2(fieldPosition.y, fieldHeight / ${farCrag.along.toFixed(1)});
  cragBroad = ${bothSides(`sheerAt(cragFront / ${farCrag.across.toFixed(1)} + vec2(3.7, 11.3), vec2(0.0))`, `sheerAt(cragFlank / ${farCrag.across.toFixed(1)} + vec2(3.7, 11.3), vec2(${(1 / farCrag.across).toFixed(5)}, 0.0))`, 'cragSide')};
  cragFine = ${bothSides(`sheerAt(cragFront / ${farCrag.fine.toFixed(1)} + vec2(17.1, 2.9), vec2(0.0))`, `sheerAt(cragFlank / ${farCrag.fine.toFixed(1)} + vec2(17.1, 2.9), vec2(${(1 / farCrag.fine).toFixed(5)}, 0.0))`, 'cragSide')};
  cragValue = cragBroad * 0.7 + cragFine * 0.3;
  vec2 cragSpots = vec2(${(1 / farCrag.grain).toFixed(5)}, 0.0);
  cragGrain = ${bothSides(`sheerAt(cragFront / ${farCrag.grain.toFixed(1)} + vec2(29.3, 7.7), vec2(0.0))`, `sheerAt(cragFlank / ${farCrag.grain.toFixed(1)} + vec2(29.3, 7.7), cragSpots)`, 'cragSide')};
  vec2 cragFall = vec2(${(1 / farCrag.streak).toFixed(5)}, ${(farCrag.along / farCrag.streak / farCrag.fall).toFixed(5)});
  cragRun = ${bothSides(`sheerAt(cragFront * cragFall + vec2(5.9, 21.3), vec2(0.0))`, `sheerAt(cragFlank * cragFall + vec2(5.9, 21.3), vec2(${(1 / farCrag.streak).toFixed(5)}, 0.0))`, 'cragSide')};
  cragLine = smoothstep(${farCrag.line[0].toFixed(2)}, ${farCrag.line[1].toFixed(2)}, 1.0 - abs(cragRun - 0.5) * 3.2 + (cragGrain - 0.5) * 0.7);
  crag = cragFar * smoothstep(${farCrag.steep[0].toFixed(2)}, ${farCrag.steep[1].toFixed(2)}, fieldSlope);
  float cragPhase = fieldHeight / ${farCrag.step.toFixed(1)} + cragBroad * ${farCrag.wander.toFixed(1)};
  cragStep = fract(cragPhase);
  cragPatch = smoothstep(0.56, 0.68, cragFine) * smoothstep(0.45, 0.6, cragBroad) * (1.0 - smoothstep(0.35, 0.7, fwidth(cragPhase)));
}
#endif
if (fieldSnowy) {
  float scour = fieldWideCover.y;
  vec2 scudWarp = (vec2(fieldWideCover.z,fieldWorn)-0.5)*${snowScour.warp.toFixed(1)};
  float scud = ${kept('Grain', '(fieldPosition+scudWarp)*0.089 + vec2(13.0,41.0),vec2(0.0,0.089)', groundSettle.scud)};
  float crust = ${kept('Grain', 'fieldPosition*0.92,vec2(0.0,0.92)', groundSettle.crust)};
  float windblown = mix(${snowScour.calm.toFixed(2)},${snowScour.exposed.toFixed(2)},smoothstep(0.2,0.8,scour));
  float drift = ((fieldDrift-0.5)*0.46 + (scud-0.5)*0.48)*windblown + (crust-0.5)*0.22 + (fieldWorn-0.5)*0.38;
  float lee = dot(fieldNormal.xz,vec2(-0.84,0.34));
  float shelter = fieldGroveCover*0.13 + lee*0.23;
  float retention = 1.0 - smoothstep(0.16,0.61,fieldSlope - drift*0.38 - shelter*0.26);
  float alpine = fieldSnowLine < ${noSnowLine.toFixed(1)} ? smoothstep(fieldSnowLine-30.0,fieldSnowLine+78.0,fieldHeight) : 0.0;
  float cover = max(alpine,fieldFrost*0.66 + 0.15*smoothstep(5.0,165.0,fieldHeight));
  float plow=(1.0-smoothstep(0.1,2.4,fieldRoadDistance))*fieldFrost;
  float pack = smoothstep(0.29,0.56,cover+drift+shelter-fieldSlope*0.68-0.14*fieldBare+plow*0.25) * retention * smoothstep(${snowHold.from.toFixed(2)},${snowHold.to.toFixed(2)},cover);
  float bankSnow=fieldFrost*(1.0-smoothstep(4.0,18.0,fieldRoadDistance))*smoothstep(0.1,1.5,fieldBankHeight);
  if (bankSnow > 0.0) {
    float pockets=0.54*scud+0.28*fieldDrift+0.18*crust;
    float shelves=fieldGrainAt(fieldPosition*0.16+vec2(fieldHeight*0.85,fieldHeight*0.21),vec2(0.0,0.16));
    float ledge=smoothstep(0.26,0.68,pockets*0.61+shelves*0.39+0.12*lee);
    float resting=smoothstep(0.16,0.82,fieldNormal.y+0.27*(shelves-0.5));
    pack=max(pack,bankSnow*ledge*(0.15+0.82*resting));
  }
  float cragLedgeSnow = smoothstep(0.86, 0.97, cragStep) * cragPatch;
  pack = max(pack, alpine * crag * cragLedgeSnow * 0.6);
  pack *= smoothstep(0.25,2.3,fieldHeight);
  fieldPack = pack;
  vec3 bare = fieldThaw * sampledDiffuseColor.rgb * (0.48+fieldLush*0.55+scud*0.48+crust*0.26);
  bare = mix(bare,fieldRock * sampledDiffuseColor.rgb * (0.55+fieldVariation),rockBlend);
  vec3 snow = mix(vec3(0.37,0.45,0.54),vec3(0.76,0.81,0.85),clamp(cover+drift,0.0,1.0));
  snow *= (0.82+crust*0.17+fieldVariation*0.09) * (1.0-0.16*fieldSlope) * (1.0-plow*(0.13+0.24*crust));
  float substrate = max(step(0.001,fieldFrost),alpine);
  diffuseColor.rgb = mix(mix(diffuseColor.rgb,bare,substrate*(1.0-rockBlend*0.86)),snow,pack);
  fieldSward *= 1.0 - pack;
}
float farFace = 0.0;
float farSnowCover = 0.0;
float farRidge = 0.5;
float farGully = 0.0;
#ifndef FIELD_PLAIN
farFace = smoothstep(${farRelief.from.toFixed(1)}, ${farRelief.to.toFixed(1)}, fieldReach) * smoothstep(${farRelief.steep[0].toFixed(2)}, ${farRelief.steep[1].toFixed(2)}, fieldSlope);
if (farFace > 0.0) {
  float farSideShare = smoothstep(-${farRelief.blend.toFixed(2)}, ${farRelief.blend.toFixed(2)}, abs(fieldNormal.x) - abs(fieldNormal.z));
  vec2 farFront = vec2(fieldPosition.x, fieldHeight * ${farRelief.stretch.toFixed(2)});
  vec2 farFlank = vec2(fieldPosition.y, fieldHeight * ${farRelief.stretch.toFixed(2)});
  const vec2 farFrontRate = vec2(0.0);
  const vec2 farFlankRate = vec2(1.0, 0.0);
  float farBroad = ${bothSides(
    `farReliefAt(farFront * ${farRelief.wide.toFixed(2)} + vec2(7.3, 19.1), farFrontRate, ${groundSettle.farBroad.toFixed(1)})`,
    `farReliefAt(farFlank * ${farRelief.wide.toFixed(2)} + vec2(7.3, 19.1), farFlankRate * ${farRelief.wide.toFixed(2)}, ${groundSettle.farBroad.toFixed(1)})`,
    'farSideShare',
  )};
  vec2 farBend = vec2((farBroad - 0.5) * ${farRelief.bend.toFixed(1)}, fieldHeight * ${(farRelief.ledge - farRelief.stretch).toFixed(2)});
  float farFine = ${bothSides(
    `farReliefAt((farFront + farBend) * ${farRelief.narrow.toFixed(2)} + vec2(31.7, 5.9), farFrontRate, ${groundSettle.farFine.toFixed(1)})`,
    `farReliefAt((farFlank + farBend) * ${farRelief.narrow.toFixed(2)} + vec2(31.7, 5.9), farFlankRate * ${farRelief.narrow.toFixed(2)}, ${groundSettle.farFine.toFixed(1)})`,
    'farSideShare',
  )};
  farRidge = smoothstep(0.34, 0.66, farBroad * 0.6 + farFine * 0.4);
  farGully = 1.0 - smoothstep(0.25, 0.6, farRidge);
  diffuseColor.rgb *= mix(1.0, (1.0 - farGully * ${farRelief.shade.toFixed(2)}) * (1.0 + smoothstep(0.6, 0.9, farRidge) * ${farRelief.lift.toFixed(2)}), farFace);
  if (fieldSnowLine < ${noSnowLine.toFixed(1)}) {
  float farAbove = smoothstep(fieldSnowLine, fieldSnowLine + ${farRelief.snowSpread.toFixed(1)}, fieldHeight + (farBroad - 0.5) * ${(farRelief.snowRise * 2).toFixed(1)});
  float farSnow = smoothstep(0.35, 0.55, max(farGully * ${farRelief.couloir.toFixed(2)}, 1.0 - smoothstep(0.45, 0.75, fieldSlope)) + (farFine - 0.5) * 0.6);
  if (cragFar > 0.0) {
    float cragFlat = 1.0 - smoothstep(0.3, 0.7, fieldSlope + (0.5 - mix(cragRun, cragGrain, 0.5)) * ${farCrag.tear.toFixed(2)});
    float cragStreak = cragLine * smoothstep(0.42, 0.58, cragBroad);
    farSnow = mix(farSnow, smoothstep(0.35, 0.65, max(cragFlat, cragStreak) + (cragGrain - 0.5) * 0.6), cragFar);
  }
  farSnow *= farAbove * farFace;
  farSnowCover = farSnow;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.85) * (0.9 + farFine * 0.1), farSnow);
  }
}
#endif
float farVeiled = smoothstep(${farRange.from.toFixed(1)}, ${farRange.to.toFixed(1)}, fieldReach) * fieldVeil;
float farUnshaded = farVeiled * (1.0 - terrainLightFrame.z);
float farSky = 1.0;
if (farVeiled > 0.0) {
float farHollow = mix(farFace * farGully, smoothstep(0.48, 0.62, cragValue), crag);
float farRib = smoothstep(${farRange.rib.steep[0].toFixed(2)}, ${farRange.rib.steep[1].toFixed(2)}, fieldSlope) * smoothstep(${farRange.rib.crest[0].toFixed(2)}, ${farRange.rib.crest[1].toFixed(2)}, farRidge) * farFace;
float farWhite = smoothstep(${farRange.rib.white[0].toFixed(2)}, ${farRange.rib.white[1].toFixed(2)}, dot(diffuseColor.rgb, vec3(0.3333)));
diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * ${farRange.rib.tone.toFixed(2)}, farRib * farWhite * farVeiled * ${farRange.rib.share.toFixed(2)});
float farSteep = smoothstep(${farRange.steep.slope[0].toFixed(2)}, ${farRange.steep.slope[1].toFixed(2)}, fieldSlope) * farVeiled;
diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * ${farRange.rib.tone.toFixed(2)}, farSteep * farWhite * (1.0 - farHollow) * ${farRange.steep.bare.toFixed(2)});
diffuseColor.rgb *= mix(vec3(1.0), ${vector(farRange.steep.rock)}, farSteep);
farSky = mix(1.0, mix(${farRange.sky.closed.toFixed(2)}, ${farRange.sky.bright.toFixed(2)}, smoothstep(${farRange.sky.open[0].toFixed(2)}, ${farRange.sky.open[1].toFixed(2)}, fieldNormal.y)) * (1.0 - farHollow * ${farRange.hollow.toFixed(2)}), farUnshaded);
}
if (crag > 0.0) {
  float cragTop = smoothstep(0.0, 0.06, cragStep) * (1.0 - smoothstep(0.1, 0.22, cragStep));
  float cragUnder = smoothstep(0.7, 0.97, cragStep);
  float cragTone = clamp(1.0 + (0.5 - cragBroad) * ${farCrag.shade.toFixed(2)} * 2.0, 0.4, 1.6) * (1.0 + (0.5 - cragFine) * ${farCrag.lift.toFixed(2)} * 2.0) * (1.0 + (cragTop * 0.6 - cragUnder) * ${farCrag.ledge.toFixed(2)} * cragPatch);
  diffuseColor.rgb *= mix(1.0, cragTone, crag * (1.0 - max(fieldPack, farSnowCover)));
}
if (fieldCrag * fieldNight > 0.0) diffuseColor.rgb *= mix(1.0, ${farCrag.nightSnow.toFixed(2)}, fieldCrag * fieldNight * max(fieldPack, farSnowCover) * smoothstep(${farCrag.nightReach[0].toFixed(1)}, ${farCrag.nightReach[1].toFixed(1)}, fieldReach));
#ifdef FOG_EXP2
if (fieldMurk > 0.0 && fieldSnowLine < ${noSnowLine.toFixed(1)}) {
  float snowAloft = smoothstep(fieldSnowLine - ${snowHaze.below.toFixed(1)}, fieldSnowLine, fieldHeight);
  float snowBright = smoothstep(${snowHaze.white[0].toFixed(2)}, ${snowHaze.white[1].toFixed(2)}, dot(diffuseColor.rgb, vec3(0.3333)));
  float snowHazed = smoothstep(${snowHaze.haze[0].toFixed(2)}, ${snowHaze.haze[1].toFixed(2)}, 1.0 - exp(-fogDensity * fogDensity * fieldReach * fieldReach));
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * ${snowHaze.tone.toFixed(2)}, snowAloft * snowBright * snowHazed * fieldMurk * (1.0 - smoothstep(${snowHaze.reach[0].toFixed(1)}, ${snowHaze.reach[1].toFixed(1)}, fieldReach)));
}
#endif
float groveFloor = fieldGroveCover * (1.0 - smoothstep(0.4, 0.65, fieldSlope));
diffuseColor.rgb *= 1.0 - groveFloor * 0.32;
if (fieldUndergrowth * groveFloor * (1.0 - fieldFrost) > 0.0) {
  float growthPatch = fieldWideCover.x;
  float growthFleck = fieldVariationAt(fieldPosition * ${undergrowthLook.fleck.toFixed(3)} + vec2(3.1, 52.7), vec2(0.0, ${undergrowthLook.fleck.toFixed(3)}));
  float growth = smoothstep(0.42, 0.68, growthPatch * 0.7 + growthFleck * 0.3);
  vec3 growthTint = mix(vec3(${undergrowthLook.litter.map((v) => v.toFixed(2)).join(', ')}), vec3(${undergrowthLook.leaf.map((v) => v.toFixed(2)).join(', ')}), growth);
  diffuseColor.rgb *= mix(vec3(1.0), growthTint, groveFloor * fieldUndergrowth * (1.0 - fieldFrost));
}
float fieldHeightWidth = fwidth(fieldHeight);
if (fieldHeight < 1.4) {
  float bankPebble=${kept('Grain', 'fieldPosition*2.65,vec2(0.0,2.65)', groundSettle.bankPebble)};
  float silt=(1.0-smoothstep(0.08,0.75,fieldHeight+(fieldVariation-0.5)*0.89+(bankPebble-0.5)*0.23));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(fieldSoil,fieldRock,bankPebble)*(0.63+bankPebble*0.54),silt*0.8);
  float shoreWet = (1.0 - smoothstep(0.04, 0.85 + fieldVariation * 0.5, fieldHeight)) * step(-0.4, fieldHeight);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * 0.55, shoreWet * 0.7);
  if (fieldHeight > -0.018 && fieldHeight < 0.053) {
    float foamWidth = min(0.035, max(fieldHeightWidth * 1.5, 0.004) * (1.0 + fieldVariationAt(fieldPosition * 6.0 + vec2(2.9, 7.3), vec2(0.0, 6.0))));
    float foamLine = (1.0 - smoothstep(0.0, foamWidth, abs(fieldHeight - foamWidth * 0.5)));
    if (fieldSheer < 1.0) foamLine *= min(1.0, foamWidth / max(fieldHeightWidth * 1.5, 0.0001)) * (1.0 - 0.6 * smoothstep(0.3, 0.8, fieldSlope));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.9), foamLine * fieldFoam);
  }
  fieldSward *= smoothstep(0.4, 1.4, fieldHeight);
}
float fieldSwardFar = 0.0;
#ifndef FIELD_PLAIN
fieldSwardFar = smoothstep(${meadowSward.from[0].toFixed(1)}, ${meadowSward.from[1].toFixed(1)}, fieldReach) * (1.0 - smoothstep(${meadowSward.to[0].toFixed(1)}, ${meadowSward.to[1].toFixed(1)}, fieldReach)) * fieldSward;
if (fieldSwardFar > 0.0) {
  vec3 swardEye = normalize(cameraPosition - footPlace);
  float swardGraze = 1.0 - clamp(dot(swardEye, fieldNormal), 0.0, 1.0);
  float swardClump = ${kept('Grain', 'fieldPosition * 0.55 + vec2(9.0, 3.0), vec2(0.0, 0.55)', groundSettle.sward)} * 0.5 + fieldVariation * 0.5;
  diffuseColor.rgb *= mix(1.0, (${(1 - meadowSward.clump / 2).toFixed(2)} + swardClump * ${meadowSward.clump.toFixed(2)}) * (1.0 - swardGraze * swardGraze * ${meadowSward.graze.toFixed(2)}), fieldSwardFar);
}
#endif`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if (fieldSwardFar > 0.0) reflectedLight.directDiffuse *= 1.0 + pow5(max(dot(vViewPosition, directionalLights[0].direction) / -fieldReach, 0.0)) * ${meadowSward.sheen.toFixed(2)} * fieldSwardFar;
#endif
#if NUM_HEMI_LIGHTS > 0
if (sheerFace > 0.0) reflectedLight.indirectDiffuse += sheerFace * ${sheerLook.fill.toFixed(2)} * BRDF_Lambert(diffuseColor.rgb) * hemisphereLights[0].skyColor * terrainLit.x;
if (rockBlend * fieldFrost > 0.0) reflectedLight.indirectDiffuse += rockBlend * fieldFrost * BRDF_Lambert(max(diffuseColor.rgb,fieldRock*0.48)) * hemisphereLights[0].skyColor * 0.62 * terrainLit.x;
#endif`,
    )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
#if NUM_DIR_LIGHTS > 0
if (farUnshaded > 0.0) {
float farLean = dot(normal, directionalLights[0].direction) * 0.5 + 0.5;
farSky *= mix(1.0, mix(${farRange.lean[0].toFixed(2)}, ${farRange.lean[1].toFixed(2)}, farLean), farUnshaded);
}
#endif
reflectedLight.indirectDiffuse *= farSky;`,
      )
      .replace('#include <fog_fragment>', farFog(THREE.ShaderChunk.fog_fragment))
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#ifdef USE_BUMPMAP
float bumpKept = fieldKept(fieldSharp, ${groundSettle.bump.toFixed(3)});
if (bumpKept > 0.0 && rockBlend * (1.0 - sheerFar) < 1.0) {
  vec2 bumpRise = vec2(texture2D(bumpMap, vMapUv + dFdx(vMapUv)).x, texture2D(bumpMap, vMapUv + dFdy(vMapUv)).x) - sampledDiffuseColor.x;
  normal = slightTilt(normal, bumpRise * bumpScale * bumpKept, faceDirection);
}
if (sandRelief > 0.0) {
  float sandHeight = sandRelief * ${sandLook.rippleHeight.toFixed(4)};
  normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(sandHeight), dFdy(sandHeight)), faceDirection);
}
float farHeight = farFace <= 0.0 && crag <= 0.0 ? 0.0 : (farRidge * ${farRelief.depth.toFixed(1)} * farFace - (cragValue - 0.5) * ${farCrag.depth.toFixed(1)} * crag) * (1.0 - smoothstep(${farRelief.bumpFade[0].toFixed(1)}, ${farRelief.bumpFade[1].toFixed(1)}, fieldReach));
vec2 farSlope = vec2(dFdx(farHeight), dFdy(farHeight));
float farBumped = farFace + crag;
farBumped += abs(dFdx(farBumped));
farBumped += abs(dFdy(farBumped));
if (fieldFarBump > 0.5 && farBumped > 0.0) normal = perturbNormalArb(-vViewPosition, normal, farSlope, faceDirection);
#endif
#ifdef USE_NORMALMAP_TANGENTSPACE
if (rockBlend > 0.0 && sheerFar < ${sheerLook.bare.toFixed(3)}) {
  const vec3 reliefMean = ${vector(groundSettle.reliefMean)};
  vec3 rockNormal = vec3(0.0);
  if (rockAxes.x > 0.0) rockNormal += getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvX) * (rockMapAt(fieldRockMap, rockUvX, rockRateX, reliefMean, ${groundSettle.rockRelief.toFixed(3)}) * 2.0 - 1.0) * rockAxes.x;
  if (rockAxes.y > 0.0) rockNormal += getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvY) * (rockMapAt(fieldRockMap, rockUvY, rockRateY, reliefMean, ${groundSettle.rockRelief.toFixed(3)}) * 2.0 - 1.0) * rockAxes.y;
  if (rockAxes.z > 0.0) rockNormal += getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvZ) * (rockMapAt(fieldRockMap, rockUvZ, rockRateZ, reliefMean, ${groundSettle.rockRelief.toFixed(3)}) * 2.0 - 1.0) * rockAxes.z;
  rockNormal = normalize(rockNormal);
  normal = normalize(mix(normal, rockNormal, rockBlend * (1.0 - sheerFar)));
}
#endif`,
    )
    shader.fragmentShader = plainLight(
      shader.fragmentShader,
      this.open ? 'fieldPosition' : undefined,
    )
    if (!this.open) lightFromCorners(shader, 'fieldPosition')
    slowClouds(shader, { name: 'fieldWideChannel', when: 'fieldSheer >= 1.0' })
  }
  setAppearance(settings: Settings) {
    const worn = this.customProgramCacheKey()
    this.land.landscape = settings.landscape
    this.land.season = settings.season
    if (this.customProgramCacheKey() !== worn) {
      for (const material of this.land.worn) material.needsUpdate = true
    }
    const noise = this.fieldUniforms.fieldNoiseMap.value
    if (noise.userData.seed !== settings.seed) {
      noise.userData.seed = settings.seed
      noise.image.data?.set(fieldNoisePixels(settings.seed))
      noise.needsUpdate = true
    }
    const winter = settings.season === 'winter',
      autumn = settings.season === 'autumn',
      own = seasonLook(settings)?.field,
      field = own ?? (winter ? null : landscapeProfiles[settings.landscape].field),
      sand = landscapeProfiles[settings.landscape].sand
    this.fieldUniforms.fieldDryGrass.value.set(
      field ? field.dry : winter ? '#d2dad4' : autumn ? '#b5a66b' : '#aaa66d',
    )
    this.fieldUniforms.fieldDryness.value = own
      ? own.dryness
      : winter
        ? 0.08
        : autumn
          ? 0.7
          : (field?.dryness ?? 0.38)
    this.fieldUniforms.fieldPatchwork.value = field?.patchwork ?? 0
    this.fieldUniforms.fieldPatchGrit.value = field?.grit ?? 0
    const shade = field?.shade
    this.fieldUniforms.fieldMeadowShade.value.setRGB(
      shade ? shade[0] : winter ? 0.87 : autumn ? 0.75 : 0.65,
      shade ? shade[1] : winter ? 0.92 : autumn ? 0.74 : 0.78,
      shade ? shade[2] : winter ? 0.94 : autumn ? 0.61 : 0.55,
    )
    this.fieldUniforms.fieldUndergrowth.value =
      landscapeProfiles[settings.landscape].woodland?.undergrowth ?? 0
    this.fieldUniforms.fieldRock.value.set(field ? field.rock : winter ? '#aab2b0' : '#8c877a')
    this.fieldUniforms.fieldSoil.value.set(
      field ? field.soil : winter ? '#969b8e' : autumn ? '#8a7755' : '#807350',
    )
    this.fieldUniforms.fieldGravel.value.set(field ? field.gravel : winter ? '#c1c9c6' : '#a9a99b')
    this.fieldUniforms.fieldScrubTint.value.fromArray(
      winter ? groundBreakup.frost : sand ? groundBreakup.pavement : groundBreakup.scrub,
    )
    this.fieldUniforms.fieldBreakup.value = winter
      ? groundBreakup.winter
      : (moorTones(settings)?.breakup ?? 1)
    dressMoor(this.fieldUniforms, settings)
    this.fieldUniforms.fieldSand.value = sand ? 1 : (field?.sandy ?? 0)
    this.fieldUniforms.fieldCrag.value = landscapeProfiles[settings.landscape].crags ? 1 : 0
    this.fieldUniforms.fieldSheer.value = sheerSlope(landscapeProfiles[settings.landscape].sheer)
    const scene = landscapeProfiles[settings.landscape]
    this.fieldUniforms.fieldSnowLine.value = scene.snowLine ?? noSnowLine
    this.fieldUniforms.fieldThaw.value.set(scene.field?.soil ?? '#63583f')
    if (winter) {
      this.fieldUniforms.fieldRock.value.set(scene.field?.rock ?? '#696864')
      this.fieldUniforms.fieldSoil.value.set(scene.field?.soil ?? '#685b46')
    }
    this.fieldUniforms.fieldFoam.value = landscapeProfiles[settings.landscape].peat
      ? shoreFoam.peat
      : shoreFoam.open
  }
  override customProgramCacheKey() {
    return `triplanar-rock-road-cuts-varied-shore-drift-patched-scree-stony-gravel-verge-far-rock-rippled-sand-${bareSeason(this.land.landscape, this.land.season) ? 'bare-' : ''}${this.land.landscape}${this.open ? '-open' : ''}`
  }
  override dispose() {
    super.dispose()
    if (this.open) return
    this.fieldUniforms.fieldNoiseMap.value.dispose()
    this.fieldUniforms.fieldDetailMap.value.dispose()
    this.fieldUniforms.fieldRockMap.value.dispose()
    this.fieldUniforms.fieldRockColorMap.value.dispose()
  }
}
