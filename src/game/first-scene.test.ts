import { expect, test } from 'bun:test'
import { firstSceneFiles } from './first-scene'
import { landscapeIds } from './landscapes'

const names = (landscape: Parameters<typeof firstSceneFiles>[0], season: 'summer' | 'winter') =>
  firstSceneFiles(landscape, season).map((file) => file.url.split('/').pop())

test('the first scene lists the road, ground, car, roadside models and tree pictures it waits for', () => {
  const summer = names('highlands', 'summer')
  for (const file of [
    'asphalt-albedo.webp',
    'asphalt-normal.webp',
    'ground-detail.webp',
    'rock-normal.webp',
    'lamp-lens.webp',
    'touring.glb',
    'heather.glb',
    'erratic.glb',
    'downy-birch.webp',
    'scots-pine.webp',
  ])
    expect(summer).toContain(file)
  expect(summer).not.toContain('peat-hag-snow.glb')
  expect(summer).not.toContain('downy-birch-bare.webp')
  expect(names('highlands', 'winter')).toContain('peat-hag-snow.glb')
  expect(names('highlands', 'winter')).toContain('downy-birch-bare.webp')
})

test('every landscape lists each file once with a loader that matches how the game fetches it', () => {
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const files = firstSceneFiles(landscape, season)
      expect(new Set(files.map((file) => file.url)).size).toBe(files.length)
      for (const file of files) {
        expect(file.as).toBe(file.url.endsWith('.glb') ? 'fetch' : 'image')
        if (file.as === 'fetch') expect(file.cors).toBe(true)
      }
      expect(files.filter((file) => file.car)).toHaveLength(1)
    }
})
