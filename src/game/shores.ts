import * as THREE from 'three'
import type { Trunk } from './collision'
import { farmClearing } from './farmsteads'
import { garageClearing } from './garages'
import { landmarksBetween } from './landmarks'
import { landscapeProfiles } from './landscapes'
import { cellKey } from './open-grid'
import { roadCoordinates, roadDistance } from './road'
import { finished, mergeSteps, remember, type Steps } from './steps'
import { random, shoreHeight, type World } from './world'

export const shoreLayout = {
  cell: 420,
  tries: 48,
  near: 200,
  land: [shoreHeight + 1.5, 60],
  slope: 0.7,
  probes: [40, 90],
  crossing: 24,
  houses: [7, 18],
  spread: 50,
  rise: 10,
  gap: 2.5,
  footing: 0.6,
  steep: 0.8,
  terrace: 3.5,
  plinth: '#7b756c',
  clearing: 10,
  tower: 0.45,
  farm: 90,
  landmark: 140,
  boatCell: 260,
  waterline: 0.01,
  berth: 8,
  boatNear: 70,
  swing: 30,
  moored: [2, 5],
  harbour: 28,
  plotted: 3,
  remembered: 512,
  sightAlong: [0, -160, 160, -320],
  sightSteps: 32,
  eye: 2.5,
  roofline: 5,
} as const

export interface ShorePalette {
  villages: number
  boats: number
  walls: readonly string[]
  roofs: readonly string[]
}

export interface House {
  x: number
  s: number
  base: number
  yaw: number
  width: number
  depth: number
  height: number
  footing: number
  wall: string
  roof: string
  tower: boolean
}

export interface Village {
  id: string
  x: number
  s: number
  radius: number
  houses: House[]
  boats: Boat[]
}

export interface Boat {
  x: number
  s: number
  yaw: number
  length: number
  sail: boolean
  hull: string
}

const hulls = ['#f3f1ea', '#f3f1ea', '#20324a', '#8c2f2a', '#e4dccb'] as const

let cached: { key: string; cells: Map<number, Village | null> } | null = null

function palette(world: World): ShorePalette | undefined {
  return landscapeProfiles[world.settings.landscape].harbours
}

function hashed(world: World, column: number, row: number, salt: number) {
  return random(
    Math.imul(column, 73856093) ^
      Math.imul(row, 19349663) ^
      Math.imul(world.settings.seed + salt, 83492791),
  )
}

function landAt(world: World, x: number, s: number, lowest: number, steepest: number) {
  const surface = world.surface(x, s)
  if (surface.height < lowest) return null
  if (Math.hypot(surface.slopeX, surface.slopeS) > steepest) return null
  return surface.height
}

function waterward(world: World, x: number, s: number) {
  for (const reach of shoreLayout.probes)
    for (let turn = 0; turn < 8; turn++) {
      const angle = (turn / 8) * Math.PI * 2
      const dx = Math.sin(angle) * reach
      const ds = Math.cos(angle) * reach
      if (wet(world, x + dx, s + ds)) return { angle, reach }
    }
  return null
}

function acrossWater(world: World, x: number, s: number) {
  const { distance, road, s: along } = roadCoordinates(world, x, s)
  if (Math.abs(distance) < shoreLayout.near) return false
  const steps = Math.ceil(Math.abs(distance) / shoreLayout.crossing)
  for (let step = 1; step < steps; step++) {
    const share = step / steps
    if (wet(world, road.x + (x - road.x) * share, along + (s - along) * share)) return true
  }
  return false
}

function wet(world: World, x: number, s: number) {
  return world.natural(x, s) <= shoreLayout.waterline
}

function deep(world: World, x: number, s: number, swing: number) {
  if (!wet(world, x, s)) return false
  for (let turn = 0; turn < 8; turn++) {
    const angle = (turn / 8) * Math.PI * 2
    if (!wet(world, x + Math.sin(angle) * swing, s + Math.cos(angle) * swing)) return false
  }
  return true
}

function inView(world: World, x: number, s: number, ground: number) {
  const { s: along } = roadCoordinates(world, x, s)
  const { sightAlong, sightSteps, eye, roofline } = shoreLayout
  for (const shift of sightAlong) {
    const road = world.road(along + shift)
    const from = road.y + eye
    const to = ground + roofline
    let clear = true
    for (let step = 1; step < sightSteps && clear; step++) {
      const share = step / sightSteps
      const sx = road.x + (x - road.x) * share
      const ss = along + shift + (s - along - shift) * share
      if (world.natural(sx, ss) > from + (to - from) * share) clear = false
    }
    if (clear) return true
  }
  return false
}

