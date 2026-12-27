import * as THREE from 'three'
import { type AtmosphereProfile, sunDirection, sunElevation } from './atmosphere'
import { iced, type Landscape, landscapeProfiles } from './landscapes'
import { originAlong, originShader, originSteps } from './origin'
import { facetLevel, facetShader, laidRoad, shoreLevel, shoreMap } from './shore-line'
import { fordDepth, fordShelf, type Settings } from './world'

export const waterOptics = {
  head: 0.02,
  power: 5,
  soften: 2.69,
  spread: 22.7,
  lift: 3,
  low: 0.02,
  high: 0.45,
} as const
export const waterBody = {
  clarity: 0.92,
  bend: 1.77,
  slick: 0.16,
  tilt: 0.075,
  deep: 0.3,
  deepFacing: 0.4,
  calmDepth: 1.5,
  edge: 0.5,
  tint: [0.62, 0.8, 0.72],
  shallowTint: [0.86, 0.94, 0.88],
  mirror: 0.9,
  sharp: 0.45,
  gustBlur: 1.8,
  probeTexels: 8,
  daylight: 3.6,
  traced: [0.32, 60, 420],
} as const

export const waterWind = {
  heading: 0.5,
  stretch: 0.58,
  crest: 1.1,
  octaves: [
    { scale: 0.11, turn: 0.35, drift: [0.25, 0], slope: 0.8 },
    { scale: 0.31, turn: -0.5, drift: [0.5, -0.25], slope: 0.8 },
    { scale: 0.97, turn: 0.55, drift: [-0.75, 0.25], slope: 0.62 },
    { scale: 2.7, turn: -0.75, drift: [1.5, 0.25], slope: 0.62 },
    { scale: 7.3, turn: 0.9, drift: [1.75, -0.5], slope: 0.42 },
  ],
  fade: [0.3, 0.8],
  calm: 0.0004,
  breeze: 0.0014,
  noise: 0.3,
} as const

export const waterHash = {
  across: [0.6232, 0.8799],
  along: [0.0689, 0.86],
  spin: 78.12,
  lift: 31.29,
} as const

export const waterRain = {
  cells: [1.7, 3.1],
  reach: [0.05, 0.3],
  ring: [0.05, 0.16],
  fine: [0.03, 0.09],
  slope: 3.4,
  rough: 0.003,
  grey: 0.6,
  spatter: 0.32,
} as const

