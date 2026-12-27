import * as THREE from 'three'
import type { DirtState } from './dirt'
import { landscapeProfiles } from './landscapes'
import { skylineShade } from './skyline'
import { SteadyValues, steadyBeforeRender, steadySurface } from './steady'

export const coverLayout = { columns: 96, rows: 32, tall: 1.9, wide: 1.25 } as const

export const coverKinds = ['paint', 'foam', 'rinse', 'dry'] as const
export type CoverKind = (typeof coverKinds)[number]
export type CoverFace = 'left' | 'right' | 'top'
const coverFaces: readonly CoverFace[] = ['left', 'right', 'top']

export class Coverage {
  data = new Uint8Array(coverLayout.columns * coverLayout.rows * 3 * 4)
  texture: THREE.DataTexture
  constructor() {
    const { columns, rows } = coverLayout
    this.texture = new THREE.DataTexture(this.data, columns, rows * 3, THREE.RGBAFormat)
    this.texture.magFilter = THREE.LinearFilter
    this.texture.minFilter = THREE.LinearFilter
    this.texture.needsUpdate = true
  }
  stamp(kind: CoverKind, face: CoverFace, along: number, across: number, radius: number, gain = 1) {
    this.touched.value = 1
    const { columns, rows } = coverLayout
    const channel = coverKinds.indexOf(kind)
    const band = coverFaces.indexOf(face) * rows
    const reachX = radius * columns
    const centreX = along * columns
    const centreY = across * rows
    const spanX = Math.max(1, Math.abs(reachX))
    const spanY = Math.max(1, this.tall(face, radius) * rows)
    const x0 = Math.max(0, Math.floor(centreX - spanX))
    const x1 = Math.min(columns - 1, Math.ceil(centreX + spanX))
    const y0 = Math.max(0, Math.floor(centreY - spanY))
    const y1 = Math.min(rows - 1, Math.ceil(centreY + spanY))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const far = Math.hypot((x + 0.5 - centreX) / spanX, (y + 0.5 - centreY) / spanY)
        if (far >= 1) continue
        const at = ((band + y) * columns + x) * 4 + channel
        const soft = (1 - far) * (1 - far) * (3 - 2 * (1 - far))
        const level = Math.round(255 * Math.min(1, soft * 1.6) * gain)
        const now = this.data[at] as number
        if (gain < 1) this.data[at] = Math.min(255, now + level)
        else if (level > now) this.data[at] = level
      }
    this.texture.needsUpdate = true
  }
  private tall(face: CoverFace, radius: number) {
    return radius * (face === 'top' ? this.aspect.top : this.aspect.side)
  }
  aspect = { side: 2.4, top: 1.8 }
  touched = { value: 0 }
  fill(kind: CoverKind, level: number) {
    const channel = coverKinds.indexOf(kind)
    const value = Math.round(255 * Math.min(1, Math.max(0, level)))
    for (let at = channel; at < this.data.length; at += 4) this.data[at] = value
    this.touched.value = value > 0 || this.data.some((held) => held > 0) ? 1 : 0
    this.texture.needsUpdate = true
  }
  raise(kind: CoverKind, level: number) {
    const channel = coverKinds.indexOf(kind)
    const value = Math.round(255 * Math.min(1, Math.max(0, level)))
    for (let at = channel; at < this.data.length; at += 4)
      if ((this.data[at] as number) < value) this.data[at] = value
    if (value > 0) this.touched.value = 1
    this.texture.needsUpdate = true
  }
  share(kind: CoverKind) {
    const channel = coverKinds.indexOf(kind)
    let total = 0
    for (let at = channel; at < this.data.length; at += 4)
      total += (this.data[at] as number) > 96 ? 1 : 0
    return total / (this.data.length / 4)
  }
  level(kind: CoverKind, face: CoverFace, along: number, across: number) {
    const { columns, rows } = coverLayout
    const x = Math.min(columns - 1, Math.max(0, Math.floor(along * columns)))
    const y = Math.min(rows - 1, Math.max(0, Math.floor(across * rows)))
    const at = ((coverFaces.indexOf(face) * rows + y) * columns + x) * 4 + coverKinds.indexOf(kind)
    return (this.data[at] as number) / 255
  }
  dispose() {
    this.texture.dispose()
  }
}

export const grimeReach = { shortest: 0.3, tallest: 0.5, share: 0.42 } as const

export const grimeSeat = {
  ceiling: 0.16,
  ragged: 0.5,
  arch: 0.3,
  fanLift: 1.45,
  fanReach: 1.3,
  tailLift: 1.15,
  opaque: 0.9,
  pane: 0.55,
  soakDarken: 0.15,
  chalk: 0.2,
  earthy: 1,
  wakeFrom: 1.2,
  wakeLift: 3.2,
  wake: 1,
  cakeFrom: 0.45,
  cakeFull: 0.9,
  cakeWake: 0.3,
  dustGain: 1.6,
  haze: 0.5,
  thick: 0.25,
  envDull: 0.25,
  shineDull: 0.2,
  settle: 0.4,
  settleFrom: 0.35,
  settleFull: 1,
} as const

function f(value: number) {
  return value.toFixed(3)
}

