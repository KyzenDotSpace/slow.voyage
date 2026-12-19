import { trunkRadius } from './collision'
import { type RoadSample, type Roadway, roadCoordinates, roadLayout } from './road'

export const roadClearance = { margin: 0.3, headroom: 4.5, crownBase: 0.3 } as const

interface RoadWorld {
  roadway: Roadway
  road(s: number): RoadSample
}

export function drivableEdge(roadway: Roadway) {
  return roadway.halfWidth + roadLayout.shoulder
}

export function roadsideNearest(roadway: Roadway, reach: number) {
  return drivableEdge(roadway) + roadClearance.margin + reach
}

export function roadGap(world: RoadWorld, x: number, s: number, reach: number) {
  return Math.abs(roadCoordinates(world, x, s).distance) - reach - drivableEdge(world.roadway)
}

export function clearOfRoad(world: RoadWorld, x: number, s: number, reach: number) {
  return roadGap(world, x, s, reach) >= roadClearance.margin
}

export function crownReach(width: number, height: number) {
  return height * roadClearance.crownBase >= roadClearance.headroom ? trunkRadius(width) : width / 2
}

export function bushReach(plant: { width: number; length?: number }) {
  return Math.max(plant.width, plant.length ?? 0) / 2
}

export function stoneReach(stone: { size: number; radius: number }) {
  return Math.max(stone.size / 2, stone.radius)
}

export function clearCrowns<T extends { x: number; s: number; width: number; height: number }>(
  world: RoadWorld,
  plants: T[],
) {
  return plants.filter((plant) =>
    clearOfRoad(world, plant.x, plant.s, crownReach(plant.width, plant.height)),
  )
}

export function clearBushes<T extends { x: number; s: number; width: number; length?: number }>(
  world: RoadWorld,
  plants: T[],
) {
  return plants.filter((plant) => clearOfRoad(world, plant.x, plant.s, bushReach(plant)))
}

export function clearStones<T extends { x: number; s: number; size: number; radius: number }>(
  world: RoadWorld,
  stones: T[],
) {
  return stones.filter((stone) => clearOfRoad(world, stone.x, stone.s, stoneReach(stone)))
}
