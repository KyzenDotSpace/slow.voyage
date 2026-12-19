import { expect, test } from 'bun:test'
import { planFlora } from './boulders'
import { groundTones, landscapeProfiles, seasonLook } from './landscapes'
import { snowLies } from './snow'
import { defaults, type Settings, World } from './world'

const winter = (landscape: Settings['landscape'], more: Partial<Settings> = {}): Settings => ({
  ...defaults,
  landscape,
  season: 'winter',
  ...more,
})

test('a winter too warm for snow to lie keeps the bare autumn ground instead of a snow-white one', () => {
  const thaw = winter('canyon', { weather: 'rain' })
  expect(snowLies(thaw)).toBe(false)
  expect(seasonLook(thaw)).toBe(landscapeProfiles.canyon.seasons?.autumn)
  expect(groundTones(thaw)).toBe(landscapeProfiles.canyon.seasons?.autumn?.ground ?? null)
  const frozen = winter('canyon', { daylight: 'night', weather: 'storm' })
  expect(snowLies(frozen)).toBe(true)
  expect(seasonLook(frozen)).toBe(landscapeProfiles.canyon.seasons?.winter)
  for (const landscape of ['alpine', 'forest', 'fjord', 'highlands'] as const)
    expect(seasonLook(winter(landscape))).toBe(landscapeProfiles[landscape].seasons?.winter)
  for (const landscape of ['desert', 'jungle'] as const)
    expect(seasonLook(winter(landscape, { weather: 'rain' }))).toBe(
      landscapeProfiles[landscape].seasons?.winter,
    )
})

test('ferns lie buried under snow while the stumps and logs still show', () => {
  const buried = (settings: Settings) => {
    const world = new World(settings)
    const kinds = landscapeProfiles[settings.landscape].kinds
    const plants = Array.from({ length: 30 }, (_, tile) =>
      planFlora(world, tile * 120, 120, tile),
    ).flat()
    return {
      count: plants.length,
      ferns: plants.filter((plant) => kinds[plant.kind]?.buried).length,
    }
  }
  const summer = buried({ ...defaults, landscape: 'forest' })
  const snowed = buried(winter('forest'))
  expect(summer.ferns).toBeGreaterThan(100)
  expect(snowed.ferns).toBe(0)
  expect(snowed.count).toBeGreaterThan(0)
  const fjord = buried({ ...defaults, landscape: 'fjord' })
  expect(fjord.ferns).toBeGreaterThan(0)
  expect(buried(winter('fjord')).ferns).toBe(0)
})

test('the highlands use the stock spruce instead of a high-crowned pine that reads as a palm', () => {
  expect(landscapeProfiles.highlands.trees?.conifer).toBeUndefined()
})