export function unit(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

function smooth(edge0: number, edge1: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export interface SeatPoint {
  above: number
  behind: number
  rear: number
  skyward: number
}

export function dirtSeat(point: SeatPoint, top: number) {
  const low = (1 - smooth(-0.1 * top, top, point.above)) ** 2
  const lift = top * grimeSeat.fanLift * Math.exp(-Math.max(point.behind, 0) / grimeSeat.fanReach)
  const fan = smooth(-0.2, 0.25, point.behind) * (1 - smooth(lift * 0.5, lift, point.above))
  const tail = (point.rear * (1 - smooth(top * 0.05, top * grimeSeat.tailLift, point.above))) ** 2
  const seat = Math.max(low, fan * 0.95, tail * 0.8) * (1 - point.skyward)
  return Math.max(seat, grimeSeat.ceiling)
}

export function dustSeat(point: SeatPoint, top: number, dust = 0) {
  const reach = 1 - smooth(top * grimeSeat.wakeFrom, top * grimeSeat.wakeLift, point.above)
  const wake = point.rear * reach * grimeSeat.wake * (1 - point.skyward)
  const settled =
    point.skyward *
    grimeSeat.settle *
    smooth(grimeSeat.settleFrom, grimeSeat.settleFull, Math.min(1, dust * grimeSeat.dustGain))
  return Math.max(dirtSeat(point, top), wake, settled)
}

export const grimeRest = { film: 0.0005, veil: 0.017 } as const

export const grimeBounds = { reach: 50 } as const
export const dropLight = { night: 0.12, full: 1.35 }

export const wiperLayout = {
  period: 1.3,
  rest: 0.05,
  reach: 1.78,
  cover: 0.55,
  fine: 52,
  coarse: 27,
  drizzle: 0.6,
  blur: 0.14,
  refill: 1.8,
  settled: 60,
} as const

export const snowScreen = {
  cover: 0.55,
  fine: 96,
  coarse: 52,
  flake: 0.85,
  slush: 0.7,
  clumps: 14,
  melt: { still: 6, moving: 2.5, pace: 25 },
} as const

export function meltSeconds(speed: number) {
  const { still, moving, pace } = snowScreen.melt
  return still + (moving - still) * Math.min(1, Math.abs(speed) / pace)
}

export class GrimeUniforms {
  layers = { value: new THREE.Vector4() }
  tint = { value: new THREE.Color(landscapeProfiles.highlands.grime) }
  mudTint = { value: new THREE.Color(landscapeProfiles.highlands.mud) }
  soak = { value: 0 }
  show(state: DirtState) {
    this.layers.value.set(unit(state.dust), unit(state.spatter), unit(state.mud), unit(state.crust))
    this.soak.value = unit(state.wet)
  }
  frame = { value: new THREE.Matrix4() }
  span = { value: new THREE.Vector4(-2.3, 2.3, 0.345, 1.3) }
  rise = { value: new THREE.Vector2(0.2, 0.5) }
  screen = { value: new THREE.Vector4() }
  screenHalf = { value: 0 }
  stand(sill: number, top: number) {
    const band = (top - sill) * grimeReach.share
    this.rise.value.set(sill, Math.min(grimeReach.tallest, Math.max(grimeReach.shortest, band)))
  }
  wet = { value: 0 }
  rain = { value: 0 }
  snow = { value: 0 }
  thaw = { value: 0 }
  light = { value: 1 }
  wipe = { value: new THREE.Vector4(0, 1, wiperLayout.settled, 1) }
  blades = { value: 0 }
  paintNext = { value: new THREE.Color() }
  cover = new Coverage()
  coverMap = { value: this.cover.texture }
  covered = this.cover.touched
  slide = { value: 0 }
  along(z: number) {
    const span = this.span.value
    return Math.min(1, Math.max(0, (z - span.x) / Math.max(0.001, span.y - span.x)))
  }
  scrub = { value: 0 }
  steady = new SteadyValues()
    .keep(this.layers, 'value', 0, 1)
    .keep(this.tint, 'value', 0, 1)
    .keep(this.mudTint, 'value', 0, 1)
    .keep(this.soak, 'value', 0, 1)
    .keep(this.frame, 'value')
    .keep(this.span, 'value', -grimeBounds.reach, grimeBounds.reach)
    .keep(this.rise, 'value', -grimeBounds.reach, grimeBounds.reach)
    .keep(this.screen, 'value', -grimeBounds.reach, grimeBounds.reach)
    .keep(this.screenHalf, 'value', 0, grimeBounds.reach)
    .keep(this.wet, 'value', 0, 1)
    .keep(this.rain, 'value', 0, 1)
    .keep(this.snow, 'value', 0, 1)
    .keep(this.thaw, 'value', 0, 1)
    .keep(this.light, 'value', 0, 1)
    .keep(this.wipe, 'value', 0, wiperLayout.settled)
    .keep(this.blades, 'value', 0, 2)
    .keep(this.paintNext, 'value', 0, 1)
    .keep(this.slide, 'value', 0, 1)
    .keep(this.scrub, 'value', 0, 1)
    .keep(this.covered, 'value', 0, 1)
  stamp(kind: CoverKind, x: number, y: number, z: number, radius: number, top: boolean, gain = 1) {
    const along = this.along(z)
    const span = this.span.value
    const reach = radius / Math.max(0.5, span.y - span.x)
    this.cover.aspect.side = (span.y - span.x) / coverLayout.tall
    this.cover.aspect.top = (span.y - span.x) / (coverLayout.wide * 2)
    if (top) this.cover.stamp(kind, 'top', along, x / (coverLayout.wide * 2) + 0.5, reach, gain)
    else this.cover.stamp(kind, x < 0 ? 'left' : 'right', along, y / coverLayout.tall, reach, gain)
  }
}

const grimeShared = `
bool grimeBroken(vec4 value) {
  return any(isnan(value)) || any(isinf(value)) || any(greaterThan(abs(value), vec4(65000.0)));
}
uniform vec4 grimeLayers;
uniform vec3 grimeTint;
uniform vec3 grimeMudTint;
uniform float grimeSoak;
uniform vec4 grimeSpan;
uniform vec2 grimeRise;
varying vec3 vGrimeNormal;
varying vec3 vGrimePosition;
const mat3 grimeTurn = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float grimeHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float grimeNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 low = fract(cell * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
  vec3 high = fract((cell + 1.0) * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
  vec4 across = vec4(low.x, high.x, low.x, high.x);
  vec4 up = vec4(low.yy, high.yy);
  vec4 area = across * up;
  vec4 sum = across + up;
  vec4 corners = mix(fract(area * low.z * (sum + low.z)), fract(area * high.z * (sum + high.z)), f.z);
  vec2 edge = mix(corners.xz, corners.yw, f.x);
  return mix(edge.x, edge.y, f.y);
}
float grimeCloud(vec3 p) {
  float sum = 0.5 * grimeNoise(p);
  p = grimeTurn * p * 2.03 + 7.1;
  sum += 0.3 * grimeNoise(p);
  p = grimeTurn * p * 2.11 + 3.7;
  return sum + 0.2 * grimeNoise(p);
}
float grimeDots(vec3 p, float share) {
  vec3 cell = floor(p);
  vec3 centre = (vec3(grimeHash(cell + 3.1), grimeHash(cell + 5.7), grimeHash(cell + 9.2)) - 0.5) * 0.4;
  float size = 0.14 + 0.2 * grimeHash(cell + 1.9);
  float round = 1.0 - smoothstep(size * 0.15, size, length(fract(p) - 0.5 - centre));
  float chance = max(share, 0.0001);
  return round * (1.0 - smoothstep(chance * 0.8, chance, grimeHash(cell + 11.3)));
}
`

const grimeCommon = `${grimeShared}
uniform float grimeWet;
uniform vec3 grimePaintNext;
uniform sampler2D grimeCoats;
uniform float grimeCovers;
uniform float grimeSlide;
uniform float grimeScrub;
`

const glassCommon = `${grimeShared}
uniform vec4 grimeScreen;
uniform float grimeScreenHalf;
uniform float grimeRain;
uniform float grimeSnow;
uniform float grimeThaw;
uniform float grimeLight;
uniform vec4 grimeWipe;
uniform float grimeBlades;
float grimeBead(vec2 face, float scale, float salt, float fill, out float shine) {
  vec2 grid = face * scale;
  vec2 cell = floor(grid);
  vec2 local = fract(grid) - 0.5;
  float present = step(grimeHash(vec3(cell, salt)), fill);
  vec2 centre = (vec2(grimeHash(vec3(cell, salt + 1.3)), grimeHash(vec3(cell, salt + 2.9))) - 0.5) * 0.5;
  float size = 0.14 + 0.2 * grimeHash(vec3(cell, salt + 4.1));
  float reach = length(local - centre) / size;
  float resolved = 1.0 - smoothstep(${f(wiperLayout.blur)}, ${f(wiperLayout.blur * 2.5)}, max(fwidth(grid.x), fwidth(grid.y)));
  float bead = (1.0 - smoothstep(0.78, 1.0, reach)) * present;
  shine = (1.0 - smoothstep(0.0, 0.32, length(local - centre - vec2(-0.28, 0.34) * size) / size)) * bead * resolved;
  return mix(fill * 0.18, bead, resolved);
}
float grimeCrystal(vec2 face, float scale, float salt, float fill, out float melt) {
  vec2 grid = face * scale;
  vec2 cell = floor(grid);
  vec2 local = fract(grid) - 0.5;
  float present = step(grimeHash(vec3(cell, salt)), fill);
  float life = fract(grimeThaw + grimeHash(vec3(cell, salt + 7.7)));
  vec2 centre = (vec2(grimeHash(vec3(cell, salt + 1.3)), grimeHash(vec3(cell, salt + 2.9))) - 0.5) * 0.45;
  float size = 0.08 + 0.12 * grimeHash(vec3(cell, salt + 4.1));
  float body = 0.0;
  for (int lobe = 0; lobe < 3; lobe++) {
    float k = float(lobe);
    vec2 spot = centre + (vec2(grimeHash(vec3(cell, salt + 5.1 + k)), grimeHash(vec3(cell, salt + 6.3 + k))) - 0.5) * size * 1.4;
    float reach = size * (0.4 + 0.45 * grimeHash(vec3(cell, salt + 8.7 + k)));
    vec2 off = local - spot;
    float spikes = 1.0 + 0.4 * sin(atan(off.y, off.x) * 6.0 + 6.2832 * grimeHash(vec3(cell, salt + 9.9 + k)));
    body = max(body, 1.0 - smoothstep(0.65, 1.0, length(off) / (reach * spikes)));
  }
  float resolved = 1.0 - smoothstep(${f(wiperLayout.blur)}, ${f(wiperLayout.blur * 2.5)}, max(fwidth(grid.x), fwidth(grid.y)));
  melt = smoothstep(0.3, 0.7, life);
  float gone = 1.0 - smoothstep(0.85, 1.0, life);
  return mix(fill * 0.08, body * present * gone, resolved);
}
`

const grimeVertex = `
uniform mat4 grimeFrame;
varying vec3 vGrimePosition;
varying vec3 vGrimeNormal;
`

const grimeVertexPlace = `
vGrimePosition = (grimeFrame * modelMatrix * vec4(transformed, 1.0)).xyz;
vGrimeNormal = mat3(grimeFrame) * mat3(modelMatrix) * objectNormal;`

const grimeSurface = `
bool grimeLayered = grimeLayers.x > ${grimeRest.film.toFixed(4)} || grimeLayers.y > 0.002 || grimeLayers.z + grimeLayers.w > 0.002;
bool grimeCoated = grimeCovers > 0.5;
bool grimeWorn = grimeLayered || grimeCoated || grimeWet > 0.0 || grimeSoak > 0.0;
float grimeBlotch = 0.5;
float grimeFleck = 0.5;
float grimeDrift = 0.5;
float grimeVeil = 0.0;
float grimeFilmed = 0.0;
float grimeFlung = 0.0;
float grimeCaked = 0.0;
float grimeCrusted = 0.0;
float grimeClump = 0.0;
float grimeCrack = 0.0;
float grimePlate = 0.5;
float grimeBubbles = 0.5;
float grimeRinsed = 0.0;
float grimeDried = 0.0;
float grimeLather = 0.0;
float grimeSprayed = 0.0;
if (grimeLayered || grimeCoated) {
  grimeBlotch = grimeCloud(vGrimePosition * 2.7);
  grimeFleck = grimeNoise(grimeTurn * vGrimePosition * 23.0);
}
if (grimeLayered) {
  vec3 grimeFacing = normalize(vGrimeNormal);
  float grimeAbove = vGrimePosition.y - grimeRise.x;
  float grimeTop = grimeRise.y;
  float grimeSkyward = smoothstep(0.45, 0.85, grimeFacing.y);
  float grimeOpen = 1.0 - grimeSkyward;
  float grimeDust = min(1.0, grimeLayers.x * ${f(grimeSeat.dustGain)});
  float grimeSettled = grimeSkyward * ${f(grimeSeat.settle)} * smoothstep(${f(grimeSeat.settleFrom)}, ${f(grimeSeat.settleFull)}, grimeDust);
  float grimeLow = 0.0;
  float grimeArc = 0.0;
  float grimeFan = 0.0;
  float grimeTail = 0.0;
  float grimeSeat = 0.0;
  float grimeWake = 0.0;
  if (grimeOpen > 0.0 && (grimeLayers.x > ${f(grimeRest.veil)} || grimeLayers.y > 0.002 || grimeLayers.z + grimeLayers.w > 0.002)) {
    float grimeRag = (grimeCloud(vGrimePosition * vec3(2.3, 4.1, 1.7) + 1.7) - 0.5) * ${f(grimeSeat.ragged)} * grimeTop;
    float grimeHeight = grimeAbove + grimeRag;
    grimeLow = 1.0 - smoothstep(-0.1 * grimeTop, grimeTop, grimeHeight);
    grimeLow *= grimeLow;
    for (int axle = 0; axle < 2; axle++) {
      float grimeAxle = axle == 0 ? grimeSpan.w : -grimeSpan.w;
      vec2 grimeHub = vec2(vGrimePosition.z - grimeAxle, vGrimePosition.y - grimeSpan.z);
      float grimeRing = length(grimeHub) + grimeRag * 0.5;
      grimeArc = max(grimeArc, (1.0 - smoothstep(grimeSpan.z, grimeSpan.z + ${f(grimeSeat.arch)}, grimeRing)) * smoothstep(-0.3, 0.05, grimeHub.y));
      float grimeBehind = grimeHub.x - grimeSpan.z * 0.4 + grimeRag * 0.8;
      float grimeLift = grimeTop * ${f(grimeSeat.fanLift)} * exp(-max(grimeBehind, 0.0) / ${f(grimeSeat.fanReach)});
      grimeFan = max(grimeFan, smoothstep(-0.2, 0.25, grimeBehind) * (1.0 - smoothstep(grimeLift * 0.5, grimeLift, grimeHeight)));
    }
    float grimeAft = smoothstep(0.3, 0.8, grimeFacing.z);
    float grimeRear = max(smoothstep(grimeSpan.y - 0.6, grimeSpan.y - 0.1, vGrimePosition.z), grimeAft);
    if (grimeRear > 0.0) {
      float grimeTailRag = (grimeCloud(vGrimePosition * vec3(6.5, 3.5, 2.5) + 8.1) - 0.5) * 0.9 * grimeTop;
      grimeTail = grimeRear * (1.0 - smoothstep(grimeTop * 0.05, grimeTop * ${f(grimeSeat.tailLift)}, grimeHeight + grimeTailRag));
      if (grimeTail > 0.0) grimeTail *= grimeTail * (0.55 + 0.45 * smoothstep(0.3, 0.7, grimeCloud(vec3(vGrimePosition.x * 4.0, vGrimePosition.y * 1.5, 2.7))));
      grimeWake = grimeAft * (1.0 - smoothstep(grimeTop * ${f(grimeSeat.wakeFrom)}, grimeTop * ${f(grimeSeat.wakeLift)}, grimeHeight + grimeTailRag)) * ${f(grimeSeat.wake)} * grimeOpen;
    }
    grimeSeat = max(max(grimeLow, grimeArc), max(grimeFan * 0.95, grimeTail * 0.8)) * grimeOpen;
  }
  if (grimeLayers.x > ${grimeRest.film.toFixed(4)}) {
    grimeDrift = grimeCloud(vec3(vGrimePosition.x * 3.0, vGrimePosition.y * 17.0, vGrimePosition.z * 1.1) + 5.3);
    float grimeDustSeat = max(max(grimeSeat, grimeWake), grimeSettled);
    grimeVeil = smoothstep(0.04, 0.6, grimeDust * grimeDustSeat * (0.4 + 0.7 * grimeBlotch + 0.35 * grimeDrift));
    if (grimeVeil > 0.0) grimeVeil *= ${f(grimeSeat.opaque)} * (0.76 + 0.24 * smoothstep(0.3, 0.7, grimeCloud(vGrimePosition * 6.5 + 3.3)));
    float grimeHaze = mix(${f(grimeSeat.ceiling)}, ${f(grimeSeat.haze)}, smoothstep(${f(grimeSeat.settleFrom)}, ${f(grimeSeat.settleFull)}, grimeDust)) * min(1.0, grimeDust * 1.4) * (0.4 + 0.9 * grimeBlotch);
    grimeFilmed = max(grimeVeil, grimeHaze);
  }
  if (grimeLayers.y > 0.002) {
    float grimeThrown = min(1.0, grimeLayers.y * 1.2) * max(max(grimeFan, grimeArc * 0.9), max(grimeTail * 0.5, grimeLow * 0.4)) * grimeOpen;
    if (grimeThrown > 0.02) {
      vec3 grimeDrawn = vec3(vGrimePosition.x * 5.0, (grimeAbove - 0.12 * vGrimePosition.z) * 42.0, vGrimePosition.z * 3.2);
      float grimeStreaks = grimeThrown > 0.15 ? 0.6 * smoothstep(0.56, 0.7, grimeCloud(grimeDrawn)) * smoothstep(0.15, 0.5, grimeThrown) : 0.0;
      float grimeDrops = max(
        grimeDots(vGrimePosition * vec3(18.0, 18.0, 8.0), min(0.4, grimeThrown * 0.7)) * 0.8,
        grimeDots(vGrimePosition * vec3(40.0, 40.0, 17.0) + 5.0, min(0.5, grimeThrown * 0.85)) * 0.7
      );
      grimeFlung = max(grimeStreaks, grimeDrops) * smoothstep(0.02, 0.2, grimeThrown);
    }
  }
  float grimeCake = grimeLayers.z + grimeLayers.w;
  if (grimeCake > 0.002) {
    grimeCrusted = grimeLayers.w / grimeCake;
    float grimeLump = grimeCloud(vGrimePosition * 4.3 + 2.0);
    float grimeMudSeat = max(max(max(pow(grimeLow, 1.2), grimeArc * 0.8), max(grimeFan * 0.5, grimeTail * 0.6)) * grimeOpen, grimeWake * ${f(grimeSeat.cakeWake)} * smoothstep(${f(grimeSeat.cakeFrom)}, ${f(grimeSeat.cakeFull)}, grimeCake));
    grimeCaked = smoothstep(0.06, 0.4, min(1.0, grimeCake * 2.0) * grimeMudSeat * (0.75 + 0.5 * grimeLump));
    float grimeSplash = grimeDots(vGrimePosition * vec3(20.0, 20.0, 9.0) + 2.0, min(0.35, grimeCake * grimeSeat * 0.7));
    grimeCaked = max(grimeCaked, grimeSplash * grimeOpen * 0.6 * (1.0 - grimeCrusted));
    if (grimeCaked > 0.0) {
      grimeClump = smoothstep(0.5, 0.68, grimeCloud(vGrimePosition * 13.0 + 4.0)) * smoothstep(0.4, 0.9, grimeCaked);
      grimePlate = grimeCloud(grimeTurn * vGrimePosition * 11.0);
      float grimeVein = abs(grimeNoise(grimeTurn * vGrimePosition * 21.0) - 0.5) + 0.3 * abs(grimeNoise(vGrimePosition * 47.0 + 9.0) - 0.5);
      grimeCrack = (1.0 - smoothstep(0.01, 0.07, grimeVein)) * grimeCrusted;
      float grimeFlake = smoothstep(0.58, 0.74, grimeCloud(vGrimePosition * 7.0 + 11.0)) * grimeCrusted;
      grimeCaked *= 1.0 - 0.7 * grimeFlake;
      float grimePatch = 0.3 + 0.7 * smoothstep(0.34, 0.6, grimeCloud(vGrimePosition * vec3(4.5, 6.0, 3.5) + 6.0) + 0.25 * grimeMudSeat);
      grimeCaked *= mix(1.0, grimePatch * (0.55 + 0.45 * smoothstep(0.0, 0.6, grimeMudSeat)), grimeCrusted);
    }
  }
}
if (grimeCoated) {
  vec3 grimeFacing = normalize(vGrimeNormal);
  float grimeAlong = clamp((vGrimePosition.z - grimeSpan.x) / max(0.001, grimeSpan.y - grimeSpan.x), 0.0, 1.0);
  float grimeTopward = max(grimeFacing.y, abs(grimeFacing.z) * 0.9);
  float grimeFace = grimeTopward > abs(grimeFacing.x) ? 2.0 : (vGrimePosition.x < 0.0 ? 0.0 : 1.0);
  float grimeAcross = grimeFace > 1.5 ? vGrimePosition.x / ${(coverLayout.wide * 2).toFixed(3)} + 0.5 : vGrimePosition.y / ${coverLayout.tall.toFixed(3)};
  float grimeRun = grimeFace > 1.5 ? 0.0 : grimeSlide * (0.35 + 0.65 * grimeNoise(vec3(vGrimePosition.z * 9.0, 3.0, vGrimePosition.x)));
  vec2 grimeAt = vec2(grimeAlong, (clamp(grimeAcross, 0.02, 0.98) + grimeFace) / 3.0);
  vec4 grimeCovered = texture2D(grimeCoats, grimeAt);
  float grimeFoamed = texture2D(grimeCoats, vec2(grimeAlong, (clamp(grimeAcross + grimeRun, 0.02, 0.98) + grimeFace) / 3.0)).g;
  float grimeEdge = (grimeBlotch - 0.5) * 0.3 + (grimeFleck - 0.5) * 0.12;
  grimeRinsed = smoothstep(0.3, 0.55, grimeCovered.b + grimeEdge);
  grimeDried = smoothstep(0.3, 0.6, grimeCovered.a + grimeEdge);
  float grimeKept = 1.0 - max(grimeRinsed, grimeDried);
  grimeBubbles = grimeNoise(vGrimePosition * 16.0) * 0.6 + grimeNoise(vGrimePosition * 47.0) * 0.4;
  grimeLather = smoothstep(0.13, 0.62, max(grimeCovered.g, grimeFoamed * 0.9)+grimeEdge*0.48+(grimeBubbles-0.5)*0.24);
  grimeLather *= 1.0 - grimeRinsed;
  float grimeWiped = grimeScrub * smoothstep(0.2, 0.7, grimeCovered.r);
  float grimeStreak = grimeNoise(vec3(vGrimePosition.z * 3.0, vGrimePosition.y * 46.0 + vGrimePosition.x * 46.0, 7.0));
  grimeLather *= 1.0 - grimeWiped * (0.5 + 0.45 * smoothstep(0.3, 0.62, grimeStreak));
  grimeKept *= 1.0 - grimeWiped * 0.55 * smoothstep(0.25, 0.7, grimeStreak);
  grimeFilmed *= grimeKept;
  grimeFlung *= grimeKept;
  grimeCaked *= grimeKept;
  grimeSprayed = grimePaintable * (1.0 - grimeScrub) * smoothstep(0.04, 0.64, grimeCovered.r + (grimeFleck-0.5)*0.06);
}
float grimeMask = max(grimeFilmed, max(grimeFlung * 0.9, grimeCaked));
float grimeDull = max(grimeFilmed, max(grimeFlung * 0.9, grimeCaked * (0.55 + 0.45 * grimeCrusted)));
float grimeThick = grimeLather;
float grimeHosed = grimeWet * (1.0 - grimeDried);
float grimeDamp = max(grimeHosed, grimeSoak);
float grimeBeads = max(grimeHosed * grimeRinsed, 0.35 * grimeSoak * (1.0 - grimeMask));
if (grimeBeads > 0.0) grimeBeads *= smoothstep(0.74, 0.86, grimeNoise(vGrimePosition * 70.0));
`

const grimeColour = `
diffuseColor.rgb = mix(diffuseColor.rgb, grimePaintNext, grimeSprayed);
diffuseColor.rgb *= 1.0 - ${f(grimeSeat.soakDarken)} * grimeSoak;
diffuseColor.rgb *= 1.0 - clamp(metalness, 0.0, 1.0) * max(grimeDull, grimeLather * 0.7);
vec3 grimeDry = mix(vec3(dot(grimeTint, vec3(0.3, 0.55, 0.15))), grimeTint, ${f(grimeSeat.earthy)});
vec3 grimeFilm = grimeDry * (0.7 + 0.3 * grimeBlotch + 0.1 * grimeDrift) * (0.95 + 0.1 * grimeFleck) * (1.0 - 0.3 * grimeSoak) * (1.0 - ${f(grimeSeat.thick)} * smoothstep(0.3, 0.9, grimeVeil));
vec3 grimeSpat = grimeDry * (0.8 + 0.15 * grimeFleck) * (1.0 - 0.3 * grimeSoak);
vec3 grimeWetMud = mix(vec3(dot(grimeMudTint, vec3(0.3, 0.55, 0.15))), grimeMudTint, 0.6) * (0.8 + 0.16 * grimePlate) * (1.0 - 0.15 * grimeClump);
vec3 grimeDryMud = mix(grimeDry, vec3(0.88, 0.85, 0.8), ${f(grimeSeat.chalk)}) * (1.02 + 0.08 * grimePlate) * (1.0 - 0.06 * grimeCrack);
diffuseColor.rgb = mix(diffuseColor.rgb, grimeFilm, grimeFilmed);
diffuseColor.rgb = mix(diffuseColor.rgb, grimeSpat, grimeFlung * 0.92);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(grimeWetMud, grimeDryMud, grimeCrusted), grimeCaked * 0.97);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.7, 0.73) * (0.58 + 0.52 * grimeBubbles+0.13*grimeFleck), grimeThick);
diffuseColor.rgb += vec3(0.1, 0.11, 0.12) * grimeBeads;`

const grimeFinish = `
float grimeGloss = grimeCaked * (1.0 - grimeCrusted) * (0.6 + 0.4 * grimeSoak);
roughnessFactor = mix(roughnessFactor, 0.93, max(grimeFilmed, max(grimeFlung * 0.9, grimeCaked * grimeCrusted)));
roughnessFactor = mix(roughnessFactor, 0.22 + 0.2 * grimeClump, grimeGloss);
roughnessFactor = mix(roughnessFactor, 0.47+grimeBubbles*0.28, grimeLather);
roughnessFactor = mix(roughnessFactor, roughnessFactor * mix(0.6, 0.4, grimeHosed), grimeDamp * (1.0 - grimeMask) * (1.0 - grimeLather));`

const glassSurface = `
vec3 grimeFacing = normalize(vGrimeNormal);
float grimeSoil = min(1.0, grimeLayers.x * 1.0 + (grimeLayers.z + grimeLayers.w) * 0.5 + grimeLayers.y * 0.15);
bool grimeSoiled = grimeSoil > ${grimeRest.film.toFixed(4)};
bool grimeFalling = grimeRain + grimeSnow > 0.01;
float grimeBlotch = grimeSoiled || grimeFalling ? grimeCloud(vGrimePosition * 3.4) : 0.5;
float grimeRearward = smoothstep(0.2, 0.7, grimeFacing.z);
float grimePane = min(${f(grimeSeat.pane)}, grimeSoil * 1.4 * (0.6 + 0.5 * grimeBlotch) * (0.75 + 0.5 * grimeRearward));
float grimeFresh = 1.0;
float grimeWiper = 0.0;
float grimeRim = 0.0;
if (grimeScreenHalf > 0.05 && (grimeSoiled || grimeFalling)) {
  vec2 grimeLean = grimeScreen.zw - grimeScreen.xy;
  float grimeTall = max(0.05, length(grimeLean));
  float grimeUp = dot(vec2(vGrimePosition.y, vGrimePosition.z) - grimeScreen.xy, grimeLean) / grimeTall;
  float grimeBlade = min(grimeTall * 0.8, grimeScreenHalf * 0.78);
  float grimeSwept = 0.0;
  float grimeSweep = 0.5 - 0.5 * cos(3.1415927 * grimeWipe.x);
  float grimeAt = mix(${f(wiperLayout.rest)}, ${f(wiperLayout.reach)}, grimeSweep);
  bool grimeRising = grimeWipe.y > 0.5;
  for (int arm = 0; arm < 2; arm++) {
    vec2 grimeArm = vec2(vGrimePosition.x - (arm == 0 ? -0.84 : -0.06) * grimeScreenHalf, grimeUp + 0.04);
    float grimeOut = length(grimeArm);
    float grimeSwing = atan(grimeArm.y, grimeArm.x);
    float grimeSector = smoothstep(0.08, 0.2, grimeOut / grimeBlade) * (1.0 - smoothstep(0.82, 1.08, grimeOut / grimeBlade)) * smoothstep(0.02, 0.3, grimeSwing) * (1.0 - smoothstep(1.6, 2.0, grimeSwing));
    grimeSwept = max(grimeSwept, grimeSector);
    grimeRim = max(grimeRim, grimeSector * (1.0 - grimeSector) * 4.0);
    if (grimeRain + grimeSnow > 0.01 && grimeSector > 0.5) {
      float grimeTrack = clamp((grimeSwing - ${f(wiperLayout.rest)}) / ${f(wiperLayout.reach - wiperLayout.rest)}, 0.0, 1.0);
      float grimePlace = acos(1.0 - 2.0 * grimeTrack) / 3.1415927;
      bool grimePassed = grimeRising ? grimePlace <= grimeWipe.x : grimePlace >= grimeWipe.x;
      float grimeSince = grimePassed
        ? abs(grimeWipe.x - grimePlace) / grimeWipe.w
        : (grimeRising ? grimePlace : 1.0 - grimePlace) / grimeWipe.w + grimeWipe.z;
      grimeFresh = min(grimeFresh, smoothstep(0.0, ${f(wiperLayout.period * wiperLayout.refill)}, grimeSince));
      float grimeEdge = abs(grimeSwing - grimeAt) * grimeOut;
      float grimeOnBlade = step(0.1, grimeOut / grimeBlade) * (1.0 - step(1.0, grimeOut / grimeBlade));
      grimeWiper = max(grimeWiper, (1.0 - smoothstep(0.006, 0.011, grimeEdge)) * grimeOnBlade);
    }
  }
  float grimeAhead = smoothstep(0.15, 0.5, -grimeFacing.z) * (1.0 - step(0.0, vGrimePosition.z - grimeScreen.w - 0.3));
  grimePane *= 1.0 - 0.85 * grimeSwept * grimeAhead;
  grimeFresh = mix(1.0, grimeFresh, grimeAhead);
  grimeWiper *= grimeAhead * (1.0 - min(grimeBlades, 1.0));
  grimeFresh *= 1.0 - grimeAhead * clamp(grimeBlades - 1.0, 0.0, 1.0) * step(0.01, grimeRain);
  grimeRim *= grimeAhead;
}
if (grimeBroken(vec4(grimePane))) grimePane = 0.0;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(grimeTint, vec3(0.9), 0.5) * (0.95 + 0.15 * grimeBlotch), grimePane);
diffuseColor.a = mix(diffuseColor.a, 1.0, grimePane * 0.85);
vec2 grimeFace = abs(grimeFacing.x) > 0.6 ? vGrimePosition.zy : vGrimePosition.xy;
if (grimeRain > 0.01) {
  float grimeFill = grimeRain * grimeFresh * ${f(wiperLayout.cover)};
  float grimeGlint = 0.0;
  float grimeSmall = grimeBead(grimeFace, ${f(wiperLayout.fine)}, 3.7, grimeFill, grimeGlint);
  float grimeGlintLarge = 0.0;
  float grimeLarge = grimeBead(grimeFace + 0.37, ${f(wiperLayout.coarse)}, 11.3, grimeFill * 0.7, grimeGlintLarge);
  float grimeWater = max(grimeSmall, grimeLarge);
  float grimeShine = max(grimeGlint, grimeGlintLarge);
  float grimeBody = grimeWater * mix(${f(dropLight.night)}, 1.0, grimeLight);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.56, 0.62) * (0.7 + 0.3 * grimeBlotch), grimeBody * 0.45);
  diffuseColor.rgb += vec3(0.85, 0.9, 0.95) * grimeShine * 0.6;
  diffuseColor.a = max(diffuseColor.a, grimeBody * 0.32 + grimeShine * 0.4);
}
if (grimeSnow > 0.01) {
  float grimeFlakeFill = grimeSnow * grimeFresh * ${f(snowScreen.cover)};
  float grimeMeltLarge = 0.0;
  float grimeMeltSmall = 0.0;
  float grimeFlakeLarge = grimeCrystal(grimeFace + 0.61, ${f(snowScreen.coarse)}, 17.9, grimeFlakeFill, grimeMeltLarge);
  float grimeFlakeSmall = grimeCrystal(grimeFace + 0.13, ${f(snowScreen.fine)}, 23.1, grimeFlakeFill * 0.8, grimeMeltSmall);
  float grimeLit = mix(${f(dropLight.night)}, 1.0, grimeLight);
  float grimeFrost = max(grimeFlakeLarge * (1.0 - grimeMeltLarge), grimeFlakeSmall * (1.0 - grimeMeltSmall)) * grimeLit;
  float grimeMelted = max(grimeFlakeLarge * grimeMeltLarge, grimeFlakeSmall * grimeMeltSmall) * grimeLit;
  float grimeClump = smoothstep(0.45, 0.7, grimeCloud(vec3(grimeFace * ${f(snowScreen.clumps)}, 3.1)));
  float grimeSlush = grimeSnow * grimeRim * (0.35 + 0.65 * grimeClump) * ${f(snowScreen.slush)} * grimeLit;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.56, 0.62) * (0.7 + 0.3 * grimeBlotch), grimeMelted * 0.4);
  diffuseColor.a = max(diffuseColor.a, grimeMelted * 0.3);
  float grimeWhite = max(grimeFrost * ${f(snowScreen.flake)}, grimeSlush);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97) * (0.85 + 0.15 * grimeBlotch), grimeWhite);
  diffuseColor.a = max(diffuseColor.a, grimeWhite);
}
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.037, 0.04), grimeWiper);
diffuseColor.a = max(diffuseColor.a, grimeWiper);
if (grimeBroken(diffuseColor)) diffuseColor = grimeGlassBase;`

function bindShared(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: GrimeUniforms) {
  shader.uniforms.grimeLayers = uniforms.layers
  shader.uniforms.grimeTint = uniforms.tint
  shader.uniforms.grimeMudTint = uniforms.mudTint
  shader.uniforms.grimeSoak = uniforms.soak
  shader.uniforms.grimeFrame = uniforms.frame
  shader.uniforms.grimeSpan = uniforms.span
  shader.uniforms.grimeRise = uniforms.rise
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>${grimeVertex}`)
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>${grimeVertexPlace}`)
}

const grimed = new WeakSet<THREE.Material>()

export function takesGrime(material: THREE.Material): material is THREE.MeshStandardMaterial {
  return (
    material instanceof THREE.MeshStandardMaterial &&
    !material.transparent &&
    material.userData.glass !== true &&
    material.userData.sky !== true &&
    !/interior|seat/i.test(material.name)
  )
}

export function grimeVehicle(root: THREE.Object3D, uniforms: GrimeUniforms) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const looks: THREE.Material[] = Array.isArray(part.material) ? part.material : [part.material]
    for (const look of looks) if (takesGrime(look)) applyGrime(look, uniforms)
  })
}

