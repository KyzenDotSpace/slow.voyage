import * as THREE from 'three'
import { contactShade } from './contact-shadow'
import type { Landscape } from './landscapes'
import { reflectSkyline } from './skyline'
import type { PaintFinish } from './traffic-fleet'
import { clamp } from './world'

export const surfaceKind = {
  plain: 0,
  glass: 1,
  plate: 2,
  head: 3,
  tail: 4,
  tyre: 5,
  rim: 6,
  chrome: 7,
} as const

export const kindScale = 32

export const cabinRange = { height: 2.55, reach: 2.55, headBehindAxle: 1.5, head: 0.12 } as const

export interface Cabin {
  belt: number
  roof: number
  head: number
  back: number
}

export const bakedShade = { seam: 0.25, lift: 0.45, panel: 0.006, spread: 0.7 } as const

type Spot = readonly [number, number, number]

const byte = (value: number) => Math.round(clamp(value, 0, 1) * 255)

function isPlate(
  rough: number,
  metal: number,
  tone: number,
  tint: number,
  x: number,
  y: number,
  z: number,
) {
  return (
    Math.abs(rough - 0.5) < 0.02 &&
    metal < 0.05 &&
    tone > 0.08 &&
    tint > 0.74 &&
    tint < 0.9 &&
    Math.abs(x) < 0.34 &&
    y < 1.3 &&
    Math.abs(z) > 1.4
  )
}

export function readCabin(geometry: THREE.BufferGeometry, axle: number): Cabin {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const surface = geometry.getAttribute('_surface')
  let belt = Number.POSITIVE_INFINITY
  let roof = 0
  let back = Number.NEGATIVE_INFINITY
  for (let index = 0; index < position.count; index++) {
    if (surface.getX(index) > 0.5 || surface.getY(index) > 0.1) continue
    if (surface.getZ(index) > 0.08 || surface.getW(index) > 0.5) continue
    belt = Math.min(belt, position.getY(index))
    roof = Math.max(roof, position.getY(index))
    if (Math.abs(normal.getX(index)) > 0.6) back = Math.max(back, position.getZ(index))
  }
  const head = axle + cabinRange.headBehindAxle
  if (!Number.isFinite(belt)) return { belt: 0.95, roof: 1.4, head, back: head + 1 }
  return { belt, roof, head, back: Number.isFinite(back) ? back : head + 0.3 }
}

function panelShade(geometry: THREE.BufferGeometry) {
  const spots = geometry.getAttribute('position').array
  const colors = geometry.getAttribute('color').array
  const surfaces = geometry.getAttribute('_surface').array
  const order = geometry.getIndex()?.array ?? []
  const shade = new Float32Array(spots.length / 3)
  for (let index = 0; index < shade.length; index++) shade[index] = (colors[index * 3] ?? 0) / 255
  const at = (index: number, axis: number) => spots[index * 3 + axis] ?? 0
  for (let corner = 0; corner + 2 < order.length; corner += 3) {
    const a = order[corner] ?? 0
    const b = order[corner + 1] ?? 0
    const c = order[corner + 2] ?? 0
    if ((surfaces[a * 4] ?? 0) < 128) continue
    const ux = at(b, 0) - at(a, 0)
    const uy = at(b, 1) - at(a, 1)
    const uz = at(b, 2) - at(a, 2)
    const vx = at(c, 0) - at(a, 0)
    const vy = at(c, 1) - at(a, 1)
    const vz = at(c, 2) - at(a, 2)
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
    if (area < bakedShade.panel) continue
    const open =
      (Math.max(colors[a * 3] ?? 0, colors[b * 3] ?? 0, colors[c * 3] ?? 0) / 255) *
      bakedShade.spread
    if (open > (shade[a] ?? 0)) shade[a] = open
    if (open > (shade[b] ?? 0)) shade[b] = open
    if (open > (shade[c] ?? 0)) shade[c] = open
  }
  return shade
}

