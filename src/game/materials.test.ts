import { describe, expect, test } from 'bun:test'
import { boulderMaterial } from './boulders'
import { type FenceSpan, footprints, obstacleMaterials, trunkObstacle } from './collision'
import { farmSolids, farmsteadsBetween, framePoint, machineSolids } from './farmsteads'
import { roadsideClutter } from './fences'
import { garageFrame, garageSolids, garagesNear } from './garages'
import { groundLayout } from './ground-grid'
import { landmarkMaterials, landmarkSolids } from './landmarks'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { parkedMass, parkedSolids } from './parked'
import { CarPhysics } from './physics'
import { fenceSolids } from './pilot'
import { chevrons } from './roadside'
import { poleSolid, utilityLine } from './utility'
import { cragFootprint, type Waterfall } from './waterfalls'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'highlands' })
const tile = groundLayout.tileLength

describe('every solid reports what it is made of', () => {
  test('farm buildings are masonry, bales are hay and machines are heavy vehicles', () => {
    const farms = farmsteadsBetween(world, 0, 400000)
    const farm = farms.find((each) => each.bales.length && each.machines.length) ?? farms[0]
    if (!farm) throw new Error('no farm')
    const kinds = new Set(farmSolids(farm).map((solid) => solid.material))
    expect(kinds.has('masonry')).toBe(true)
    expect(kinds.has('bale')).toBe(true)
    for (const machine of farm.machines)
      for (const solid of machineSolids(machine)) {
        expect(solid.material).toBe('car')
        expect(solid.mass ?? 0).toBeGreaterThan(2000)
      }
  })

  test('farm building walls are covered to their corners', () => {
    const farm = farmsteadsBetween(world, 0, 400000)[0]
    if (!farm) throw new Error('no farm')
    const building = farm.buildings[0]
    if (!building) throw new Error('no building')
    const solids = farmSolids({
      ...farm,
      buildings: [building],
      silo: null,
      bales: [],
      machines: [],
    })
    const cos = Math.cos(building.yaw)
    const sin = Math.sin(building.yaw)
    for (const [bx, bz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const along = (bx * building.length) / 2 - bx * 0.05
      const across = (bz * building.width) / 2 - bz * 0.05
      const corner = framePoint(
        farm.x,
        farm.s,
        farm.yaw,
        building.x + cos * along + sin * across,
        building.z - sin * along + cos * across,
      )
      const covered = solids.some(
        (solid) => Math.hypot(solid.x - corner.x, solid.s - corner.s) < solid.radius + 0.1,
      )
      expect(covered).toBe(true)
    }
  })

  test('parked cars are car bodies with their own mass', () => {
    const solids = parkedSolids(
      { x: 0, s: 0, y: 0, yaw: 0 } as Parameters<typeof parkedSolids>[0],
      0.9,
      2.2,
    )
    for (const solid of solids) {
      expect(solid.material).toBe('car')
      expect(solid.mass).toBe(parkedMass)
    }
  })

  test('landmarks, crags, garages, poles and signs each report their own material', () => {
    for (const kind of Object.keys(landmarkMaterials) as (keyof typeof landmarkMaterials)[])
      for (const solid of landmarkSolids({ id: 0, kind, x: 0, s: 0, height: 0, yaw: 0, drop: 0 }))
        expect(solid.material).toBe(landmarkMaterials[kind])
    expect(landmarkMaterials.cairn).toBe('rock')
    expect(landmarkMaterials.mast).toBe('metal')
    expect(landmarkMaterials.lighthouse).toBe('masonry')
    const fall = {
      foot: { x: 0, y: 0, s: 0 },
      facing: { x: 1, s: 0 },
      span: 10,
      height: 20,
    } as Waterfall
    for (const solid of cragFootprint(fall)) expect(solid.material).toBe('rock')
    const garage = garagesNear(world, 0, 40000)[0]
    if (!garage) throw new Error('no garage')
    for (const solid of garageSolids(garageFrame(world, garage)))
      expect(solid.material).toBe('masonry')
    let poles = 0
    let feet = 0
    for (let start = 0; start < 40 * tile && (!poles || !feet); start += tile) {
      for (const pole of utilityLine(world, start, tile).poles) {
        expect(poleSolid(pole).material).toBe('pole')
        poles++
      }
      for (const foot of chevrons(world, start, tile).feet) {
        expect(foot.material).toBe('metal')
        feet++
      }
    }
    expect(poles).toBeGreaterThan(0)
    expect(feet).toBeGreaterThan(0)
  })

  test('roadside signs are metal and fences, wire fences and gates are their own spans', () => {
    const materials = new Set<string>()
    let gates = 0
    for (let start = 0; start < 200 * tile; start += tile) {
      const clutter = roadsideClutter(world, start, tile)
      for (const foot of clutter.feet) expect(['metal', 'fence', 'wire']).toContain(foot.material)
      for (const span of clutter.spans) {
        materials.add(span.material)
        if (span.gate) gates++
        expect(span.top).toBeGreaterThan(span.ground + 0.3)
        expect(span.length).toBeGreaterThan(0.2)
      }
    }
    expect(materials.has('fence')).toBe(true)
    expect(materials.has('wire')).toBe(true)
    expect(gates).toBeGreaterThan(0)
  })

  test('rocks and plants are told apart by their kind', () => {
    const seen = new Set<string>()
    for (const landscape of landscapeIds)
      for (const [kind, spec] of Object.entries(landscapeProfiles[landscape].kinds)) {
        const material = boulderMaterial(landscape, kind)
        expect(material).toBe(spec.rock ? 'rock' : 'tree')
        seen.add(material)
      }
    expect(seen).toEqual(new Set(['rock', 'tree']))
  })

  test('a solid hands its material and mass to the collision', () => {
    for (const material of obstacleMaterials) {
      const obstacle = trunkObstacle({ x: 0, s: 0, yaw: 0 }, footprints.touring, {
        x: 0,
        s: footprints.touring.front + 0.1,
        radius: 0.3,
        top: 5,
        material,
        mass: 700,
      })
      expect(obstacle?.material).toBe(material)
      expect(obstacle?.mass).toBe(700)
    }
  })

  test('the pilot sees an unbroken fence as a row of solids and a broken one as open', () => {
    const car = new CarPhysics(new World({ ...defaults, landscape: 'highlands' }))
    const span: FenceSpan = {
      key: 4,
      side: 1,
      bay: 2,
      ax: 10,
      as: 0,
      bx: 10,
      bs: 2.9,
      length: 2.9,
      top: 1,
      ground: 0,
      material: 'fence',
      gate: false,
      timber: true,
    }
    car.fences = (_s, out) => {
      out.push(span)
    }
    const solids = fenceSolids(car, -40, 40)
    expect(solids.length).toBeGreaterThanOrEqual(4)
    for (let index = 1; index < solids.length; index++) {
      const a = solids[index - 1]
      const b = solids[index]
      if (!a || !b) continue
      expect(Math.hypot(a.x - b.x, a.s - b.s)).toBeLessThan(a.radius + b.radius)
    }
    car.world.fences.breakSpan(span, 10, 1.45, 10, 0, 10)
    expect(fenceSolids(car, -40, 40)).toHaveLength(0)
  })
})
