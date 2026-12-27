import { expect, test } from 'bun:test'
import {
  bladeRise,
  grassAtlas,
  grassAtlasCell,
  grassBloom,
  grassDead,
  grassFragmentColor,
  grassFragmentHead,
  grassGeometry,
  grassKinds,
  grassLighting,
  grassLook,
  grassTexelsPerMetre,
  grassTips,
  grassTuftColor,
  grassVertexBody,
  grassVertexHead,
  slopeHeight,
  tintClear,
  vergeBand,
  vergeHeight,
} from './grass'

test('the extra light on grass blades is held back where the sun is shadowed', () => {
  expect(grassLighting).toContain('float grassSunlit')
  expect(grassLighting).toContain('reflectedLight.directDiffuse')
  const bonus = grassLighting.split('\n').filter((line) => line.startsWith('outgoingLight +='))
  expect(bonus.length).toBe(2)
  for (const line of bonus) expect(line).toContain('grassSunlit')
  expect(grassLighting.trim().endsWith('#include <opaque_fragment>')).toBe(true)
})

test('grass stands shorter at the road edge and reaches full height a few metres out', () => {
  expect(vergeHeight(-1)).toBe(grassLook.verge.low)
  expect(vergeHeight(0)).toBe(grassLook.verge.low)
  expect(vergeHeight(grassLook.verge.reach)).toBe(1)
  expect(vergeHeight(40)).toBe(1)
  let before = vergeHeight(0)
  for (let beyond = 0.25; beyond <= grassLook.verge.reach; beyond += 0.25) {
    const height = vergeHeight(beyond)
    expect(height).toBeGreaterThanOrEqual(before)
    before = height
  }
})

test('grass on steep ground is shorter than grass on the level and never taller', () => {
  expect(slopeHeight(1)).toBe(1)
  expect(slopeHeight(grassLook.slope.level)).toBe(1)
  expect(slopeHeight(grassLook.slope.steep)).toBe(grassLook.slope.low)
  expect(slopeHeight(0.2)).toBe(grassLook.slope.low)
  const part = slopeHeight((grassLook.slope.steep + grassLook.slope.level) / 2)
  expect(part).toBeGreaterThan(grassLook.slope.low)
  expect(part).toBeLessThan(1)
})

test('blades darken toward the root and every season has its own dead straw', () => {
  expect(grassLook.root).toBeLessThan(0.7)
  expect(grassLook.tip).toBeGreaterThan(1)
  expect(new Set([grassDead('summer'), grassDead('autumn'), grassDead('winter')]).size).toBe(3)
  for (const season of ['summer', 'autumn', 'winter'] as const)
    expect(grassDead(season)).toMatch(/^#[0-9a-f]{6}$/)
  expect(grassFragmentColor).toContain('bladeId')
  expect(grassTuftColor).toContain('mix(vec3(1.12, 1.03, 0.8), vec3(0.78, 0.93, 0.84), grassLush)')
  expect(grassFragmentColor).toContain('grassTuft')
  expect(grassFragmentColor).toContain('fieldDryGrass')
})

test('each grass kind reads its own atlas cell, matching the vertex remap', () => {
  const cells = [0, 1, 2, 3].map((kind) => grassAtlasCell(kind).join(','))
  expect(new Set(cells).size).toBe(4)
  for (let kind = 0; kind < 4; kind++) {
    const [u, v] = grassAtlasCell(kind)
    expect(u).toBe((kind % 2) * 0.5)
    expect(v).toBe((1 - Math.floor(kind / 2)) * 0.5)
  }
  const body = grassVertexBody
  expect(body).toContain(
    'vMapUv = vMapUv * 0.5 + vec2(mod(float(grassForm), 2.0), 1.0 - floor(float(grassForm) / 2.0)) * 0.5;',
  )
  for (const table of [grassKinds.rise, grassKinds.spread, grassKinds.drier, grassKinds.tint])
    expect(table.length).toBe(4)
})

test('meadow flowers bloom in summer and are gone under winter frost', () => {
  expect(grassBloom.summer).toBe(1)
  expect(grassBloom.autumn).toBeLessThan(grassBloom.summer)
  expect(grassBloom.winter).toBe(0)
  expect(grassFragmentColor).toContain('bladePetal * grassBloom * (1.0 - fieldFrost)')
})

test('weeds only grow where the grass is left unmown', () => {
  expect(grassVertexBody).toMatch(/float grassWeeds = .*\* grassMown;/)
})

test('a band of taller, uneven grass runs a few metres out from the verge and settles beyond it', () => {
  const { from, peak, hold, to, rise } = grassLook.band
  for (let along = 0; along < 400; along += 7) {
    expect(vergeBand(from - 0.5, along)).toBe(1)
    expect(vergeBand(to + 0.5, along)).toBe(1)
    const tallest = vergeBand((peak + hold) / 2, along)
    expect(tallest).toBeGreaterThan(1)
    expect(tallest).toBeLessThanOrEqual(1 + rise + 1e-9)
  }
  const peaks = Array.from({ length: 80 }, (_, index) => vergeBand(4, index * 5))
  expect(Math.max(...peaks) - Math.min(...peaks)).toBeGreaterThan(rise * 0.5)
})

test('only the clear pixels of the grass picture take the straw tint, and stay clear', () => {
  const data = new Uint8ClampedArray([9, 8, 7, 0, 9, 8, 7, 1, 0, 0, 0, 0, 1, 2, 3, 255])
  tintClear(data)
  expect([...data]).toEqual([214, 214, 128, 0, 9, 8, 7, 1, 214, 214, 128, 0, 1, 2, 3, 255])
})

test('the tint of a tuft is worked out at its corners and the blade only blends it', () => {
  const body = grassVertexBody
  expect(body).toContain(grassTuftColor)
  expect(body.indexOf('int grassForm')).toBeLessThan(body.indexOf(grassTuftColor))
  expect(grassFragmentColor).not.toContain('grassTint')
  expect(grassFragmentColor).not.toContain('pow(')
  expect(grassLighting).not.toContain('pow(')
})

test('the cheap curve from root to tip stays close to the power it replaces', () => {
  for (let step = 0; step <= 200; step++) {
    const height = step / 200
    const root = Math.sqrt(height)
    const cheap = root * (bladeRise[0] + root * (bladeRise[1] + root * bladeRise[2]))
    expect(Math.abs(cheap - height ** 0.8)).toBeLessThan(0.004)
  }
})

test('grass tips finer than a pixel are left out instead of breaking into dashes', () => {
  expect(grassTexelsPerMetre).toBeCloseTo(
    grassAtlas.cell / ((grassGeometry().boundingBox?.max.x ?? 0) * 2),
    3,
  )
  expect(grassTips.coarse).toBeGreaterThan(grassTips.fine)
  expect(1 - grassTips.loss).toBeGreaterThan(0.4)
  expect(grassVertexBody).toContain('smoothstep(4.0, 24.0, grassTexels)')
  expect(grassVertexBody).toContain('smoothstep(0.30, 1.0, grassHeight)')
  expect(grassVertexHead).toContain('centroid varying float grassKeep;')
  expect(grassFragmentHead).toContain('centroid varying float grassKeep;')
})

test('what grass blends by is read inside the covered part of a pixel in both shaders', () => {
  const read = (text: string) => text.match(/centroid varying \w+ \w+/g)?.sort() ?? []
  expect(read(grassVertexHead).length).toBe(3)
  expect(read(grassVertexHead)).toEqual(read(grassFragmentHead))
})
