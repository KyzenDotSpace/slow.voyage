import { expect, test } from 'bun:test'
import { atmosphereProfile } from './atmosphere'
import { surfaceGrip } from './grip'
import { snowPack } from './snow'
import { defaults, type Settings } from './world'

test('winter storms are liquid in the jungle and deposit snow on the alpine pass', () => {
  const alpine: Settings = { ...defaults, landscape: 'alpine', season: 'winter', weather: 'storm' }
  const jungle: Settings = { ...alpine, landscape: 'jungle' }
  expect(atmosphereProfile(jungle)).toMatchObject({ snow: false, wet: true })
  expect(atmosphereProfile(alpine)).toMatchObject({ snow: true, wet: false })
  expect(snowPack(jungle)).toBe(0)
  expect(surfaceGrip(alpine, true)).toBeLessThan(surfaceGrip(jungle, true))
  expect(surfaceGrip(alpine, true)).toBeLessThan(surfaceGrip({ ...alpine, weather: 'clear' }, true))
})
