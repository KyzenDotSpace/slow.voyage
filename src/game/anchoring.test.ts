import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { Boulders } from './boulders'
import { tickingClock } from './clock-fixture'
import { farmGeometry, farmsteadsBetween } from './farmsteads'
import { ClutterKit } from './fences'
import { grassGeometry } from './grass'
import { groundGeometry } from './ground'
import { groundLayout } from './ground-grid'
import { GroundSampler } from './ground-sample'
import { guardRails } from './guard-rail'
import { landmarkGeometry } from './landmarks'
import { nodeSize } from './open-grid'
import { openGeometry } from './open-ground'
import { originLayout } from './origin'
import { homesteads } from './parked'
import { roadLayout, roadPoint } from './road'
import { roadStrip } from './road-mesh'
import { chevrons, delineators } from './roadside'
import { RoamingMeadow, roamingLayout } from './roaming-meadow'
import { StaticGroup } from './static-group'
import { stretchWaterfalls, waterfallGeometry } from './waterfalls'
import { defaults, World } from './world'

const far = 600_000
const tile = groundLayout.tileLength

function depths(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const values: number[] = []
  for (let index = 0; index < position.count; index++) values.push(position.getZ(index))
  return values
}

function within(values: number[], low: number, high: number) {
  for (const value of values) {
    expect(value).toBeGreaterThanOrEqual(low)
    expect(value).toBeLessThanOrEqual(high)
  }
}

describe('static geometry is stored next to its own anchor', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const start = Math.floor(far / tile) * tile

  test('pavement far along keeps sub-millimetre vertices that a road-wide float would lose', () => {
    const { halfWidth } = world.roadway
    const anchored = roadStrip(world, start, start, tile, -halfWidth, halfWidth)
    const absolute = roadStrip(world, 0, start, tile, -halfWidth, halfWidth)
    const near = anchored.getAttribute('position')
    const lost = absolute.getAttribute('position')
    let worst = 0
    let rounded = 0
    const steps = Math.ceil(tile / roadLayout.rowSpacing)
    const columns = near.count / (steps + 1)
    for (let row = 0; row <= steps; row++) {
      const s = start + (row * tile) / steps
      for (const [column, distance] of [
        [0, -halfWidth],
        [columns - 1, halfWidth],
      ] as const) {
        const index = row * columns + column
        const point = roadPoint(world.road(s), s, distance)
        worst = Math.max(worst, Math.abs(near.getZ(index) - (start - point.s)))
        rounded = Math.max(rounded, Math.abs(lost.getZ(index) + point.s))
      }
    }
    expect(worst).toBeLessThan(1e-4)
    expect(rounded).toBeGreaterThan(5e-3)
    within(depths(anchored), -tile - 5, 5)
  })

  test('ground, rails, posts, signs, landmarks and falls of a far tile sit within that tile', () => {
    const ground = groundGeometry(world, start, new THREE.Color(), new THREE.Color())
    within(depths(ground), -tile - 0.01, 0.01)
    const uv = ground.getAttribute('uv')
    for (let index = 0; index < uv.count; index++) expect(Math.abs(uv.getY(index))).toBeLessThan(20)
    for (let at = start; at < start + tile * 20; at += tile) {
      for (const part of guardRails(world, at, tile)) within(depths(part), -tile - 5, 5)
      const posts = delineators(world, at, tile)
      for (const part of [...posts.posts, ...posts.reflectors]) within(depths(part), -tile - 6, 6)
      const signs = chevrons(world, at, tile)
      for (const part of [...signs.posts, ...signs.panels]) within(depths(part), -tile - 6, 6)
    }
    const landmark = landmarkGeometry(
      { id: 0, kind: 'cairn', x: 30, s: start + 40, height: 3, yaw: 0.4, drop: 0 },
      start,
    )
    if (!landmark.body) throw new Error('Landmark body missing')
    within(depths(landmark.body), -45, -35)
    const fjord = new World({ ...defaults, landscape: 'fjord' })
    const fall = stretchWaterfalls(fjord, 0)[0]
    if (!fall) throw new Error('A fjord stretch has no waterfall')
    const anchor = Math.floor(fall.s / tile) * tile
    const anchored = depths(waterfallGeometry(fjord, fall, anchor))
    const absolute = depths(waterfallGeometry(fjord, fall, 0))
    for (const [index, value] of anchored.entries())
      expect(value - anchor).toBeCloseTo(absolute[index] ?? Number.NaN, 3)
  })

  test('farmsteads, machines and trailers of a far tile sit within reach of that tile', () => {
    const farm = farmsteadsBetween(world, start, start + 30_000)[0]
    if (!farm) throw new Error('No farm stands far along the road')
    const anchor = Math.floor(farm.s / tile) * tile
    const tiled = homesteads(world, anchor, tile).geometry
    if (!tiled) throw new Error('Farm geometry missing')
    within(depths(tiled), -tile - 80, 80)
    const build = (at: number) => {
      const kit = new ClutterKit()
      farmGeometry(kit, farm, at)
      return depths(kit.geometry() ?? new THREE.BufferGeometry())
    }
    const anchored = build(anchor)
    const absolute = build(0)
    let worst = 0
    for (const [index, value] of anchored.entries())
      worst = Math.max(worst, Math.abs(value - anchor - (absolute[index] ?? Number.NaN)))
    expect(anchored.length).toBe(absolute.length)
    expect(worst).toBeLessThan(0.05)
    within(anchored, -tile - 80, 80)
  })

  test('open ground chunks are stored from their near edge', () => {
    const level = 1
    const size = nodeSize(level)
    const row = Math.floor(far / size)
    const steps = openGeometry(
      world,
      { level, column: 0, row },
      new THREE.Color(),
      new THREE.Color(),
      Number.POSITIVE_INFINITY,
    )
    for (;;) {
      const step = steps.next()
      if (!step.done) continue
      within(depths(step.value), -size - 0.01, 0.01)
      break
    }
  })
})

