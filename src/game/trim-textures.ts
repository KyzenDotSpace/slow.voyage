import * as THREE from 'three'
import { finished, type Steps } from './steps'

export const trimGrains = [
  'leather',
  'suede',
  'carbon',
  'wood',
  'brushed',
  'plastic',
  'woven',
] as const
export type TrimGrain = (typeof trimGrains)[number]

const size = 256
const rowsAtOnce = 16

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

const lattices = new Map<number, Float64Array>()

function lattice(cell: number, seed: number) {
  const key = cell * 16 + seed
  const known = lattices.get(key)
  if (known) return known
  const wrap = Math.round(size / cell)
  const values = new Float64Array(wrap * wrap)
  for (let y = 0; y < wrap; y++)
    for (let x = 0; x < wrap; x++) values[y * wrap + x] = hash(x, y, seed)
  lattices.set(key, values)
  return values
}

function smooth(x: number, y: number, cell: number, seed: number) {
  const gx = x / cell,
    gy = y / cell
  const x0 = Math.floor(gx),
    y0 = Math.floor(gy)
  const tx = gx - x0,
    ty = gy - y0
  const wrap = Math.round(size / cell)
  const values = lattice(cell, seed)
  const left = x0 % wrap,
    right = (x0 + 1) % wrap
  const upper = (y0 % wrap) * wrap,
    lower = ((y0 + 1) % wrap) * wrap
  const sx = tx * tx * (3 - 2 * tx),
    sy = ty * ty * (3 - 2 * ty)
  const a = values[upper + left] as number,
    b = values[upper + right] as number
  const c = values[lower + left] as number,
    d = values[lower + right] as number
  const top = a + (b - a) * sx
  const bottom = c + (d - c) * sx
  return top + (bottom - top) * sy
}

function height(grain: TrimGrain, x: number, y: number) {
  if (grain === 'leather') {
    const cells = smooth(x, y, 8, 1) * 0.6 + smooth(x, y, 4, 2) * 0.4
    return Math.abs(cells - 0.5) < 0.06 ? 0 : 0.6 + smooth(x, y, 2, 3) * 0.4
  }
  if (grain === 'suede') return hash(x, y, 4) * 0.5 + smooth(x, y, 4, 5) * 0.5
  if (grain === 'carbon') {
    const tow = 16
    const u = Math.floor(x / tow),
      v = Math.floor(y / tow)
    const along = (u + v) % 2 === 0
    const fibre = along ? (y % tow) / tow : (x % tow) / tow
    return 0.35 + 0.65 * Math.sin(fibre * Math.PI)
  }
  if (grain === 'wood') {
    const bend = smooth(x, y, 64, 6) * 18 + smooth(x, y, 16, 7) * 3
    const ring = Math.sin(((y + bend) / size) * Math.PI * 2 * 14)
    return 0.5 + ring * 0.35 + hash(x, y, 8) * 0.15
  }
  if (grain === 'woven') {
    const thread = 8
    const u = Math.floor(x / thread),
      v = Math.floor(y / thread)
    const across = Math.sin((((x % thread) + 0.5) / thread) * Math.PI)
    const along = Math.sin((((y % thread) + 0.5) / thread) * Math.PI)
    const warp = (u + v) % 2 === 0
    const round = warp ? across * (0.6 + 0.4 * along) : along * (0.6 + 0.4 * across)
    return round * (0.75 + 0.25 * (warp ? hash(u, 0, 13) : hash(0, v, 14)))
  }
  if (grain === 'brushed') {
    const stroke = 32
    const start = Math.floor(x / stroke)
    const from = hash(start, y, 10)
    const to = hash((start + 1) % (size / stroke), y, 10)
    return hash(0, y, 9) * 0.6 + (from + ((to - from) * (x % stroke)) / stroke) * 0.4
  }
  return smooth(x, y, 2, 11) * 0.6 + hash(x, y, 12) * 0.4
}

