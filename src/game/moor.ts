import * as THREE from 'three'
import { fault } from './field'
import { landscapeProfiles, seasonLook } from './landscapes'
import type { MoorKind, MoorTones } from './scenes/scene'
import type { Settings, World } from './world'

export const moorLook = {
  node: 8,
  edge: [0.84, 1.38],
  clump: [0.45, 0.9],
  bloom: 0.45,
  crisp: 1.7,
  ragScale: 0.083,
  peat: 2.6,
  gloss: 0.3,
  tuft: 0.6,
  hollow: 34,
  path: { spacing: 0.013, width: 0.011, share: 0.55 },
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
    fieldMoor: { value: 0 },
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
  uniforms.fieldMoor.value = tones ? 1 : 0
  if (!tones) return
  for (const share of shares) {
    const name = `moor${share.charAt(0).toUpperCase()}${share.slice(1)}` as 'moorGrass'
    uniforms[name].value.set(tones[share])
  }
}

const { path } = moorLook

export const moorShader = {
  head: `uniform float fieldMoor;
uniform vec3 moorGrass;
uniform vec3 moorHeather;
uniform vec3 moorBloom;
uniform vec3 moorBracken;
uniform vec3 moorMoss;
uniform vec3 moorPeat;
uniform vec3 moorCrag;
uniform vec3 moorPath;`,
  patches: `vec4 moorEdge = vec4(0.0);
if (fieldMoor > 0.0) {
  float moorRag = texture2D(fieldDetailMap, fieldPosition * ${moorLook.ragScale.toFixed(3)} + originCarry(vec2(0.0, ${moorLook.ragScale.toFixed(3)}))).g;
  moorEdge = smoothstep(${moorLook.edge[0].toFixed(2)}, ${moorLook.edge[1].toFixed(2)}, vec4(vColor.rgb, -vColor.b) + moorRag);
  vec3 moorTone = mix(moorGrass, mix(moorHeather, moorBloom, moorRag * ${moorLook.bloom.toFixed(2)}), moorEdge.x);
  moorTone = mix(moorTone, moorBracken, moorEdge.y);
  moorTone = mix(moorTone, moorMoss, moorEdge.z);
  moorTone = mix(moorTone, moorPeat, (moorEdge.z - moorEdge.z * moorEdge.z) * ${moorLook.peat.toFixed(1)});
  diffuseColor.rgb = mix(moorTone, moorCrag, moorEdge.w) * sampledDiffuseColor.rgb * (${moorLook.clump[0].toFixed(2)} + moorRag * ${moorLook.clump[1].toFixed(2)});
}`,
  paths: `if (fieldMoor > 0.0) {
  float moorTrail = abs(fract(fieldStep * ${path.spacing.toFixed(3)}) - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, moorPath * sampledDiffuseColor.rgb, smoothstep(${path.width.toFixed(3)}, 0.0, moorTrail) * ${path.share.toFixed(2)} * smoothstep(0.015, 0.05, fieldSlope) * (1.0 - smoothstep(0.5, 1.6, fwidth(fieldStep))));
}`,
  gloss: `roughnessFactor -= moorEdge.z * ${moorLook.gloss.toFixed(2)};`,
} as const

export interface MoorShares {
  heather: number
  bracken: number
  wet: number
}

const slots = 1 << 14

function clamp(value: number) {
  return Math.min(1, Math.max(0, value))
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
    const sides =
      west + (east - west) * ((across + 1) / 3) + south + (north - south) * ((along + 1) / 3)
    return (sides / 2 - elevation) / (cell * cell)
  }

  at(x: number, s: number, elevation: number, level: number, span = 0) {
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
    const middle = Math.max(0.3, 1 - span / 60)
    const dry =
      fault(p / 52, q / 45, seed + 6173) * 0.5 +
      fault(p / 17, q / 14.5, seed + 6197) * 0.78 * middle +
      fine * 0.42
    const deep =
      fault(p / 46, q / 54, seed + 6211) * 0.5 +
      fault(p / 14.5, q / 18, seed + 6221) * 0.78 * middle -
      fine * 0.4
    const slope = Math.sqrt(Math.max(0, 1 / (level * level) - 1))
    const hollow = Math.max(
      -1,
      Math.min(0.62, this.hollow(x, s, elevation, span) * moorLook.hollow),
    )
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
        clamp(slope / 0.3) * 0.26 -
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
  ) {
    const { heather, bracken, wet } = this.at(x, s, elevation, level, span)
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
  const tones = moorTones(world.settings)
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
