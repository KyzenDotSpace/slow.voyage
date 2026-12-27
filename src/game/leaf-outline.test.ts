import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { traceOutlines } from '../../tools/assets/vegetation/outlines'
import { landscapeIds, landscapeProfiles } from './landscapes'
import {
  hangLeaves,
  hangsLow,
  hemLine,
  hugHead,
  hugLayout,
  hugRows,
  hugShrub,
  hugTable,
  hugTree,
  leafHem,
  outlineBins,
  outlineCode,
  outlineFrom,
  pictureOutline,
  rimCard,
  spanLeaf,
  thinSpans,
} from './leaf-outline'
import codes from './leaf-outlines.json'
import { leafCut } from './shrub-stems'
import { random } from './world'

const every = [0, 1, 2, 3, 4, 5, 6].map((row) => row / 6)
const some = [0, 2, 6].map((row) => row / 6)

function sides(rows: readonly number[], hugged: ReturnType<typeof hugRows>, at: number) {
  const upper = Math.max(
    1,
    rows.findIndex((row) => row >= at),
  )
  const from = rows[upper - 1] ?? 0
  const share = (at - from) / ((rows[upper] ?? 1) - from)
  const mix = (side: 0 | 1) =>
    (hugged[upper - 1]?.[side] ?? 0) * (1 - share) + (hugged[upper]?.[side] ?? 0) * share
  return [mix(0), mix(1)] as const
}

function covered(rows: readonly number[], hugged: ReturnType<typeof hugRows>) {
  let area = 0
  for (let row = 1; row < rows.length; row++) {
    const [a = 0, b = 0] = hugged[row - 1] ?? []
    const [c = 0, d = 0] = hugged[row] ?? []
    area += ((b - a + d - c) / 2) * ((rows[row] ?? 0) - (rows[row - 1] ?? 0))
  }
  return area
}

test('the stored outlines are the ones the tree pictures give', async () => {
  expect(await traceOutlines(`${import.meta.dir}/../assets`)).toEqual(codes)
})

test('no hugging card ever crosses the outline of its picture, near or far', () => {
  for (const code of Object.values(codes)) {
    const outline = outlineFrom(code)
    for (const rows of [every, some, [0, 0.14, 0.39, 0.5, 0.66, 0.83, 1]]) {
      const hugged = hugRows(outline, rows)
      for (let bin = 0; bin < outlineBins; bin++) {
        const left = outline.left[bin] ?? 0
        const right = outline.right[bin] ?? 1
        if (left > right) continue
        for (const at of [bin / outlineBins, (bin + 1) / outlineBins]) {
          const [from, to] = sides(rows, hugged, at)
          expect(from).toBeLessThanOrEqual(left + 1e-5)
          expect(to).toBeGreaterThanOrEqual(right - 1e-5)
        }
      }
    }
  }
})

test('hugging the forest trees leaves out at least a third of every card', () => {
  for (const [name, most] of [
    ['hemlock', 0.52],
    ['alder', 0.34],
    ['maple-tall', 0.6],
    ['maple', 0.67],
  ] as const) {
    const code = codes[`scenes/forest/${name}`]
    expect(covered(every, hugRows(outlineFrom(code), every))).toBeLessThan(most)
  }
})

test('every tree picture a landscape shows has an outline, and an unknown one keeps the full card', () => {
  for (const id of landscapeIds)
    for (const picture of Object.values(landscapeProfiles[id].trees ?? {}))
      for (const url of [picture.leafed, picture.bare])
        if (url) expect(pictureOutline(url)).not.toBeNull()
  expect(pictureOutline('/assets/unknown.avif')).toBeNull()
  const table = hugTable()
  hugTree(table, 0, null, every, [0, 2, 6])
  hugShrub(table, 2, null, 0.13)
  for (let row = 0; row < hugLayout.rows; row++)
    expect([...table.subarray(row * 4, row * 4 + 4)]).toEqual([0, 1, 0, 1])
  const shrub = table.subarray(6 * hugLayout.rows * 4)
  expect([...shrub.subarray(0, 2), ...shrub.subarray(4, 7)]).toEqual([0, 1, 0, 1, 1])
  expect(shrub[2]).toBeCloseTo(0.13, 6)
})

test('an empty stretch of a picture closes the card instead of crossing it', () => {
  const spans = Array.from({ length: outlineBins }, (_, bin) =>
    bin < 24 ? ([0.4, 0.6] as const) : ([1, 0] as const),
  )
  const hugged = hugRows(outlineFrom(outlineCode(spans)), every)
  for (const [from, to] of hugged) expect(to).toBeGreaterThanOrEqual(from)
  expect(hugged[6]?.[0]).toBe(hugged[6]?.[1] ?? Number.NaN)
  expect(hugged[0]?.[0]).toBeLessThanOrEqual(0.4 + 1e-6)
})

