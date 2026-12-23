import { alpine } from './scenes/alpine'
import { canyon } from './scenes/canyon'
import { desert } from './scenes/desert'
import { fjord } from './scenes/fjord'
import { forest } from './scenes/forest'
import { highlands } from './scenes/highlands'
import { jungle } from './scenes/jungle'
import type { GroundTones, Scene } from './scenes/scene'
import { snowLies } from './snow'
import type { Season, Settings } from './world'

export const landscapeProfiles = { highlands, alpine, desert, forest, canyon, fjord, jungle }

export type Landscape = keyof typeof landscapeProfiles

export const landscapeIds = Object.keys(landscapeProfiles) as Landscape[]

export const courseStride = 131072

const courseOffsets = Object.fromEntries(
  landscapeIds.map((id, place) => [id, place * courseStride]),
) as Record<Landscape, number>

export function courseSeed(seed: number, landscape: Landscape) {
  return seed + courseOffsets[landscape]
}

type Chosen = Pick<Settings, 'landscape' | 'season'> &
  Partial<Pick<Settings, 'daylight' | 'weather'>>

function snowed(settings: Chosen) {
  return snowLies({ daylight: 'day', weather: 'clear', ...settings })
}

export function seasonLook(settings: Chosen) {
  const scene: Scene = landscapeProfiles[settings.landscape]
  const look = scene.seasons?.[settings.season]
  return look?.snow && !snowed(settings) ? scene.seasons?.autumn : look
}

export function groundTones(settings: Chosen): GroundTones | null {
  const scene = landscapeProfiles[settings.landscape]
  return seasonLook(settings)?.ground ?? (scene.sand || !snowed(settings) ? scene.ground : null)
}

export function leafSeason(settings: Chosen): Season {
  return landscapeProfiles[settings.landscape].evergreen ? 'summer' : settings.season
}

export function iced(settings: Chosen) {
  return settings.season === 'winter' && landscapeProfiles[settings.landscape].ice !== false
}

export function fieldTone(
  settings: Chosen,
  tone: 'rock' | 'soil' | 'gravel',
  plain: string,
  snowy?: string,
) {
  const own = seasonLook(settings)?.field?.[tone]
  if (own) return own
  if (snowy && settings.season === 'winter') return snowy
  return landscapeProfiles[settings.landscape].field?.[tone] ?? plain
}

export function terraced(value: number, step: number, smooth: (t: number) => number) {
  if (!step) return value
  const scaled = value / step
  const level = Math.floor(scaled)
  const rise = smooth(Math.max(0, Math.min(1, (scaled - level - 0.3) / 0.4)))
  return value + ((level + rise) * step - value) * 0.68
}

export const passLayout = { floor: 0.13, core: 110, shoulder: 560 } as const

export function passEasing(
  s: number,
  spacing: number,
  seed: number,
  smooth: (t: number) => number,
) {
  if (!spacing) return 1
  const slot = Math.floor(s / spacing)
  let nearest = Number.POSITIVE_INFINITY
  for (let index = slot - 1; index <= slot + 1; index++) {
    const jitter = (Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453) % 1
    const center = (index + 0.5 + jitter * 0.3) * spacing
    nearest = Math.min(nearest, Math.abs(s - center))
  }
  const open =
    1 - smooth(Math.max(0, Math.min(1, (nearest - passLayout.core) / passLayout.shoulder)))
  return 1 - (1 - passLayout.floor) * open
}
