import { groundLayout } from './ground-grid'
import { fordDepth, type World } from './world'

export const shoreMap = { size: 320, cell: 2, deepest: 8, level: 3, near: 0.6 }

export const laidGround: { world: World | null } = { world: null }

export function laidRoad(s: number) {
  return laidGround.world?.road(s).x ?? Number.NaN
}

const shelf = -fordDepth

export function shoreLevel(height: number, fromRoad: number) {
  const { level } = shoreMap
  if (!(Math.abs(fromRoad) < groundLayout.reach)) return Math.max(-level, Math.min(level, height))
  const lift = 1 + height / shelf
  return lift <= 0 ? -level : Math.max(-level, Math.min(level, shelf * Math.log(lift)))
}

export function facetLevel(levelAt: (column: number, row: number) => number, x: number, s: number) {
  const across = x / shoreMap.cell
  const along = s / shoreMap.cell
  const column = Math.floor(across)
  const row = Math.floor(along)
  const u = across - column
  const v = along - row
  const beside = levelAt(column + 1, row)
  const beyond = levelAt(column, row + 1)
  return u + v <= 1
    ? levelAt(column, row) * (1 - u - v) + beside * u + beyond * v
    : levelAt(column + 1, row + 1) * (u + v - 1) + beside * (1 - v) + beyond * (1 - u)
}

export const facetShader = `float waterlineAt(vec2 p) {
  vec2 grid = (vec2(p.x, -p.y) / ${(shoreMap.size * shoreMap.cell).toFixed(1)} + originCarry(vec2(0.0, -1.0 / ${(shoreMap.size * shoreMap.cell).toFixed(1)}))) * ${shoreMap.size.toFixed(1)};
  vec2 corner = floor(grid);
  vec2 inside = grid - corner;
  float far = step(1.0, inside.x + inside.y);
  float edge = mix(1.0 - inside.y, inside.y, far);
  float along = clamp((inside.x - far * (1.0 - inside.y)) / max(edge, 1e-4), 0.0, 1.0);
  float side = texture2D(shoreDepthMap, (corner + vec2(along, far) + 0.5) / ${shoreMap.size.toFixed(1)}).g;
  float tip = texture2D(shoreDepthMap, (corner + vec2(far, 1.0 - far) + 0.5) / ${shoreMap.size.toFixed(1)}).g;
  return mix(tip, side, edge);
}`
