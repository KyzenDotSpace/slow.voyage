import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { FarShores, farCells, farShoreLayout, nearCovers } from './far-shores'
import type { OpenNode } from './open-grid'
import { shoreLayout } from './shores'
import { defaults, World } from './world'

const leaf = 256

function settle(far: FarShores, x: number, s: number, shown: OpenNode[]) {
  for (let frame = 0; frame < 2000; frame++) {
    far.update(x, s, shown, leaf)
    if (far.settled) break
  }
  far.update(x, s, shown, leaf)
}

function houses(far: FarShores) {
  let mesh: THREE.Mesh | null = null
  far.group.traverse((child) => {
    if (child instanceof THREE.Mesh) mesh = child
  })
  return mesh as THREE.Mesh | null
}

test('the far shore window reaches across the water ahead and a little behind', () => {
  const cells = farCells(0, 5000)
  const rows = cells.map(([, row]) => row)
  const columns = cells.map(([column]) => column)
  expect(Math.min(...rows) * shoreLayout.cell).toBeLessThanOrEqual(5000 - farShoreLayout.behind)
  expect((Math.max(...rows) + 1) * shoreLayout.cell).toBeGreaterThanOrEqual(
    5000 + farShoreLayout.reach,
  )
  expect(Math.min(...columns) * shoreLayout.cell).toBeLessThanOrEqual(-farShoreLayout.reach)
})

test('a house is left to the near scenery only where a shown near tile holds it', () => {
  const nodes: OpenNode[] = [{ level: 1, column: 2, row: 3 }]
  expect(nearCovers(nodes, leaf, 2 * 512 + 10, 3 * 512 + 10)).toBe(true)
  expect(nearCovers(nodes, leaf, 2 * 512 - 10, 3 * 512 + 10)).toBe(false)
  expect(nearCovers([], leaf, 0, 0)).toBe(false)
})

test('far lake shores carry villages past the scenery reach in one mesh, and none where near tiles show them', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const far = new FarShores(world)
  const s = 3000
  const x = world.road(s).x
  settle(far, x, s, [])
  const all = houses(far)
  expect(all).not.toBeNull()
  const count = (all as THREE.Mesh).geometry.getAttribute('position').count
  expect(count).toBeGreaterThan(0)
  const { geometry } = all as THREE.Mesh
  const measured = geometry.clone()
  measured.boundingSphere = null
  measured.computeBoundingSphere()
  expect(geometry.boundingSphere).toEqual(measured.boundingSphere)
  const everything: OpenNode[] = []
  for (let column = -20; column <= 20; column++)
    for (let row = -5; row <= 20; row++) everything.push({ level: 2, column, row })
  settle(far, x, s, everything)
  expect(houses(far)).toBeNull()
  far.dispose()
})