describe('static groups', () => {
  test('children follow the scene offset and their own anchor, and settle until something moves', () => {
    const scene = new THREE.Scene()
    const group = new StaticGroup()
    const mesh = new THREE.Mesh()
    mesh.position.set(2, 0, -30)
    group.add(mesh)
    group.anchorAlong(far)
    scene.add(group)
    scene.updateMatrixWorld()
    expect(mesh.matrixWorld.elements[14]).toBe(-far - 30)
    scene.position.z = far
    scene.updateMatrixWorld()
    expect(mesh.matrixWorld.elements[14]).toBe(-30)
    mesh.position.z = -31
    scene.updateMatrixWorld()
    expect(mesh.matrixWorld.elements[14]).toBe(-30)
    group.refresh()
    scene.updateMatrixWorld()
    expect(mesh.matrixWorld.elements[14]).toBe(-31)
    const late = new THREE.Mesh()
    group.add(late)
    scene.updateMatrixWorld()
    expect(late.matrixWorld.elements[14]).toBe(0)
  })
})

describe('long-lived instance pools re-anchor without moving anything', () => {
  test('boulder pools shift their stored depths when the anchor follows the car', () => {
    const boulders = new Boulders('highlands', 'summer')
    const geometry = new THREE.BoxGeometry()
    const material = new THREE.MeshStandardMaterial()
    const model = {
      parts: [{ geometry, light: geometry, material }],
      rock: true,
      leafy: false,
      glow: 1,
      span: 1,
      base: 0,
      height: 1,
      soft: false,
      feet: [],
    }
    const internal = boulders as unknown as {
      loaded: boolean
      models: Map<unknown, unknown>
      kinds: Record<string, unknown>
    }
    internal.loaded = true
    internal.kinds = { stone: model }
    internal.models.set(model, model)
    const scene = new THREE.Scene()
    scene.add(boulders.group)
    const placed = [
      { kind: 'stone', x: 4, s: 900, yaw: 0.3, size: 1, radius: 0.5, rise: 0.4 },
      { kind: 'stone', x: -6, s: 1300.25, yaw: 1.1, size: 2, radius: 1, rise: 0.8 },
    ]
    boulders.add(placed, () => ({ ground: 0, slope: null }), 'near')
    const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
    const sun = new THREE.DirectionalLight()
    const matrix = new THREE.Matrix4()
    const where = () =>
      placed.map(({ x, s }) => {
        camera.position.set(x, 1, 10 - s)
        sun.target.position.set(x, 0, -s)
        sun.position.set(x - 90, 110, -s - 80)
        boulders.sort(camera, sun)
        scene.updateMatrixWorld()
        const [mesh] = boulders.pictured.children as THREE.InstancedMesh[]
        const found = Array.from({ length: mesh?.count ?? 0 }, (_, index) => {
          mesh?.getMatrixAt(index, matrix)
          if (mesh) matrix.premultiply(mesh.matrixWorld)
          return -matrix.elements[14]
        })
        return found.find((at) => Math.abs(at - s) < 1) ?? Number.NaN
      })
    expect(where()).toEqual([900, 1300.25])
    for (const s of [3000, 70_000, far]) {
      boulders.follow(s)
      expect(Math.abs(s - boulders.anchor)).toBeLessThanOrEqual(originLayout.reach)
      const seen = where()
      expect(seen[0]).toBeCloseTo(900, 2)
      expect(seen[1]).toBeCloseTo(1300.25, 2)
    }
    boulders.dispose()
  })

  test('the roaming meadow keeps every blade on its cell while its anchor steps along', () => {
    const world = new World({ ...defaults })
    const samplers = new Map<number, GroundSampler>()
    const sampler = (s: number) => {
      const id = Math.floor(s / tile)
      let found = samplers.get(id)
      if (!found) {
        const geometry = groundGeometry(world, id * tile, new THREE.Color(), new THREE.Color())
        found = new GroundSampler(geometry, id * tile, groundLayout.fullRows)
        samplers.set(id, found)
      }
      return found
    }
    const blade = grassGeometry()
    const material = new THREE.MeshBasicMaterial()
    const palette = { base: new THREE.Color(), light: new THREE.Color() }
    const clock = tickingClock(0.1)
    const meadow = new RoamingMeadow(blade, material, 3000, world, sampler, palette, clock)
    const reach = (roamingLayout.span / 2 + 1) * roamingLayout.cell
    const matrix = new THREE.Matrix4()
    for (let s = 0; s < 4000; s += 37) {
      const x = world.road(s).x - 220
      meadow.update(x, s)
      if (s % 370) continue
      for (let frame = 0; frame < 5000 && meadow.update(x, s); frame++);
      expect(meadow.mesh.position.z + meadow.anchor).toBe(0)
      for (let index = 0; index < meadow.mesh.count; index++) {
        meadow.mesh.getMatrixAt(index, matrix)
        if (matrix.elements[0] === 0 && matrix.elements[5] === 0) continue
        expect(Math.abs(meadow.anchor - matrix.elements[14] - s)).toBeLessThan(reach)
      }
    }
    expect(meadow.anchor).toBeGreaterThan(0)
    meadow.dispose()
    blade.dispose()
  })
})
