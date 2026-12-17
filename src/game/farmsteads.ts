import * as THREE from 'three'
import type { Trunk } from './collision'
import { ClutterKit, clutterHash as hash } from './fences'
import { garageClearing } from './garages'
import { landmarksBetween } from './landmarks'
import type { Landscape } from './landscapes'
import { roadPoint } from './road'
import { waterfallClearing, waterfallsNear } from './waterfalls'
import { woodlandCoverage } from './woodland'
import { type Season, shoreHeight, type World } from './world'

export const farmLayout = {
  stretch: 1100,
  nearest: 40,
  farthest: 115,
  attempts: 8,
  spread: 2.8,
  woods: 0.45,
  landmark: 55,
  reach: 30,
  sink: 0.35,
  eave: 0.35,
  roof: 0.14,
  chimney: { width: 0.55, above: 0.9, inset: 1 },
  tractor: 0.55,
  trailer: 0.45,
  hitched: 0.6,
  car: 0.7,
  silo: 0.3,
  hay: 0.45,
  bales: [3, 8],
} as const

export const farmShare: Record<Landscape, number> = {
  highlands: 0.6,
  alpine: 0.5,
  desert: 0.1,
  forest: 0.4,
  canyon: 0.12,
  fjord: 0.55,
  jungle: 0.25,
}

export const chimneyShare: Record<Season, number> = { summer: 0.35, autumn: 0.75, winter: 0.95 }

type Tone = readonly number[]

interface FarmLook {
  walls: readonly Tone[]
  roofs: readonly Tone[]
  barns: readonly Tone[]
  barnRoofs: readonly Tone[]
  pitch: number
}

const stone: Tone = [0.24, 0.23, 0.21]
const trim: Tone = [0.62, 0.61, 0.57]
const glass: Tone = [0.04, 0.05, 0.06]
const door: Tone = [0.14, 0.1, 0.07]
const tyre: Tone = [0.03, 0.03, 0.03]
const steel: Tone = [0.08, 0.08, 0.085]
const straw: Tone = [0.5, 0.41, 0.21]

export const farmLooks: Record<Landscape, FarmLook> = {
  highlands: {
    walls: [
      [0.7, 0.69, 0.64],
      [0.36, 0.35, 0.32],
      [0.62, 0.6, 0.55],
    ],
    roofs: [
      [0.12, 0.13, 0.14],
      [0.16, 0.16, 0.17],
    ],
    barns: [
      [0.33, 0.34, 0.33],
      [0.09, 0.16, 0.1],
      [0.3, 0.14, 0.07],
    ],
    barnRoofs: [
      [0.25, 0.26, 0.26],
      [0.28, 0.12, 0.06],
    ],
    pitch: 0.8,
  },
  alpine: {
    walls: [
      [0.68, 0.66, 0.6],
      [0.25, 0.15, 0.08],
    ],
    roofs: [
      [0.16, 0.14, 0.13],
      [0.2, 0.19, 0.18],
    ],
    barns: [
      [0.22, 0.13, 0.07],
      [0.3, 0.2, 0.12],
    ],
    barnRoofs: [
      [0.18, 0.17, 0.16],
      [0.24, 0.23, 0.22],
    ],
    pitch: 0.5,
  },
  desert: {
    walls: [
      [0.55, 0.42, 0.3],
      [0.62, 0.52, 0.4],
    ],
    roofs: [
      [0.35, 0.3, 0.26],
      [0.42, 0.42, 0.41],
    ],
    barns: [
      [0.4, 0.41, 0.4],
      [0.35, 0.18, 0.09],
    ],
    barnRoofs: [
      [0.42, 0.42, 0.41],
      [0.33, 0.17, 0.08],
    ],
    pitch: 0.28,
  },
  forest: {
    walls: [
      [0.3, 0.2, 0.12],
      [0.7, 0.69, 0.64],
      [0.38, 0.08, 0.05],
    ],
    roofs: [
      [0.14, 0.12, 0.11],
      [0.24, 0.08, 0.05],
    ],
    barns: [
      [0.38, 0.08, 0.05],
      [0.3, 0.28, 0.25],
    ],
    barnRoofs: [
      [0.2, 0.2, 0.2],
      [0.14, 0.13, 0.12],
    ],
    pitch: 0.85,
  },
  canyon: {
    walls: [
      [0.5, 0.36, 0.25],
      [0.32, 0.23, 0.15],
    ],
    roofs: [
      [0.38, 0.38, 0.37],
      [0.3, 0.15, 0.08],
    ],
    barns: [
      [0.32, 0.22, 0.14],
      [0.38, 0.39, 0.38],
    ],
    barnRoofs: [
      [0.36, 0.36, 0.35],
      [0.3, 0.15, 0.07],
    ],
    pitch: 0.35,
  },
  fjord: {
    walls: [
      [0.42, 0.08, 0.05],
      [0.72, 0.72, 0.68],
      [0.55, 0.38, 0.12],
    ],
    roofs: [
      [0.1, 0.1, 0.11],
      [0.18, 0.17, 0.16],
    ],
    barns: [
      [0.4, 0.07, 0.05],
      [0.36, 0.08, 0.06],
    ],
    barnRoofs: [
      [0.12, 0.12, 0.12],
      [0.2, 0.2, 0.2],
    ],
    pitch: 0.9,
  },
  jungle: {
    walls: [
      [0.55, 0.5, 0.4],
      [0.3, 0.4, 0.3],
    ],
    roofs: [
      [0.32, 0.15, 0.07],
      [0.4, 0.41, 0.4],
    ],
    barns: [
      [0.28, 0.2, 0.12],
      [0.24, 0.18, 0.11],
    ],
    barnRoofs: [
      [0.32, 0.15, 0.07],
      [0.36, 0.2, 0.1],
    ],
    pitch: 0.45,
  },
}