export function applyGrime(
  material: THREE.MeshStandardMaterial,
  uniforms: GrimeUniforms,
  paintable = false,
) {
  if (grimed.has(material)) return
  grimed.add(material)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    bindShared(shader, uniforms)
    shader.uniforms.grimeWet = uniforms.wet
    shader.uniforms.grimePaintNext = uniforms.paintNext
    shader.uniforms.grimeCoats = uniforms.coverMap
    shader.uniforms.grimeCovers = uniforms.covered
    shader.uniforms.grimeSlide = uniforms.slide
    shader.uniforms.grimeScrub = uniforms.scrub
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${grimeCommon}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec4 grimeBase = diffuseColor;
const float grimePaintable = ${paintable ? '1.0' : '0.0'};
${grimeSurface}if (grimeWorn) {${grimeColour}
if (grimeBroken(diffuseColor)) diffuseColor = grimeBase;
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (grimeWorn) {
float grimeRoughBase = roughnessFactor;
${grimeFinish}
if (grimeBroken(vec4(roughnessFactor))) roughnessFactor = grimeRoughBase;
}`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
float grimeMetalBase = metalnessFactor;
metalnessFactor *= 1.0 - max(grimeDull, grimeLather * 0.7);
if (grimeBroken(vec4(metalnessFactor))) metalnessFactor = grimeMetalBase;`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
#ifdef USE_ENVMAP
float grimeEnvCover = max(grimeDull, grimeLather * 0.6);
float grimeEnvKept = mix(1.0, min(1.0, ${f(grimeSeat.envDull)} / max(envMapIntensity, 0.001)), grimeEnvCover);
float grimeShineKept = mix(1.0, min(1.0, ${f(grimeSeat.shineDull)} / max(envMapIntensity, 0.001)), grimeEnvCover);
if (!grimeBroken(vec4(grimeEnvKept, grimeShineKept, 0.0, 0.0))) {
  iblIrradiance *= grimeEnvKept;
  radiance *= grimeShineKept;
}
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (!grimeBroken(vec4(grimeThick))) totalEmissiveRadiance += vec3(0.035, 0.038, 0.04) * grimeThick;`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
float grimeCoatBase = material.clearcoat;
material.clearcoat *= 1.0 - max(grimeDull, grimeLather * 0.7);
if (grimeBroken(vec4(material.clearcoat))) material.clearcoat = grimeCoatBase;
#endif`,
      )
      .replace(
        skylineShade,
        'float skylineShade = (1.0 - max(grimeDull, grimeLather * 0.6)) * (1.0 + grimeDamp * 0.1);',
      )
  }
  steadyBeforeRender(material, uniforms.steady, steadySurface(material))
  material.customProgramCacheKey = () => `${key}-grime-seated-${paintable ? 'body' : 'trim'}`
  material.needsUpdate = true
}

