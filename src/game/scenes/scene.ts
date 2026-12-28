import type { Species } from '../creatures'
import type { LandmarkKind } from '../landmarks'
import type { ShorePalette } from '../shores'
import type { Season } from '../world'

export type Tone = readonly [number, number, number]

export type Footing =
  | { x: number; z: number; radius: number; under?: number }
  | { x: number; z: number; width: number; depth: number }

export interface PlantGrade {
  tone: Tone
  keep: number
  cast?: number
  through?: number
  fill?: number
  dusk?: number
}

export interface Leafage {
  tone: Tone
  turned: Tone
  keep: number
  flatten: number
  under: number
  through: number
  evergreen: Tone
  shrub: Tone
  stem?: Tone
  kinds?: Partial<Record<TreeSlot, Tone>>
  calm?: Partial<Record<TreeSlot, number>>
  olive?: number
  fill?: number
  variety: readonly [warm: number, cool: number]
  crowded: number
  dust?: { tone: Tone; cover: number }
  turf: {
    tone: Tone
    keep: number
    worn: number
    sparse: number
    through: number
    straw?: Partial<Record<Season, string>>
  }
}

export interface RoadsideKind {
  url: string
  part?: string
  size: readonly [least: number, most: number]
  solid: number
  rise?: number
  rock?: boolean
  glow?: number
  grade?: PlantGrade
  tint?: readonly [red: number, green: number, blue: number]
  leafy?: boolean
  stemmed?: boolean
  buried?: boolean
  drooping?: boolean
  lying?: boolean
  footing?: readonly Footing[]
  looks?: Partial<Record<Season, string>>
}

export interface FloraGroup {
  kinds: readonly string[]
  count: number
  band?: readonly [nearest: number, farthest: number]
  bias?: number
  patchSize?: number
  slope?: number
  climb?: number
  clumped?: boolean
  altitude?: readonly [lowest: number, highest: number]
  seasons?: readonly Season[]
  far?: { share: number; levels: 1 | 2 | 3 }
  woodland?: number
  light?: number
  understorey?: boolean
  patch?: MoorKind
}

export type ScatterShape = 'stone' | 'twig' | 'cone'

export interface ScatterPiece {
  shape: ScatterShape
  share: number
  size: readonly [least: number, most: number]
  tall: number
  dark: string
  light: string
  under?: boolean
}

export interface ScatterPalette {
  near: number
  far: number
  pieces: readonly ScatterPiece[]
}

export interface GroundTones {
  base: string
  light: string
}

export type MoorKind = 'heather' | 'bracken' | 'moss' | 'grass' | 'crag'

export interface MoorTones {
  grass: string
  heather: string
  bloom: string
  bracken: string
  moss: string
  peat: string
  crag: string
  path: string
  breakup: number
}

export interface FieldTones {
  moor?: MoorTones
  dry: string
  dryness: number
  shade: Tone
  rock: string
  soil: string
  gravel: string
  patchwork?: number
  grit?: number
  sandy?: number
}

export interface Air {
  fog?: number
  layers?: number
  haze?: string
  sky?: string
  sun?: string
  sunlight?: number
  ambient?: number
  clearShade?: number
  aerial?: number
  falloff?: number
  valley?: number
  deck?: { top: number; floor: number; swell: number; clear?: number }
  low?: Omit<Air, 'low' | 'night'>
  night?: Omit<Air, 'low' | 'night'>
}

export type Landform = (
  relief: number,
  x: number,
  s: number,
  distance: number,
  seed: number,
) => number

export const treeSlots = [
  'broadleaf',
  'spreading',
  'bush',
  'leafyBush',
  'conifer',
  'slender',
] as const
export type TreeSlot = (typeof treeSlots)[number]

export interface TreePicture {
  leafed: string
  bare?: string
  turn?: readonly [least: number, most: number]
}

export interface Weathering {
  moss: number
  lichen: { tones: readonly [string, string]; cover: number } | null
  streaks: number
  wet: number
  dust: number
}

export const weatheringLimits = { mossy: 0.25, parched: 0.1 } as const

export interface Scene {
  title: string
  subtitle: string
  swatch: string
  road: readonly [base: number, swell: number, hills: number]
  relief: number
  terrace: number
  passSpacing: number
  coast: 'none' | 'side' | 'both'
  sand: boolean
  shore: boolean
  ice?: boolean
  peat?: { bed: string; tint: string }
  snowLine: number | null
  treeLine: number | null
  woodland: {
    threshold: number
    evergreen: number
    start: number
    gather?: number
    crowns?: readonly [number, number]
    under?: number
    underFade?: readonly [from: number, to: number]
    undergrowth?: number
    emergent?: number
    young?: number
  } | null
  roadside: {
    trees: number
    shrubs: number
    under?: number
    crowns?: readonly [number, number]
    conifers: number
    narrow: number
    stature?: number
    scrub?: number
    rubble?: number
    thicket?: number
    scree?: number
    reach?: number
  }
  grass: number
  tuftPatches?: number
  scatter: ScatterPalette | null
  ground: GroundTones | null
  field: FieldTones | null
  seasons?: Partial<Record<Season, { ground?: GroundTones; field?: FieldTones; snow?: boolean }>>
  asphalt?: string
  reflection: string | null
  mirrorWater?: boolean
  foliage: string | null
  map: { low: Tone; high: Tone } | null
  falls: number
  palms: number
  evergreen?: boolean
  kinds: Record<string, RoadsideKind>
  rocks: { count: number; large: string; small: readonly [string, string] }
  cutting?: readonly string[]
  cover?: readonly string[]
  flora: readonly FloraGroup[]
  trees?: Partial<Record<TreeSlot, TreePicture>>
  boles?: number
  leafage?: Leafage
  air?: Air
  landform?: Landform
  groundDetail?: number
  sheer?: number
  crags?: boolean
  herds: { species: readonly Species[]; ceiling?: number }
  landmarks: readonly LandmarkKind[]
  harbours?: ShorePalette
  weathering?: Partial<Weathering>
  dust: string
  grime: string
  mud: string
  damp: number
  sound: { climate: 'temperate' | 'hot' | 'lush'; snowUnderfoot: boolean }
}

export function weatheringOf({ damp, weathering }: Pick<Scene, 'damp' | 'weathering'>): Weathering {
  const dryness = Math.max(0, 1 - damp / weatheringLimits.parched)
  return {
    moss: Math.min(1, damp / weatheringLimits.mossy),
    lichen: null,
    streaks: dryness,
    wet: Math.min(1, damp * 2),
    dust: dryness,
    ...weathering,
  }
}
