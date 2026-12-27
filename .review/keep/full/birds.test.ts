import { expect, test } from 'bun:test'
import { Birds, birdFlap, birdGeometry, birdLayout, birdWeather } from './birds'
import { defaults, World } from './world'

test('a bird is a rigid body with two hinged wings', () => {
  const geometry = birdGeometry()
  const span = geometry.getAttribute('span')
  const position = geometry.getAttribute('position')
  expect(position.count % 3).toBe(0)
  for (let index = 0; index < span.count; index++)
    if (span.getX(index) !== 0) expect(span.getX(index)).toBeCloseTo(position.getX(index), 6)
    else expect(Math.abs(position.getX(index))).toBeLessThan(0.08)
  expect(Array.from(span.array).filter((value) => value === 0).length).toBeGreaterThanOrEqual(9)
})

test('flocks circle ahead in clear daylight and vanish at night or in rain', () => {
  const world = new World({ ...defaults, landscape: 'highlands', weather: 'clear' })
  const birds = new Birds(world, false)
  birds.update(10, 500)
  expect(birds.mesh.visible).toBe(true)
  expect(birds.mesh.count).toBeGreaterThanOrEqual(birdLayout.flocks.high * birdLayout.members.least)
  expect(birds.mesh.count).toBeLessThanOrEqual(birds.mesh.instanceMatrix.count)
  expect(birds.mesh.instanceMatrix.updateRanges).toEqual([
    { start: 0, count: birds.mesh.count * 16 },
  ])
  birds.setDaylight(false)
  birds.update(11, 500)
  expect(birds.mesh.visible).toBe(false)
  birds.setDaylight(true)
  world.settings.weather = 'rain'
  birds.update(12, 500)
  expect(birds.mesh.visible).toBe(false)
  expect(birdWeather.storm).toBe(false)
  birds.dispose()
})

test('lighter quality keeps a single flock', () => {
  const world = new World({ ...defaults, landscape: 'forest', weather: 'clear' })
  const birds = new Birds(world, true)
  birds.update(3, 900)
  expect(birds.mesh.count).toBeLessThanOrEqual(birdLayout.members.most)
  birds.dispose()
})

test('wings beat within a believable arc', () => {
  for (let time = 0; time < 30; time += 0.13) {
    expect(Math.abs(birdFlap(false, time, 1))).toBeLessThan(0.9)
    expect(Math.abs(birdFlap(true, time, 2))).toBeLessThan(0.8)
  }
})

test('a new flock takes off beyond the distance where its arrival would be seen', () => {
  expect(birdLayout.ahead.near - birdLayout.flock.circle[1] - birdLayout.spread).toBeGreaterThan(
    150,
  )
})