export const waterEdge = {
  lift: 0.09,
  rise: 0.015,
  span: 632,
  touch: [-0.06, 0.1, 0.5],
  cut: -0.085,
  most: 49152,
  reach: [-1.75, 1.9],
  wet: 0.55,
  dry: [0.15, 0.95],
  top: [0.045, 0.085],
  line: [0.053, 4.5],
  brim: [0.055, 0.25, 0.92],
  fade: 0.078,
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

export interface WaterClarity {
  absorb: readonly [number, number, number]
  tint: readonly [number, number, number]
}

export const waterClarity: Record<Landscape, WaterClarity> = {
  fjord: { absorb: [0.4, 0.13, 0.1], tint: [0.8, 0.98, 1] },
  alpine: { absorb: [0.5, 0.12, 0.13], tint: [0.9, 1.2, 1.12] },
  highlands: { absorb: [0.34, 0.52, 0.86], tint: [1.05, 0.92, 0.78] },
  forest: { absorb: [0.4, 0.3, 0.5], tint: [0.9, 0.98, 0.84] },
  desert: { absorb: [0.42, 0.1, 0.11], tint: [0.95, 1.12, 1.02] },
  canyon: { absorb: [0.36, 0.34, 0.56], tint: [1.12, 1, 0.84] },
  jungle: { absorb: [0.44, 0.24, 0.42], tint: [0.88, 1.04, 0.84] },
}

export const waterGlitter = {
  slope: 1.7,
  sharp: 900,
  broad: 70,
  far: [0.6, 7],
  path: 0.16,
  pathPower: 28,
  gain: 0.016,
  least: 0.0015,
  most: 5,
  broken: [-0.05, 0.42],
  dash: 2.4,
  blend: [0.35, 0.65],
} as const

export function probeBlur(size: number) {
  return size > waterBody.probeTexels ? Math.log2(size / waterBody.probeTexels) : 0
}

export const waterCover = {
  sky: 0.88,
  roughen: 1.25,
  body: 0.92,
  haze: 0.5,
  mirror: 0.7,
  even: 0.6,
} as const

const vector = (values: readonly number[]) =>
  `vec3(${values.map((value) => value.toFixed(2)).join(', ')})`

export const openWinter = { saturation: 0.4, lightness: 0.8, bed: '#4e585d' } as const

export function bedDepth(height: number) {
  if (height >= 0) return 0
  const lift = (height - fordDepth) / -fordDepth
  return lift <= 0 ? shoreMap.deepest : Math.min(shoreMap.deepest, -fordShelf * Math.log(lift))
}

export function waterMirror(landscape: Landscape) {
  return landscapeProfiles[landscape].mirrorWater === false ? 0 : 1
}

export function touchesShore(low: number, high: number) {
  const [under, over, steep] = waterEdge.touch
  return high > under && low < over + steep * (high - low)
}

export function bankTone(landscape: Landscape) {
  const { field, peat } = landscapeProfiles[landscape]
  return new THREE.Color(peat?.bed ?? field?.soil ?? '#807350')
}

export function bedTone(landscape: Landscape, winter: boolean) {
  const profile = landscapeProfiles[landscape]
  if (profile.peat) return new THREE.Color(profile.peat.bed)
  const soil = new THREE.Color(winter ? '#969b8e' : (profile.field?.soil ?? '#807350'))
  const shore = new THREE.Color(
    profile.shore ? (winter ? '#dde3dc' : '#c5c1a3') : (profile.ground?.light ?? '#c5c1a3'),
  )
  return shore.lerp(soil.multiplyScalar(0.55), 0.6)
}

const around = [0, 0, 1, 0, 1, 1, 0, 1]

export class ShoreDepth {
  texture: THREE.DataTexture
  center = new THREE.Vector2()
  ready = false
  private data = new Uint16Array(shoreMap.size * shoreMap.size * 2)
  private column = 0
  private row = 0
  private levels = new Float32Array(shoreMap.size * shoreMap.size)
  private strip = new Set<number>()
  private ring = new Float32Array(12)
  private high = new Float32Array(4)
  private sent = false

  constructor(
    private height: (x: number, s: number) => number,
    private road = laidRoad,
  ) {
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
      this.sent = true
    }
    this.texture.needsUpdate = true
  }

  private send(first: number, last: number) {
    const line = shoreMap.size * 4
    for (let row = first; row < last; row++)
      this.texture.addUpdateRange((this.slot(0, row) / 2) * 4, line)
  }

  reset() {
    this.ready = false
  }

  private slot(column: number, row: number) {
    const { size } = shoreMap
    return 2 * ((((row % size) + size) % size) * size + (((column % size) + size) % size))
  }

  private write(column: number, row: number, road = this.road(row * shoreMap.cell)) {
    const { cell } = shoreMap
    const x = column * cell
    const height = this.height(x, row * cell)
    const at = this.slot(column, row)
    this.data[at] = THREE.DataUtils.toHalfFloat(bedDepth(height))
    this.levels[at / 2] = shoreLevel(height, x - road)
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
        const start = used * 3
        corners[start] = ring[0] ?? 0
        corners[start + 1] = ring[1] ?? 0
        corners[start + 3] = ring[tip] ?? 0
        corners[start + 4] = ring[tip + 1] ?? 0
        corners[start + 6] = ring[tip + 2] ?? 0
        corners[start + 7] = ring[tip + 3] ?? 0
        used += 3
      }
    }
    sheet.setDrawRange(0, used)
    position.clearUpdateRanges()
    position.addUpdateRange(0, used * 3)
    position.needsUpdate = true
  }

  update(x: number, s: number) {
    const { size, cell } = shoreMap
    const half = size / 2
    const column = Math.round(x / cell)
    const row = Math.round(s / cell)
    this.center.set(column * cell, row * cell)
    const across = column - this.column
    const along = row - this.row
    if (this.ready && !across && !along) return false
    if (!this.ready || Math.abs(across) >= half || Math.abs(along) >= half) {
      for (let r = row - half; r < row + half; r++) {
        const road = this.road(r * cell)
        for (let c = column - half; c < column + half; c++) this.write(c, r, road)
      }
    } else {
      const columns =
        across > 0 ? [this.column + half, column + half] : [column - half, this.column - half]
      for (let c = columns[0] ?? 0; c < (columns[1] ?? 0); c++)
        for (let r = row - half; r < row + half; r++) this.write(c, r)
      const rows = along > 0 ? [this.row + half, row + half] : [row - half, this.row - half]
      for (let r = rows[0] ?? 0; r < (rows[1] ?? 0); r++)
        for (let c = column - half; c < column + half; c++) this.write(c, r)
    }
    if (this.ready && this.sent && !across && Math.abs(along) < half)
      if (along > 0) this.send(this.row + half, row + half)
      else this.send(row - half, this.row - half)
    else {
      this.sent = false
      this.texture.clearUpdateRanges()
    }
    this.column = column
    this.row = row
    this.ready = true
    this.texture.needsUpdate = true
    return true
  }

  depthAt(x: number, s: number) {
    return this.read(x, s, 0)
  }

  levelAt(x: number, s: number) {
    return this.read(x, s, 1)
  }

  waterlineAt(x: number, s: number) {
    return facetLevel(this.levelOf, x, s)
  }

  private levelOf = (column: number, row: number) =>
    THREE.DataUtils.fromHalfFloat(this.data[this.slot(column, row) + 1] ?? 0)

  private read(x: number, s: number, channel: number) {
    const { cell } = shoreMap
    const at = this.slot(Math.round(x / cell), Math.round(s / cell))
    return THREE.DataUtils.fromHalfFloat(this.data[at + channel] ?? 0)
  }

  dispose() {
    this.texture.dispose()
  }
}

export function skylineShare(bounce: number, rough: number) {
  const { lift, low, high } = waterOptics
  const reach = Math.min(1, Math.max(0, (bounce + lift * rough - low) / (high - low)))
  return reach * reach * (3 - 2 * reach)
}

