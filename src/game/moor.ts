import * as THREE from 'three'
import { fault, smoothStep } from './field'
import { landscapeProfiles, seasonLook } from './landscapes'
import { RoadPose, type RoadSample } from './road'
import type { MoorKind, MoorTones } from './scenes/scene'
import type { Settings, World } from './world'

export const moorLook = {
  node: 8,
  edge: [0.84, 1.38],
  clump: [0.45, 0.9],
  bloom: 0.45,
  crisp: 1.7,
  mean: 0.6129,
  grain: 0.8341,
  tussock: { scale: 0.013, gain: 2.2 },
  peat: 2.6,
  worn: [0.55, 0.95],
  peaty: 0.55,
  veiled: 0.5,
  ledge: { face: [0, 0.3], torn: [0.6, 1] },
  tuft: 0.6,
  hollow: 34,
  streak: { across: [15, 5.5], fall: [46, 17], slope: [0.05, 0.22], share: 1.3, calm: 0.7 },
  bank: { reach: [13, 22], rise: [0.15, 0.9], tongue: [5, 2.6], tear: 0.95, bare: 0.24 },
  stone: { edge: [0.3, 0.8], tear: 0.8 },
  path: { spacing: 0.013, width: 0.011, share: 0.55, slope: [0.015, 0.05] },
} as const

type Chosen = Parameters<typeof seasonLook>[0]

export function moorTones(settings: Chosen): MoorTones | null {
  if (settings.season === 'winter') return null
  const field = seasonLook(settings)?.field ?? landscapeProfiles[settings.landscape].field
  return field?.moor ?? null
}

const shares = ['grass', 'heather', 'bloom', 'bracken', 'moss', 'peat', 'crag', 'path'] as const

export function moorUniforms() {
  const tone = () => ({ value: new THREE.Color() })
  return {
    moorGrass: tone(),
    moorHeather: tone(),
    moorBloom: tone(),
    moorBracken: tone(),
    moorMoss: tone(),
    moorPeat: tone(),
    moorCrag: tone(),
    moorPath: tone(),
  }
}

export function dressMoor(uniforms: ReturnType<typeof moorUniforms>, settings: Settings) {
  const tones = moorTones(settings)
  if (!tones) return
  for (const share of shares) {
    const name = `moor${share.charAt(0).toUpperCase()}${share.slice(1)}` as 'moorGrass'
    uniforms[name].value.set(tones[share])
  }
}

export interface MoorShares {
  heather: number
  bracken: number
  wet: number
}

const slots = 1 << 14

function clamp(value: number) {
  return Math.min(1, Math.max(0, value))
}

function ramp([from, to]: readonly [number, number], value: number) {
  return smoothStep(clamp((value - from) / (to - from)))
}

function crisp(value: number) {
  return clamp(0.5 + (value - 0.5) * moorLook.crisp)
}

export class MoorField {
  private static fields = new WeakMap<World, MoorField>()

  static of(world: World) {
    let field = MoorField.fields.get(world)
    if (!field) {
      field = new MoorField(world)
      MoorField.fields.set(world, field)
    }
    return field
  }

  private course = ''
  private columns = new Float64Array(slots)
  private rows = new Float64Array(slots)
  private cells = new Float64Array(slots)
  private heights = new Float64Array(slots)
  private lean = { x: 0, s: 0 }
  private place = new RoadPose()
  private shares: MoorShares = { heather: 0, bracken: 0, wet: 0 }

  private constructor(private world: World) {}

  private height(column: number, row: number, cell: number) {
    const slot = (Math.imul(column, 0x9e3779b1) ^ Math.imul(row, 0x85ebca77)) >>> 18
    if (this.columns[slot] === column && this.rows[slot] === row && this.cells[slot] === cell)
      return this.heights[slot] as number
    const height = this.world.natural(column * cell, row * cell)
    this.columns[slot] = column
    this.rows[slot] = row
    this.cells[slot] = cell
    this.heights[slot] = height
    return height
  }

  hollow(x: number, s: number, elevation: number, span = 0) {
    const cell = span > moorLook.node ? moorLook.node * 2 : moorLook.node
    const u = x / cell
    const v = s / cell
    const column = Math.floor(u)
    const row = Math.floor(v)
    const across = u - column
    const along = v - row
    const west =
      this.height(column - 1, row, cell) * (1 - along) +
      this.height(column - 1, row + 1, cell) * along
    const east =
      this.height(column + 2, row, cell) * (1 - along) +
      this.height(column + 2, row + 1, cell) * along
    const south =
      this.height(column, row - 1, cell) * (1 - across) +
      this.height(column + 1, row - 1, cell) * across
    const north =
      this.height(column, row + 2, cell) * (1 - across) +
      this.height(column + 1, row + 2, cell) * across
    this.lean.x = (east - west) / (3 * cell)
    this.lean.s = (north - south) / (3 * cell)
    const sides =
      west + (east - west) * ((across + 1) / 3) + south + (north - south) * ((along + 1) / 3)
    return (sides / 2 - elevation) / (cell * cell)
  }

  private streak(x: number, s: number, elevation: number, span: number, seed: number) {
    const { across, fall } = moorLook.streak
    const { lean } = this
    const steep = lean.x * lean.x + lean.s * lean.s
    const side = steep > 0 ? (lean.x * lean.x) / steep : 0
    const share = side * side * (3 - 2 * side)
    let value = 0
    for (const at of [0, 1] as const) {
      const wide = across[at]
      const held = (at ? 0.45 : 0.55) * Math.max(at ? 0 : 0.35, 1 - span / wide)
      if (held <= 0) continue
      const drop = elevation / fall[at]
      const strip = seed + at * 37
      if (share < 1) value += fault(x / wide, drop, strip) * (1 - share) * held
      if (share > 0) value += fault(s / wide, drop, strip + 11) * share * held
    }
    return value
  }

