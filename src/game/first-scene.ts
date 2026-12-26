import lampLensUrl from '../assets/lamp-lens.avif'
import { seasonKinds } from './boulders'
import { coachworkFor } from './coachwork'
import { bareTreePhotos, treePhotos } from './foliage'
import { type Landscape, landscapeProfiles, leafSeason } from './landscapes'
import { surfaceUrls } from './rock'
import { treeSlots } from './scenes/scene'
import { defaults, type Season } from './world'

export interface FirstFile {
  url: string
  as: 'image' | 'fetch'
  cors: boolean
  light: boolean
  car?: boolean
}

export function firstSceneFiles(landscape: Landscape, season: Season): FirstFile[] {
  const settings = { ...defaults, landscape, season }
  const scene = landscapeProfiles[landscape]
  const leaves = leafSeason(settings)
  const pictures = Object.values(scene.trees ?? {}).flatMap((picture) =>
    leaves === 'winter' ? [picture.leafed, picture.bare] : [picture.leafed],
  )
  const stock = treeSlots.flatMap((slot, variant) =>
    scene.trees?.[slot] ? [] : [treePhotos[variant]],
  )
  const bare = leaves === 'winter' ? bareTreePhotos : []
  const car = coachworkFor(settings)?.url
  const once = (urls: (string | null | undefined)[]) =>
    [...new Set(urls)].filter((url): url is string => Boolean(url))
  return [
    ...surfaceUrls.map((url) => ({ url, as: 'image' as const, cors: true, light: true })),
    { url: lampLensUrl, as: 'image' as const, cors: true, light: false },
    ...(car ? [{ url: car, as: 'fetch' as const, cors: true, light: false, car: true }] : []),
    ...once(seasonKinds(scene.kinds, season).map((kind) => kind.url)).map((url) => ({
      url,
      as: 'fetch' as const,
      cors: true,
      light: false,
    })),
    ...once([...pictures, ...stock, ...bare]).map((url) => ({
      url,
      as: 'image' as const,
      cors: false,
      light: true,
    })),
  ]
}