export function waterFresnel(facing: number, rough: number) {
  const { head, power, soften, spread } = waterOptics
  return (
    head +
    ((1 - head) * (1 - facing) ** (power * Math.exp(-soften * rough))) / (1 + spread * rough ** 1.5)
  )
}

export function waterThrough(depth: number, facing: number) {
  return depth * (1 + 1 / Math.sqrt(1 - (1 - facing * facing) / waterBody.bend))
}

const fixed = (value: number, digits = 2) => value.toFixed(digits)

const span = shoreMap.size * shoreMap.cell
const facet = waterBody.tilt * waterGlitter.slope
const lobe = (sharpness: number) => 1 / (4 * sharpness)

const hashSides = `vec4(${[...waterHash.across, ...waterHash.along].map((value) => fixed(value, 4)).join(', ')})`

function rippleOctave(
  { scale, turn, drift, slope }: (typeof waterWind.octaves)[number],
  index: number,
) {
  const cos = Math.cos(waterWind.heading + turn)
  const sin = Math.sin(waterWind.heading + turn)
  const { stretch, crest, fade } = waterWind
  const across = `vec2(${fixed(cos * scale, 5)}, ${fixed(sin * scale, 5)})`
  const along = `vec2(${fixed(-sin * scale * stretch, 5)}, ${fixed(cos * scale * stretch, 5)})`
  const place = index < 2 ? 'warped' : 'p'
  return `
    float keep${index} = 1.0 - smoothstep(${fixed(fade[0])}, ${fixed(fade[1])}, footprint * ${fixed(scale)});
    unresolved += ${fixed((slope * waterBody.tilt) ** 2 * waterWind.noise, 7)} * (1.0 - keep${index} * keep${index});
    if (keep${index} > 0.0) {
      vec3 wave = rippleNoise(vec2(dot(${place}, ${across}), dot(${place}, ${along})) + vec2(${fixed(drift[0])}, ${fixed(drift[1])}) * clock + 512.0 * originCarry(vec2(${fixed(sin * scale, 5)}, ${fixed(cos * scale * stretch, 5)}) / 512.0));
      wave.yz *= (1.0 + ${fixed(crest)} * wave.x) * ${fixed(slope)} * keep${index};
      tilt += wave.y * vec2(${fixed(cos, 5)}, ${fixed(sin, 5)}) + wave.z * vec2(${fixed(-sin * stretch, 5)}, ${fixed(cos * stretch, 5)});
    }`
}

