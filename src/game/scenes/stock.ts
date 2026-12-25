import bushUrl from '../../assets/models/plants/bush.glb?url'
import smallBushUrl from '../../assets/models/plants/bush-small.glb?url'
import fernUrl from '../../assets/models/plants/fern.glb?url'
import quiverUrl from '../../assets/models/plants/quiver.glb?url'
import scrubUrl from '../../assets/models/plants/scrub.glb?url'
import shrubUrl from '../../assets/models/plants/shrub.glb?url'
import wideShrubUrl from '../../assets/models/plants/shrub-wide.glb?url'
import stumpUrl from '../../assets/models/plants/stump.glb?url'
import stoneUrl from '../../assets/models/rocks/rock-a.glb?url'
import slabUrl from '../../assets/models/rocks/rock-b.glb?url'
import boulderUrl from '../../assets/models/rocks/rock-c.glb?url'
import type { PlantGrade, RoadsideKind, Scene } from './scene'

export const stone: RoadsideKind = {
  url: stoneUrl,
  size: [0.5, 1.3],
  rock: true,
  solid: 0.42,
  rise: 0.53,
}
export const slab: RoadsideKind = {
  url: slabUrl,
  size: [0.6, 1.5],
  rock: true,
  solid: 0.42,
  rise: 0.23,
}
export const boulder: RoadsideKind = {
  url: boulderUrl,
  size: [1.3, 3.4],
  rock: true,
  solid: 0.42,
  rise: 0.58,
}
export const quiver: RoadsideKind = {
  url: quiverUrl,
  size: [2.2, 3.6],
  solid: 0.14,
  rise: 1.23,
  glow: 2.1,
}
export const stump: RoadsideKind = {
  url: stumpUrl,
  size: [1.1, 1.9],
  solid: 0.3,
  rise: 0.55,
  glow: 1.7,
}
export const fernTall: RoadsideKind = {
  url: fernUrl,
  part: 'fern_tall',
  size: [1.2, 2],
  solid: 0,
  glow: 2.6,
  buried: true,
}
export const fernWide: RoadsideKind = {
  url: fernUrl,
  part: 'fern_wide',
  size: [1.2, 2],
  solid: 0,
  glow: 2.6,
  buried: true,
}
export const fernSmall: RoadsideKind = {
  url: fernUrl,
  part: 'fern_small',
  size: [0.9, 1.5],
  solid: 0,
  glow: 2.6,
  buried: true,
}
export const shrub: RoadsideKind = {
  url: shrubUrl,
  size: [1.3, 2.1],
  solid: 0,
  glow: 1.9,
  leafy: true,
}
export const wideShrub: RoadsideKind = {
  url: wideShrubUrl,
  size: [1.8, 2.8],
  solid: 0,
  glow: 1.9,
  leafy: true,
}
export const bush: RoadsideKind = {
  url: bushUrl,
  size: [1.2, 2],
  solid: 0,
  glow: 1.9,
  leafy: true,
}
export const smallBush: RoadsideKind = {
  url: smallBushUrl,
  size: [0.7, 1.3],
  solid: 0,
  glow: 1.9,
  leafy: true,
}
export const scrub: RoadsideKind = { url: scrubUrl, size: [0.7, 1.4], solid: 0, glow: 1.8 }

export const hillBrush: PlantGrade = {
  tone: [1.1, 0.9, 1.05],
  keep: 0.58,
  cast: 0.2,
  through: 0.18,
}

export const hillFern: PlantGrade = {
  tone: [1.2, 0.88, 1.15],
  keep: 0.55,
  cast: 0.2,
  through: 0.2,
}

export const dryPlant: PlantGrade = { tone: [1, 0.98, 1.04], keep: 0.68, cast: 0.2, through: 0.22 }

export const stockRocks = { stone, slab, boulder }

export function scatteredRocks(count: number): Scene['rocks'] {
  return { count, large: 'boulder', small: ['stone', 'slab'] }
}