function* plotSteps(world: World, column: number, row: number): Steps<Village | null> {
  const shore = palette(world)
  if (!shore) return null
  const rng = hashed(world, column, row, 4129)
  if (rng() >= shore.villages) return null
  const { cell, tries, land, slope } = shoreLayout
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) yield
    const x = (column + rng()) * cell
    const s = (row + rng()) * cell
    if (s < 0) continue
    const ground = landAt(world, x, s, land[0], slope)
    if (ground === null || ground > land[1]) continue
    const water = waterward(world, x, s)
    if (!water) continue
    yield
    if (!acrossWater(world, x, s)) continue
    yield
    if (!inView(world, x, s, ground)) continue
    yield
    if (farmClearing(world, x, s, shoreLayout.farm) || garageClearing(world, x, s)) continue
    if (
      landmarksBetween(world, s - shoreLayout.landmark, s + shoreLayout.landmark).some(
        (landmark) => Math.hypot(landmark.x - x, landmark.s - s) < shoreLayout.landmark,
      )
    )
      continue
    const village = yield* settleSteps(world, `${column}/${row}`, x, s, ground, water, rng, shore)
    if (village.houses.length >= shoreLayout.houses[0] - 3) return village
  }
  return null
}

function* settleSteps(
  world: World,
  id: string,
  x: number,
  s: number,
  ground: number,
  { angle: facing, reach }: { angle: number; reach: number },
  rng: () => number,
  shore: ShorePalette,
): Steps<Village> {
  const { houses: span, spread, gap, footing, steep, tower } = shoreLayout
  const wanted = Math.round(span[0] + rng() * (span[1] - span[0]))
  const houses: House[] = []
  const towered = rng() < tower
  for (let attempt = 0; houses.length < wanted && attempt < wanted * 6; attempt++) {
    if (attempt && attempt % shoreLayout.plotted === 0) yield
    const angle = rng() * Math.PI * 2
    const distance = spread * Math.sqrt(rng())
    const hx = x + Math.sin(angle) * distance
    const hs = s + Math.cos(angle) * distance
    const isTower = towered && !houses.some((house) => house.tower)
    const width = isTower ? 4 : 5 + rng() * 4
    const depth = isTower ? 4 : 6 + rng() * 4
    const height = isTower ? 16 + rng() * 6 : 4.5 + rng() * 4.5
    const wall = shore.walls[Math.floor(rng() * shore.walls.length)] ?? '#eeeeee'
    const roof = shore.roofs[Math.floor(rng() * shore.roofs.length)] ?? '#8a3b2a'
    const yaw = Math.PI - facing + (rng() < 0.3 ? Math.PI / 2 : 0) + (rng() - 0.5) * 0.4
    const corners = [-1, 1].flatMap((a) =>
      [-1, 1].map((b) => [
        hx + (Math.cos(yaw) * a * width + Math.sin(yaw) * b * depth) / 2,
        hs + (Math.sin(yaw) * a * width - Math.cos(yaw) * b * depth) / 2,
      ]),
    )
    const grounds = corners.map(([cx = 0, cs = 0]) =>
      landAt(world, cx, cs, shoreHeight + footing, steep),
    )
    if (grounds.some((ground) => ground === null)) continue
    const low = Math.min(...(grounds as number[]))
    const high = Math.max(...(grounds as number[]))
    if (high - low > shoreLayout.terrace) continue
    const base = high - 0.3
    if (Math.abs(base - ground) > shoreLayout.rise) continue
    const room = Math.max(width, depth) / 2
    if (
      houses.some(
        (house) =>
          Math.hypot(house.x - hx, house.s - hs) <
          room + Math.max(house.width, house.depth) / 2 + gap,
      )
    )
      continue
    houses.push({
      x: hx,
      s: hs,
      base,
      footing: low - 0.4,
      yaw,
      width,
      depth,
      height,
      wall,
      roof,
      tower: isTower,
    })
  }
  yield
  const boats: Boat[] = []
  const harbourX = x + Math.sin(facing) * (reach + shoreLayout.harbour)
  const harbourS = s + Math.cos(facing) * (reach + shoreLayout.harbour)
  const moored = Math.round(
    shoreLayout.moored[0] + rng() * (shoreLayout.moored[1] - shoreLayout.moored[0]),
  )
  for (let index = 0; index < moored; index++) {
    const bx = harbourX + (rng() - 0.5) * 50
    const bs = harbourS + (rng() - 0.5) * 50
    const boat = makeBoat(bx, bs, rng)
    if (deep(world, bx, bs, shoreLayout.berth)) boats.push(boat)
  }
  const radius = houses.reduce(
    (most, house) =>
      Math.max(most, Math.hypot(house.x - x, house.s - s) + Math.max(house.width, house.depth)),
    0,
  )
  return { id, x, s, radius: radius + shoreLayout.clearing, houses, boats }
}

