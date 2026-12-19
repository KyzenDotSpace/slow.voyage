import { expect, test } from 'bun:test'
import { LifetimeStore, Odometer, odometerFigure, odometerKey, odometerPace } from './odometer'

function vault(start?: string) {
  const held = new Map<string, string>(start === undefined ? [] : [[odometerKey, start]])
  return {
    held,
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  }
}

test('distance adds up across trips and survives a reload', () => {
  const store = vault()
  const first = new Odometer(store)
  for (let trip = 0; trip <= 1000; trip += 20) first.record(trip)
  expect(first.total).toBe(1000)
  first.keep()
  expect(store.held.get(odometerKey)).toBe('1000')
  const second = new Odometer(store)
  expect(second.total).toBe(1000)
  second.record(0)
  second.record(300)
  expect(second.total).toBe(1300)
})

test('a trip counter that restarts or jumps never subtracts or leaps', () => {
  const meter = new Odometer(vault('500'))
  meter.record(900)
  meter.record(950)
  meter.record(0)
  meter.record(30)
  meter.record(30 + odometerPace.leap + 1)
  expect(meter.total).toBe(580)
})

test('it saves every so often, reports when the display should change and shrugs off bad storage', () => {
  const store = vault('not a number')
  const meter = new Odometer(store)
  expect(meter.total).toBe(0)
  meter.record(0)
  expect(meter.record(odometerPace.show - 1)).toBe(false)
  expect(meter.record(odometerPace.show)).toBe(true)
  meter.record(odometerPace.save)
  expect(store.held.get(odometerKey)).toBe(String(odometerPace.save))
  const broken = new Odometer({
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
  })
  broken.record(0)
  broken.record(300)
  expect(broken.total).toBe(300)
})

test('the display moves often enough for the tenths to tick through', () => {
  expect(odometerPace.show).toBeLessThanOrEqual(10)
  const meter = new Odometer(vault('12483550'))
  const shown: string[] = []
  meter.record(0)
  for (let trip = 0; trip <= 200; trip += 5)
    if (meter.record(trip)) shown.push(odometerFigure(meter.shown, 'km', 'en-US'))
  expect(shown).toContain('12,483.6')
  expect(shown).toContain('12,483.7')
})

test('the reading is the all time total in tenths of the chosen unit', () => {
  expect(odometerFigure(12_483_640, 'km', 'en-US')).toBe('12,483.6')
  expect(odometerFigure(0, 'km', 'en-US')).toBe('0.0')
  expect(odometerFigure(99_999, 'km', 'en-US')).toBe('99.9')
  expect(odometerFigure(1609.344 * 2.5, 'mi', 'en-US')).toBe('2.5')
})

test('the lifetime store wakes listeners only when the total moves', () => {
  const store = new LifetimeStore()
  let heard = 0
  const stop = store.subscribe(() => {
    heard += 1
  })
  store.set(10)
  store.set(10)
  store.set(20)
  stop()
  store.set(30)
  expect(heard).toBe(2)
  expect(store.meters).toBe(30)
})