export const machineTones: Record<'tractors' | 'trailers' | 'rims', readonly Tone[]> = {
  tractors: [
    [0.06, 0.22, 0.06],
    [0.45, 0.04, 0.03],
    [0.04, 0.12, 0.38],
    [0.6, 0.22, 0.03],
    [0.32, 0.3, 0.27],
  ],
  trailers: [
    [0.4, 0.06, 0.04],
    [0.1, 0.2, 0.1],
    [0.38, 0.39, 0.38],
    [0.08, 0.14, 0.32],
  ],
  rims: [
    [0.55, 0.45, 0.08],
    [0.5, 0.05, 0.03],
    [0.6, 0.6, 0.58],
  ],
} as const

export type BuildingKind = 'house' | 'barn' | 'hay'

export interface Building {
  kind: BuildingKind
  x: number
  z: number
  yaw: number
  length: number
  width: number
  wall: number
  rise: number
  walls: Tone
  roof: Tone
  floor: number
  base: number
}

export type MachineKind = 'tractor' | 'trailer'

export interface Machine {
  kind: MachineKind
  x: number
  y: number
  s: number
  yaw: number
  pitch: number
  roll: number
  tone: Tone
  rim: Tone
  loaded: boolean
  hitched: boolean
}

export interface Bale {
  x: number
  y: number
  s: number
  yaw: number
  wrap: Tone
}

export interface Silo {
  x: number
  z: number
  radius: number
  height: number
  base: number
  tone: Tone
}

export interface Farmstead {
  index: number
  side: 1 | -1
  x: number
  s: number
  yaw: number
  radius: number
  buildings: Building[]
  silo: Silo | null
  bales: Bale[]
  machines: Machine[]
  chimney: { x: number; y: number; s: number }
  smoke: number
  yard: { x: number; s: number; yaw: number; roll: number } | null
}

export const machineSize: Record<MachineKind, { length: number; width: number }> = {
  tractor: { length: 3.8, width: 2.1 },
  trailer: { length: 5.6, width: 2.1 },
}

export function pickTone<T>(list: readonly T[], roll: number) {
  return list[Math.min(list.length - 1, Math.floor(roll * list.length))] as T
}

export function framePoint(x: number, s: number, yaw: number, lx: number, lz: number) {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return { x: x + cos * lx + sin * lz, s: s + sin * lx - cos * lz }
}

function localPoint(building: Pick<Building, 'x' | 'z' | 'yaw'>, bx: number, bz: number) {
  const cos = Math.cos(building.yaw)
  const sin = Math.sin(building.yaw)
  return { lx: building.x + cos * bx + sin * bz, lz: building.z - sin * bx + cos * bz }
}