const filmed = new WeakSet<THREE.Material>()

export function applyGlassFilm(material: THREE.MeshStandardMaterial, uniforms: GrimeUniforms) {
  if (filmed.has(material)) return
  filmed.add(material)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    bindShared(shader, uniforms)
    shader.uniforms.grimeScreen = uniforms.screen
    shader.uniforms.grimeScreenHalf = uniforms.screenHalf
    shader.uniforms.grimeRain = uniforms.rain
    shader.uniforms.grimeSnow = uniforms.snow
    shader.uniforms.grimeThaw = uniforms.thaw
    shader.uniforms.grimeLight = uniforms.light
    shader.uniforms.grimeWipe = uniforms.wipe
    shader.uniforms.grimeBlades = uniforms.blades
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${glassCommon}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec4 grimeGlassBase = diffuseColor;
${glassSurface}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.9, grimePane);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
float grimeCoatBase = material.clearcoat;
material.clearcoat *= 1.0 - grimePane;
if (grimeBroken(vec4(material.clearcoat))) material.clearcoat = grimeCoatBase;
#endif`,
      )
      .replace(skylineShade, 'float skylineShade = 1.0 - grimePane * 0.9;')
  }
  steadyBeforeRender(material, uniforms.steady, steadySurface(material))
  material.customProgramCacheKey = () => `${key}-grime-pane`
  material.needsUpdate = true
}