function makeBoat(x: number, s: number, rng: () => number): Boat {
  return {
    x,
    s,
    yaw: rng() * Math.PI * 2,
    length: 5 + rng() * 4,
    sail: rng() < 0.75,
    hull: hulls[Math.floor(rng() * hulls.length)] ?? '#f3f1ea',
  }
}

function villageCells(world: World) {
  const key = world.course
  if (cached?.key !== key) cached = { key, cells: new Map() }
  return cached.cells
}

export function* villageSteps(world: World, column: number, row: number): Steps<Village | null> {
  const cells = villageCells(world)
  const key = cellKey(column, row)
  const known = cells.get(key)
  if (known !== undefined) return known
  const village = yield* plotSteps(world, column, row)
  return remember(cells, key, village, shoreLayout.remembered)
}

export function villageAt(world: World, column: number, row: number) {
  const known = villageCells(world).get(cellKey(column, row))
  return known === undefined ? finished(villageSteps(world, column, row)) : known
}

export function* readyVillages(
  world: World,
  left: number,
  near: number,
  size: number,
  length = size,
) {
  if (!palette(world)) return
  const { cell } = shoreLayout
  const last = { column: Math.floor((left + size) / cell), row: Math.floor((near + length) / cell) }
  for (let column = Math.floor(left / cell) - 1; column <= last.column + 1; column++)
    for (let row = Math.floor(near / cell) - 1; row <= last.row + 1; row++)
      yield* villageSteps(world, column, row)
}

export function villagesIn(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
) {
  if (!palette(world)) return []
  const { cell } = shoreLayout
  const list: Village[] = []
  for (let column = Math.floor(left / cell); column <= Math.floor((left + width) / cell); column++)
    for (let row = Math.floor(near / cell); row <= Math.floor((near + length) / cell); row++) {
      const village = villageAt(world, column, row)
      if (
        village &&
        village.x >= left &&
        village.x < left + width &&
        village.s >= near &&
        village.s < near + length
      )
        list.push(village)
    }
  return list
}

export function housesIn(world: World, left: number, near: number, width: number, length: number) {
  const margin = shoreLayout.spread + 12
  const houses: House[] = []
  for (const village of villagesIn(
    world,
    left - margin,
    near - margin,
    width + margin * 2,
    length + margin * 2,
  ))
    for (const house of village.houses)
      if (house.x >= left && house.x < left + width && house.s >= near && house.s < near + length)
        houses.push(house)
  return houses
}

export function villageClearing(world: World, x: number, s: number) {
  if (!palette(world)) return false
  const { cell } = shoreLayout
  const column = Math.floor(x / cell)
  const row = Math.floor(s / cell)
  for (let c = column - 1; c <= column + 1; c++)
    for (let r = row - 1; r <= row + 1; r++) {
      const village = villageAt(world, c, r)
      if (village && Math.hypot(village.x - x, village.s - s) < village.radius) return true
    }
  return false
}

export function boatsIn(world: World, left: number, near: number, width: number, length: number) {
  return finished(boatSteps(world, left, near, width, length))
}