export function machinePose(world: World, kind: MachineKind, x: number, s: number, yaw: number) {
  const { length, width } = machineSize[kind]
  const at = (along: number, across: number) => {
    const point = framePoint(x, s, yaw, across, -along)
    return world.height(point.x, point.s)
  }
  const front = (at(length * 0.36, -width * 0.4) + at(length * 0.36, width * 0.4)) / 2
  const back = (at(-length * 0.36, -width * 0.4) + at(-length * 0.36, width * 0.4)) / 2
  const left = (at(length * 0.36, -width * 0.4) + at(-length * 0.36, -width * 0.4)) / 2
  const right = (at(length * 0.36, width * 0.4) + at(-length * 0.36, width * 0.4)) / 2
  return {
    y: (front + back) / 2,
    pitch: Math.atan2(front - back, length * 0.72),
    roll: Math.atan2(right - left, width * 0.8),
    spread: Math.max(Math.abs(front - back), Math.abs(right - left)),
  }
}

function placeMachine(
  world: World,
  kind: MachineKind,
  x: number,
  s: number,
  yaw: number,
  roll: number,
  extra: Partial<Pick<Machine, 'loaded' | 'hitched'>> = {},
): Machine | null {
  const pose = machinePose(world, kind, x, s, yaw)
  if (pose.spread > 0.9 || pose.y < shoreHeight + 0.3) return null
  return {
    kind,
    x,
    s,
    yaw,
    y: pose.y,
    pitch: pose.pitch,
    roll: pose.roll,
    tone: pickTone(kind === 'tractor' ? machineTones.tractors : machineTones.trailers, roll),
    rim: pickTone(machineTones.rims, (roll * 7.31) % 1),
    loaded: extra.loaded ?? false,
    hitched: extra.hitched ?? false,
  }
}

function settle(world: World, farm: { x: number; s: number; yaw: number }, building: Building) {
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  const reachX = building.length / 2 + 0.4
  const reachZ = building.width / 2 + 0.4
  for (const [bx, bz] of [
    [-reachX, -reachZ],
    [reachX, -reachZ],
    [-reachX, reachZ],
    [reachX, reachZ],
    [0, 0],
  ] as const) {
    const { lx, lz } = localPoint(building, bx, bz)
    const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
    const ground = world.height(point.x, point.s)
    low = Math.min(low, ground)
    high = Math.max(high, ground)
  }
  building.floor = high + 0.08
  building.base = low - farmLayout.sink
  return high - low
}

let cached: { key: string; farms: Map<number, Farmstead | null> } | null = null

export function farmstead(world: World, index: number): Farmstead | null {
  const key = world.course
  if (cached?.key !== key) cached = { key, farms: new Map() }
  const known = cached.farms.get(index)
  if (known !== undefined) return known
  const found = planFarmstead(world, index)
  if (cached.farms.size > 256) cached.farms.clear()
  cached.farms.set(index, found)
  return found
}

