import type { Leafage, Scene, Tone } from './scenes/scene'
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

export const lowSunGlow = { leaves: 1.2, turf: 1.4 } as const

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

export function crowding(plants: readonly { x: number; s: number; width: number }[]) {
  const { cell, reach, packed } = leafageLook
  const crowd = new Float32Array(plants.length)
  const cells = new Map<number, number[]>()
  const key = (column: number, row: number) => column * 65536 + row
  for (let index = 0; index < plants.length; index++) {
    const plant = plants[index]
    if (!plant) continue
    const at = key(Math.floor(plant.x / cell), Math.floor(plant.s / cell))
    const bucket = cells.get(at)
    if (bucket) bucket.push(index)
    else cells.set(at, [index])
  }
  for (const [at, members] of cells)
    for (let across = -1; across <= 1; across++)
      for (let along = -1; along <= 1; along++) {
        const others = cells.get(at + across * 65536 + along)
        if (!others) continue
        for (const index of members) {
          const plant = plants[index]
          if (!plant || (crowd[index] ?? 0) >= 1) continue
          for (const other of others) {
            const near = plants[other]
            if (other === index || !near) continue
            const span = (plant.width + near.width) * 0.5 * reach
            const apart = (near.x - plant.x) ** 2 + (near.s - plant.s) ** 2
            if (apart < span * span)
              crowd[index] = (crowd[index] ?? 0) + (1 - Math.sqrt(apart) / span) / packed
          }
        }
      }
  for (let index = 0; index < crowd.length; index++) crowd[index] = Math.min(1, crowd[index] ?? 0)
  return crowd
}

export function unevenly(
  plants: readonly { x: number; s: number; width: number; height: number }[],
  crowd: ArrayLike<number>,
) {
  for (let index = 0; index < plants.length; index++) {
    const plant = plants[index]
    if (!plant) continue
    const open = 1 - (crowd[index] ?? 0) * 0.5
    plant.height *= 1 - leafageLook.shorter * open * chance(plant.x, plant.s, 2)
    plant.width *= 1 - leafageLook.slimmer * open * chance(plant.x, plant.s, 3)
  }
}
