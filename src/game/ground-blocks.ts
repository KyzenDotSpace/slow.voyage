import { terrainColors } from './ground-tones'
import { type Landscape, landscapeProfiles, seasonLook } from './landscapes'
import { roadSandiness } from './road-sand'
import type { Scene } from './scenes/scene'
import { type Settled, settledWhere } from './shader-choice'
import { snowCover } from './snow'
import type { Daylight, Season, Weather } from './world'

export const noSnowLine = 10000

const seasons: readonly Season[] = ['summer', 'autumn', 'winter']
const daylights: readonly Daylight[] = ['dawn', 'day', 'sunset', 'dusk', 'night', 'cycle']
const weathers: readonly Weather[] = ['clear', 'overcast', 'rain', 'storm', 'fog']

export function offered(landscape: Landscape) {
  return seasons.flatMap((season) =>
    daylights.flatMap((daylight) =>
      weathers.map((weather) => ({ landscape, season, daylight, weather })),
    ),
  )
}

export function sheerSlope(degrees?: number) {
  return degrees === undefined ? 2 : (1 - Math.cos((degrees * Math.PI) / 180)) * 2
}

const covers = (landscape: Landscape, season?: Season) =>
  offered(landscape)
    .filter((settings) => season === undefined || settings.season === season)
    .map(snowCover)

export function bareSeason(landscape: Landscape, season?: Season) {
  return (
    season !== undefined &&
    covers(landscape).some((cover) => cover > 0) &&
    covers(landscape, season).every((cover) => cover === 0)
  )
}

export function groundBlocks(landscape: Landscape, software: boolean, season?: Season): Settled {
  const scene: Scene = landscapeProfiles[landscape]
  const every = offered(landscape)
  const fields = every.map(
    (settings) =>
      seasonLook(settings)?.field ?? (settings.season === 'winter' ? null : scene.field),
  )
  return settledWhere({
    fieldPatchwork: fields.map((field) => field?.patchwork ?? 0),
    fieldPatchGrit: fields.map((field) => field?.grit ?? 0),
    fieldSand: fields.map((field) => (scene.sand ? 1 : (field?.sandy ?? 0))),
    fieldFrost: covers(landscape, season),
    fieldUndergrowth: [scene.woodland?.undergrowth ?? 0],
    fieldCrag: [scene.crags ? 1 : 0],
    fieldSheer: [sheerSlope(scene.sheer)],
    fieldSnowLine: [scene.snowLine ?? noSnowLine],
    fieldGroveCover: scene.woodland ? [] : [0],
    fieldDetail: [software ? 0 : 1],
    fieldRockLayers: [software ? 1 : 2],
  })
}

export function roadBlocks(landscape?: Landscape, season?: Season): Settled {
  const snow = landscape ? covers(landscape, season) : []
  const every = landscape ? offered(landscape) : []
  const sand = every.map((settings) => roadSandiness(terrainColors(settings).base))
  return settledWhere({ roadSnowField: snow, markSnow: snow, roadSandy: sand })
}