function planFarmstead(world: World, index: number): Farmstead | null {
  const { seed, landscape } = world.settings
  if (index < 0 || hash(seed, index, 1) >= farmShare[landscape]) return null
  const look = farmLooks[landscape]
  const { stretch, nearest, farthest } = farmLayout
  for (let attempt = 0; attempt < farmLayout.attempts; attempt++) {
    const roll = (salt: number) => hash(seed, index, attempt, salt)
    const s = (index + 0.15 + roll(3) * 0.7) * stretch
    const side: 1 | -1 = roll(5) < 0.5 ? -1 : 1
    const across = nearest + roll(7) ** 1.3 * (farthest - nearest) + world.roadway.widening
    const road = world.road(s)
    const centre = roadPoint(road, s, side * across)
    const yaw = road.yaw + (side * Math.PI) / 2 + (roll(11) - 0.5) * 0.7
    const farm = { x: centre.x, s: centre.s, yaw }
    if (woodlandCoverage(centre.x, centre.s, seed, landscape) > farmLayout.woods) continue
    if (garageClearing(world, centre.x, centre.s)) continue
    const falls = waterfallsNear(world, centre.s)
    if (waterfallClearing(falls, centre.x, centre.s)) continue
    const houseLength = 8 + roll(13) * 3
    const houseWidth = 6 + roll(17) * 1.2
    const twoStorey = roll(19) < 0.7
    const house: Building = {
      kind: 'house',
      x: 0,
      z: 0,
      yaw: (roll(23) - 0.5) * 0.08,
      length: houseLength,
      width: houseWidth,
      wall: twoStorey ? 5 : 2.9,
      rise: (houseWidth / 2) * look.pitch,
      walls: pickTone(look.walls, roll(29)),
      roof: pickTone(look.roofs, roll(31)),
      floor: 0,
      base: 0,
    }
    const barnLength = 12 + roll(37) * 6
    const barnWidth = 8 + roll(41) * 3
    const barnSide = roll(43) < 0.5 ? -1 : 1
    const barnTurn = roll(47) < 0.5 ? 0 : Math.PI / 2
    const barnSpan = barnTurn ? barnWidth : barnLength
    const barn: Building = {
      kind: 'barn',
      x: barnSide * (houseLength / 2 + 5 + roll(53) * 6 + barnSpan / 2),
      z: 3 + roll(59) * 9,
      yaw: barnTurn + (roll(61) - 0.5) * 0.12,
      length: barnLength,
      width: barnWidth,
      wall: 4.4 + roll(67) * 1.6,
      rise: (barnWidth / 2) * Math.max(0.35, look.pitch * 0.8),
      walls: pickTone(look.barns, roll(71)),
      roof: pickTone(look.barnRoofs, roll(73)),
      floor: 0,
      base: 0,
    }
    const buildings = [house, barn]
    if (roll(79) < farmLayout.hay) {
      const hayLength = 8 + roll(83) * 5
      buildings.push({
        kind: 'hay',
        x: -barnSide * (houseLength / 2 + 6 + roll(89) * 4 + hayLength / 2),
        z: 8 + roll(97) * 8,
        yaw: (roll(101) - 0.5) * 0.2,
        length: hayLength,
        width: 5.5,
        wall: 4.2,
        rise: 0.8,
        walls: steel,
        roof: pickTone(look.barnRoofs, roll(103)),
        floor: 0,
        base: 0,
      })
    }
    let steep = false
    for (const building of buildings)
      if (settle(world, farm, building) > farmLayout.spread) steep = true
    if (steep || house.floor < shoreHeight + 0.8) continue
    if (
      landmarksBetween(world, centre.s - 300, centre.s + 300).some(
        (landmark) =>
          Math.hypot(landmark.x - centre.x, landmark.s - centre.s) < farmLayout.landmark,
      )
    )
      continue
    const radius =
      Math.max(
        ...buildings.map(
          (building) => Math.hypot(building.x, building.z) + building.length / 2 + 2,
        ),
      ) + 4
    const chimneyAt = localPoint(house, (house.length / 2 - farmLayout.chimney.inset) * side, 0)
    const chimneyPoint = framePoint(farm.x, farm.s, farm.yaw, chimneyAt.lx, chimneyAt.lz)
    let silo: Silo | null = null
    if (landscape !== 'jungle' && roll(107) < farmLayout.silo) {
      const at = localPoint(barn, (barn.length / 2 + 3) * (roll(109) < 0.5 ? -1 : 1), 2)
      const point = framePoint(farm.x, farm.s, farm.yaw, at.lx, at.lz)
      const ground = world.height(point.x, point.s)
      silo = {
        x: at.lx,
        z: at.lz,
        radius: 1.8 + roll(113) * 0.8,
        height: 9 + roll(127) * 5,
        base: ground - farmLayout.sink,
        tone: roll(131) < 0.5 ? [0.5, 0.5, 0.48] : [0.42, 0.4, 0.36],
      }
    }
    const bales: Bale[] = []
    const [fewest, most] = farmLayout.bales
    const count = fewest + Math.floor(roll(137) * (most - fewest + 1))
    const wrap = roll(139) < 0.45 ? straw : roll(139) < 0.8 ? [0.03, 0.03, 0.035] : [0.12, 0.2, 0.1]
    const row = localPoint(barn, 0, barn.width / 2 + 3)
    for (let bale = 0; bale < count; bale++) {
      const lx = row.lx + (bale % 4) * 1.5 - 2.2 + (roll(149 + bale) - 0.5) * 0.4
      const lz = row.lz + Math.floor(bale / 4) * 1.9 + (roll(151 + bale) - 0.5) * 0.5
      const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      bales.push({
        x: point.x,
        s: point.s,
        y: world.height(point.x, point.s),
        yaw: farm.yaw + (roll(157 + bale) - 0.5) * 0.5,
        wrap,
      })
    }
    const machines: Machine[] = []
    if (roll(163) < farmLayout.tractor) {
      const afield = roll(167) < 0.5
      const lx = afield
        ? (roll(173) < 0.5 ? -1 : 1) * (18 + roll(179) * 22)
        : barn.x + (roll(181) - 0.5) * barnSpan * 0.6
      const lz = afield ? 22 + roll(191) * 20 : barn.z - barn.width / 2 - 4 - roll(193) * 2
      const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      const turn = farm.yaw + (afield ? roll(197) * Math.PI * 2 : (roll(199) - 0.5) * 0.9)
      const tractor = placeMachine(world, 'tractor', point.x, point.s, turn, roll(211))
      if (tractor) {
        machines.push(tractor)
        if (afield && roll(223) < farmLayout.hitched) {
          const bend = turn + (roll(227) - 0.5) * 0.5
          const hitch = framePoint(tractor.x, tractor.s, turn, 0, 1.6)
          const behind = framePoint(hitch.x, hitch.s, bend, 0, 3.4)
          const trailer = placeMachine(world, 'trailer', behind.x, behind.s, bend, roll(229), {
            loaded: roll(233) < 0.5,
            hitched: true,
          })
          if (trailer) machines.push(trailer)
        }
      }
    }
    if (machines.length < 2 && roll(239) < farmLayout.trailer) {
      const at = localPoint(barn, (roll(241) - 0.5) * barn.length * 0.5, -barn.width / 2 - 5)
      const point = framePoint(farm.x, farm.s, farm.yaw, at.lx, at.lz)
      const trailer = placeMachine(
        world,
        'trailer',
        point.x,
        point.s,
        farm.yaw + barn.yaw + Math.PI / 2 + (roll(251) - 0.5) * 0.6,
        roll(257),
        { loaded: roll(263) < 0.3 },
      )
      if (trailer) machines.push(trailer)
    }
    let yard: Farmstead['yard'] = null
    if (roll(269) < farmLayout.car) {
      const lx = -barnSide * (house.length / 2 + 2.4 + roll(271) * 2)
      const lz = -house.width / 2 - 3 - roll(277) * 3
      const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      yard = {
        x: point.x,
        s: point.s,
        yaw: farm.yaw + (roll(281) < 0.5 ? 0 : Math.PI) + (roll(283) - 0.5) * 0.5,
        roll: roll(287),
      }
    }
    return {
      index,
      side,
      x: farm.x,
      s: farm.s,
      yaw,
      radius,
      buildings,
      silo,
      bales,
      machines,
      chimney: {
        x: chimneyPoint.x,
        s: chimneyPoint.s,
        y: house.floor + house.wall + house.rise + farmLayout.chimney.above,
      },
      smoke: roll(293),
      yard,
    }
  }
  return null
}

