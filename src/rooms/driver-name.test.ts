import { afterEach, expect, test } from 'bun:test'
import { cleanName, driverKey, keepName, loadName, wasInRoom } from './driver-name'

function browserStore() {
  const kept = new Map<string, string>()
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  }
}

const places = ['window', 'sessionStorage'] as const
const before = places.map((place) => Object.getOwnPropertyDescriptor(globalThis, place))

function openBrowser() {
  const values = { window: { localStorage: browserStore() }, sessionStorage: browserStore() }
  for (const place of places)
    Object.defineProperty(globalThis, place, { configurable: true, value: values[place] })
}

afterEach(() => {
  places.forEach((place, index) => {
    const usual = before[index]
    if (usual) Object.defineProperty(globalThis, place, usual)
    else Reflect.deleteProperty(globalThis, place)
  })
})

test('no name is made up for a driver who never gave one', () => {
  openBrowser()
  expect(loadName()).toBe('')
  keepName('Asha')
  expect(loadName()).toBe('Asha')
})

test('a name of spaces counts as none', () => {
  expect(cleanName('  \t ')).toBe('')
  expect(cleanName('  Asha   Rao ')).toBe('Asha Rao')
})

test('only a room this tab was in lets the driver back without asking', () => {
  openBrowser()
  expect(wasInRoom('k7m2qx9a')).toBe(false)
  const key = driverKey('k7m2qx9a')
  expect(wasInRoom('k7m2qx9a')).toBe(true)
  expect(driverKey('k7m2qx9a')).toBe(key)
  expect(wasInRoom('k7m2qx9b')).toBe(false)
})
