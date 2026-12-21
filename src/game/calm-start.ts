import { freshSeed } from './settings'
import { type Settings, World } from './world'

export const calmLayout = {
  ahead: 150,
  slack: 1.5,
  settle: 20,
  span: 400,
  radius: 300,
  step: 10,
  reach: 8000,
  seeds: 20,
}

export function laneDrift(world: World, from: number) {
  const start = world.road(from)
  let worst = 0
  for (let ahead = calmLayout.step; ahead <= calmLayout.ahead; ahead += calmLayout.step) {
    const offset = world.road(from + ahead).x - (start.x + start.dx * ahead)
    worst = Math.max(worst, Math.abs(offset))
  }
  return worst
}

export function tightestBend(world: World, from: number) {
  let sharpest = 0
  let heading = Math.atan(world.road(from).dx)
  for (let ahead = calmLayout.step; ahead <= calmLayout.span; ahead += calmLayout.step) {
    const next = Math.atan(world.road(from + ahead).dx)
    sharpest = Math.max(sharpest, Math.abs(next - heading) / calmLayout.step)
    heading = next
  }
  return sharpest > 0 ? 1 / sharpest : Number.POSITIVE_INFINITY
}

export function calmAt(world: World, s: number) {
  return (
    laneDrift(world, s) <= calmLayout.slack &&
    laneDrift(world, s + calmLayout.settle) <= calmLayout.slack &&
    tightestBend(world, s) >= calmLayout.radius
  )
}

export function calmStretch(world: World) {
  for (let s = 0; s <= calmLayout.reach; s += calmLayout.step) if (calmAt(world, s)) return s
  return null
}

export function findCalmStart(settings: Settings, roll = Math.random) {
  let seed = settings.seed
  for (let attempt = 0; attempt < calmLayout.seeds; attempt++) {
    const distance = calmStretch(new World({ ...settings, seed }))
    if (distance !== null) return { seed, distance }
    seed = freshSeed(roll)
  }
  return { seed: settings.seed, distance: 0 }
}