export function farmsteadsBetween(world: World, from: number, to: number) {
  const list: Farmstead[] = []
  const { stretch } = farmLayout
  for (let index = Math.floor(from / stretch); index <= Math.floor(to / stretch); index++) {
    const farm = farmstead(world, index)
    if (farm && farm.s >= from && farm.s < to) list.push(farm)
  }
  return list
}

export function farmClearing(world: World, x: number, s: number, margin = 0) {
  const { stretch } = farmLayout
  const index = Math.floor(s / stretch)
  for (let near = index - 1; near <= index + 1; near++) {
    const farm = farmstead(world, near)
    if (!farm) continue
    const reach = farm.radius + margin
    if (Math.abs(farm.s - s) > reach || Math.abs(farm.x - x) > reach) continue
    if (Math.hypot(farm.x - x, farm.s - s) < reach) return true
    for (const machine of farm.machines)
      if (Math.hypot(machine.x - x, machine.s - s) < 4 + margin) return true
  }
  return false
}

export function chimneySmokes(farm: Farmstead, season: Season) {
  return farm.smoke < chimneyShare[season]
}

const frame = new THREE.Matrix4()
const piece = new THREE.Matrix4()
const step = new THREE.Matrix4()

function scaled(tone: Tone, amount: number): Tone {
  return tone.map((value) => value * amount)
}

