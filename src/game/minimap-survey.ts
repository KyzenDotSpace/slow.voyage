import { woodlandCoverage } from './woodland'
import type { World } from './world'

export const mapGrid = { cells: 140, cell: 10 } as const

export interface MapCorner {
  x: number
  s: number
}

export interface MapSurvey extends MapCorner {
  heights: Float32Array<ArrayBuffer>
  woods: Float32Array<ArrayBuffer>
}

const area = mapGrid.cells * mapGrid.cells

export const blankSurvey = () => ({
  heights: new Float32Array(new ArrayBuffer(area * 4)),
  woods: new Float32Array(new ArrayBuffer(area * 4)),
})

export function mapCorner(middle: MapCorner): MapCorner {
  const { cells, cell } = mapGrid
  const half = (cells * cell) / 2
  return {
    x: Math.round((middle.x - half) / cell) * cell,
    s: Math.round((middle.s - half) / cell) * cell,
  }
}

export function surveyRow(
  world: World,
  corner: MapCorner,
  row: number,
  heights: Float32Array,
  woods: Float32Array,
) {
  const { cells, cell } = mapGrid
  const { seed, landscape } = world.settings
  const s = corner.s + (cells - row - 0.5) * cell
  for (let column = 0; column < cells; column++) {
    const x = corner.x + (column + 0.5) * cell
    const index = row * cells + column
    heights[index] = world.height(x, s)
    woods[index] = woodlandCoverage(x, s, seed, landscape)
  }
}

export function surveyMap(world: World, corner: MapCorner): MapSurvey {
  const { heights, woods } = blankSurvey()
  for (let row = 0; row < mapGrid.cells; row++) surveyRow(world, corner, row, heights, woods)
  return { ...corner, heights, woods }
}