export function* boatSteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
): Steps<Boat[]> {
  const shore = palette(world)
  if (!shore) return []
  const { boatCell, boatNear } = shoreLayout
  const boats: Boat[] = []
  for (
    let column = Math.floor(left / boatCell);
    column <= Math.floor((left + width) / boatCell);
    column++
  )
    for (
      let row = Math.floor(near / boatCell);
      row <= Math.floor((near + length) / boatCell);
      row++
    ) {
      const rng = hashed(world, column, row, 9173)
      if (rng() >= shore.boats) continue
      yield
      const x = (column + rng()) * boatCell
      const s = (row + rng()) * boatCell
      if (x < left || x >= left + width || s < near || s >= near + length) continue
      if (!deep(world, x, s, shoreLayout.swing)) continue
      if (Math.abs(roadDistance(world, x, s)) < boatNear) continue
      boats.push(makeBoat(x, s, rng))
    }
  for (const village of villagesIn(world, left - 200, near - 200, width + 400, length + 400))
    for (const boat of village.boats)
      if (boat.x >= left && boat.x < left + width && boat.s >= near && boat.s < near + length)
        boats.push(boat)
  return boats
}

function painted(geometry: THREE.BufferGeometry, color: string) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry
  solid.deleteAttribute('uv')
  const tone = new THREE.Color(color)
  const count = solid.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index++) tone.toArray(colors, index * 3)
  solid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  solid.computeVertexNormals()
  return solid
}

function placed(
  geometry: THREE.BufferGeometry,
  yaw: number,
  x: number,
  y: number,
  s: number,
  anchor: number,
) {
  geometry.rotateY(yaw)
  geometry.translate(x, y, anchor - s)
  return geometry
}

const windowTone = '#2d3236'

export function houseParts(house: House, anchor: number) {
  const parts: THREE.BufferGeometry[] = []
  const { width, depth, height, base, yaw, x, s } = house
  const body = height - (house.tower ? 2.6 : 0)
  const plinth = base - house.footing
  if (plinth > 0.35)
    parts.push(
      placed(
        painted(new THREE.BoxGeometry(width * 1.04, plinth, depth * 1.04), shoreLayout.plinth),
        yaw,
        x,
        house.footing + plinth / 2,
        s,
        anchor,
      ),
    )
  parts.push(
    placed(
      painted(new THREE.BoxGeometry(width, body, depth), house.wall),
      yaw,
      x,
      base + body / 2,
      s,
      anchor,
    ),
  )
  if (house.tower) {
    parts.push(
      placed(
        painted(new THREE.BoxGeometry(width * 0.8, 2, depth * 0.8), '#5b5650'),
        yaw,
        x,
        base + body + 1,
        s,
        anchor,
      ),
      placed(
        painted(new THREE.ConeGeometry(width * 0.62, 3.4, 4, 1).rotateY(Math.PI / 4), house.roof),
        yaw,
        x,
        base + height + 1.6,
        s,
        anchor,
      ),
    )
  } else {
    const rise = Math.min(width, depth) * 0.42
    const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4)
    roof.scale(width * 1.12, rise, depth * 1.12)
    parts.push(placed(painted(roof, house.roof), yaw, x, base + body + rise / 2, s, anchor))
  }
  const floors = Math.max(1, Math.floor((body - 0.6) / 2.8))
  for (let floor = 0; floor < floors; floor++) {
    const level = base + 1.6 + floor * 2.8
    for (const face of [-1, 1]) {
      const pane = painted(new THREE.PlaneGeometry(width * 0.6, 1.1), windowTone)
      if (face < 0) pane.rotateY(Math.PI)
      pane.translate(0, 0, (face * depth) / 2 + face * 0.02)
      parts.push(placed(pane, yaw, x, level, s, anchor))
    }
  }
  return parts
}