function polygon(sides: number, radius: number) {
  return Array.from({ length: sides }, (_, index) => {
    const angle = (index / sides) * Math.PI * 2
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  })
}

function at(base: THREE.Matrix4, x: number, y: number, z: number) {
  return piece.copy(base).multiply(step.makeTranslation(x, y, z))
}

function roofPlanes(kit: ClutterKit, base: THREE.Matrix4, building: Building, top: number) {
  const { length, width, rise, roof } = building
  const eave = farmLayout.eave
  const thick = farmLayout.roof
  const angle = Math.atan2(rise, width / 2)
  const slope = Math.hypot(width / 2, rise) + eave
  for (const side of [-1, 1]) {
    const z =
      side * (width / 4 + (Math.cos(angle) * eave) / 2) + side * Math.sin(angle) * thick * 0.5
    const y = top + rise / 2 - (Math.sin(angle) * eave) / 2 + Math.cos(angle) * thick * 0.5
    at(base, 0, y, z).multiply(step.makeRotationX(side * angle))
    kit.box(piece, length + eave * 2, thick, slope, roof)
  }
  kit.box(at(base, 0, top + rise + thick * 0.6, 0), length + eave * 2, 0.12, 0.3, scaled(roof, 0.8))
}

function windows(kit: ClutterKit, base: THREE.Matrix4, building: Building, face: number) {
  const { length, width, wall, floor } = building
  const columns = Math.max(2, Math.floor(length / 2.7))
  const rows = wall > 4 ? [1.45, 3.6] : [1.45]
  const z = face * (width / 2 + 0.02)
  const middle = Math.floor(columns / 2)
  for (let column = 0; column < columns; column++) {
    const x = -length / 2 + ((column + 0.5) * length) / columns
    for (const [row, rise] of rows.entries()) {
      if (face < 0 && row === 0 && column === middle) {
        kit.box(at(base, x, floor + 1.05, z), 1, 2.1, 0.08, door)
        continue
      }
      if (face > 0 && row === 0 && column % 2) continue
      kit.box(at(base, x, floor + rise, z - face * 0.01), 1.02, 1.22, 0.05, trim)
      kit.box(at(base, x, floor + rise, z + face * 0.015), 0.82, 1.02, 0.05, glass)
    }
  }
}

function shell(kit: ClutterKit, base: THREE.Matrix4, building: Building) {
  const { length, width, wall, floor, walls } = building
  const plinth = floor - building.base + 0.2
  kit.box(at(base, 0, building.base + plinth / 2, 0), length + 0.12, plinth, width + 0.12, stone)
  kit.box(at(base, 0, floor + wall / 2, 0), length, wall, width, walls)
  at(base, 0, floor + wall, 0).multiply(step.makeRotationY(Math.PI / 2))
  kit.slab(
    piece,
    [
      [-width / 2, 0],
      [width / 2, 0],
      [0, building.rise],
    ],
    length,
    walls,
  )
  roofPlanes(kit, base, building, floor + wall)
}

function house(kit: ClutterKit, base: THREE.Matrix4, building: Building, side: number) {
  shell(kit, base, building)
  windows(kit, base, building, -1)
  windows(kit, base, building, 1)
  const { length, wall, rise, floor } = building
  const { width: size, above, inset } = farmLayout.chimney
  const height = rise + above + 0.6
  const x = side * (length / 2 - inset)
  kit.box(at(base, x, floor + wall + rise + above - height / 2, 0), size, height, size, stone)
  kit.box(at(base, x, floor + wall + rise + above + 0.06, 0), size + 0.14, 0.12, size + 0.14, stone)
}

function barn(kit: ClutterKit, base: THREE.Matrix4, building: Building) {
  shell(kit, base, building)
  const { length, width, wall, floor, walls } = building
  const batten = scaled(walls, 0.72)
  for (const face of [-1, 1])
    for (let x = -length / 2 + 0.6; x < length / 2 - 0.3; x += 1.25)
      kit.box(
        at(base, x, floor + wall / 2, face * (width / 2 + 0.025)),
        0.07,
        wall - 0.1,
        0.05,
        batten,
      )
  const doorTone = scaled(walls, 0.45)
  const high = Math.min(wall - 0.5, 3.9)
  kit.box(
    at(base, length / 2 + 0.03, floor + high / 2, 0),
    0.08,
    high,
    Math.min(4, width - 2),
    doorTone,
  )
  kit.box(at(base, 0, floor + 1.1, -width / 2 - 0.03), 1.2, 2.2, 0.08, doorTone)
}

