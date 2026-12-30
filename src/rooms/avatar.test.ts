import { expect, test } from 'bun:test'
import { avatarFor, avatarSeed } from './avatar'

const picture = (name: string, twin = 0, color = '#2f6f8f') =>
  decodeURIComponent(avatarFor(name, twin, color))

test('the same name always gives the same picture and another name another one', () => {
  expect(picture('Asha')).toBe(picture('  Asha '))
  expect(picture('Asha')).not.toBe(picture('Ben'))
  expect(avatarSeed('Ana  Maria', 0)).toBe('Ana Maria')
})

test('two drivers with one name look different', () => {
  expect(picture('Asha', 1)).not.toBe(picture('Asha'))
  expect(avatarSeed('Asha', 1)).not.toBe(avatarSeed('Asha 1', 0))
})

test('the background is the colour of the car, as it is', () => {
  for (const color of ['#2f6f8f', '#f4f4f2', '#14161a']) {
    const drawn = picture('Asha', 0, color).toLowerCase()
    expect(drawn).toContain(color)
    expect(drawn).not.toContain('lineargradient')
  }
})

test('the picture is made on the device', () => {
  expect(avatarFor('Asha', 0, '#2f6f8f')).toStartWith('data:image/svg+xml')
  expect(picture('Asha')).not.toMatch(/(href|src|url)\s*[=(]\s*["']?https?:/)
})
