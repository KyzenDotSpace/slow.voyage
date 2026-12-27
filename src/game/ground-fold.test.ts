import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { cornerSlope, foldShader, sharedUv, unfolded } from './ground-fold'
import type { Landscape } from './landscapes'
import { nodeSize, openLayout } from './open-grid'
import { openGeometry } from './open-ground'
import { finished } from './steps'
import { defaults, World } from './world'

const tone = new THREE.Color('#446633')

function sheetAt(landscape: Landscape, s: number, offset: number, level = 0) {
  const world = new World({ ...defaults, landscape, seed: 42 })
  const size = nodeSize(level)
  const node = {
    level,
    column: Math.floor((world.road(s).x + offset) / size),
    row: Math.floor(s / size),
  }
  const geometry = finished(openGeometry(world, node, tone, tone, Number.POSITIVE_INFINITY))
  const line = Math.sqrt(geometry.getAttribute('position').count + 4) - 2
  const cells = line - 1
  const normal = geometry.getAttribute('normal')
  const fold = geometry.getAttribute('groundFold')
  const slope = (index: number) => cornerSlope(normal.getY(index))
  const read = (across: number, along: number) => {
    const column = Math.min(cells - 1, Math.floor(across))
    const row = Math.min(cells - 1, Math.floor(along))
    const u = across - column
    const v = along - row
    const near = row * line + column
    const far = near + line
    const shares =
      u + v <= 1
        ? [
            [near, 1 - u - v],
            [near + 1, u],
            [far, v],
          ]
        : [
            [far + 1, u + v - 1],
            [near + 1, 1 - v],
            [far, 1 - u],
          ]
    const blend = (at: (index: number) => number) =>
      shares.reduce((sum, [index, share]) => sum + at(index as number) * (share as number), 0)
    const flat = blend(slope)
    return {
      flat,
      shown: unfolded(
        flat,
        [blend((i) => fold.getX(i)), blend((i) => fold.getY(i))],
        across,
        along,
      ),
      smooth:
        (slope(near) * (1 - u) + slope(near + 1) * u) * (1 - v) +
        (slope(far) * (1 - u) + slope(far + 1) * u) * v,
    }
  }
  return { geometry, cells, fold, read, size }
}

const places = [
  ['jungle', 2866, -43],
  ['fjord', 1234, -28],
  ['alpine', 14758, -66],
  ['highlands', 7054, 30],
  ['forest', 6880, 51],
  ['canyon', 3600, -71],
] as const

test('steep ground no longer shows the diagonal that splits each square', () => {
  for (const [landscape, s, offset] of places) {
    const { cells, read } = sheetAt(landscape, s, offset)
    let before = 0
    let after = 0
    let worst = 0
    for (let row = 0; row < cells; row++)
      for (let column = 0; column < cells; column++) {
        const middle = read(column + 0.5, row + 0.5)
        worst = Math.max(worst, Math.abs(middle.shown - middle.smooth))
        for (const [u, v] of [
          [0.25, 0.25],
          [0.5, 0.25],
          [0.25, 0.5],
          [0.5, 0.5],
          [0.75, 0.5],
          [0.5, 0.75],
          [0.75, 0.75],
        ] as const) {
          const { flat, shown, smooth } = read(column + u, row + v)
          before += (flat - smooth) ** 2
          after += (shown - smooth) ** 2
        }
      }
    expect(before).toBeGreaterThan(0)
    expect(worst).toBeLessThan(0.003)
    expect(Math.sqrt(after)).toBeLessThan(Math.sqrt(before) * 0.55)
  }
})

test('neighbouring squares and sheets still meet without a step', () => {
  const { cells, read } = sheetAt('jungle', 2866, -43)
  for (let line = 1; line < cells; line++)
    for (const along of [0.2, 7.5, 18.8]) {
      expect(read(line, along).shown).toBeCloseTo(read(line, along).flat, 9)
      expect(read(along, line).shown).toBeCloseTo(read(along, line).flat, 9)
      expect(read(line - 1e-7, along).shown).toBeCloseTo(read(line, along).shown, 5)
      expect(read(along, line - 1e-7).shown).toBeCloseTo(read(along, line).shown, 5)
    }
})

test('every level carries the size of its squares', () => {
  for (const landscape of ['jungle', 'fjord', 'canyon'] as const)
    for (let level = 0; level < openLayout.levels; level++) {
      const { fold, cells, size } = sheetAt(landscape, 2866, -90, level)
      expect(fold.array).toBeInstanceOf(Int8Array)
      for (const index of [0, 5, fold.count - 1])
        expect(fold.getW(index) * 2 ** -fold.getZ(index)).toBeCloseTo(cells / size, 9)
      expect(cells % 2).toBe(0)
      expect(Number.isInteger((1024 * cells) / size)).toBe(true)
    }
})

test('the repair reads no texture and stays within twenty sums for each pixel', () => {
  expect(foldShader).not.toContain('texture')
  const body = foldShader.slice(foldShader.indexOf('{'))
  const wide = /vec2 (?:halved|odd|inside) = ([^;]+);/g
  const sums = (text: string) => text.match(/ [-+*] |\bfract|\bstep\(|\bmax\(|\? /g)?.length ?? 0
  const pairs = [...body.matchAll(wide)].reduce((sum, [, text]) => sum + sums(text ?? ''), 0)
  expect(sums(body) + pairs).toBeLessThanOrEqual(20)
  expect(sharedUv).toContain('#include <uv_pars_fragment>')
})