function hayShed(kit: ClutterKit, base: THREE.Matrix4, building: Building) {
  const { length, width, wall, floor, roof } = building
  const posts = Math.max(2, Math.round(length / 4))
  for (let index = 0; index <= posts; index++) {
    const x = -length / 2 + (index * length) / posts
    for (const z of [-width / 2, width / 2]) {
      const tall = wall + (z > 0 ? 0 : building.rise) - building.base + floor
      kit.box(at(base, x, building.base + tall / 2, z), 0.2, tall, 0.2, steel)
    }
  }
  const angle = Math.atan2(building.rise, width)
  at(base, 0, floor + wall + building.rise / 2 + 0.08, 0).multiply(step.makeRotationX(angle))
  kit.box(piece, length + 0.6, 0.1, Math.hypot(width, building.rise) + 0.6, roof)
  const fill = wall * 0.6
  kit.box(at(base, 0, floor + fill / 2, 0.3), length - 0.8, fill, width - 1.4, straw)
}

export function machineFrame(machine: Machine, anchor: number, target = frame) {
  target.makeRotationY(machine.yaw)
  target.multiply(step.makeRotationX(machine.pitch))
  target.multiply(step.makeRotationZ(machine.roll))
  target.setPosition(machine.x, machine.y, anchor - machine.s)
  return target
}

function wheel(
  kit: ClutterKit,
  base: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  rim: Tone,
) {
  at(base, x, y, z).multiply(step.makeRotationY(Math.PI / 2))
  kit.slab(piece, polygon(12, radius), width, tyre)
  at(base, x, y, z).multiply(step.makeRotationY(Math.PI / 2))
  kit.slab(piece, polygon(8, radius * 0.55), width + 0.03, rim)
}

function tractor(kit: ClutterKit, base: THREE.Matrix4, machine: Machine) {
  const body = machine.tone
  for (const side of [-1, 1]) {
    wheel(kit, base, side * 0.82, 0.78, 0.55, 0.78, 0.45, machine.rim)
    wheel(kit, base, side * 0.72, 0.46, -1.45, 0.46, 0.3, machine.rim)
    kit.box(at(base, side * 0.82, 1.62, 0.55), 0.52, 0.06, 1.5, body)
    for (const z of [1, -0.1]) kit.box(at(base, side * 0.62, 2.15, z), 0.07, 1.45, 0.07, steel)
    kit.box(at(base, side * 0.63, 2.1, 0.45), 0.03, 1.05, 1, glass)
  }
  kit.box(at(base, 0, 0.85, -0.5), 0.62, 0.5, 2.7, steel)
  kit.box(at(base, 0, 1.38, -1.05), 0.78, 0.72, 1.7, body)
  kit.box(at(base, 0, 1.2, 0.45), 1.2, 0.5, 1.2, body)
  kit.box(at(base, 0, 2.9, 0.45), 1.45, 0.1, 1.45, body)
  kit.box(at(base, 0, 2.1, -0.12), 1.2, 1.05, 0.03, glass)
  kit.box(at(base, 0, 2.1, 1.0), 1.2, 1.05, 0.03, glass)
  kit.box(at(base, 0.28, 2.0, -1.6), 0.08, 0.9, 0.08, steel)
}

function trailer(kit: ClutterKit, base: THREE.Matrix4, machine: Machine) {
  const body = machine.tone
  for (const side of [-1, 1]) {
    for (const z of [-0.25, 0.85]) wheel(kit, base, side * 0.92, 0.42, z, 0.42, 0.3, machine.rim)
    kit.box(at(base, side * 1, 1.42, 0.3), 0.05, 0.55, 4.2, body)
  }
  kit.box(at(base, 0, 1.05, 0.3), 2, 0.14, 4.2, scaled(body, 0.7))
  for (const z of [-1.8, 2.4]) kit.box(at(base, 0, 1.42, z), 2, 0.55, 0.05, body)
  at(base, 0, 0.78, -2.6).multiply(step.makeRotationX(machine.hitched ? -0.05 : 0.22))
  kit.box(piece, 0.12, 0.12, 1.7, steel)
  if (!machine.hitched) kit.box(at(base, 0, 0.32, -3), 0.08, 0.64, 0.08, steel)
  if (machine.loaded) kit.box(at(base, 0, 1.6, 0.3), 1.86, 0.9, 4, straw)
}