test('each corner knows its row and which way its card runs, also on the mirrored side', () => {
  for (const mirrored of [false, true]) {
    const plane = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0).rotateY(1)
    const uv = plane.getAttribute('uv')
    if (mirrored) for (let at = 0; at < uv.count; at++) uv.setX(at, 1 - uv.getX(at))
    spanLeaf(plane, false)
    const span = plane.getAttribute('leafSpan')
    const position = plane.getAttribute('position')
    for (let at = 0; at < span.count; at++) {
      expect(span.getW(at)).toBe(Math.round(position.getY(at) * 6) + 1)
      expect(span.getX(at) * (uv.getX(at) - 0.5)).toBeCloseTo(position.getX(at), 5)
      expect(span.getZ(at) * (uv.getX(at) - 0.5)).toBeCloseTo(position.getZ(at), 5)
    }
    const far = plane.clone()
    thinSpans(far)
    expect(far.getAttribute('leafSpan').getW(0)).toBe(7 + hugLayout.far)
    expect(span.getW(0)).toBe(7)
  }
})

test('a ragged leaf cluster keeps its whole rim inside a six sided card', () => {
  const card = rimCard(2, 0.95)
  const cluster = card.getAttribute('cluster')
  for (let at = 0; at < cluster.count; at++) {
    const next = (at + 1) % cluster.count
    const middle = Math.hypot(
      (cluster.getX(at) + cluster.getX(next)) / 2,
      (cluster.getY(at) + cluster.getY(next)) / 2,
    )
    expect(middle).toBeGreaterThanOrEqual(0.95 - 1e-6)
    expect(card.getAttribute('position').getX(at)).toBeCloseTo(cluster.getX(at), 6)
    expect(card.getAttribute('uv').getY(at)).toBeCloseTo(0.5 + cluster.getY(at) / 2, 6)
  }
  expect(card.index?.count).toBe(12)
})

test('only a shrub whose leaves reach the cut gets a hem', () => {
  const hems = (name: string) => hangsLow(pictureOutline(`assets/${name}.avif`), leafCut)
  expect(hems('scenes/forest/salal')).toBe(true)
  expect(hems('scenes/forest/salmonberry')).toBe(false)
  expect(hems('trees/bush-a')).toBe(false)
  expect(hems('trees/bush-b')).toBe(false)
  expect(hangsLow(null, leafCut)).toBe(false)
})

test('the hem hangs in strands of different lengths around the old cut and inside the card', () => {
  for (const seed of [8113, 8114, 5]) {
    const line = hemLine(random(seed), leafCut)
    const tips = line.map(({ tip }) => tip)
    expect(line.length).toBeGreaterThan(20)
    expect(line.at(-1)?.side).toBe(1)
    expect(Math.min(...tips)).toBeGreaterThanOrEqual(leafCut - leafHem.deep)
    expect(leafCut - leafHem.deep).toBeGreaterThan(0)
    expect(Math.max(...tips) - Math.min(...tips)).toBeGreaterThan(0.05)
    let from = 0
    for (const { side, middle, notch, tip } of line) {
      expect(middle).toBeGreaterThan(from)
      expect(middle).toBeLessThan(side)
      expect(notch).toBeGreaterThan(tip)
      expect(notch).toBeLessThanOrEqual(leafCut + leafHem.high)
      from = side
    }
    expect(hemLine(random(seed), leafCut)).toEqual(line)
  }
})

test('cutting the hem only clears picture inside its own tile', () => {
  const points: [number, number][] = []
  let mode = ''
  let filled = ''
  const note = (...values: number[]) => {
    for (let at = 0; at < values.length; at += 2)
      points.push([values[at] ?? 0, values[at + 1] ?? 0])
  }
  const context = {
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo: note,
    lineTo: note,
    quadraticCurveTo: note,
    fill() {
      filled = mode
    },
    set globalCompositeOperation(value: string) {
      mode = value
    },
  } as unknown as CanvasRenderingContext2D
  hangLeaves(context, 768, 1536, 768, hemLine(random(8113), leafCut))
  expect(filled).toBe('destination-out')
  for (const [x, y] of points) {
    expect(x).toBeGreaterThanOrEqual(768)
    expect(x).toBeLessThanOrEqual(1536)
    expect(y).toBeLessThanOrEqual(2304)
    expect(y).toBeGreaterThanOrEqual(2304 - 768 * (leafCut + leafHem.high) - 1e-6)
  }
})

test('the card corners move by uniforms alone, so no shader variant is added', () => {
  expect(hugHead).toContain(`uniform vec4 leafHug[${hugLayout.tiles * hugLayout.rows}]`)
  expect(hugHead.match(/#if\w* [^\n]*/g)).toEqual(['#ifdef USE_INSTANCING'])
})