export interface PaneVertex {
  x: number
  y: number
  z: number
  facing: number
  leaning: number
}

export const windscreen = { facing: -0.25, leaning: -0.2 } as const

export class ScreenSpan {
  private low = Number.POSITIVE_INFINITY
  private lowZ = 0
  private high = Number.NEGATIVE_INFINITY
  private highZ = 0
  private half = 0
  add(vertex: PaneVertex) {
    if (vertex.z >= 0 || vertex.facing > windscreen.facing || vertex.leaning < windscreen.leaning)
      return
    if (vertex.y < this.low) {
      this.low = vertex.y
      this.lowZ = vertex.z
    }
    if (vertex.y > this.high) {
      this.high = vertex.y
      this.highZ = vertex.z
    }
    this.half = Math.max(this.half, Math.abs(vertex.x))
  }
  frame(pane: THREE.Box3) {
    this.low = pane.min.y
    this.lowZ = pane.min.z
    this.high = pane.max.y
    this.highZ = pane.max.z
    this.half = pane.max.x
  }
  get found() {
    return this.high > this.low
  }
  settle(uniforms: GrimeUniforms) {
    const { found } = this
    uniforms.screenHalf.value = found ? this.half : 0
    if (found) uniforms.screen.value.set(this.low, this.lowZ, this.high, this.highZ)
  }
}