function tint(grain: TrimGrain, value: number) {
  if (grain === 'carbon') return 0.55 + value * 0.45
  if (grain === 'wood') return 0.62 + value * 0.5
  if (grain === 'brushed') return 0.86 + value * 0.14
  if (grain === 'leather') return 0.9 + value * 0.1
  if (grain === 'woven') return 0.72 + value * 0.28
  return 0.92 + value * 0.08
}

const made = new Map<TrimGrain, { map: THREE.DataTexture; normal: THREE.DataTexture }>()

export function trimTextures(grain: TrimGrain) {
  return finished(trimSteps(grain))
}

export function* trimSteps(
  grain: TrimGrain,
): Steps<{ map: THREE.DataTexture; normal: THREE.DataTexture }> {
  const cached = made.get(grain)
  if (cached) return cached
  const heights = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    if (y && y % rowsAtOnce === 0) yield
    for (let x = 0; x < size; x++) heights[y * size + x] = height(grain, x, y)
  }
  const colour = new Uint8Array(size * size * 4)
  const normal = new Uint8Array(size * size * 4)
  const strength = { carbon: 2.2, leather: 3, wood: 1, brushed: 0.3 }[grain as string] ?? 1.4
  const last = size - 1
  for (let y = 0; y < size; y++) {
    if (y % rowsAtOnce === 0) yield
    const row = y * size
    const above = ((y - 1) & last) * size
    const below = ((y + 1) & last) * size
    for (let x = 0; x < size; x++) {
      const index = (row + x) * 4
      const shade = Math.round(Math.min(1, tint(grain, heights[row + x] as number)) * 255)
      colour[index] = colour[index + 1] = colour[index + 2] = shade
      colour[index + 3] = 255
      const dx =
        ((heights[row + ((x + 1) & last)] as number) -
          (heights[row + ((x - 1) & last)] as number)) *
        strength
      const dy = ((heights[below + x] as number) - (heights[above + x] as number)) * strength
      const length = Math.sqrt(dx * dx + dy * dy + 1)
      normal[index] = Math.round((-dx / length) * 127.5 + 127.5)
      normal[index + 1] = Math.round((-dy / length) * 127.5 + 127.5)
      normal[index + 2] = Math.round((1 / length) * 127.5 + 127.5)
      normal[index + 3] = 255
    }
  }
  const meanwhile = made.get(grain)
  if (meanwhile) return meanwhile
  const texture = (data: Uint8Array, srgb: boolean) => {
    const result = new THREE.DataTexture(data, size, size)
    result.wrapS = result.wrapT = THREE.RepeatWrapping
    result.magFilter = THREE.LinearFilter
    result.minFilter = THREE.LinearMipmapLinearFilter
    result.generateMipmaps = true
    result.anisotropy = 4
    if (srgb) result.colorSpace = THREE.SRGBColorSpace
    result.needsUpdate = true
    return result
  }
  const result = { map: texture(colour, true), normal: texture(normal, false) }
  made.set(grain, result)
  return result
}

export function* allTrimSteps(): Steps<void> {
  for (const grain of trimGrains) yield* trimSteps(grain)
}

export function allTrimTextures() {
  return trimGrains.flatMap((grain) => {
    const { map, normal } = trimTextures(grain)
    return [map, normal]
  })
}

export function boxUv(geometry: THREE.BufferGeometry, metresPerTile: number) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const nx = Math.abs(normal.getX(i)),
      ny = Math.abs(normal.getY(i)),
      nz = Math.abs(normal.getZ(i))
    const [a, b] =
      ny >= nx && ny >= nz
        ? [position.getX(i), position.getZ(i)]
        : nx >= nz
          ? [position.getZ(i), position.getY(i)]
          : [position.getX(i), position.getY(i)]
    uv[i * 2] = a / metresPerTile
    uv[i * 2 + 1] = b / metresPerTile
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}