export function sortSurfaces(
  geometry: THREE.BufferGeometry,
  cabin: Cabin,
  heads: readonly Spot[],
  tails: readonly Spot[],
) {
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color') as THREE.BufferAttribute
  const surface = geometry.getAttribute('_surface') as THREE.BufferAttribute
  const colors = color.array as Uint8Array
  const surfaces = surface.array as Uint8Array
  const kinds = new Uint8Array(position.count)
  const plates = [new THREE.Box3(), new THREE.Box3()] as const
  const lamps = [
    [Number.POSITIVE_INFINITY, 0],
    [Number.POSITIVE_INFINITY, 0],
  ] as [[number, number], [number, number]]
  const headLine = (heads[0]?.[1] ?? 0.65) - 0.16
  const tailLine = (tails[0]?.[1] ?? 0.9) + 0.14
  const point = new THREE.Vector3()
  const paired = (kind: number, y: number, x: number) =>
    kind === surfaceKind.head ? y > headLine : Math.abs(x) > 0.36 || y < tailLine
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index)
    const lamp = surface.getY(index)
    const rough = surface.getZ(index)
    const metal = surface.getW(index)
    const tone = color.getX(index)
    let kind: number = surfaceKind.plain
    if (lamp > 0.75) kind = surfaceKind.tail
    else if (lamp > 0.25) kind = surfaceKind.head
    else if (surface.getX(index) > 0.5) kind = surfaceKind.plain
    else if (rough < 0.08) kind = metal > 0.5 ? surfaceKind.chrome : surfaceKind.glass
    else if (rough > 0.915 && rough < 0.945) kind = surfaceKind.tyre
    else if (metal > 0.97) kind = surfaceKind.chrome
    else if (metal > 0.8) kind = surfaceKind.rim
    else if (
      isPlate(
        rough,
        metal,
        tone,
        color.getZ(index) / Math.max(tone, 0.01),
        point.x,
        point.y,
        point.z,
      )
    )
      kind = surfaceKind.plate
    kinds[index] = kind
    if (
      (kind === surfaceKind.head || kind === surfaceKind.tail) &&
      paired(kind, point.y, point.x)
    ) {
      const span = lamps[kind === surfaceKind.head ? 0 : 1]
      span[0] = Math.min(span[0], Math.abs(point.x))
      span[1] = Math.max(span[1], Math.abs(point.x))
    }
  }
  const order = geometry.getIndex()
  for (let at = 0; order && at + 2 < order.count; at += 3) {
    const corners = [order.getX(at), order.getX(at + 1), order.getX(at + 2)]
    if (!corners.some((corner) => kinds[corner] === surfaceKind.plate)) continue
    for (const corner of corners) {
      kinds[corner] = surfaceKind.plate
      point.fromBufferAttribute(position, corner)
      plates[point.z < 0 ? 0 : 1].expandByPoint(point)
    }
  }
  for (let index = 0; index < position.count; index++) {
    if (kinds[index] !== surfaceKind.plain || surface.getX(index) > 0.5) continue
    if (Math.abs(surface.getZ(index) - 0.5) > 0.02 || surface.getW(index) > 0.05) continue
    point.fromBufferAttribute(position, index)
    if (plates[point.z < 0 ? 0 : 1].distanceToPoint(point) < 0.012) kinds[index] = surfaceKind.plate
  }
  for (const box of plates) if (!box.isEmpty()) box.expandByScalar(0.002)
  const baked = panelShade(geometry)
  const cabinBytes = [
    byte(cabin.belt / cabinRange.height),
    byte(cabin.head / (cabinRange.reach * 2) + 0.5),
    byte(cabin.roof / cabinRange.height),
    byte(cabin.back / (cabinRange.reach * 2) + 0.5),
  ] as const
  for (let index = 0; index < position.count; index++) {
    const kind = kinds[index] ?? 0
    const at = index * 4
    point.fromBufferAttribute(position, index)
    surfaces[at + 1] = kind * kindScale
    if (kind === surfaceKind.glass) {
      colors.set(cabinBytes.slice(0, 3), index * 3)
      surfaces[at + 3] = cabinBytes[3]
    } else if (kind === surfaceKind.plate) {
      const box = plates[point.z < 0 ? 0 : 1]
      const across = (point.x - box.min.x) / Math.max(0.01, box.max.x - box.min.x)
      colors[index * 3] = byte(point.z < 0 ? 1 - across : across)
      colors[index * 3 + 1] = byte((point.y - box.min.y) / Math.max(0.01, box.max.y - box.min.y))
      colors[index * 3 + 2] = 255
    } else if (kind === surfaceKind.head || kind === surfaceKind.tail) {
      const [from, to] = lamps[kind === surfaceKind.head ? 0 : 1]
      surfaces[at + 3] = paired(kind, point.y, point.x)
        ? 32 + Math.round(223 * clamp((Math.abs(point.x) - from) / Math.max(0.01, to - from), 0, 1))
        : 0
    } else if (surface.getX(index) > 0.5) {
      const shade = baked[index] ?? 1
      if (shade > bakedShade.seam)
        colors.fill(byte(shade ** bakedShade.lift), index * 3, index * 3 + 3)
    }
  }
  return geometry
}

export const weighting = { weld: 0.002, facing: 0.25 } as const

