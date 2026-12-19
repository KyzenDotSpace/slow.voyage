import { afterAll, beforeAll, expect, test } from 'bun:test'
import { boleLayout, Foliage } from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'

const requested: string[] = []
const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)

class StubImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  set src(url: string) {
    requested.push(url)
  }
}

const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

beforeAll(() => {
  Object.assign(globalThis, {
    Image: StubImage,
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
    },
  })
})

afterAll(() => {
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

test('a landscape without its own tree pictures still fetches the stock trees', () => {
  const bare = landscapeIds.filter((id) => !landscapeProfiles[id].trees)
  expect(bare.length).toBeGreaterThan(0)
  for (const id of bare) {
    requested.length = 0
    new Foliage('summer').use(landscapeProfiles[id].trees)
    expect(requested.length).toBeGreaterThan(0)
  }
})

test('every tree card attribute covers every vertex and the bounds leave room for a lifted crown', () => {
  const foliage = new Foliage('summer')
  for (const geometry of [...foliage.treeGeometries, ...foliage.winterShrubGeometries]) {
    const vertices = geometry.getAttribute('position').count
    for (const attribute of Object.values(geometry.attributes))
      expect(attribute.count).toBe(vertices)
    const position = geometry.getAttribute('position')
    let top = Number.NEGATIVE_INFINITY
    for (let index = 0; index < position.count; index++) top = Math.max(top, position.getY(index))
    expect(geometry.boundingBox?.max.y ?? 0).toBeCloseTo(top + boleLayout.ceiling, 6)
  }
  for (const [variant, distant] of foliage.distantTreeGeometries.entries()) {
    const full = foliage.treeGeometries[variant]
    expect(distant.drawRange.count).toBeLessThanOrEqual(full?.index?.count ?? 0)
    expect(distant.drawRange.count % 6).toBe(0)
  }
})

test('only landscapes that ask for tall trunks lift their crowns, and never past the padded bounds', () => {
  for (const id of landscapeIds) {
    const foliage = new Foliage('summer')
    foliage.use(landscapeProfiles[id].trees, landscapeProfiles[id].boles)
    expect(foliage.lift.value).toBe(landscapeProfiles[id].boles ?? 0)
    expect(foliage.lift.value).toBeLessThanOrEqual(boleLayout.ceiling)
  }
  expect(landscapeProfiles.forest.boles).toBeGreaterThan(0.3)
})
