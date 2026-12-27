import type { Leafage, Scene, Tone } from './scenes/scene'
import { finished, type Steps } from './steps'
import type { Season } from './world'

export const leafageLook = {
  cell: 16,
  reach: 1.3,
  shorter: 0.24,
  slimmer: 0.12,
  packed: 1.6,
  winterRelief: 0.5,
  rustBlue: 0.66,
} as const

export const openGroundLight = 0.5

export interface LeafGrade {
  tone: Tone
  turned: Tone
  keep: number
  flatten: number
  under: number
  through: number
}

export const stockLeaves: LeafGrade = {
  tone: [1.25, 1.2, 1.3],
  turned: [0.92, 1, 1.7],
  keep: 0.88,
  flatten: 0.22,
  under: 0.62,
  through: 0.8,
}

export const stockDust: { tone: Tone; cover: number } = { tone: [0.56, 0.58, 0.45], cover: 0.68 }

export const stockTurf: Leafage['turf'] = {
  tone: [1.08, 1.08, 1.08],
  keep: 0.82,
  worn: 0.07,
  sparse: 0.24,
  through: 0.3,
}

export function leafageOf(scene: Pick<Scene, 'leafage'>): Leafage | null {
  return scene.leafage ?? null
}

function chance(x: number, s: number, salt: number) {
  const value = Math.sin(x * 12.9898 + s * 78.233 + salt * 37.719) * 43758.5453
  return value - Math.floor(value)
}

export function plantCast(x: number, s: number) {
  const pick = chance(x, s, 1) * 2 - 1
  return pick * pick * pick
}

export function seasonTone(tone: Tone, season: Season): Tone {
  if (season !== 'winter') return tone
  return [
    tone[0] ** leafageLook.winterRelief,
    tone[1] ** leafageLook.winterRelief,
    tone[2] ** leafageLook.winterRelief,
  ]
}

export function vary(
  color: { r: number; g: number; b: number },
  leafage: Leafage,
  x: number,
  s: number,
  crowd: number,
  rust = false,
) {
  const cast = plantCast(x, s)
  const depth = 1 - leafage.crowded * crowd
  color.r *= depth * (1 + leafage.variety[0] * cast)
  color.g *= depth
  color.b *=
    depth *
    (rust
      ? leafageLook.rustBlue * (1 - leafage.variety[1] * Math.max(0, cast))
      : 1 - leafage.variety[1] * cast)
  return color
}

export function calmTint(color: { r: number; g: number; b: number }, kept: number) {
  if (kept === 1) return color
  color.r = color.g * (color.r / color.g) ** kept
  color.b = color.g * (color.b / color.g) ** kept
  return color
}

type Crowded = readonly { x: number; s: number; width: number }[]

export const crowdSlices = { crowded: 24, evened: 400 }

export function crowding(plants: Crowded) {
  return finished(crowdSteps(plants))
}

function cellKey(column: number, row: number) {
  return (Math.imul(column, 65536) + row) | 0
}

function crowdAt(
  plants: Crowded,
  index: number,
  firsts: ReadonlyMap<number, number>,
  nexts: Int32Array,
) {
  const plant = plants[index]
  if (!plant) return 0
  const { cell, reach, packed } = leafageLook
  const column = Math.floor(plant.x / cell)
  const row = Math.floor(plant.s / cell)
  let crowd = 0
  for (let across = -1; across <= 1; across++)
    for (let along = -1; along <= 1; along++) {
      if (crowd >= 1) return 1
      let other = firsts.get(cellKey(column + across, row + along)) ?? -1
      while (other >= 0) {
        const near = plants[other]
        if (near && other !== index) {
          const span = (plant.width + near.width) * 0.5 * reach
          const apart = (near.x - plant.x) ** 2 + (near.s - plant.s) ** 2
          if (apart < span * span)
            crowd = Math.fround(crowd + (1 - Math.sqrt(apart) / span) / packed)
        }
        other = nexts[other] as number
      }
    }
  return Math.min(1, crowd)
}

export function* crowdSteps(plants: Crowded): Steps<Float32Array> {
  const crowd = new Float32Array(plants.length)
  const nexts = new Int32Array(plants.length)
  const firsts = new Map<number, number>()
  const { cell } = leafageLook
  for (let index = plants.length - 1; index >= 0; index--) {
    const plant = plants[index]
    if (!plant) continue
    const at = cellKey(Math.floor(plant.x / cell), Math.floor(plant.s / cell))
    nexts[index] = firsts.get(at) ?? -1
    firsts.set(at, index)
  }
  for (let index = 0; index < plants.length; index++) {
    if (index && index % crowdSlices.crowded === 0) yield
    crowd[index] = crowdAt(plants, index, firsts, nexts)
  }
  return crowd
}

type Growing = readonly { x: number; s: number; width: number; height: number }[]

export function unevenly(plants: Growing, crowd: ArrayLike<number>) {
  finished(unevenSteps(plants, crowd))
}

export function* unevenSteps(plants: Growing, crowd: ArrayLike<number>): Steps<void> {
  for (let index = 0; index < plants.length; index++) {
    if (index && index % crowdSlices.evened === 0) yield
    const plant = plants[index]
    if (!plant) continue
    const open = 1 - (crowd[index] ?? 0) * 0.5
    plant.height *= 1 - leafageLook.shorter * open * chance(plant.x, plant.s, 2)
    plant.width *= 1 - leafageLook.slimmer * open * chance(plant.x, plant.s, 3)
  }
}
