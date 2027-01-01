import { expect, test } from 'bun:test'
import {
  aloneEnding,
  companyWords,
  gapWords,
  journeyNews,
  offlineWords,
  returnWords,
  standingWords,
} from './room-words'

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

test('an outage is told in one calm line, with the own time and never a place', () => {
  expect(offlineWords()).toBe('Friends are out of reach. You keep driving alone.')
  expect(offlineWords(aloneEnding(83.456))).toBe(
    'Friends are out of reach. You finished in 1:23.46.',
  )
  expect(offlineWords(aloneEnding(null))).toBe('Friends are out of reach. The race is over.')
  expect(aloneEnding(null, 4210, 'km')).toBe('Time is up, you got 4.2 km far')
})

test('the way back is told only if somebody is there or the road changes', () => {
  expect(returnWords(false, false)).toBeNull()
  expect(returnWords(true, false)).toBe('Friends are back')
  expect(returnWords(true, true)).toBe('Friends are back. This is their road now')
  expect(returnWords(false, true)).toBe('This is the road of the room now')
})