export function flattenPanels(geometry: THREE.BufferGeometry) {
  const spots = geometry.getAttribute('position').array
  const normals = geometry.getAttribute('normal').array
  const surfaces = geometry.getAttribute('_surface').array
  const order = geometry.getIndex()?.array
  if (!order) return geometry
  const count = spots.length / 3
  const next = new Int32Array(count).fill(-1)
  const heads = new Int32Array(count).fill(-1)
  const welded = new Map<number, number>()
  const cell = (value = 0) => Math.round(value / weighting.weld) + 4096
  for (let at = 0; at < count; at++) {
    if ((surfaces[at * 4] ?? 0) < 128) continue
    const key =
      (cell(spots[at * 3]) * 8192 + cell(spots[at * 3 + 1])) * 8192 + cell(spots[at * 3 + 2])
    const first = welded.get(key)
    heads[at] = first ?? at
    if (first === undefined) welded.set(key, at)
    else {
      next[at] = next[first] ?? -1
      next[first] = at
    }
  }
  const sums = new Float32Array(count * 3)
  const at = (index: number, axis: number) => spots[index * 3 + axis] ?? 0
  for (let corner = 0; corner + 2 < order.length; corner += 3) {
    const a = order[corner] ?? 0
    const b = order[corner + 1] ?? 0
    const c = order[corner + 2] ?? 0
    if ((surfaces[a * 4] ?? 0) < 128) continue
    const ux = at(b, 0) - at(a, 0)
    const uy = at(b, 1) - at(a, 1)
    const uz = at(b, 2) - at(a, 2)
    const vx = at(c, 0) - at(a, 0)
    const vy = at(c, 1) - at(a, 1)
    const vz = at(c, 2) - at(a, 2)
    const x = uy * vz - uz * vy
    const y = uz * vx - ux * vz
    const z = ux * vy - uy * vx
    const least = Math.hypot(x, y, z) * weighting.facing
    if (least < 1e-9) continue
    for (let step = 0; step < 3; step++)
      for (let each = heads[order[corner + step] ?? 0] ?? -1; each >= 0; each = next[each] ?? -1) {
        const slot = each * 3
        const facing =
          (normals[slot] ?? 0) * x + (normals[slot + 1] ?? 0) * y + (normals[slot + 2] ?? 0) * z
        if (facing < least) continue
        sums[slot] = (sums[slot] ?? 0) + x
        sums[slot + 1] = (sums[slot + 1] ?? 0) + y
        sums[slot + 2] = (sums[slot + 2] ?? 0) + z
      }
  }
  for (let slot = 0; slot < sums.length; slot += 3) {
    const length = Math.hypot(sums[slot] ?? 0, sums[slot + 1] ?? 0, sums[slot + 2] ?? 0)
    if (length < 1e-6) continue
    for (let axis = 0; axis < 3; axis++) normals[slot + axis] = (sums[slot + axis] ?? 0) / length
  }
  return geometry
}

export interface CarTone {
  paint: THREE.Color
  dirt: number
  seed: number
  metallic: boolean
  driven: boolean
  head: number
  tail: number
  brake: number
  left: number
  right: number
}

export const fadeCodes = 16

const share = (value: number, steps: number) => Math.round(clamp(value, 0, 1) * steps)

export function packTone(target: THREE.Vector4, tone: CarTone, fade = 1) {
  const { paint } = tone
  const flags = (tone.metallic ? 1 : 0) + (tone.driven ? 2 : 0)
  return target.set(
    clamp(paint.r, 0, 1) * 0.99 + share(tone.dirt, 63),
    clamp(paint.g, 0, 1) * 0.99 + (tone.seed & 255),
    clamp(paint.b, 0, 1) * 0.99 + flags + 4 * Math.round((clamp(fade, -1, 1) + 1) * fadeCodes),
    (((share(tone.head, 63) * 64 + share(tone.tail, 63)) * 64 + share(tone.brake, 63)) * 8 +
      share(tone.left, 7)) *
      8 +
      share(tone.right, 7),
  )
}

export function packWheel(target: THREE.Vector4, whole: THREE.Vector4, blur: number) {
  return target.set((whole.x % 1) + share(blur, 63), whole.y, whole.z, whole.w)
}

const glyphRows = {
  A: '01110100011000111111100011000110001',
  B: '11110100011000111110100011000111110',
  C: '01110100011000010000100001000101110',
  D: '11110100011000110001100011000111110',
  E: '11111100001000011110100001000011111',
  H: '10001100011000111111100011000110001',
  K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111',
  '0': '01110100011001110101110011000101110',
  '1': '00100011000010000100001000010001110',
  '2': '01110100010000100010001000100011111',
  '3': '11111000100010000010000011000101110',
  '4': '00010001100101010010111110001000010',
  '5': '11111100001111000001000011000101110',
  '7': '11111000010001000100010000100001000',
  '8': '01110100011000101110100011000101110',
} as const

export const plateGlyphs = Object.values(glyphRows).map(
  (rows) =>
    new THREE.Vector2(
      Number.parseInt(rows.slice(0, 20), 2),
      Number.parseInt(rows.slice(20).padEnd(20, '0'), 2),
    ),
)

export const dustTone: Record<Landscape, string> = {
  highlands: '#7a7062',
  alpine: '#85807a',
  desert: '#b8956c',
  forest: '#6b5c49',
  canyon: '#a56f4a',
  fjord: '#77736c',
  jungle: '#7d5439',
}

export const dirtShare: Record<Landscape, number> = {
  highlands: 0.8,
  alpine: 0.65,
  desert: 1,
  forest: 0.85,
  canyon: 1,
  fjord: 0.65,
  jungle: 1,
}

export const winterDust = '#a9aaa8'

export interface CarDress {
  dirt: number
  seed: number
  metallic: boolean
  running: number
}

function scatter(seed: number, salt: number) {
  const value = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453
  return value - Math.floor(value)
}

export const dressLook = { clean: 0.08, running: [0.08, 0.3], runningShare: 0.6 } as const

