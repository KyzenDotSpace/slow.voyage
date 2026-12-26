import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { groundLayout } from './ground-grid'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { nodeSize, openLayout } from './open-grid'
import { normalSpan, openGeometry, shareGrid } from './open-ground'
import { defaults, World } from './world'

function vertices(world: World, level: number) {
  const tone = new THREE.Color()
  const steps = openGeometry(
    world,
    { level, column: 0, row: 4 },
    tone,
    tone,
    Number.POSITIVE_INFINITY,
  )
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value.getAttribute('position').count
  }
}

test('every tile of one grid shares a single index, and leaves it behind when thrown away', () => {
  const sheet = (index: number[]) => new THREE.BufferGeometry().setIndex(index)
  const [first, second, other] = [sheet([0, 1, 2]), sheet([0, 1, 2]), sheet([0, 1, 2, 2, 1, 3])]
  for (const geometry of [first, second, other]) shareGrid(geometry)
  expect(second.index).toBe(first.index)
  expect(other.index).not.toBe(first.index)
  let left: unknown = first.index
  first.addEventListener('dispose', () => {
    left = first.index
  })
  first.dispose()
  expect(left).toBeNull()
  expect(second.index?.count).toBe(3)
})

const grid = (cells: number) => (cells + 1) ** 2 + 4 * (cells + 1)

test('distant ground is drawn finer only for a landscape that asks for it, and never at the nearest level', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const finer = landscapeProfiles[landscape].groundDetail ?? 1
    expect(vertices(world, 0)).toBe(grid(openLayout.cells))
    expect(vertices(world, 2)).toBe(grid(Math.round(openLayout.cells * finer)))
  }
})

test('ground with sheer rock reads its slope over a few cells so cliff shading does not follow single cells', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const step = nodeSize(0) / openLayout.cells
    const span = normalSpan(landscape, step)
    if (landscapeProfiles[landscape].sheer === undefined) expect(span).toBe(step / 2)
    else expect(span).toBeGreaterThanOrEqual(step * 2)
    expect(normalSpan(landscape, step * 16)).toBeLessThanOrEqual(step * 8)
    const steps = openGeometry(
      world,
      { level: 0, column: 0, row: 4 },
      new THREE.Color(),
      new THREE.Color(),
      Number.POSITIVE_INFINITY,
    )
    let geometry: THREE.BufferGeometry | undefined
    while (!geometry) {
      const next = steps.next()
      if (next.done) geometry = next.value
    }
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const index = openLayout.cells * 3 + 7
    const x = position.getX(index)
    const s = 4 * nodeSize(0) - position.getZ(index)
    const tilt = (world.height(x + span, s) - world.height(x - span, s)) / (span * 2)
    expect(-normal.getX(index) / normal.getY(index)).toBeCloseTo(tilt, 4)
  }
})

function build(world: World, level: number, column: number, row: number) {
  const tone = new THREE.Color()
  const steps = openGeometry(world, { level, column, row }, tone, tone, Number.POSITIVE_INFINITY)
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

test('coarse ground never rises over the banks of the road corridor, so nothing shows through under it', () => {
  const banks = [
    -groundLayout.reach,
    openLayout.overlap - groundLayout.reach,
    groundLayout.reach - openLayout.overlap,
    groundLayout.reach,
  ]
  for (const landscape of ['highlands', 'alpine', 'canyon', 'fjord'] as const) {
    const world = new World({ ...defaults, landscape, roadMode: 'straight', seed: 42 })
    for (const level of [2, 3, 4]) {
      const size = nodeSize(level)
      const cells = Math.round(openLayout.cells * (landscapeProfiles[landscape].groundDetail ?? 1))
      const line = cells + 1
      for (const along of [5800, 21000])
        for (const column of [-1, 0]) {
          const row = Math.floor(along / size)
          const geometry = build(world, level, column, row)
          const position = geometry.getAttribute('position')
          const offset = geometry.getAttribute('corridorOffset')
          let crossings = 0
          for (let index = 0; index < cells * line; index++) {
            if (index % line === cells) continue
            const s = row * size - position.getZ(index)
            for (const bank of banks) {
              const a = offset.getX(index)
              const b = offset.getX(index + 1)
              if ((a - bank) * (b - bank) >= 0) continue
              crossings++
              const share = (bank - a) / (b - a)
              const height =
                position.getY(index) + (position.getY(index + 1) - position.getY(index)) * share
              expect(height).toBeLessThanOrEqual(world.height(world.road(s).x + bank, s) + 0.01)
            }
          }
          expect(crossings).toBeGreaterThan(0)
        }
    }
  }
})