function boatParts(boat: Boat, anchor: number) {
  const { length, yaw, x, s } = boat
  const beam = length * 0.34
  const outline = new THREE.Shape()
  outline.moveTo(-length / 2, -beam / 2)
  outline.lineTo(length * 0.2, -beam / 2)
  outline.quadraticCurveTo(length * 0.45, -beam * 0.3, length / 2, 0)
  outline.quadraticCurveTo(length * 0.45, beam * 0.3, length * 0.2, beam / 2)
  outline.lineTo(-length / 2, beam / 2)
  outline.closePath()
  const hull = new THREE.ExtrudeGeometry(outline, {
    depth: 0.9,
    bevelEnabled: false,
    curveSegments: 3,
  })
  hull.rotateX(-Math.PI / 2)
  const parts = [placed(painted(hull, boat.hull), yaw, x, -0.35, s, anchor)]
  const deck = new THREE.BoxGeometry(length * 0.35, 0.6, beam * 0.6)
  deck.translate(-length * 0.1, 0.8, 0)
  parts.push(placed(painted(deck, '#d9d3c4'), yaw, x, 0, s, anchor))
  if (!boat.sail) return parts
  const mast = length * 1.25
  const pole = new THREE.CylinderGeometry(0.06, 0.08, mast, 5)
  pole.translate(0, 0.55 + mast / 2, 0)
  parts.push(placed(painted(pole, '#cfcfcf'), yaw, x, 0, s, anchor))
  const sail = new THREE.BufferGeometry()
  const foot = 1.1
  const head = 0.55 + mast * 0.95
  const reachBack = -length * 0.42
  const vertices = [
    0,
    foot,
    0.03,
    reachBack,
    foot,
    0.03,
    0,
    head,
    0.03,
    0,
    foot,
    -0.03,
    0,
    head,
    -0.03,
    reachBack,
    foot,
    -0.03,
  ]
  sail.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  parts.push(placed(painted(sail, '#fbfaf5'), yaw, x, 0, s, anchor))
  const jib = new THREE.BufferGeometry()
  const bow = length * 0.45
  jib.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.05,
        foot,
        0.02,
        0.05,
        head * 0.85,
        0.02,
        bow,
        foot - 0.2,
        0.02,
        0.05,
        foot,
        -0.02,
        bow,
        foot - 0.2,
        -0.02,
        0.05,
        head * 0.85,
        -0.02,
      ],
      3,
    ),
  )
  parts.push(placed(painted(jib, '#f4f2ea'), yaw, x, 0, s, anchor))
  return parts
}

export function shoreGeometry(houses: readonly House[], boats: readonly Boat[], anchor: number) {
  return finished(shoreSteps(houses, boats, anchor))
}

export function* shoreSteps(
  houses: readonly House[],
  boats: readonly Boat[],
  anchor: number,
): Steps<THREE.BufferGeometry | null> {
  const parts: THREE.BufferGeometry[] = []
  for (const house of houses) {
    yield
    parts.push(...houseParts(house, anchor))
  }
  for (const boat of boats) {
    yield
    parts.push(...boatParts(boat, anchor))
  }
  if (!parts.length) return null
  yield
  const merged = yield* mergeSteps(parts)
  for (const part of parts) part.dispose()
  return merged
}

export const houseSolidity = { wall: 0.6, inset: 0.3, pitch: 1, plinth: 1.04 }

export function shoreSolids(houses: readonly House[], boats: readonly Boat[]): Trunk[] {
  const solids: Trunk[] = []
  const { wall, inset, pitch, plinth } = houseSolidity
  for (const house of houses) {
    const long = Math.max(house.width, house.depth)
    const short = Math.min(house.width, house.depth)
    const along = house.width >= house.depth ? 0 : Math.PI / 2
    const ax = Math.cos(house.yaw + along)
    const as = Math.sin(house.yaw + along)
    const reach = (long - short) / 2
    const top = house.base + house.height
    for (const offset of [-reach, 0, reach])
      solids.push({
        x: house.x + ax * offset,
        s: house.s + as * offset,
        radius: short / 2 + 0.3,
        top,
        material: 'masonry',
      })
    const wx = Math.cos(house.yaw)
    const ws = Math.sin(house.yaw)
    const halfWidth = (house.width * plinth) / 2 - inset
    const halfDepth = (house.depth * plinth) / 2 - inset
    const place = (u: number, v: number) =>
      solids.push({
        x: house.x + wx * u + ws * v,
        s: house.s + ws * u - wx * v,
        radius: wall,
        top,
        material: 'masonry',
      })
    const across = Math.max(1, Math.ceil((halfWidth * 2) / pitch))
    const deep = Math.max(1, Math.ceil((halfDepth * 2) / pitch))
    for (let step = 0; step <= across; step++) {
      const u = -halfWidth + (step / across) * halfWidth * 2
      place(u, -halfDepth)
      place(u, halfDepth)
    }
    for (let step = 1; step < deep; step++) {
      const v = -halfDepth + (step / deep) * halfDepth * 2
      place(-halfWidth, v)
      place(halfWidth, v)
    }
  }
  for (const boat of boats)
    solids.push({ x: boat.x, s: boat.s, radius: boat.length * 0.3, top: 1.2, material: 'metal' })
  return solids
}

let material: THREE.MeshStandardMaterial | null = null

export function shoreMaterial() {
  material ??= new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  })
  return material
}