export function carDress(key: number, finish: PaintFinish, landscape: Landscape): CarDress {
  const { clean, running, runningShare } = dressLook
  return {
    dirt: clean + (1 - clean) * scatter(key, 1) ** 1.8 * dirtShare[landscape],
    seed: Math.floor(scatter(key, 2) * 256),
    metallic: finish === 'metallic',
    running: scatter(key, 3) < runningShare ? running[1] : running[0],
  }
}

export const floodlight = { knee: 1.6, room: 0.6 } as const

export function heldLight(light: number) {
  const { knee, room } = floodlight
  const past = light - knee
  return past > 0 ? knee + past / (1 + past / (knee * room)) : light
}

export const headlit = {
  knee: 0.8,
  spread: 0.5,
  lift: { from: 0.06, to: 0.32, gain: 1.6 },
  graze: 0.08,
  soft: 0.4,
  most: 1,
  retro: 1.5,
  shine: { paint: 0.16, bright: 0.9 },
} as const

export function headlitFlood(light: number) {
  const { knee, spread, lift } = headlit
  const raised = light * (1 + lift.gain * smooth(lift.from, lift.to, light))
  const past = raised - knee
  return past > 0 ? knee + spread * Math.log(1 + past / spread) : raised
}

export function headlitTone(tone: number) {
  const { soft, most } = headlit
  const past = tone - soft
  return past > 0 ? soft + past / (1 + past / (most - soft)) : tone
}

export function headlitPaint(beam: number, facing: number, albedo: number) {
  return headlitTone(headlitFlood(beam) * albedo) * facing
}

const lookVertex = `
attribute vec4 _surface;
varying vec4 trafficSurface;
varying vec3 trafficSpot;
varying vec3 trafficSight;
varying vec4 trafficCode;
vec4 trafficPacked(vec4 tone) {
  vec3 whole = floor(tone.rgb);
  float lamps = floor(tone.a / 4096.0);
  float extra = floor(whole.b / 4.0);
  return vec4(lamps, tone.a - lamps * 4096.0, whole.r + 64.0 * (whole.b - extra * 4.0), whole.g + 256.0 * extra);
}
`

const lookColor = `
trafficSurface = _surface;
vec4 trafficTone = vec4(0.0, 0.0, 130.0, 0.0);
#ifdef USE_BATCHING_COLOR
  trafficTone = getBatchingColor(getIndirectIndex(gl_DrawID));
#endif
trafficCode = trafficPacked(trafficTone);
vColor = vec4(color * mix(vec3(1.0), fract(trafficTone.rgb) / 0.99, _surface.x), 1.0);
`

const lookSight = `
trafficSpot = position;
#ifdef USE_BATCHING
  mat4 trafficFrame = modelViewMatrix * batchingMatrix;
#else
  mat4 trafficFrame = modelViewMatrix;
#endif
trafficSight = _surface.y > 0.55 ? -normalize(trafficFrame[0].xyz) : position + transpose(mat3(trafficFrame)) * trafficFrame[3].xyz;
`

const lookCommon = `
varying vec4 trafficSurface;
varying vec3 trafficSpot;
varying vec3 trafficSight;
varying vec4 trafficCode;
uniform vec3 trafficDust;
uniform float trafficWet;
uniform float trafficDriver;
uniform float trafficDark;
uniform vec2 trafficGlyphs[16];
float trafficBlob(vec3 from, vec3 way, vec3 middle, vec3 size, inout float nearest) {
  vec3 at = (from - middle) / size;
  vec3 go = way / size;
  float along = -dot(at, go) / dot(go, go);
  vec3 closest = at + go * along;
  float cover = along > 0.0 ? 1.0 - smoothstep(0.82, 1.0, dot(closest, closest)) : 0.0;
  cover *= step(along, nearest);
  if (cover > 0.5) nearest = along;
  return cover;
}
float trafficBit(float glyph, vec2 cell) {
  if (cell.x < 0.0 || cell.x > 4.0 || cell.y < 0.0 || cell.y > 6.0) return 0.0;
  vec2 rows = trafficGlyphs[int(glyph)];
  float at = cell.y * 5.0 + cell.x;
  float word = at < 20.0 ? rows.x : rows.y;
  float bit = at < 20.0 ? 19.0 - at : 39.0 - at;
  return mod(floor(word / exp2(bit)), 2.0);
}
`

