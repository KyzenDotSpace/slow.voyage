import { describe, expect, test } from 'bun:test'
import { trimMaterial } from './trim'
import { allTrimTextures, trimGrains, trimTextures } from './trim-textures'

function pixels(grain: 'woven' | 'plastic', kind: 'map' | 'normal') {
  return trimTextures(grain)[kind].image.data as Uint8Array
}

describe('trim textures', () => {
  test('every grain is readied before the drive', () => {
    expect(allTrimTextures().length).toBe(trimGrains.length * 2)
  })

  test('every grain keeps the exact pixels it was drawn with', () => {
    const sum = (grain: (typeof trimGrains)[number], kind: 'map' | 'normal') =>
      Bun.hash.crc32(trimTextures(grain)[kind].image.data as Uint8Array).toString(16)
    expect(
      Object.fromEntries(
        trimGrains.map((grain) => [grain, `${sum(grain, 'map')}/${sum(grain, 'normal')}`]),
      ),
    ).toEqual({
      leather: '210a7b75/cbdf83ce',
      suede: 'c119f5e/661907a6',
      carbon: '41baa0e2/e0350066',
      wood: 'd4a4dd5c/c960f133',
      brushed: '47db2336/c3ebcaea',
      plastic: 'c0cbc6bb/e587ccf1',
      woven: 'bc9f40f2/b2e776ab',
    })
  })

  test('the woven cloth crosses its threads and repeats without a seam', () => {
    const normal = pixels('woven', 'normal')
    const width = trimTextures('woven').normal.image.width
    const lean = (x: number, y: number, channel: number) =>
      Math.abs((normal[(y * width + x) * 4 + channel] ?? 0) - 127.5)
    expect(lean(1, 4, 0)).toBeGreaterThan(lean(1, 4, 1) * 2)
    expect(lean(12, 1, 1)).toBeGreaterThan(lean(12, 1, 0) * 2)
    const map = pixels('woven', 'map')
    const shade = (x: number, y: number) => map[(y * width + x) * 4] ?? 0
    let seam = 0
    let inside = 0
    for (let y = 0; y < width; y++) {
      seam += Math.abs(shade(width - 1, y) - shade(0, y))
      inside += Math.abs(shade(127, y) - shade(128, y))
    }
    expect(seam).toBeLessThan(inside * 1.5 + width)
  })

  test('the woven cloth is matte, with a weave seen in both its colour and its relief', () => {
    const cloth = trimMaterial({ color: '#d8cab0', grain: 'woven' }, 0.9)
    expect(cloth.roughness).toBe(1)
    expect(cloth.metalness).toBe(0)
    expect(cloth.normalMap).not.toBeNull()
    const shades = pixels('woven', 'map').filter((_, at) => at % 4 === 0)
    expect(Math.max(...shades) - Math.min(...shades)).toBeGreaterThan(40)
    cloth.dispose()
  })
})

test('brushed metal carries fine lines along its length instead of glitter', () => {
  const data = trimTextures('brushed').normal.image.data as Uint8Array
  let across = 0
  let along = 0
  for (let index = 0; index < data.length; index += 4) {
    along = Math.max(along, Math.abs((data[index] ?? 0) - 127.5))
    across = Math.max(across, Math.abs((data[index + 1] ?? 0) - 127.5))
  }
  expect(along).toBeLessThan(6)
  expect(across).toBeGreaterThan(along * 3)
  expect(across).toBeLessThan(42)
})