const waterSurface = `
#include <fog_pars_fragment>
uniform float time;
uniform float frozen;
uniform vec3 deepColor;
uniform vec3 waterTint;
uniform vec3 waterAbsorb;
uniform vec3 skyColor;
uniform vec3 horizonColor;
uniform vec3 zenithColor;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 foamColor;
uniform float glitter;
uniform vec3 bedColor;
uniform vec3 bankColor;
uniform sampler2D shoreDepthMap;
uniform vec2 shoreCenter;
uniform float shoreReady;
uniform float mirrorShare;
uniform float waterVeil;
uniform float waterRain;
uniform float shoreFilm;
uniform samplerCube waterReflection;
uniform float waterReflectionStrength;
uniform float waterReflectionBlur;
varying vec3 waterPosition;
${originShader}
vec2 rippleTurn(vec2 across, vec2 along) {
  return fract((across + along) * (vec2(across.y, along.x) * ${fixed(waterHash.spin)} + vec2(along.y, across.x) + ${fixed(waterHash.lift)})) * 2.0 - 1.0;
}
vec2 rippleHash(vec2 cell) {
  vec4 sides = fract(mod(cell.xxyy, 512.0) * ${hashSides});
  return rippleTurn(sides.xy, sides.zw);
}
vec3 rippleNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec4 near = fract(mod(cell.xxyy, 512.0) * ${hashSides});
  vec4 next = fract(mod(cell.xxyy + 1.0, 512.0) * ${hashSides});
  vec2 ga = rippleTurn(near.xy, near.zw);
  vec2 gb = rippleTurn(next.xy, near.zw);
  vec2 gc = rippleTurn(near.xy, next.zw);
  vec2 gd = rippleTurn(next.xy, next.zw);
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd);
  vec2 slope = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
    + du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va);
  return vec3(value, slope);
}
vec2 rainRing(vec2 p, float cells, float seed, vec2 carry) {
  vec2 q = p * cells + 512.0 * carry;
  vec2 cell = floor(q);
  vec2 chance = rippleHash(cell + seed) * 0.5 + 0.5;
  float beat = mod(time, 2048.0) * 1.5 + chance.x * 7.0;
  float age = fract(beat);
  vec2 centre = 0.28 + 0.44 * fract(chance.yx * 57.0 + floor(mod(beat, 256.0)) * vec2(0.618, 0.414));
  vec2 away = fract(q) - centre;
  float reach = length(away);
  float ring = (reach - age * 0.3) * 26.0;
  float wave = sin(ring * 1.6) * exp(-ring * ring * 0.35) * (1.0 - age) * (1.0 - age);
  return away / max(reach, 0.02) * wave * step(0.25, chance.y);
}
vec2 waterDepthAt(vec2 p) {
  vec2 spot = vec2(p.x, -p.y);
  vec2 stored = texture2D(shoreDepthMap, (spot + ${fixed(shoreMap.cell / 2, 1)}) / ${fixed(span, 1)} + originCarry(vec2(0.0, -1.0 / ${fixed(span, 1)}))).rg;
  float reach = max(abs(spot.x - shoreCenter.x), abs(spot.y - shoreCenter.y));
  float known = (1.0 - smoothstep(${fixed(span * 0.45, 1)}, ${fixed(span * 0.49, 1)}, reach)) * shoreReady;
  return mix(vec2(${fixed(shoreMap.deepest, 1)}, ${fixed(-shoreMap.level, 1)}), stored, known);
}
${facetShader}
vec3 probeTap(vec3 way, float lod, vec3 most) {
  vec3 seen = textureLod(waterReflection, way, lod).rgb;
  return vec3(seen.r < most.r ? seen.r : most.r, seen.g < most.g ? seen.g : most.g, seen.b < most.b ? seen.b : most.b);
}
vec3 probeSoft(vec3 way, float lod, vec3 most) {
  vec3 side = normalize(vec3(-way.z, 0.0, way.x));
  vec3 rise = cross(way, side) * ${fixed(Math.PI / 3 / waterBody.probeTexels, 3)};
  side *= ${fixed(Math.PI / 4 / waterBody.probeTexels, 3)};
  return 0.25 * (probeTap(way + side + rise, lod, most) + probeTap(way - side + rise, lod, most)
    + probeTap(way + side - rise, lod, most) + probeTap(way - side - rise, lod, most));
}
void main() {
  vec2 p = waterPosition.xz;
  float liquid = 1.0 - frozen;
  float footprint = max(length(dFdx(p)), length(dFdy(p)));
  vec3 viewDirection = normalize(cameraPosition - waterPosition);
  if (!(dot(p, p) < 1e12 && footprint < 1e6)) {
    p = shoreCenter * vec2(1.0, -1.0);
    footprint = 1e3;
    viewDirection = vec3(0.0, 0.1, 0.995);
  }
  p -= viewDirection.xz * (waterPosition.y / max(viewDirection.y, 0.02));
  vec2 sounding = waterDepthAt(p);
  if (abs(sounding.y) < ${fixed(shoreMap.near)} && footprint < ${fixed(waterEdge.far[1])}) sounding.y = waterlineAt(p);
  float below = -sounding.y;
  float depth = max(sounding.x, 0.0);
  float steep = 0.0;
  float offshore = 1e3;
  if (liquid > 0.0 && depth < ${fixed(waterEdge.shallow[1])} && footprint < ${fixed(waterEdge.far[1])}) {
    steep = length(vec2(waterDepthAt(p + vec2(1.5, 0.0)).y, waterDepthAt(p + vec2(0.0, 1.5)).y) - sounding.y) / 1.5;
    offshore = below / max(steep, ${fixed(waterEdge.gentlest)});
  }
  bool shoreline = offshore > ${fixed(waterEdge.reach[0])} && offshore < ${fixed(waterEdge.reach[1])};
  if (shoreFilm > 0.5 && !(shoreline && below < 0.06)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float clock = mod(time, 2048.0) * liquid;
  vec2 tilt = vec2(0.0);
  vec2 rings = vec2(0.0);
  float gust = 0.6;
  float unresolved = 0.0;
  vec3 swell = vec3(0.0);
  vec3 crossSea = vec3(0.0);
  if (frozen > 0.0) {
    swell = rippleNoise(vec2(p.x * 0.008 + p.y * 0.004, p.y * 0.022 - p.x * 0.006) + 512.0 * originCarry(vec2(0.004, 0.022) / 512.0));
    crossSea = rippleNoise(vec2(p.x * 0.032 - p.y * 0.019, p.y * 0.027 + p.x * 0.014) + 512.0 * originCarry(vec2(-0.019, 0.027) / 512.0));
    gust = mix(${fixed(waterBody.slick)}, 1.2, smoothstep(-0.25, 0.25, swell.x));
  } else if (shoreFilm > 0.5) {
    gust = ${fixed(waterEdge.still)};
  } else {
    swell = rippleNoise(vec2(p.x * 0.0052 + p.y * 0.0028, p.y * 0.0091 - p.x * 0.005) + vec2(0.011, -0.008) * clock + 512.0 * originCarry(vec2(0.0028, 0.0091) / 512.0));
    vec2 drawn = p + swell.yz * 9.0;
    float streaky = 1.0 - smoothstep(4.0, 24.0, footprint);
    if (streaky > 0.0)
      crossSea = rippleNoise(vec2(drawn.x * 0.0105 + drawn.y * 0.0057, drawn.y * 0.035 - drawn.x * 0.0191) + vec2(0.017, 0.013) * clock + 512.0 * originCarry(vec2(0.0057, 0.035) / 512.0)) * streaky;
    gust = mix(${fixed(waterBody.slick)}, 1.25, smoothstep(-0.34, 0.3, swell.x + crossSea.x * 0.55));
    gust *= 1.0 - 0.55 * streaky * (1.0 - smoothstep(0.0, 0.11, abs(crossSea.x + swell.x * 0.3 + 0.05)));
    vec2 warped = p + crossSea.yz * 1.6;${waterWind.octaves.map(rippleOctave).join('')}
    float sheltered = mix(0.35, 1.0, smoothstep(0.0, ${fixed(waterBody.calmDepth, 1)}, depth));
    gust *= sheltered * mix(1.0, ${fixed(waterCover.roughen)}, waterVeil);
    tilt *= gust;
    float falling = waterRain * (1.0 - smoothstep(${fixed(waterRain.ring[0])}, ${fixed(waterRain.ring[1])}, footprint));
    if (falling > 0.0) {
      rings = rainRing(p, ${fixed(waterRain.cells[0], 1)}, 0.0, originCarry(vec2(0.0, ${fixed(waterRain.cells[0], 1)} / 512.0)));
      float drizzle = 1.0 - smoothstep(${fixed(waterRain.fine[0])}, ${fixed(waterRain.fine[1])}, footprint);
      if (drizzle > 0.0) rings += drizzle * rainRing(p + 0.37, ${fixed(waterRain.cells[1], 1)}, 41.0, originCarry(vec2(0.0, ${fixed(waterRain.cells[1], 1)} / 512.0)));
      tilt += rings * ${fixed(waterRain.slope)} * falling;
    }
  }
  float variance = unresolved * gust * gust + mix(${fixed(waterWind.calm, 5)}, ${fixed(waterWind.breeze, 5)}, clamp(gust, 0.0, 1.0)) + ${fixed(waterRain.rough, 4)} * waterRain * smoothstep(${fixed(waterRain.reach[0])}, ${fixed(waterRain.reach[1])}, footprint);
  float rough = sqrt(variance);
  vec3 normal = normalize(vec3(-tilt.x * ${fixed(waterBody.tilt, 3)}, 1.0, -tilt.y * ${fixed(waterBody.tilt, 3)}));
  float facing = clamp(dot(normal, viewDirection), 0.0, 1.0);
  vec3 bounce = reflect(-viewDirection, normal);
  float raised = bounce.y + rough * ${fixed(waterOptics.lift)};
  vec3 skyline = mix(horizonColor, zenithColor, smoothstep(${fixed(waterOptics.low)}, ${fixed(waterOptics.high)}, raised) * (1.0 - ${fixed(waterCover.even)} * waterVeil));
  skyline = mix(skyline, skyColor, 0.18);
  float horizon = 1.0 - smoothstep(0.07, 0.48, bounce.y);
  if (waterReflectionStrength > 0.0 && liquid > 0.0 && shoreFilm < 0.5 && horizon > 0.0) {
    float blur = ${fixed(waterBody.sharp)} + gust * ${fixed(waterBody.gustBlur)} + smoothstep(1.0, 8.0, footprint);
    vec3 reflected = probeSoft(normalize(vec3(bounce.x, max(bounce.y + rough * 0.7, 0.02), bounce.z)), max(max(blur, waterReflectionBlur) - 1.0, 0.0), skyline * 1.4);
    skyline = mix(skyline, reflected, waterReflectionStrength * horizon * ${fixed(waterBody.mirror)});
  }
  float shoreShade = (1.0 - smoothstep(0.0, 5.0, depth)) * liquid;
  skyline *= 1.0 - 0.2 * shoreShade;
  skyline *= mix(1.0, ${fixed(waterCover.sky)}, waterVeil * liquid);
  float fresnel = ${fixed(waterOptics.head)} + ${fixed(1 - waterOptics.head)} * pow(1.0 - facing, ${fixed(waterOptics.power, 1)} * exp(-${fixed(waterOptics.soften)} * rough)) / (1.0 + ${fixed(waterOptics.spread, 1)} * rough * sqrt(rough));
  vec3 body = deepColor * waterTint * ${vector(waterBody.tint)} * (${fixed(waterBody.deep)} + ${fixed(waterBody.deepFacing)} * facing);
  float pebbled = 0.0;
  if (depth < ${fixed(shoreMap.deepest, 1)}) {
    float through = depth * (1.0 + 1.0 / sqrt(1.0 - (1.0 - facing * facing) / ${fixed(waterBody.bend)}));
    vec3 clear = exp(-through * waterAbsorb) * ${fixed(waterBody.clarity)} * (1.0 - smoothstep(${fixed(shoreMap.deepest / 2, 1)}, ${fixed(shoreMap.deepest, 1)}, depth)) * mix(1.0, 0.25, frozen);
    vec3 bed = mix(bedColor, mix(vec3(dot(bedColor, vec3(0.2126, 0.7152, 0.0722))), bedColor, ${fixed(waterEdge.stone[0])}) * ${fixed(waterEdge.stone[1])}, liquid);
    bed = mix(bed, bankColor, (1.0 - smoothstep(0.0, ${fixed(waterEdge.shelf)}, depth)) * liquid);
    float stony = (1.0 - smoothstep(${fixed(waterEdge.grain[0])}, ${fixed(waterEdge.grain[1])}, footprint)) * (1.0 - smoothstep(${fixed(waterEdge.pebbles[0])}, ${fixed(waterEdge.pebbles[1])}, depth)) * (1.0 - smoothstep(0.9, ${fixed(waterEdge.reach[1])}, offshore)) * liquid;
    if (stony > 0.0) {
      pebbled = rippleNoise(p * ${fixed(waterEdge.pebble)} + 512.0 * originCarry(vec2(0.0, ${fixed(waterEdge.pebble)} / 512.0))).x;
      bed *= 1.0 + pebbled * ${fixed(waterEdge.mottle)} * stony;
    }
    body = mix(body, bed, clear);
  }
  if (frozen > 0.0) {
    vec2 drift = vec2(p.x*0.024+p.y*0.009,p.y*0.15-p.x*0.056) + 512.0*originCarry(vec2(0.009,0.15)/512.0);
    float blown = rippleNoise(drift + crossSea.yz*0.75).x;
    float fracture = abs(crossSea.x + swell.x*0.48 + blown*0.12);
    float seam = 1.0-smoothstep(0.002,0.01+fwidth(fracture),fracture);
    float powder = smoothstep(-0.44,0.46,swell.x + crossSea.x*0.41 + blown*0.65);
    body *= mix(vec3(0.69,0.77,0.82),vec3(1.05),powder) + 0.07*seam;
    fresnel *= 0.46-0.18*powder;
  } else {
    float shallows = smoothstep(0.05, 1.2, depth) * (1.0 - smoothstep(1.2, 6.5, depth));
    body *= mix(vec3(1.0), ${vector(waterBody.shallowTint)}, shallows);
  }
  body *= mix(1.0, ${fixed(waterCover.body)}, waterVeil * liquid);
  float film = smoothstep(0.0, ${fixed(waterBody.edge)}, depth);
  fresnel *= mix(1.0, mix(0.3, 1.0, film), liquid);
  float distantRain = waterRain * smoothstep(${fixed(waterRain.reach[0])}, ${fixed(waterRain.reach[1] * 8)}, footprint);
  skyline = mix(skyline, vec3(dot(skyline, vec3(0.2126, 0.7152, 0.0722))), distantRain * ${fixed(waterRain.grey)});
  body = mix(body, foamColor * 0.3, distantRain * ${fixed(waterRain.spatter)});
  vec3 color = mix(body, skyline, fresnel * mix(1.0, 0.86, frozen));
  if (glitter > 0.0 && liquid > 0.0 && shoreFilm < 0.5) {
    float distant = smoothstep(${fixed(waterGlitter.far[0])}, ${fixed(waterGlitter.far[1], 1)}, footprint);
    vec3 halfway = normalize(viewDirection + sunDirection);
    vec2 need = halfway.xz / max(halfway.y, 0.05) + tilt * ${fixed(facet, 4)};
    float spread = mix(${fixed(lobe(waterGlitter.sharp), 6)}, ${fixed(lobe(waterGlitter.broad), 6)}, distant) + variance;
    float away = dot(need, need);
    float glint = exp(-away / (2.0 * spread)) / spread + ${fixed(waterGlitter.path)} * exp(-away * ${fixed(2 * waterGlitter.pathPower, 1)}) * ${fixed(4 * waterGlitter.pathPower, 1)};
    float shine = 0.02 + 0.98 * pow(1.0 - clamp(dot(viewDirection, halfway), 0.0, 1.0), 5.0);
    float gleam = shine * ${fixed(waterGlitter.gain, 3)} / (0.08 + viewDirection.y);
    if (glint * gleam > ${fixed(waterGlitter.least, 4)}) {
      float level = log2(max(footprint, 0.02) * ${fixed(waterGlitter.dash)});
      float size = exp2(-floor(level));
      vec2 grain = vec2(0.0, 1.0) * size / 512.0;
      float share = smoothstep(${fixed(waterGlitter.blend[0])}, ${fixed(waterGlitter.blend[1])}, fract(level));
      float grains = 0.0;
      if (share < 1.0) grains += (1.0 - share) * rippleNoise(p * size + vec2(0.5, -0.75) * clock + 512.0 * originCarry(grain)).x;
      if (share > 0.0) grains += share * rippleNoise(p * size * 0.5 + vec2(0.5, -0.75) * clock + 512.0 * originCarry(grain * 0.5)).x;
      float dashes = smoothstep(${fixed(waterGlitter.broken[0])}, ${fixed(waterGlitter.broken[1])}, grains);
      glint *= 0.12 + 2.6 * dashes * dashes;
    }
    float lit = glint * gleam;
    color += sunColor * (lit / (1.0 + lit / ${fixed(waterGlitter.most, 1)})) * glitter * film;
  }
  float cover = 1.0 - shoreFilm;
  if (shoreline) {
    float close = 1.0 - smoothstep(${fixed(waterEdge.far[0])}, ${fixed(waterEdge.far[1])}, footprint);
    vec3 lace = rippleNoise(p * 0.55 + vec2(0.25, 0.0) * clock * 0.25 + 512.0 * originCarry(vec2(0.0, 0.55 / 512.0)));
    float lap = offshore + ${fixed(waterEdge.lap)} * sin(clock * 0.9 + lace.x * 7.0) + lace.x * 0.7 + pebbled * 0.35;
    float rim = smoothstep(${fixed(waterEdge.foam[0])}, 0.0, lap) * (1.0 - smoothstep(0.1, ${fixed(waterEdge.foam[1])}, lap)) * (1.0 - smoothstep(${fixed(waterEdge.shallow[0])}, ${fixed(waterEdge.shallow[1])}, depth));
    float foam = 0.0;
    if (rim * close > 0.0) {
      float froth = 0.0;
      if (footprint < ${fixed(waterEdge.grain[1])}) froth = (1.0 - smoothstep(${fixed(waterEdge.grain[0])}, ${fixed(waterEdge.grain[1])}, footprint)) * rippleNoise(p * ${fixed(waterEdge.froth)} - vec2(0.25, 0.5) * clock + 512.0 * originCarry(vec2(0.0, ${fixed(waterEdge.froth)} / 512.0))).x;
      float torn = smoothstep(0.06, 0.5, pebbled * 0.5 + froth * 0.75 + lace.x * 0.7);
      foam = rim * torn * close * (0.24 + 0.34 * min(gust + waterVeil * 0.3, 1.0));
    }
    vec3 thin = color * mix(0.7, 1.0, smoothstep(0.0, 1.5, depth));
    color = mix(color, foamColor, foam);
    fresnel *= 1.0 - foam;
    if (shoreFilm > 0.5) {
      float away = -offshore;
      float line = min(${fixed(waterEdge.line[0], 3)}, steep * footprint * ${fixed(waterEdge.line[1])});
      float under = (1.0 - smoothstep(0.003, 0.054, below)) * (1.0 - smoothstep(${fixed(waterEdge.afloat[0])}, ${fixed(waterEdge.afloat[1])}, depth));
      float soaked = (1.0 - smoothstep(${fixed(waterEdge.dry[0])}, ${fixed(waterEdge.dry[1])}, away + pebbled * 0.25)) * (1.0 - smoothstep(${fixed(waterEdge.top[0], 3)}, ${fixed(waterEdge.top[1], 3)}, sounding.y)) * under;
      float brim = (1.0 - smoothstep(line, min(line * 1.6 + ${fixed(waterEdge.brim[0])} + steep * ${fixed(waterEdge.brim[1])}, ${fixed(waterEdge.fade, 3)}), sounding.y)) * (1.0 - smoothstep(${fixed(waterEdge.strip[0])}, ${fixed(waterEdge.strip[1])}, away)) * under * ${fixed(waterEdge.brim[2])};
      color = mix(mix(skyline * fresnel, thin, brim), foamColor, foam);
      cover = max(max(soaked * ${fixed(waterEdge.wet)}, brim) * close, foam);
    }
  }
  float mirror = liquid * clamp(fresnel * mix(1.0, ${fixed(waterBody.traced[0])}, smoothstep(${fixed(waterBody.traced[1], 1)}, ${fixed(waterBody.traced[2], 1)}, vFogDepth)), 0.012, 0.92) * mirrorShare * mix(1.0, ${fixed(waterCover.mirror)}, waterVeil);
  gl_FragColor = vec4(color, mix(1.0 + mirror, cover, shoreFilm));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * mix(1.0, mix(${fixed(waterCover.haze)}, 1.0, fogFactor), waterVeil * liquid));
  #endif
}`