const lookSurface = `
float trafficKind = floor(trafficSurface.y * 7.96875 + 0.5);
vec4 trafficWhole = floor(trafficCode + 0.5);
float trafficFlags = floor(trafficWhole.z / 64.0);
float trafficExtra = floor(trafficWhole.w / 256.0);
vec2 trafficTrait = vec2(trafficWhole.z - 64.0 * trafficFlags, trafficWhole.w - 256.0 * trafficExtra);
float trafficFade = trafficExtra / ${fadeCodes.toFixed(1)} - 1.0;
if (trafficFade < 1.0) {
  float trafficDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (trafficFade >= 0.0 ? trafficDither >= trafficFade : trafficDither < 1.0 + trafficFade) discard;
}
float trafficRight = mod(trafficWhole.y, 8.0) / 7.0;
float trafficLeft = mod(floor(trafficWhole.y / 8.0), 8.0) / 7.0;
float trafficBrake = floor(trafficWhole.y / 64.0) / 63.0;
float trafficTail = mod(trafficWhole.x, 64.0) / 63.0;
float trafficHead = floor(trafficWhole.x / 64.0) / 63.0;
float trafficRough = trafficSurface.z;
float trafficMetal = trafficSurface.w;
float trafficCoat = 0.0;
float trafficFloor = 0.045;
float trafficClear = 0.0;
vec3 trafficThrough = vec3(0.0);
float trafficGrain = skylineNoise(vec2(trafficSpot.z + trafficSpot.x * 0.8, trafficSpot.y * 1.4) * 5.0 + trafficTrait.g) * 0.65 + skylineNoise(vec2(trafficSpot.z - trafficSpot.x, trafficSpot.y) * 21.0 + trafficTrait.g) * 0.35;
float trafficLow = 1.0 - smoothstep(0.22, 0.78, trafficSpot.y + (trafficGrain - 0.5) * 0.3);
float trafficSoil = trafficTrait.r / 63.0 * clamp(trafficLow * 0.95 + 0.03 + 0.2 * smoothstep(1.3, 2.2, trafficSpot.z), 0.0, 1.0) * (0.55 + 0.6 * trafficGrain);
if (trafficKind < 0.5) {
  if (trafficSurface.x > 0.5) {
    float trafficFlake = mod(trafficFlags, 2.0);
    float trafficFacing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
    trafficRough = mix(0.34, 0.36, trafficFlake);
    trafficMetal = 0.35 * trafficFlake;
    diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * trafficFacing, trafficFlake);
    trafficCoat = 1.15 * smoothstep(0.1, 0.5, trafficSurface.x);
    trafficFloor = 0.08;
  } else {
    diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.012));
    trafficRough = max(trafficRough, 0.5);
    trafficCoat = trafficSurface.z < 0.6 ? 0.22 : 0.0;
  }
} else if (trafficKind < 1.5) {
  float belt = vColor.r * ${cabinRange.height.toFixed(2)};
  float driver = (vColor.g - 0.5) * ${(cabinRange.reach * 2).toFixed(2)};
  float roof = vColor.b * ${cabinRange.height.toFixed(2)};
  float back = (trafficSurface.w - 0.5) * ${(cabinRange.reach * 2).toFixed(2)};
  vec3 way = normalize(trafficSight);
  vec3 from = trafficSpot;
  float eyes = roof - ${cabinRange.head.toFixed(2)};
  vec3 side = vec3(trafficDriver * 0.36, 0.0, 0.0);
  float exitX = (sign(way.x) * 0.74 - from.x) / (abs(way.x) < 0.0001 ? 0.0001 : way.x);
  float rear = max(back + 0.3, driver + 0.55);
  float exitZ = ((way.z > 0.0 ? rear : driver - 1.0) - from.z) / (abs(way.z) < 0.0001 ? 0.0001 : way.z);
  exitX = exitX < 0.02 ? 1000.0 : exitX;
  exitZ = exitZ < 0.02 ? 1000.0 : exitZ;
  float leaves = min(exitX, exitZ);
  vec3 out3 = from + way * leaves;
  float open = smoothstep(belt - 0.01, belt + 0.04, out3.y) * (1.0 - smoothstep(roof - 0.05, roof, out3.y));
  if (exitX < exitZ) {
    open *= smoothstep(0.04, 0.07, abs(out3.z - driver - 0.16)) * (1.0 - smoothstep(back - 0.05, back + 0.02, out3.z)) * smoothstep(driver - 0.95, driver - 0.85, out3.z);
  } else if (way.z > 0.0) {
    open *= step(0.45, back - driver) * (1.0 - smoothstep(0.52, 0.6, abs(out3.x)));
  }
  float nearest = leaves;
  vec3 inside = vec3(0.016) + vec3(0.02) * (1.0 - smoothstep(belt - 0.3, belt + 0.1, out3.y));
  float solid = 0.0;
  vec3 cloth = mix(vec3(0.035), vec3(0.11, 0.1, 0.09), step(0.72, fract(trafficTrait.g * 0.37)));
  float cover = 0.0;
  for (int row = 0; row < 2; row++) {
    float seat = driver + 0.17 + float(row) * 0.86;
    if (row == 1 && back < seat - 0.1) break;
    for (int each = 0; each < 2; each++) {
      float across = each == 0 ? 0.36 : -0.36;
      cover = trafficBlob(from, way, vec3(across, eyes - 0.47, seat), vec3(0.25, 0.42, 0.1), nearest);
      cover = max(cover, trafficBlob(from, way, vec3(across, eyes, seat + 0.03), vec3(0.14, 0.1, 0.06), nearest));
      inside = mix(inside, cloth, cover);
      solid = max(solid, cover);
    }
  }
  if (trafficFlags > 1.5) {
    vec3 shirt = 0.04 + 0.34 * fract(trafficTrait.g * 0.13) * mix(vec3(1.0), vec3(fract(trafficTrait.g * 0.17), 0.6, fract(trafficTrait.g * 0.29)), 0.35);
    vec3 skin = mix(vec3(0.42, 0.25, 0.17), vec3(0.12, 0.06, 0.035), fract(trafficTrait.g * 0.61) * fract(trafficTrait.g * 0.61));
    cover = trafficBlob(from, way, side + vec3(0.0, eyes - 0.38, driver + 0.02), vec3(0.23, 0.27, 0.14), nearest);
    inside = mix(inside, shirt, cover);
    solid = max(solid, cover);
    cover = trafficBlob(from, way, side + vec3(0.0, eyes, driver), vec3(0.085, 0.12, 0.1), nearest);
    float hair = smoothstep(-0.03, 0.03, from.y + way.y * nearest - eyes - 0.03 + (from.z + way.z * nearest - driver) * 0.9);
    inside = mix(inside, mix(skin, vec3(0.03, 0.022, 0.018), hair), cover);
    solid = max(solid, cover);
    if (mod(floor(trafficTrait.g / 4.0), 3.0) < 0.5) {
      cover = trafficBlob(from, way, vec3(-side.x, eyes - 0.38, driver + 0.02), vec3(0.22, 0.27, 0.14), nearest);
      inside = mix(inside, shirt.bgr, cover);
      solid = max(solid, cover);
      cover = trafficBlob(from, way, vec3(-side.x, eyes - 0.02, driver), vec3(0.085, 0.12, 0.1), nearest);
      inside = mix(inside, mix(skin, vec3(0.05, 0.035, 0.025), 0.45), cover);
      solid = max(solid, cover);
    }
  }
  diffuseColor.rgb = inside * 0.34;
  trafficThrough = mix(skylineGround, skylineHorizon, smoothstep(-0.08, 0.02, way.y)) * skylineStrength * 0.15 * open * (1.0 - solid);
  trafficRough = 0.06;
  trafficMetal = 0.0;
  trafficCoat = 1.5;
  trafficFloor = 0.075;
  trafficClear = 1.0;
  trafficSoil *= 0.4;
} else if (trafficKind < 2.5) {
  vec2 at = vec2(vColor.r, 1.0 - vColor.g);
  vec2 cell = vec2((at.x - 0.1) / 0.87 * 47.0, (at.y - 0.17) / 0.66 * 7.0);
  float letter = floor(cell.x / 6.0);
  vec2 dotAt = vec2(cell.x - letter * 6.0, cell.y) - 0.5;
  float digit = letter > 1.5 && letter < 4.5 ? 0.0 : 8.0;
  float glyph = digit + floor(8.0 * fract(sin((trafficTrait.g + 3.0) * (letter * 12.99 + 7.23)) * 437.58));
  vec2 whole = floor(dotAt);
  vec2 part = smoothstep(0.25, 0.75, dotAt - whole);
  float ink = mix(mix(trafficBit(glyph, whole), trafficBit(glyph, whole + vec2(1.0, 0.0)), part.x), mix(trafficBit(glyph, whole + vec2(0.0, 1.0)), trafficBit(glyph, whole + vec2(1.0, 1.0)), part.x), part.y);
  ink *= step(0.0, cell.x) * step(letter, 7.5) * (abs(letter - 5.0) < 0.5 ? 0.0 : 1.0);
  float blurred = smoothstep(0.7, 2.0, length(fwidth(cell)));
  float block = step(0.0, cell.x) * step(cell.x, 47.0) * step(0.0, cell.y) * step(cell.y, 7.0) * (abs(letter - 5.0) < 0.5 ? 0.0 : 1.0);
  ink = mix(ink, 0.42 * block, blurred);
  vec3 ground = trafficDriver > 0.0 && trafficSpot.z > 0.0 ? vec3(0.72, 0.52, 0.06) : vec3(0.7, 0.71, 0.69);
  ground = at.x < 0.07 ? vec3(0.02, 0.07, 0.3) : ground;
  vec2 rim = min(at, 1.0 - at) * vec2(4.6, 1.0);
  ground *= 0.35 + 0.65 * smoothstep(0.03, 0.07, min(rim.x, rim.y));
  diffuseColor.rgb = mix(ground, vec3(0.012), ink);
  trafficRough = 0.42;
  trafficCoat = 0.3;
  trafficSoil *= 0.7;
} else if (trafficKind < 4.5) {
  trafficRough = 0.12;
  trafficMetal = trafficKind < 3.5 ? 0.45 : 0.1;
  diffuseColor.rgb = trafficKind < 3.5 ? diffuseColor.rgb * 1.4 + 0.05 : max(diffuseColor.rgb, vec3(0.09, 0.003, 0.002));
  trafficCoat = 1.2;
  trafficFloor = 0.06;
  trafficSoil *= 0.5;
} else if (trafficKind < 5.5) {
  diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.017)) * (0.85 + 0.5 * trafficGrain);
  diffuseColor.rgb = mix(diffuseColor.rgb, trafficDust * 0.6, (0.08 + 0.1 * trafficGrain) * (1.0 - 0.75 * trafficWet));
  trafficRough = mix(0.92, 0.55, trafficWet);
  trafficSoil = 0.0;
} else if (trafficKind < 6.5) {
  float turned = trafficTrait.r / 63.0 * step(abs(trafficSpot.x), 0.4);
  float out2 = length(trafficSpot.yz);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.105, 0.11) * (0.45 + 0.9 * smoothstep(0.04, 0.24, out2)), 0.92 * turned);
  trafficRough = 0.3;
  trafficMetal = 0.7;
  trafficCoat = 0.5;
  trafficFloor = 0.32;
  trafficSoil = 0.12 + 0.12 * trafficGrain;
} else {
  trafficRough = 0.16;
  trafficCoat = 1.0;
  trafficFloor = 0.5;
  trafficSoil *= 0.6;
}
vec3 trafficMud = trafficDust * mix(1.0, 0.45, trafficWet);
diffuseColor.rgb = mix(diffuseColor.rgb, trafficMud, trafficSoil * 0.85);
diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));
trafficThrough *= 1.0 - trafficSoil;
trafficMetal = clamp(trafficMetal * (1.0 - trafficSoil), 0.0, 1.0);
trafficRough = mix(trafficRough, mix(0.95, 0.45, trafficWet), trafficSoil);
trafficCoat *= 1.0 - trafficSoil * mix(0.95, 0.6, trafficWet);
`

