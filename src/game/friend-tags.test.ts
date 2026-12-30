import { expect, test } from 'bun:test'
import { clearTags, type TagSpot } from './friends'

const spot = (x: number, distance: number, more: Partial<TagSpot> = {}): TagSpot => ({
  x,
  y: 260,
  half: 40,
  distance,
  covered: false,
  ...more,
})

const covered = (...spots: TagSpot[]) => {
  clearTags([...spots])
  return spots.map((one) => one.covered)
}

test('the nearest car keeps its name, and a name that would lie on it waits', () => {
  expect(covered(spot(740, 110), spot(700, 30), spot(770, 60))).toEqual([true, false, true])
})

test('a name that is hidden itself hides no other', () => {
  expect(covered(spot(700, 30), spot(760, 60), spot(820, 90))).toEqual([false, true, false])
})

test('names above each other or side by side all stay', () => {
  expect(covered(spot(700, 30), spot(700, 60, { y: 230 }), spot(785, 90))).toEqual([
    false,
    false,
    false,
  ])
})

test('a name at the edge does not flicker', () => {
  expect(covered(spot(700, 30), spot(785, 60, { covered: true }))).toEqual([false, true])
  expect(covered(spot(700, 30), spot(795, 60, { covered: true }))).toEqual([false, false])
})

test('two cars at nearly the same distance do not swap names all the time', () => {
  const ben = spot(700, 50)
  const cara = spot(730, 51)
  const shown: string[] = []
  for (let frame = 0; frame < 400; frame++) {
    ben.distance = 50 + Math.sin(frame / 7) * 1.4
    cara.distance = 50 - Math.sin(frame / 7) * 1.4
    clearTags([ben, cara])
    expect(ben.covered).not.toBe(cara.covered)
    const name = ben.covered ? 'cara' : 'ben'
    if (shown.at(-1) !== name) shown.push(name)
  }
  expect(shown).toEqual(['ben'])
  cara.distance = ben.distance - 5
  clearTags([ben, cara])
  expect([ben.covered, cara.covered]).toEqual([true, false])
  cara.distance = ben.distance + 3
  clearTags([ben, cara])
  expect([ben.covered, cara.covered]).toEqual([true, false])
})
