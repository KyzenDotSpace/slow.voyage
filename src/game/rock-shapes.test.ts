import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import * as THREE from 'three'
import {
  carved,
  corners,
  filling,
  pieces,
  rockFacets,
  rockKinds,
  rockShape,
  turned,
} from '../../tools/assets/vegetation/rocks'
import { boulderLayout } from './boulders'
import type { RoadsideKind } from './scenes/scene'

async function shapes(kind: RoadsideKind) {
  const { geometry: cut, uncut } = await rockShape(readFileSync(kind.url))
  expect(uncut).toHaveLength(6)
  const box = new THREE.Box3().setFromArray(uncut as number[])
  return { cut, box, size: box.getSize(new THREE.Vector3()) }
}

function vector(geometry: THREE.BufferGeometry, name: string, at: number) {
  return new THREE.Vector3().fromBufferAttribute(geometry.getAttribute(name), at)
}

function faces(geometry: THREE.BufferGeometry) {
  const index = geometry.index as THREE.BufferAttribute
  return Array.from({ length: index.count / 3 }, (_, face) => {
    const points = [0, 1, 2].map((side) => index.getX(face * 3 + side)) as [number, number, number]
    const [a, b, c] = points.map((at) => vector(geometry, 'position', at)) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ]
    const area = b.sub(a).cross(c.sub(a))
    return { points, area: area.length() / 2, normal: area.normalize() }
  })
}

const angle = (one: THREE.Vector3, two: THREE.Vector3) => THREE.MathUtils.radToDeg(one.angleTo(two))

describe.each([...rockKinds()].map(([url, kind]) => [basename(url), kind] as const))(
  'the rock in %s',
  (_, kind) => {
    test('stays closed above the ground, with no empty or flipped face', async () => {
      const { cut, box, size } = await shapes(kind)
      const after = faces(cut)
      const joined = corners(cut.getAttribute('position'))
      expect(turned(cut, joined).folded.size).toBe(0)
      const position = cut.getAttribute('position')
      const parts = new Map<number, { middle: THREE.Vector3; faces: number[] }>()
      for (const [face, piece] of pieces(cut, joined).entries()) {
        const part = parts.get(piece) ?? { middle: new THREE.Vector3(), faces: [] }
        for (const vertex of (after[face] as (typeof after)[number]).points)
          part.middle.add(new THREE.Vector3().fromBufferAttribute(position, vertex))
        part.faces.push(face)
        parts.set(piece, part)
      }
      for (const { middle, faces: own } of parts.values()) {
        middle.divideScalar(own.length * 3)
        let volume = 0
        for (const face of own) {
          const { points, normal, area } = after[face] as (typeof after)[number]
          volume += vector(cut, 'position', points[0]).sub(middle).dot(normal) * area
        }
        expect(volume).toBeGreaterThan(0)
      }
      const edges = new Map<string, number[]>()
      const index = cut.index as THREE.BufferAttribute
      for (const [face, { area }] of after.entries()) {
        expect(area).toBeGreaterThan(size.length() ** 2 * 1e-9)
        for (const side of [0, 1, 2]) {
          const from = index.getX(face * 3 + side)
          const to = index.getX(face * 3 + ((side + 1) % 3))
          const ends = [joined[from], joined[to]] as [number, number]
          const key = [...ends].sort((one, two) => one - two).join()
          edges.set(key, [...(edges.get(key) ?? []), ends[0] < ends[1] ? 1 : -1, from])
        }
      }
      for (const uses of edges.values()) {
        const turns = uses.filter((_, at) => at % 2 === 0)
        if (turns.length === 2) expect((turns[0] as number) + (turns[1] as number)).toBe(0)
        else {
          expect(turns).toHaveLength(1)
          expect(vector(cut, 'position', uses[1] as number).y - box.min.y).toBeLessThan(
            size.y * 0.1,
          )
        }
      }
    })

    test('has no deep dent, and grows no wider than its cut faces', async () => {
      const { cut, box, size } = await shapes(kind)
      const near = faces(cut)
      const corner = corners(cut.getAttribute('position'))
      const points = new Map<number, THREE.Vector3>()
      const beside = new Map<number, Set<number>>()
      const normals = new Map<number, THREE.Vector3>()
      for (const { points: face, area, normal } of near)
        for (const side of [0, 1, 2]) {
          const vertex = face[side] as number
          const at = corner[vertex] as number
          points.set(at, vector(cut, 'position', vertex))
          normals.set(at, (normals.get(at) ?? new THREE.Vector3()).addScaledVector(normal, area))
          const around = beside.get(at) ?? new Set()
          for (const step of [1, 2]) around.add(corner[face[(side + step) % 3] as number] as number)
          beside.set(at, around)
        }
      for (const [at, point] of points) {
        const around = [...(beside.get(at) ?? [])].map(
          (other) => points.get(other) as THREE.Vector3,
        )
        const middle = new THREE.Vector3()
        let reach = 0
        for (const other of around) {
          middle.addScaledVector(other, 1 / around.length)
          reach += other.distanceTo(point) / around.length
        }
        const deep = middle.sub(point).dot((normals.get(at) as THREE.Vector3).normalize())
        expect(deep / reach).toBeLessThan(rockFacets.dent + 0.15)
      }
      const position = cut.getAttribute('position')
      const after = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
      const shown = (after.max.y - box.min.y) / Math.max(size.x, size.z) - boulderLayout.sink
      expect(Math.abs(shown - (kind.rise ?? 0))).toBeLessThan(0.03)
      expect(box.expandByScalar(size.length() * 0.001).containsBox(after)).toBe(true)
    })

    test('is shipped finished, so the game never cuts it and a rebuild leaves it alone', async () => {
      const bytes = readFileSync(kind.url)
      expect(await carved(bytes, 'again', kind.solid)).toBe(bytes)
      expect(await Bun.file(new URL('./boulders.ts', import.meta.url)).text()).not.toContain(
        'fractured',
      )
    })

    test('is shaded smoothly except across real edges', async () => {
      const { cut } = await shapes(kind)
      const corner = corners(cut.getAttribute('position'))
      const all = faces(cut)
      const edges = new Map<string, { normal: THREE.Vector3; ends: THREE.Vector3[] }>()
      let far = 0
      for (const { points, normal } of all)
        for (const side of [0, 1, 2]) {
          const own = vector(cut, 'normal', points[side] as number)
          expect(Math.abs(own.length() - 1)).toBeLessThan(0.001)
          const off = angle(own, normal)
          expect(off).toBeLessThan(90)
          if (off > 75) far++
          const pair = [points[side], points[(side + 1) % 3]] as [number, number]
          pair.sort((one, two) => (corner[one] as number) - (corner[two] as number))
          const key = pair.map((at) => corner[at]).join()
          const ends = pair.map((at) => vector(cut, 'normal', at))
          const mate = edges.get(key)
          edges.set(key, { normal, ends })
          if (!mate || angle(mate.normal, normal) > rockFacets.crease - 0.1) continue
          for (const end of [0, 1])
            expect(angle(mate.ends[end] as THREE.Vector3, ends[end] as THREE.Vector3)).toBeLessThan(
              1,
            )
        }
      expect(far / (all.length * 3)).toBeLessThan(0.005)
    })
  },
)

test('the build refuses a rock that no longer fills its collision circle', () => {
  const whole = new THREE.IcosahedronGeometry(1, 4)
  expect(filling(whole, whole, 1)).toBeCloseTo(1, 1)
  expect(filling(whole, whole.clone().scale(0.7, 1, 1), 1)).toBeLessThan(rockFacets.filling)
})