const lookNormal = `
if (trafficKind > 5.5 && trafficKind < 6.5 && abs(trafficSpot.x) < 0.4)
  normal = normalize(mix(normal, trafficSight, 0.88 * trafficTrait.r / 63.0));
`

const glsl = (value: number) => value.toFixed(3)

const lookShoulder = `
vec3 trafficAlbedo = max(diffuseColor.rgb * (1.0 - trafficMetal), vec3(0.004));
vec3 trafficFlood = reflectedLight.directDiffuse / trafficAlbedo;
float trafficPeak = max(trafficFlood.r, max(trafficFlood.g, trafficFlood.b));
float trafficHeld = 1.0;
if (trafficPeak > ${glsl(floodlight.knee)}) {
  float past = trafficPeak - ${glsl(floodlight.knee)};
  trafficHeld = (${glsl(floodlight.knee)} + past / (1.0 + past / ${glsl(floodlight.knee * floodlight.room)})) / trafficPeak;
}
if (trafficDark > 0.0) {
  float facing = 1.0;
  float reached = 0.0;
  #if NUM_SPOT_LIGHTS > 0
    vec3 lampward = normalize(spotLights[0].position - geometryPosition);
    float turned = dot(geometryNormal, lampward);
    reached = step(0.001, spotLights[0].color.r) * smoothstep(spotLights[0].coneCos, spotLights[0].penumbraCos, dot(lampward, spotLights[0].direction));
    facing = mix(1.0, max(${glsl(headlit.graze)}, turned), reached);
    reached *= smoothstep(0.0, 0.2, turned);
  #endif
  bool bright = trafficKind > 1.5 && trafficKind < 4.5;
  float beam = trafficPeak / facing;
  float raised = 1.0 + ${glsl(headlit.lift.gain)} * reached * smoothstep(${glsl(headlit.lift.from)}, ${glsl(headlit.lift.to)}, beam);
  beam *= raised;
  float past = max(0.0, beam - ${glsl(headlit.knee)});
  float dimmed = (beam - past + ${glsl(headlit.spread)} * log(1.0 + past / ${glsl(headlit.spread)})) / max(beam, 0.0001) * raised;
  float lifted = dimmed * (bright ? ${glsl(headlit.retro)} : 1.0);
  float tone = max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)) * lifted / facing;
  float over = max(0.0, tone - ${glsl(headlit.soft)});
  float shown = (tone - over + over / (1.0 + over / ${glsl(headlit.most - headlit.soft)})) / max(tone, 0.0001) * lifted;
  vec3 shine = reflectedLight.directSpecular * dimmed;
  shine /= 1.0 + max(shine.r, max(shine.g, shine.b)) / (bright || trafficKind > 6.5 ? ${glsl(headlit.shine.bright)} : ${glsl(headlit.shine.paint)});
  reflectedLight.directDiffuse *= mix(trafficHeld, shown, trafficDark);
  reflectedLight.directSpecular = mix(reflectedLight.directSpecular * trafficHeld, shine, trafficDark);
} else {
  reflectedLight.directDiffuse *= trafficHeld;
  reflectedLight.directSpecular *= trafficHeld;
}
`