export function machineGeometry(kit: ClutterKit, machine: Machine, anchor: number) {
  const base = machineFrame(machine, anchor, new THREE.Matrix4())
  if (machine.kind === 'tractor') tractor(kit, base, machine)
  else trailer(kit, base, machine)
}

export function farmGeometry(kit: ClutterKit, farm: Farmstead, anchor: number) {
  const origin = new THREE.Matrix4().makeRotationY(farm.yaw)
  origin.setPosition(farm.x, 0, anchor - farm.s)
  const base = new THREE.Matrix4()
  for (const building of farm.buildings) {
    base
      .copy(origin)
      .multiply(step.makeTranslation(building.x, 0, building.z))
      .multiply(piece.makeRotationY(building.yaw))
    if (building.kind === 'house') house(kit, base, building, farm.side)
    else if (building.kind === 'barn') barn(kit, base, building)
    else hayShed(kit, base, building)
  }
  if (farm.silo) {
    const { x, z, radius, height, base: foot, tone } = farm.silo
    at(origin, x, foot + height / 2, z).multiply(step.makeRotationX(-Math.PI / 2))
    kit.slab(piece, polygon(14, radius), height, tone)
    at(origin, x, foot + height + 0.3, z).multiply(step.makeRotationX(-Math.PI / 2))
    kit.slab(piece, polygon(14, radius * 0.7), 0.6, scaled(tone, 0.85))
  }
  for (const bale of farm.bales) {
    const place = new THREE.Matrix4().makeRotationY(bale.yaw)
    place.setPosition(bale.x, bale.y + 0.7, anchor - bale.s)
    kit.slab(place, polygon(12, 0.72), 1.2, bale.wrap, scaled(bale.wrap, 1.15))
  }
  for (const machine of farm.machines) machineGeometry(kit, machine, anchor)
}

export function farmSolids(farm: Farmstead): Trunk[] {
  const solids: Trunk[] = []
  for (const building of farm.buildings) {
    const radius = building.width / 2
    const top = building.floor + building.wall + building.rise
    const count = Math.max(1, Math.ceil(building.length / building.width))
    for (let index = 0; index < count; index++) {
      const bx =
        -building.length / 2 +
        radius +
        (index * (building.length - radius * 2)) / Math.max(1, count - 1)
      const { lx, lz } = localPoint(building, count > 1 ? bx : 0, 0)
      const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      solids.push({ x: point.x, s: point.s, radius, top })
    }
  }
  if (farm.silo) {
    const point = framePoint(farm.x, farm.s, farm.yaw, farm.silo.x, farm.silo.z)
    solids.push({
      x: point.x,
      s: point.s,
      radius: farm.silo.radius,
      top: farm.silo.base + farm.silo.height,
    })
  }
  for (const machine of farm.machines) solids.push(...machineSolids(machine))
  return solids
}

export function machineSolids(machine: Machine): Trunk[] {
  const { length } = machineSize[machine.kind]
  return [-1, 1].map((end) => {
    const point = framePoint(machine.x, machine.s, machine.yaw, 0, end * length * 0.25)
    return { x: point.x, s: point.s, radius: 1.05, top: machine.y + 2.6 }
  })
}

export function farmClutter(world: World, start: number, length: number, extra: Machine[] = []) {
  const kit = new ClutterKit()
  const solids: Trunk[] = []
  const farms = farmsteadsBetween(world, start, start + length)
  for (const farm of farms) {
    farmGeometry(kit, farm, start)
    solids.push(...farmSolids(farm))
  }
  for (const machine of extra) {
    machineGeometry(kit, machine, start)
    solids.push(...machineSolids(machine))
  }
  return { geometry: kit.geometry(), solids, farms }
}
