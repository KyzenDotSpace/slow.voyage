import { afterAll, beforeAll, expect, test } from 'bun:test'
import { BoleMemory, boleKey, boleNotes } from './bole-memory'
import { crownBase, Foliage, treePhotos } from './foliage'

const size = 128

function tree(trunkRows: number) {
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let row = 0; row < size; row++) {
    const half = row >= size - trunkRows ? 3 : 50
    for (let column = size / 2 - half; column < size / 2 + half; column++)
      pixels[(row * size + column) * 4 + 3] = 255
  }
  return pixels
}

let reads = 0
const context = new Proxy(
  {},
  {
    get:
      (_, name) =>
      (...area: number[]) => {
        if (name !== 'getImageData') return undefined
        if (area[2] === size) reads++
        return { data: tree(37) }
      },
  },
)
const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)
const image = { addEventListener() {}, removeEventListener() {} }

beforeAll(() => {
  Object.assign(globalThis, {
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => ({ ...image }),
    },
  })
})

afterAll(() => {
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

function shelf() {
  const kept = new Map<string, string>()
  let writes = 0
  return {
    kept,
    writes: () => writes,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes++
      kept.set(key, value)
    },
  }
}

const unexpected = () => {
  throw new Error('measured again')
}

test('a later visit reads every trunk height back bit for bit without measuring', () => {
  const store = shelf()
  const first = new BoleMemory(store, 'browser')
  const bases = Array.from({ length: 60 }, (_, rows) => crownBase(tree(rows), size, size))
  bases.push(1 / 3, 0.1 + 0.2, Number.MIN_VALUE)
  const keyFor = (index: number) => boleKey(`/tree-${index}.webp`, 768, 'summer')
  for (const [index, base] of bases.entries())
    expect(first.measured(keyFor(index), () => base)).toBe(base)
  first.save()
  const later = new BoleMemory(store, 'browser')
  for (const [index, base] of bases.entries())
    expect(Object.is(later.measured(keyFor(index), unexpected), base)).toBe(true)
  later.save()
  expect(store.writes()).toBe(1)
})

test('another picture, tile size, season or browser is measured afresh', () => {
  const store = shelf()
  const first = new BoleMemory(store, 'browser')
  first.measured(boleKey('/a.webp', 768, 'summer'), () => 0.25)
  first.save()
  const later = new BoleMemory(store, 'browser')
  let measured = 0
  const measure = () => {
    measured++
    return 0.5
  }
  for (const key of [
    boleKey('/b.webp', 768, 'summer'),
    boleKey('/a.webp', 256, 'summer'),
    boleKey('/a.webp', 768, 'winter'),
  ])
    expect(later.measured(key, measure)).toBe(0.5)
  expect(measured).toBe(3)
  const updated = new BoleMemory(store, 'newer browser')
  expect(updated.measured(boleKey('/a.webp', 768, 'summer'), measure)).toBe(0.5)
  expect(measured).toBe(4)
})

test('damaged, refused or missing storage only means measuring again', () => {
  const store = shelf()
  for (const text of [
    '{',
    'null',
    '[]',
    '{"version":1,"maker":"browser","boles":7}',
    '{"version":1,"maker":"browser","boles":[["a","0.5"],["a",7],["a",null]]}',
  ]) {
    store.kept.set(boleNotes.key, text)
    expect(new BoleMemory(store, 'browser').measured('a', () => 0.5)).toBe(0.5)
  }
  const full = new BoleMemory(
    {
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    },
    'browser',
  )
  full.measured('a', () => 0.5)
  expect(() => full.save()).not.toThrow()
  const none = new BoleMemory(null, 'browser')
  expect(none.measured('a', () => null)).toBe(0)
  expect(none.measured('a', () => 0.5)).toBe(0.5)
})

test('old pictures are forgotten once the notes are full', () => {
  const store = shelf()
  const memory = new BoleMemory(store, 'browser')
  for (let index = 0; index < boleNotes.kept + 5; index++) memory.measured(`${index}`, () => 0.5)
  memory.save()
  const later = new BoleMemory(store, 'browser')
  expect(later.measured('4', () => 0.25)).toBe(0.25)
  expect(later.measured('5', unexpected)).toBe(0.5)
})

test('the tree atlas measures each photo once and hands a later visit the same trunks', () => {
  const store = shelf()
  const visit = () => {
    const foliage = new Foliage('summer', false, new BoleMemory(store, 'browser'))
    foliage.photos = treePhotos.map(() => ({}) as HTMLImageElement)
    reads = 0
    foliage.update('summer')
    const boles = foliage.boles.value.toArray()
    foliage.dispose()
    return { boles, reads }
  }
  const base = crownBase(tree(37), size, size)
  const first = visit()
  const later = visit()
  expect(first.reads).toBe(4)
  expect(later.reads).toBe(0)
  expect(later.boles).toEqual(first.boles)
  expect(first.boles).toEqual([base, base, base, base])
  expect(first.boles[0]).toBeGreaterThan(0)
})