  private cutting(x: number, elevation: number, road: RoadSample) {
    const { reach, rise } = moorLook.bank
    const away = Math.abs(x - road.x)
    if (away >= reach[1]) return 0
    return ramp(rise, elevation - road.y) * (1 - ramp(reach, away))
  }

  at(
    x: number,
    s: number,
    elevation: number,
    level: number,
    span = 0,
    road = this.world.road(s, this.place),
  ) {
    const { world, shares } = this
    if (this.course !== world.course) {
      this.course = world.course
      this.cells.fill(0)
    }
    const seed = world.shapeSeed
    const u = x * 0.81 + s * 0.59
    const v = s * 0.81 - x * 0.59
    const bend = fault(u / 47, v / 53, seed + 6101)
    const p = u + bend * 13
    const q = v + bend * 9
    const fine =
      Math.max(0, 1 - span / 10) * fault(p / 7, q / 7, seed + 6133) +
      Math.max(0, 1 - span / 4) * fault(u / 3.7, v / 4.1, seed + 6143) * 0.8
    const slope = Math.sqrt(Math.max(0, 1 / (level * level) - 1))
    const raw = this.hollow(x, s, elevation, span)
    const { streak, bank } = moorLook
    const rise = ramp(streak.slope, slope)
    const run = rise > 0 ? this.streak(x, s, elevation, span, seed + 6301) * rise : 0
    const middle = Math.max(0.3, 1 - span / 60) * (1 - rise * streak.calm)
    const cut = this.cutting(x, elevation, road)
    const tongue =
      cut > 0
        ? fault(s / bank.tongue[0], (elevation - road.y) / 1.6, seed + 6353) * 0.65 +
          fault(s / bank.tongue[1], elevation / 0.9, seed + 6361) * 0.35
        : 0
    const dry =
      fault(p / 52, q / 45, seed + 6173) * 0.5 * (1 - rise * streak.calm * 0.6) +
      fault(p / 17, q / 14.5, seed + 6197) * 0.78 * middle +
      run * streak.share +
      fine * 0.42
    const deep =
      fault(p / 46, q / 54, seed + 6211) * 0.5 +
      fault(p / 14.5, q / 18, seed + 6221) * 0.78 * middle -
      run * streak.share * 0.4 -
      fine * 0.4
    const hollow = Math.max(-1, Math.min(0.62, raw * moorLook.hollow))
    const shore = clamp((3.2 - elevation) / 2.4)
    const wet =
      0.22 + hollow * 0.8 + shore * 0.35 - slope * 0.6 - dry * 0.4 + deep * 0.25 + fine * 0.12
    const bare =
      -0.1 -
      hollow * 0.24 +
      clamp((slope - 0.3) / 0.3) * 0.46 -
      deep * 0.34 +
      bend * 0.4 +
      fine * 0.36 -
      shore
    shares.heather = crisp(
      0.37 + dry * 0.98 - hollow * 0.2 + clamp((elevation - 20) / 90) * 0.06 - shore,
    )
    shares.bracken = crisp(
      -0.03 +
        deep * 0.95 +
        clamp(slope / 0.3) * 0.26 * (1 - cut) +
        cut * (tongue * bank.tear - bank.bare) -
        clamp((slope - 0.6) / 0.3) * 0.3 -
        clamp((elevation - 70) / 70) * 0.6 -
        shore,
    )
    shares.wet = bare > wet ? -crisp(bare) : crisp(wet)
    return shares
  }

  write(
    into: Float32Array,
    index: number,
    x: number,
    s: number,
    elevation: number,
    level: number,
    span: number,
    road: RoadSample,
  ) {
    const { heather, bracken, wet } = this.at(x, s, elevation, level, span, road)
    into[index] = heather
    into[index + 1] = bracken
    into[index + 2] = wet
  }

  kind(x: number, s: number, elevation: number, level: number): MoorKind {
    const { heather, bracken, wet } = this.at(x, s, elevation, level)
    if (wet < -0.5) return 'crag'
    if (wet > 0.5) return 'moss'
    if (bracken > 0.5) return 'bracken'
    return heather > 0.5 ? 'heather' : 'grass'
  }
}

let dressedFor: { settings: Settings; tones: MoorTones | null } | null = null

function tonesOf(settings: Settings) {
  if (dressedFor?.settings !== settings) dressedFor = { settings, tones: moorTones(settings) }
  return dressedFor.tones
}

const tuftTones = new Map<string, THREE.Color>()
const tuftTone = new THREE.Color()

function linear(tone: string) {
  let color = tuftTones.get(tone)
  if (!color) {
    color = new THREE.Color(tone)
    tuftTones.set(tone, color)
  }
  return color
}

export function tintTuft(
  color: THREE.Color,
  world: World,
  x: number,
  s: number,
  elevation: number,
  level: number,
) {
  const tones = tonesOf(world.settings)
  if (!tones) return color
  const { heather, bracken, wet } = MoorField.of(world).at(x, s, elevation, level)
  const share = (value: number) => clamp((value - 0.35) / 0.3)
  tuftTone
    .copy(linear(tones.grass))
    .lerp(linear(tones.heather), share(heather) * 0.8)
    .lerp(linear(tones.bracken), share(bracken))
    .lerp(linear(tones.moss), share(wet))
  return color.lerp(tuftTone, moorLook.tuft)
}

export function moorKind(
  world: World,
  x: number,
  s: number,
  surface: { height: number; slopeX: number; slopeS: number },
) {
  const { height, slopeX, slopeS } = surface
  const level = 1 / Math.sqrt(1 + slopeX * slopeX + slopeS * slopeS)
  return MoorField.of(world).kind(x, s, height, level)
}
