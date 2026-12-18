import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Foliage } from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'

const requested: string[] = []
const saved = { document: globalThis.document, Image: globalThis.Image }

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
  Object.assign(globalThis, saved)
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
