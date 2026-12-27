import { beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { chaseFraming } from './camera'
import { farBodies, farBody } from './far-body'
import { readBody, trafficLayout } from './traffic'
import { trafficModels } from './traffic-fleet'
import { kindScale } from './traffic-look'
import { loadModels, readModel } from './traffic-trials'

beforeAll(loadModels)

const tones = [0.05, 0.12, 0.7, 0.9, 0.3, 0.03, 0.4, 0.6]
const fine = 4

function picture(geometry: THREE.BufferGeometry, turn: number, scale: number) {
  const size = Math.ceil(6.8 * scale) * fine
  const depth = new Float32Array(size * size).fill(Number.NEGATIVE_INFINITY)
  const light = new Float32Array(size * size)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const surface = geometry.getAttribute('_surface') as THREE.BufferAttribute
  const index = geometry.getIndex()
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const at = (corner: number) => {
    const vertex = index?.getX(corner) ?? 0
    const x = position.getX(vertex)
    const z = position.getZ(vertex)
    const paint = surface.getX(vertex) > 0.5
    const tone = paint ? 0.5 : (tones[(surface.array[vertex * 4 + 1] ?? 0) / kindScale] ?? 0)
    return {
      x: (x * cos + z * sin + 3.4) * scale * fine,
      y: (position.getY(vertex) + 1) * scale * fine,
      z: z * cos - x * sin,
      light: tone * (0.6 + 0.4 * normal.getY(vertex)),
    }
  }
  for (let corner = 0; index && corner < index.count; corner += 3) {
    const [a, b, c] = [at(corner), at(corner + 1), at(corner + 2)]
    const twice = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    if (twice < 1e-9) continue
    for (let y = Math.floor(Math.min(a.y, b.y, c.y)); y <= Math.max(a.y, b.y, c.y); y++)
      for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x <= Math.max(a.x, b.x, c.x); x++) {
        const v = ((x + 0.5 - a.x) * (c.y - a.y) - (c.x - a.x) * (y + 0.5 - a.y)) / twice
        const w = ((b.x - a.x) * (y + 0.5 - a.y) - (x + 0.5 - a.x) * (b.y - a.y)) / twice
        if (v < 0 || w < 0 || v + w > 1) continue
        const near = a.z * (1 - v - w) + b.z * v + c.z * w
        const cell = y * size + x
        if (near <= (depth[cell] ?? 0)) continue
        depth[cell] = near
        light[cell] = 0.02 + a.light * (1 - v - w) + b.light * v + c.light * w
      }
  }
  const wide = size / fine
  const pixels = new Float32Array(wide * wide)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const pixel = Math.floor(y / fine) * wide + Math.floor(x / fine)
      const lit = light[y * size + x] || 0.25
      pixels[pixel] = (pixels[pixel] ?? 0) + lit / (fine * fine)
    }
  return pixels
}

const focal = 1700 / 2 / Math.tan((chaseFraming.fov * Math.PI) / 360)

function unlike(one: THREE.BufferGeometry, other: THREE.BufferGeometry, turn: number, far: number) {
  const mine = picture(one, turn, focal / far)
  const theirs = picture(other, turn, focal / far)
  let sum = 0
  let shown = 0
  for (const [pixel, value] of mine.entries()) {
    const beside = theirs[pixel] ?? 0
    if (value === 0.25 && beside === 0.25) continue
    shown++
    sum += Math.abs(value - beside)
  }
  return sum / shown
}

test('a distant body looks alike and keeps its glass and lamps with under half the triangles', async () => {
  const apart: number[] = []
  const known: number[] = []
  let before = 0
  let after = 0
  for (const { id } of trafficModels) {
    const { geometries } = readBody(await readModel(id))
    const [mid, full] = [geometries[2], geometries[4]]
    if (!mid || !full) throw new Error('Traffic body lost its far part')
    const lean = await farBody(full)
    const corners = lean.getIndex()
    const surface = lean.getAttribute('_surface') as THREE.BufferAttribute
    before += (full.getIndex()?.count ?? 0) / 3
    after += (corners?.count ?? 0) / 3
    const kinds = new Set<number>()
    const kindOf = (corner: number) => surface.array[(corners?.getX(corner) ?? 0) * 4 + 1] ?? 0
    for (let corner = 0; corners && corner < corners.count; corner += 3) {
      kinds.add(kindOf(corner))
      expect(kindOf(corner + 1)).toBe(kindOf(corner))
      expect(kindOf(corner + 2)).toBe(kindOf(corner))
    }
    const wanted = new Set<number>()
    const { array } = full.getAttribute('_surface') as THREE.BufferAttribute
    for (const vertex of full.getIndex()?.array ?? []) wanted.add(array[vertex * 4 + 1] ?? 0)
    for (const kind of [0, 32, 96, 128]) if (wanted.has(kind)) expect(kinds).toContain(kind)
    for (const name of ['position', 'normal', 'color', '_surface']) {
      const [from, to] = [full.getAttribute(name), lean.getAttribute(name)]
      expect(to.itemSize).toBe(from.itemSize)
      expect(to.normalized).toBe(from.normalized)
      expect(to.array.constructor).toBe(from.array.constructor)
    }
    full.computeBoundingBox()
    lean.computeBoundingBox()
    const [own, box] = [full.boundingBox ?? new THREE.Box3(), lean.boundingBox ?? new THREE.Box3()]
    const mirrors = 0.2
    for (const [axis, most] of [
      ['x', mirrors],
      ['y', farBodies.slip],
      ['z', farBodies.slip],
    ] as const) {
      expect(Math.abs(own.min[axis] - box.min[axis])).toBeLessThan(most)
      expect(Math.abs(own.max[axis] - box.max[axis])).toBeLessThan(most)
    }
    for (const turn of [0, 0.4, Math.PI / 2, Math.PI, 4]) {
      apart.push(unlike(full, lean, turn, trafficLayout.far))
      known.push(unlike(mid, full, turn, trafficLayout.mid))
    }
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  expect(Math.max(...apart)).toBeLessThan(0.05)
  expect(mean(apart)).toBeLessThan(0.022)
  expect(mean(apart)).toBeLessThan(mean(known) * 0.65)
  expect(after).toBeLessThan(before * 0.48)
})

test('the slip of a distant body stays near half a pixel at the finest picture', () => {
  expect((farBodies.slip * focal) / trafficLayout.far).toBeLessThan(0.5)
})
