import { describe, expect, test } from 'bun:test'
import {
  chimneySmokes,
  farmClearing,
  farmClutter,
  farmLayout,
  farmSolids,
  farmsteadsBetween,
  framePoint,
} from './farmsteads'
import { groundLayout } from './ground-grid'
import { roadCoordinates } from './road'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'highlands' })
const farms = farmsteadsBetween(world, 0, 40_000)

describe('farmsteads', () => {
  test('a few farms stand back from the road, rarely and irregularly', () => {
    expect(farms.length).toBeGreaterThan(4)
    expect(farms.length).toBeLessThan(40_000 / farmLayout.stretch)
    const gaps = farms.slice(1).map((farm, index) => farm.s - (farms[index]?.s ?? 0))
    expect(new Set(gaps.map((gap) => Math.round(gap / 50))).size).toBeGreaterThan(2)
    for (const farm of farms) {
      for (const solid of farmSolids(farm)) {
        const away = Math.abs(roadCoordinates(world, solid.x, solid.s).distance)
        expect(away - solid.radius).toBeGreaterThan(world.roadway.halfWidth + 12)
      }
      const yaws = farm.buildings.map((building) => building.yaw)
      expect(new Set(yaws.map((yaw) => yaw.toFixed(6))).size).toBe(yaws.length)
    }
  })

  test('the same course always builds the same farms', () => {
    const again = farmsteadsBetween(new World({ ...defaults, landscape: 'highlands' }), 0, 40_000)
    expect(again.map((farm) => [farm.x, farm.s, farm.yaw])).toEqual(
      farms.map((farm) => [farm.x, farm.s, farm.yaw]),
    )
  })

  test('buildings sit on a plinth reaching below the ground and the chimney tops the roof', () => {
    for (const farm of farms) {
      const house = farm.buildings[0]
      if (!house) throw new Error('A farm has no house')
      expect(house.kind).toBe('house')
      for (const building of farm.buildings) {
        expect(building.base).toBeLessThan(building.floor - farmLayout.sink)
        expect(building.floor - building.base).toBeLessThan(farmLayout.spread + 1)
      }
      expect(farm.chimney.y).toBeGreaterThan(house.floor + house.wall + house.rise)
      expect(farmClearing(world, farm.x, farm.s)).toBe(true)
      expect(farmClearing(world, farm.x + 400, farm.s)).toBe(false)
    }
  })

  test('a hay barn is open between its posts and stops a car at the hay', () => {
    const farm = farms.find(({ buildings }) => buildings.some(({ kind }) => kind === 'hay'))
    const shed = farm?.buildings.find(({ kind }) => kind === 'hay')
    if (!farm || !shed) throw new Error('No farm has a hay barn')
    const solids = farmSolids({ ...farm, buildings: [shed], silo: null, bales: [], machines: [] })
    const touches = (x: number, z: number) => {
      const lx = shed.x + Math.cos(shed.yaw) * x + Math.sin(shed.yaw) * z
      const lz = shed.z - Math.sin(shed.yaw) * x + Math.cos(shed.yaw) * z
      const at = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      return solids.some((solid) => Math.hypot(solid.x - at.x, solid.s - at.s) < solid.radius)
    }
    expect(touches(-shed.length / 2, -shed.width / 2)).toBe(true)
    expect(touches(-shed.length / 2 + 0.3, -shed.width / 2 + 0.6)).toBe(false)
    expect(touches(shed.length / 2 - 0.2, 0)).toBe(false)
    expect(touches(shed.length / 2 - 0.6, 0)).toBe(true)
    expect(touches(0, -shed.width / 2 + 1.3)).toBe(true)
  })

  test('chimneys smoke more often in the cold months', () => {
    const count = (season: 'summer' | 'winter') =>
      farms.filter((farm) => chimneySmokes(farm, season)).length
    expect(count('winter')).toBeGreaterThanOrEqual(count('summer'))
    expect(count('winter')).toBeGreaterThan(0)
  })

  test('farm geometry is stored next to the anchor of the tile it belongs to', () => {
    const tile = groundLayout.tileLength
    const farm = farms[0]
    if (!farm) throw new Error('No farm was planned')
    const start = Math.floor(farm.s / tile) * tile
    const { geometry, solids } = farmClutter(world, start, tile)
    if (!geometry) throw new Error('The farm tile has no geometry')
    const position = geometry.getAttribute('position')
    for (let index = 0; index < position.count; index++) {
      expect(position.getZ(index)).toBeGreaterThan(-tile - 80)
      expect(position.getZ(index)).toBeLessThan(80)
    }
    expect(solids.length).toBeGreaterThan(2)
    expect(farmClutter(world, start + tile * 0.5 + 100_000, tile).farms.length).toBeLessThan(2)
  })
})