const lookLight = `
totalEmissiveRadiance += trafficThrough;
float trafficTurn = trafficSpot.x < 0.0 ? trafficLeft : trafficRight;
float trafficAcross = (trafficSurface.w - 0.1255) / 0.8745;
if (trafficKind > 2.5 && trafficKind < 3.5 && trafficAcross > -0.01) {
  float outer = smoothstep(0.76, 0.8, trafficAcross);
  float bowl = 0.5 + 0.8 * pow(abs(sin(trafficAcross * 9.4248)), 3.0);
  totalEmissiveRadiance += vec3(1.0, 0.94, 0.84) * trafficHead * 2.6 * bowl * (1.0 - 0.75 * outer * step(0.01, trafficTurn));
  totalEmissiveRadiance += vec3(1.0, 0.3, 0.015) * outer * trafficTurn * 4.0;
} else if (trafficKind > 3.5 && trafficKind < 4.5) {
  if (trafficAcross < -0.01) totalEmissiveRadiance += vec3(1.0, 0.012, 0.006) * trafficBrake * 4.0;
  else {
    float outer = smoothstep(0.66, 0.7, trafficAcross);
    float cells = 0.75 + 0.35 * sin(trafficSpot.y * 210.0) * (1.0 - smoothstep(0.004, 0.015, fwidth(trafficSpot.y)));
    float amber = outer * step(0.01, trafficTurn);
    totalEmissiveRadiance += vec3(1.0, 0.012, 0.006) * (trafficTail * 1.5 + trafficBrake * 4.0 * mix(1.0, 0.45, outer)) * cells * (1.0 - amber);
    totalEmissiveRadiance += vec3(1.0, 0.3, 0.015) * amber * trafficTurn * 4.0;
  }
}
`