function shoreSheet() {
  const geometry = new THREE.BufferGeometry()
  const corners = new THREE.BufferAttribute(new Float32Array(waterEdge.most * 3), 3)
  corners.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', corners)
  geometry.setDrawRange(0, 0)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), waterEdge.span * Math.SQRT1_2)
  return geometry
}

export class Water {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  film: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private reflection = { value: null as THREE.CubeTexture | null }
  private reflectionStrength = { value: 0 }
  private reflectionBlur = { value: 0 }
  shore: ShoreDepth | null
  private hue = { h: 0, s: 0, l: 0 }
  private tint = new THREE.Color()
  constructor(scene: THREE.Scene, height?: (x: number, s: number) => number) {
    this.shore = height ? new ShoreDepth(height) : null
    const material = new THREE.ShaderMaterial({
      fog: true,
      blending: THREE.NoBlending,
      uniforms: {
        ...THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog ?? {},
          {
            time: { value: 0 },
            deepColor: { value: new THREE.Color('#7595a7') },
            waterTint: { value: new THREE.Vector3(1, 1, 1) },
            waterAbsorb: { value: new THREE.Vector3(...waterClarity.fjord.absorb) },
            foamColor: { value: new THREE.Color('#dfe6e6') },
            skyColor: { value: new THREE.Color('#dce7e8') },
            horizonColor: { value: new THREE.Color('#dce7e8') },
            zenithColor: { value: new THREE.Color('#9fbcd0') },
            frozen: { value: 0 },
            sunDirection: { value: new THREE.Vector3(0, 1, 0) },
            sunColor: { value: new THREE.Color() },
            glitter: { value: 0 },
            bedColor: { value: new THREE.Color('#5a5546') },
            bankColor: { value: new THREE.Color('#5a5546') },
            shoreReady: { value: 0 },
            mirrorShare: { value: 1 },
            waterVeil: { value: 0 },
            waterRain: { value: 0 },
          },
        ]),
        shoreDepthMap: { value: this.shore?.texture ?? null },
        shoreCenter: { value: new THREE.Vector2() },
        waterReflection: this.reflection,
        waterReflectionStrength: this.reflectionStrength,
        waterReflectionBlur: this.reflectionBlur,
        shoreFilm: { value: 0 },
        originSteps,
      },
      vertexShader: `
#include <fog_pars_vertex>
varying vec3 waterPosition;
void main() {
  waterPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: waterSurface,
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000, 80, 80), material)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.position.y = waterEdge.rise
    const film = new THREE.ShaderMaterial({
      fog: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: material.vertexShader,
      fragmentShader: material.fragmentShader,
    })
    film.uniforms = { ...material.uniforms, shoreFilm: { value: 1 } }
    this.film = new THREE.Mesh(shoreSheet(), film)
    this.film.position.z = waterEdge.lift
    this.film.visible = false
    this.mesh.add(this.film)
    scene.add(this.mesh)
  }
  update(x: number, s: number, time: number) {
    this.mesh.position.x = x
    this.mesh.position.z = -s
    if (this.shore) {
      if (this.shore.update(x, s)) this.shore.outline(this.film.geometry)
      this.mesh.material.uniforms.shoreCenter?.value.set(
        this.shore.center.x,
        this.shore.center.y - originAlong(),
      )
      this.film.position.x = this.shore.center.x - x
      this.film.position.y = this.shore.center.y - s
      if (this.mesh.material.uniforms.shoreReady) this.mesh.material.uniforms.shoreReady.value = 1
      this.film.visible = this.mesh.material.uniforms.frozen?.value === 0
    }
    if (this.mesh.material.uniforms.time) this.mesh.material.uniforms.time.value = time
  }
  reflect(texture: THREE.CubeTexture | null, size = 0, strength = 1) {
    this.reflection.value = texture
    this.reflectionStrength.value = texture ? strength : 0
    this.reflectionBlur.value = probeBlur(size)
  }
  setAppearance(settings: Pick<Settings, 'landscape' | 'season'>, profile: AtmosphereProfile) {
    const { landscape } = settings
    const winter = settings.season === 'winter'
    const frozen = iced(settings)
    const light =
      Math.min(
        1,
        Math.max(
          0.08,
          (profile.sunlight * sunElevation(profile.sunHeight) + profile.fill) / waterBody.daylight,
        ),
      ) ** 1.2
    const peat = landscapeProfiles[landscape].peat
    const thawed = winter && !frozen && !peat
    this.mesh.material.uniforms.bedColor?.value
      .copy(thawed ? new THREE.Color(openWinter.bed) : bedTone(landscape, winter))
      .multiplyScalar(light)
    this.mesh.material.uniforms.bankColor?.value
      .copy(thawed ? new THREE.Color(openWinter.bed) : bankTone(landscape))
      .multiplyScalar(light * waterEdge.soil)
    const { absorb, tint } = waterClarity[landscape]
    this.mesh.material.uniforms.waterAbsorb?.value.set(...absorb)
    this.mesh.material.uniforms.waterTint?.value.set(...(frozen ? [1, 1, 1] : tint))
    this.mesh.material.uniforms.foamColor?.value
      .set(profile.waterSky)
      .lerp(this.tint.set('#ffffff'), 0.5)
      .multiplyScalar(light * 0.85)
    this.mesh.material.uniforms.sunDirection?.value.copy(sunDirection(profile.sunHeight))
    this.mesh.material.uniforms.sunColor?.value.set(profile.sun)
    if (this.mesh.material.uniforms.glitter)
      this.mesh.material.uniforms.glitter.value = profile.sunGlow * 1.5 * (1 - profile.veil)
    const deep: THREE.Color | undefined = this.mesh.material.uniforms.deepColor?.value
    deep?.set(frozen ? profile.frozenWater : profile.water)
    if (deep && peat && !frozen) deep.multiply(this.tint.set(peat.tint))
    if (deep && thawed) {
      deep.getHSL(this.hue)
      deep.setHSL(this.hue.h, this.hue.s * openWinter.saturation, this.hue.l * openWinter.lightness)
    }
    this.mesh.material.uniforms.skyColor?.value.set(profile.waterSky)
    this.mesh.material.uniforms.horizonColor?.value.set(profile.horizon)
    this.mesh.material.uniforms.zenithColor?.value.set(profile.sky)
    if (this.mesh.material.uniforms.frozen)
      this.mesh.material.uniforms.frozen.value = frozen ? 1 : 0
    if (this.mesh.material.uniforms.mirrorShare)
      this.mesh.material.uniforms.mirrorShare.value = waterMirror(landscape)
    if (this.mesh.material.uniforms.waterVeil)
      this.mesh.material.uniforms.waterVeil.value = profile.veil
    if (this.mesh.material.uniforms.waterRain)
      this.mesh.material.uniforms.waterRain.value = profile.wet && !frozen ? 1 : 0
  }
  dispose() {
    this.shore?.dispose()
    this.film.geometry.dispose()
    this.film.material.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
