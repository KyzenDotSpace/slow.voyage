import { expect, test } from 'bun:test'
import { companyWords, gapWords, journeyNews, standingWords } from './room-words'

test('gaps read in the units of the driver', () => {
  expect(gapWords(238, 'km')).toBe('240 m')
  expect(gapWords(-1240, 'km')).toBe('1.2 km')
  expect(gapWords(238, 'mi')).toBe('260 yd')
  expect(gapWords(3218, 'mi')).toBe('2.0 mi')
})

test('a friend is ahead, behind or beside', () => {
  expect(standingWords(120, 20, 'km')).toBe('120 m ahead, 72 km/h')
  expect(standingWords(-120, 20, 'mi')).toBe('130 yd behind, 45 mph')
  expect(standingWords(3, 0, 'km')).toBe('Beside you, 0 km/h')
})

test('news names the one thing that changed', () => {
  expect(journeyNews('Asha', ['weather'])).toBe('Asha changed the weather')
  expect(journeyNews('Asha', ['weather', 'season'])).toBe('Asha changed the journey')
  expect(journeyNews('Asha', ['roadWidth'])).toBe('Asha changed the journey')
})

test('the start button names who is waiting', () => {
  expect(companyWords([])).toBeNull()
  expect(companyWords(['Asha'])).toBe('Drive with Asha')
  expect(companyWords(['Asha', 'Ben', 'Cleo'])).toBe('Drive with Asha and 2 more')
})