export interface TrafficLookUniforms {
  trafficDust: THREE.IUniform<THREE.Color>
  trafficWet: THREE.IUniform<number>
  trafficDriver: THREE.IUniform<number>
  trafficDark: THREE.IUniform<number>
  trafficGlyphs: THREE.IUniform<THREE.Vector2[]>
}

function swap(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`Traffic shader lost ${from}`)
  return source.replace(from, to)
}

export function trafficMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  const uniforms: TrafficLookUniforms = {
    trafficDust: { value: new THREE.Color(dustTone.highlands) },
    trafficWet: { value: 0 },
    trafficDriver: { value: -1 },
    trafficDark: { value: 0 },
    trafficGlyphs: { value: plateGlyphs },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    let vertex = swap(shader.vertexShader, '#include <common>', `#include <common>${lookVertex}`)
    vertex = swap(vertex, '#include <color_vertex>', lookColor)
    shader.vertexShader = swap(
      vertex,
      '#include <begin_vertex>',
      `#include <begin_vertex>${lookSight}`,
    )
    let fragment = swap(
      shader.fragmentShader,
      '#include <common>',
      `#include <common>\n${lookCommon}`,
    )
    fragment = swap(
      fragment,
      '#include <color_fragment>',
      `#include <color_fragment>${lookSurface}`,
    )
    fragment = swap(
      fragment,
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = max(0.05, trafficRough);',
    )
    fragment = swap(
      fragment,
      '#include <metalnessmap_fragment>',
      '#include <metalnessmap_fragment>\nmetalnessFactor = trafficMetal;',
    )
    fragment = swap(
      fragment,
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>${lookNormal}`,
    )
    fragment = swap(
      fragment,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>${lookShoulder}`,
    )
    shader.fragmentShader = swap(
      fragment,
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>${lookLight}`,
    )
  }
  reflectSkyline(material, 1, 0.045)
  const mirrored = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    mirrored.call(this, shader, renderer)
    const fragment = swap(
      shader.fragmentShader,
      'float skylineGlance = skylineFloor + (1.0 - skylineFloor)',
      'float skylineGlance = trafficFloor + (1.0 - trafficFloor)',
    )
    shader.fragmentShader = swap(
      fragment,
      '* skylineStrength * skylineGain;',
      '* skylineStrength * skylineGain * trafficCoat;',
    )
  }
  material.customProgramCacheKey = () => 'traffic-body'
  return { material, uniforms }
}

export const fleetShade = {
  dark: 0.97,
  body: [0.8, 0.93],
  corner: 0.24,
  soft: 0.13,
  rim: 0.62,
  core: 0.94,
  tyre: { across: 0.68, along: 0.585, width: 0.13, length: 0.085 },
} as const

function smooth(from: number, to: number, value: number) {
  const amount = clamp((value - from) / (to - from), 0, 1)
  return amount * amount * (3 - 2 * amount)
}

export function shadeDepth(dark: number) {
  return contactShade.opacity + (fleetShade.dark - contactShade.opacity) * clamp(dark, 0, 1)
}

export function fleetShadow(across: number, along: number) {
  const { body, corner, soft, rim, core, tyre } = fleetShade
  const x = Math.abs(across)
  const y = Math.abs(along)
  const qx = x - body[0] + corner
  const qy = y - body[1] + corner
  const distance =
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner
  const covered = smooth(0.05, -soft, distance)
  const under = rim + (core - rim) * smooth(0, 0.7, (1 - x * x) * (1 - y ** 4))
  const patch = smooth(
    1.5,
    0.7,
    Math.hypot((x - tyre.across) / tyre.width, (y - tyre.along) / tyre.length),
  )
  return Math.max(covered * under, patch)
}

export function tightenShade(map: THREE.Texture | null) {
  if (!(map instanceof THREE.DataTexture)) return
  const pixels = map.image.data
  const [width, height] = contactShade.size
  if (!(pixels instanceof Uint8Array) || pixels.length !== width * height * 4) return
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++)
      pixels[(row * width + column) * 4 + 3] = byte(
        fleetShadow(((column + 0.5) / width) * 2 - 1, ((row + 0.5) / height) * 2 - 1),
      )
  map.needsUpdate = true
}
