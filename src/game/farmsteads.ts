import * as THREE from 'three'
import type { Trunk } from './collision'
import { ClutterKit, clutterHash as hash } from './fences'
import { keptClear } from './garages'
import { landmarksBetween, prepareLandmarks } from './landmarks'
import type { Landscape } from './landscapes'
import { roadPoint } from './road'
import { finished, remember, type Steps } from './steps'
import { waterfallClearing, waterfallsNear } from './waterfalls'
import { woodlandCoverage } from './woodland'
import { type Season, shoreHeight, type World } from './world'

export const farmLayout = {
  stretch: 1100,
  nearest: 40,
  farthest: 115,
  lookout: 600,
  remembered: 256,
  attempts: 8,
  spread: 2.8,
  woods: 0.45,
  landmark: 55,
  reach: 30,
  sink: 0.35,
  eave: 0.35,
  roof: 0.14,
  chimney: { width: 0.62, above: 0.9, inset: 0.75, cope: 0.12, pot: 0.38 },
  tractor: 0.55,
  trailer: 0.45,
  hitched: 0.6,
  car: 0.7,
  silo: 0.3,
  hay: 0.45,
  bales: [3, 8],
  bale: { rise: 0.66, radius: 0.72 },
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

export type Cladding = 'render' | 'stone' | 'timber' | 'metal'

interface Finish {
  tone: Tone
  cladding: Cladding
}

interface FarmLook {
  walls: readonly Finish[]
  roofs: readonly Tone[]
  barns: readonly Finish[]
  barnRoofs: readonly Tone[]
  pitch: number
}

const stone: Tone = [0.24, 0.23, 0.21]
const trim: Tone = [0.42, 0.41, 0.38]
const dressing: Tone = [0.19, 0.18, 0.16]
const algae: Tone = [0.6, 0.66, 0.52]
const gutter: Tone = [0.045, 0.045, 0.05]
const pot: Tone = [0.4, 0.19, 0.11]
const lichen: Tone = [0.15, 0.16, 0.11]
const moss: Tone = [0.11, 0.14, 0.08]
const rust: Tone = [0.27, 0.12, 0.05]
const glass: Tone = [0.04, 0.05, 0.06]
const door: Tone = [0.14, 0.1, 0.07]
const tyre: Tone = [0.03, 0.03, 0.03]
const steel: Tone = [0.08, 0.08, 0.085]
const straw: Tone = [0.5, 0.41, 0.21]

const render = (tone: Tone): Finish => ({ tone, cladding: 'render' })
const stoned = (tone: Tone): Finish => ({ tone, cladding: 'stone' })
const timber = (tone: Tone): Finish => ({ tone, cladding: 'timber' })
const metal = (tone: Tone): Finish => ({ tone, cladding: 'metal' })

const cream: Tone = [0.4, 0.355, 0.27]
const whitewash: Tone = [0.43, 0.415, 0.37]
const greyStone: Tone = [0.23, 0.22, 0.2]
const ochre: Tone = [0.42, 0.31, 0.17]

export const farmLooks: Record<Landscape, FarmLook> = {
  highlands: {
    walls: [
      render(cream),
      render(cream),
      render(whitewash),
      render(whitewash),
      stoned(greyStone),
      stoned([0.27, 0.25, 0.22]),
      render(ochre),
    ],
    roofs: [
      [0.075, 0.082, 0.092],
      [0.095, 0.098, 0.105],
      [0.085, 0.085, 0.088],
    ],
    barns: [
      metal([0.25, 0.255, 0.25]),
      metal([0.22, 0.11, 0.06]),
      metal([0.11, 0.155, 0.115]),
      timber([0.2, 0.15, 0.1]),
    ],
    barnRoofs: [
      [0.18, 0.185, 0.185],
      [0.19, 0.095, 0.05],
    ],
    pitch: 0.8,
  },
  alpine: {
    walls: [render([0.58, 0.56, 0.5]), timber([0.25, 0.15, 0.08]), stoned([0.33, 0.31, 0.28])],
    roofs: [
      [0.16, 0.14, 0.13],
      [0.2, 0.19, 0.18],
    ],
    barns: [timber([0.22, 0.13, 0.07]), timber([0.3, 0.2, 0.12])],
    barnRoofs: [
      [0.18, 0.17, 0.16],
      [0.24, 0.23, 0.22],
    ],
    pitch: 0.5,
  },
  desert: {
    walls: [render([0.55, 0.42, 0.3]), render([0.6, 0.5, 0.38])],
    roofs: [
      [0.35, 0.3, 0.26],
      [0.42, 0.42, 0.41],
    ],
    barns: [metal([0.4, 0.41, 0.4]), metal([0.35, 0.18, 0.09])],
    barnRoofs: [
      [0.42, 0.42, 0.41],
      [0.33, 0.17, 0.08],
    ],
    pitch: 0.28,
  },
  forest: {
    walls: [timber([0.3, 0.2, 0.12]), render(whitewash), timber([0.38, 0.08, 0.05])],
    roofs: [
      [0.14, 0.12, 0.11],
      [0.24, 0.08, 0.05],
    ],
    barns: [timber([0.38, 0.08, 0.05]), timber([0.3, 0.28, 0.25])],
    barnRoofs: [
      [0.2, 0.2, 0.2],
      [0.14, 0.13, 0.12],
    ],
    pitch: 0.85,
  },
  canyon: {
    walls: [render([0.5, 0.36, 0.25]), timber([0.32, 0.23, 0.15])],
    roofs: [
      [0.38, 0.38, 0.37],
      [0.3, 0.15, 0.08],
    ],
    barns: [timber([0.32, 0.22, 0.14]), metal([0.38, 0.39, 0.38])],
    barnRoofs: [
      [0.36, 0.36, 0.35],
      [0.3, 0.15, 0.07],
    ],
    pitch: 0.35,
  },
  fjord: {
    walls: [timber([0.42, 0.08, 0.05]), timber(whitewash), timber([0.55, 0.38, 0.12])],
    roofs: [
      [0.1, 0.1, 0.11],
      [0.18, 0.17, 0.16],
    ],
    barns: [timber([0.4, 0.07, 0.05]), timber([0.36, 0.08, 0.06])],
    barnRoofs: [
      [0.12, 0.12, 0.12],
      [0.2, 0.2, 0.2],
    ],
    pitch: 0.9,
  },
  jungle: {
    walls: [render([0.55, 0.5, 0.4]), render([0.3, 0.4, 0.3])],
    roofs: [
      [0.32, 0.15, 0.07],
      [0.4, 0.41, 0.4],
    ],
    barns: [timber([0.28, 0.2, 0.12]), timber([0.24, 0.18, 0.11])],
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

export type BuildingKind = 'house' | 'barn' | 'hay' | 'annex' | 'porch'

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
  cladding: Cladding
  grain: number
  stacks?: number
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
  return remember(cached.farms, index, found, farmLayout.remembered)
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
    if (keptClear(world, centre.x, centre.s)) continue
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
      walls: pickTone(look.walls, roll(29)).tone,
      roof: pickTone(look.roofs, roll(31)),
      floor: 0,
      base: 0,
      cladding: pickTone(look.walls, roll(29)).cladding,
      grain: roll(301),
      stacks: roll(303) < 0.55 ? 2 : 1,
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
      walls: pickTone(look.barns, roll(71)).tone,
      roof: pickTone(look.barnRoofs, roll(73)),
      floor: 0,
      base: 0,
      cladding: pickTone(look.barns, roll(71)).cladding,
      grain: roll(307),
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
        cladding: 'metal',
        grain: roll(311),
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
    const extras: Building[] = []
    const wings = house.wall > 4 ? [roll(313) < 0.55 ? -side : 0, roll(317) < 0.5 ? 1 : 0] : [0, 0]
    if (wings[0]) {
      const length = 2.8 + roll(319) * 1.2
      const at = localPoint(
        house,
        wings[0] * (house.length / 2 + length / 2 - 0.05),
        house.width * 0.12,
      )
      extras.push({
        ...house,
        kind: 'annex',
        x: at.lx,
        z: at.lz,
        yaw: house.yaw + (roll(341) - 0.5) * 0.012,
        length,
        width: house.width * 0.72,
        wall: 2.3,
        rise: house.width * 0.36 * look.pitch * 0.6,
        grain: roll(331),
        stacks: 0,
      })
    }
    if (wings[1]) {
      const at = localPoint(house, doorAt(house), -house.width / 2 - 0.85)
      extras.push({
        ...house,
        kind: 'porch',
        x: at.lx,
        z: at.lz,
        yaw: house.yaw + Math.PI / 2,
        length: 1.8,
        width: 2.3,
        wall: 2.3,
        rise: 0.85,
        grain: roll(337),
        stacks: 0,
      })
    }
    for (const extra of extras) {
      settle(world, farm, extra)
      extra.base = Math.min(extra.base, house.floor - farmLayout.sink)
      extra.floor = house.floor
      if (extra.floor - extra.base < farmLayout.spread + 0.6) buildings.push(extra)
    }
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
        y:
          house.floor +
          house.wall +
          house.rise +
          farmLayout.chimney.above +
          farmLayout.chimney.cope +
          farmLayout.chimney.pot,
      },
      smoke: roll(293),
      yard,
    }
  }
  return null
}

export function farmsAskUntil(to: number) {
  return (Math.floor(to / farmLayout.stretch) + 1) * farmLayout.stretch + farmLayout.lookout
}

export function prepareFarmsteads(world: World, from: number, to: number, deadline: number) {
  const { stretch, lookout } = farmLayout
  const first = Math.floor(from / stretch)
  const last = Math.floor(to / stretch)
  if (!prepareLandmarks(world, first * stretch - lookout, farmsAskUntil(to), deadline)) return false
  for (let index = first; index <= last; index++) {
    if (cached?.key === world.course && cached.farms.has(index)) continue
    farmstead(world, index)
    if (performance.now() >= deadline) return false
  }
  return true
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

type Paint = (point: THREE.Vector3, u: number, v: number, out: number[]) => void

const sheetPoint = new THREE.Vector3()
const sheetWorld = new THREE.Vector3()
const sheetNormal = new THREE.Vector3()
const sheetTurn = new THREE.Matrix3()
const sheetTone = [0, 0, 0]

function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

function speckle(grain: number, x: number, y: number, z: number) {
  return (
    hash(Math.round(grain * 9973), Math.round(x * 20), Math.round(y * 20), Math.round(z * 20)) * 2 -
    1
  )
}

function blend(out: number[], tone: Tone, amount: number) {
  for (let channel = 0; channel < 3; channel++)
    out[channel] =
      (out[channel] ?? 0) + ((tone[channel] ?? 0) - (out[channel] ?? 0)) * Math.min(1, amount)
}

const sheetRows = 5

function* sheetSteps(
  kit: ClutterKit,
  base: THREE.Matrix4,
  origin: THREE.Vector3,
  u: THREE.Vector3,
  v: THREE.Vector3,
  columns: number,
  rows: number,
  paint: Paint,
  taper = false,
): Steps<void> {
  sheetTurn.getNormalMatrix(base)
  sheetNormal.crossVectors(u, v).normalize().applyMatrix3(sheetTurn).normalize()
  const { x: outX, y: outY, z: outZ } = sheetNormal
  const first = kit.positions.length / 3
  for (let row = 0; row <= rows; row++) {
    if (row && row % sheetRows === 0) yield
    const b = row / rows
    for (let column = 0; column <= columns; column++) {
      const a = column / columns
      const spread = taper ? 0.5 + (a - 0.5) * (1 - b) : a
      sheetPoint.copy(origin).addScaledVector(u, spread).addScaledVector(v, b)
      sheetWorld.copy(sheetPoint).applyMatrix4(base)
      kit.positions.push(sheetWorld.x, sheetWorld.y, sheetWorld.z)
      kit.normals.push(outX, outY, outZ)
      paint(sheetPoint, a, b, sheetTone)
      kit.colors.push(sheetTone[0] ?? 0, sheetTone[1] ?? 0, sheetTone[2] ?? 0)
    }
  }
  const width = columns + 1
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const corner = first + row * width + column
      kit.indices.push(
        corner,
        corner + 1,
        corner + width + 1,
        corner,
        corner + width + 1,
        corner + width,
      )
    }
}

function vec(x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z)
}

function clad(building: Building, height: number, eaves: boolean, gable: boolean): Paint {
  const { floor, grain, cladding } = building
  const tone = scaled(building.walls, 0.94 + grain * 0.12)
  return (point, a, b, out) => {
    const y = point.y - floor
    const along = point.x + point.z
    for (let channel = 0; channel < 3; channel++) out[channel] = tone[channel] ?? 0
    const broad =
      0.5 * Math.sin(along * 0.9 + grain * 17) + 0.5 * Math.sin(along * 0.37 + y * 0.5 + grain * 29)
    let shade = 1
    if (cladding === 'render') {
      shade += speckle(grain, point.x, point.y, point.z) * 0.04 + broad * 0.06
      const runoff = hash(Math.round(grain * 983), Math.round(along * 1.6))
      if (runoff > 0.68) shade -= (runoff - 0.68) * 0.45 * smooth(height * 0.25, height, y)
    } else if (cladding === 'stone')
      shade += speckle(grain, point.x, point.y, point.z) * 0.14 + broad * 0.05
    else if (cladding === 'timber') {
      const board = Math.round(along * 5)
      shade += (hash(Math.round(grain * 997), board) - 0.5) * 0.28 + broad * 0.04
    } else {
      const rib = Math.round(along / 0.2)
      shade += (rib % 2 ? 0.07 : -0.07) + broad * 0.05
      const streak = hash(Math.round(grain * 991), rib)
      if (streak > 0.55) blend(out, rust, (streak - 0.55) * 1.3 * (1 - (y / height) * 0.7))
    }
    if (cladding === 'timber') blend(out, [0.3, 0.29, 0.27], b * 0.18)
    for (let channel = 0; channel < 3; channel++) out[channel] = (out[channel] ?? 0) * shade
    const dirt = 1 - smooth(0, 1.3, y)
    for (let channel = 0; channel < 3; channel++)
      out[channel] =
        (out[channel] ?? 0) * (1 - dirt * 0.6 * (1 - (algae[channel] ?? 0)) - dirt * 0.18)
    let dark = 0
    if (eaves) dark = smooth(height - 1.3, height, y) * 0.42
    if (gable) dark = smooth(0.62, 1, Math.abs(a - 0.5) * 2) * 0.28 + smooth(0.8, 1, b) * 0.1
    for (let channel = 0; channel < 3; channel++) out[channel] = (out[channel] ?? 0) * (1 - dark)
  }
}

function covering(building: Building, metalRoof: boolean): Paint {
  const { roof, grain } = building
  return (point, _a, b, out) => {
    for (let channel = 0; channel < 3; channel++) out[channel] = roof[channel] ?? 0
    let shade = 1
    if (metalRoof) {
      shade += Math.round(point.x / 0.2 + point.z / 0.2) % 2 ? 0.08 : -0.08
      const patch =
        0.5 + 0.5 * Math.sin(point.x * 0.6 + grain * 10) * Math.sin(point.z * 0.9 + grain * 7)
      if (patch > 0.6) blend(out, rust, (patch - 0.6) * 1.3)
    } else {
      shade += speckle(grain, point.x, point.y, point.z) * 0.16
      shade += Math.round(b * 40) % 2 ? 0.04 : -0.04
      if (hash(Math.round(grain * 977), Math.round(point.x * 4), Math.round(point.y * 4)) > 0.97)
        blend(out, lichen, 0.3)
    }
    if (b < 0.14) blend(out, moss, (1 - b / 0.14) * 0.3)
    for (let channel = 0; channel < 3; channel++) out[channel] = (out[channel] ?? 0) * shade
  }
}

function* roofPlanes(
  kit: ClutterKit,
  base: THREE.Matrix4,
  building: Building,
  top: number,
): Steps<void> {
  const { length, width, rise, roof } = building
  const eave = farmLayout.eave
  const thick = farmLayout.roof
  const angle = Math.atan2(rise, width / 2)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const hyp = Math.hypot(width / 2, rise)
  const slope = hyp + eave
  const metalRoof = building.kind === 'barn'
  const paint = covering(building, metalRoof)
  const spacing = metalRoof ? 0.2 : 0.5
  for (const side of [-1, 1]) {
    yield
    const z = side * (width / 4 + (cos * eave) / 2) + side * sin * thick * 0.5
    const y = top + rise / 2 - (sin * eave) / 2 + cos * thick * 0.5
    at(base, 0, y, z).multiply(step.makeRotationX(side * angle))
    kit.box(piece, length + eave * 2, thick, slope, scaled(roof, 0.6))
    const lift = thick + 0.008
    const reach = length / 2 + eave
    const origin = vec(
      side > 0 ? -reach : reach,
      top - sin * eave + cos * lift,
      side * (width / 2 + cos * eave + sin * lift),
    )
    yield* sheetSteps(
      kit,
      base,
      origin,
      vec(side > 0 ? reach * 2 : -reach * 2, 0, 0),
      vec(0, sin * slope, -side * cos * slope),
      Math.max(2, Math.ceil((reach * 2) / spacing)),
      Math.max(2, Math.ceil(slope / (metalRoof ? 0.8 : 0.4))),
      paint,
    )
    kit.box(
      at(base, 0, top - sin * eave - 0.05, side * (width / 2 + cos * eave - 0.03)),
      length + eave * 2,
      0.1,
      0.11,
      gutter,
    )
  }
  kit.box(
    at(base, 0, top + rise + thick * 0.7, 0),
    length + eave * 2 + 0.04,
    0.16,
    0.36,
    scaled(roof, 0.5),
  )
}

function plate(
  kit: ClutterKit,
  base: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  facingX: boolean,
  along: number,
  height: number,
  depth: number,
  tone: Tone,
) {
  kit.box(at(base, x, y, z), facingX ? depth : along, height, facingX ? along : depth, tone)
}

function opening(
  kit: ClutterKit,
  base: THREE.Matrix4,
  building: Building,
  centre: number,
  y: number,
  face: { x: boolean; out: number; at: number },
  size: { width: number; height: number },
) {
  const put = (
    offset: number,
    across: number,
    rise: number,
    along: number,
    tall: number,
    depth: number,
    tone: Tone,
  ) => {
    const surface = face.at + face.out * offset
    if (face.x) plate(kit, base, surface, rise, centre + across, true, along, tall, depth, tone)
    else plate(kit, base, centre + across, rise, surface, false, along, tall, depth, tone)
  }
  const { width, height } = size
  const dressed = building.cladding === 'stone' ? [0.4, 0.38, 0.34] : dressing
  const framed = building.cladding === 'timber' ? trim : dressed
  put(0.012, 0, y, width - 0.06, height - 0.06, 0.02, glass)
  for (const end of [-1, 1]) {
    put(0.03, end * (width / 2 - 0.035), y, 0.07, height, 0.04, trim)
    put(0.03, 0, y + end * (height / 2 - 0.035), width, 0.07, 0.04, trim)
  }
  put(0.03, 0, y + height * 0.08, width - 0.1, 0.05, 0.035, trim)
  put(0.03, 0, y, 0.045, height - 0.1, 0.035, trim)
  put(0.07, 0, y - height / 2 - 0.05, width + 0.22, 0.07, 0.14, framed)
  put(0.025, 0, y + height / 2 + 0.1, width + 0.26, 0.16, 0.05, framed)
}

export function doorAt(building: Pick<Building, 'length'>) {
  const columns = Math.max(2, Math.floor(building.length / 2.7))
  return -building.length / 2 + ((Math.floor(columns / 2) + 0.5) * building.length) / columns
}

const doorTones: readonly Tone[] = [[0.1, 0.18, 0.12], [0.32, 0.06, 0.05], [0.08, 0.1, 0.2], door]

function entrance(
  kit: ClutterKit,
  base: THREE.Matrix4,
  building: Building,
  centre: number,
  face: { x: boolean; out: number; at: number },
) {
  const { floor } = building
  const tone = pickTone(doorTones, (building.grain * 13.7) % 1)
  const put = (
    offset: number,
    rise: number,
    along: number,
    tall: number,
    depth: number,
    shade: Tone,
  ) => {
    const surface = face.at + face.out * offset
    if (face.x) plate(kit, base, surface, rise, centre, true, along, tall, depth, shade)
    else plate(kit, base, centre, rise, surface, false, along, tall, depth, shade)
  }
  put(0.02, floor + 1.05, 1, 2.1, 0.05, tone)
  put(0.03, floor + 2.2, 1.3, 0.16, 0.06, building.cladding === 'timber' ? trim : dressing)
  put(0.2, floor + 0.05, 1.4, 0.16, 0.42, dressing)
}

function* windowSteps(
  kit: ClutterKit,
  base: THREE.Matrix4,
  building: Building,
  annexSide: number,
): Steps<void> {
  const { length, width, wall, floor, rise } = building
  const columns = Math.max(2, Math.floor(length / 2.7))
  const rows = wall > 4 ? [1.45, 3.75] : [1.45]
  const middle = Math.floor(columns / 2)
  const size = { width: 0.86, height: 1.1 }
  for (const out of [-1, 1]) {
    const face = { x: false, out, at: (out * width) / 2 }
    for (let column = 0; column < columns; column++) {
      yield
      const x = -length / 2 + ((column + 0.5) * length) / columns
      for (const [row, lift] of rows.entries()) {
        if (out < 0 && row === 0 && column === middle) {
          entrance(kit, base, building, x, face)
          continue
        }
        if (out > 0 && row === 0 && column % 2) continue
        opening(kit, base, building, x, floor + lift, face, size)
      }
    }
  }
  for (const out of [-1, 1]) {
    yield
    const face = { x: true, out, at: (out * length) / 2 }
    if (out !== annexSide) opening(kit, base, building, width * 0.18, floor + 1.45, face, size)
    if (wall > 4) opening(kit, base, building, -width * 0.2, floor + 3.75, face, size)
    if (rise > 1.6)
      opening(kit, base, building, 0, floor + wall + rise * 0.3, face, { width: 0.6, height: 0.72 })
  }
}

function stack(kit: ClutterKit, base: THREE.Matrix4, building: Building, x: number) {
  const { wall, rise, floor, grain } = building
  const { width: size, above, cope, pot: tall } = farmLayout.chimney
  const height = rise + above + 0.6
  const top = floor + wall + rise + above
  const body =
    building.cladding === 'render' ? scaled(building.walls, 0.82 + grain * 0.1) : greyStone
  kit.box(at(base, x, top - height / 2, 0), size, height, size * 1.5, body)
  kit.box(at(base, x, top + cope / 2, 0), size + 0.16, cope, size * 1.5 + 0.16, dressing)
  const pots = grain > 0.3 ? 2 : 1
  for (let index = 0; index < pots; index++) {
    const z = pots > 1 ? (index - 0.5) * 0.36 : 0
    const tone = hash(Math.round(grain * 991), index) < 0.2 ? [0.3, 0.3, 0.29] : pot
    at(base, x, top + cope + tall / 2, z).multiply(step.makeRotationX(-Math.PI / 2))
    kit.slab(piece, polygon(8, 0.11 + index * 0.01), tall, tone)
  }
}

function* shell(kit: ClutterKit, base: THREE.Matrix4, building: Building): Steps<void> {
  const { length, width, wall, floor, rise } = building
  const plinth = floor - building.base + 0.2
  kit.box(at(base, 0, building.base + plinth / 2, 0), length + 0.12, plinth, width + 0.12, stone)
  const fine = building.cladding === 'metal' || building.cladding === 'timber'
  const spacing = fine ? 0.2 : 0.55
  const rows = Math.max(3, Math.ceil(wall / (fine ? 0.5 : 0.35)))
  const halfL = length / 2
  const halfW = width / 2
  const faces = [
    { origin: vec(halfL, floor, -halfW), u: vec(-length, 0, 0), span: length, eaves: true },
    { origin: vec(-halfL, floor, halfW), u: vec(length, 0, 0), span: length, eaves: true },
    { origin: vec(halfL, floor, halfW), u: vec(0, 0, -width), span: width, eaves: false },
    { origin: vec(-halfL, floor, -halfW), u: vec(0, 0, width), span: width, eaves: false },
  ]
  for (const face of faces) {
    yield
    yield* sheetSteps(
      kit,
      base,
      face.origin,
      face.u,
      vec(0, wall, 0),
      Math.max(2, Math.ceil(face.span / spacing)),
      rows,
      clad(building, wall, face.eaves, false),
    )
  }
  for (const face of faces.slice(2)) {
    yield
    const lifted = face.origin.clone()
    lifted.y += wall
    yield* sheetSteps(
      kit,
      base,
      lifted,
      face.u,
      vec(0, rise, 0),
      Math.max(2, Math.ceil(face.span / spacing)),
      Math.max(2, Math.ceil(rise / 0.4)),
      clad(building, wall + rise, false, true),
      true,
    )
  }
  yield* roofPlanes(kit, base, building, floor + wall)
  yield
}

function downpipes(kit: ClutterKit, base: THREE.Matrix4, building: Building, ends: number[]) {
  const { length, width, wall, floor } = building
  for (const out of [-1, 1])
    for (const end of ends)
      kit.box(
        at(base, end * (length / 2 - 0.25), floor + wall / 2, out * (width / 2 + 0.07)),
        0.075,
        wall,
        0.075,
        gutter,
      )
}

function* house(
  kit: ClutterKit,
  base: THREE.Matrix4,
  building: Building,
  farm: Farmstead,
): Steps<void> {
  yield* shell(kit, base, building)
  const annex = farm.buildings.find((other) => other.kind === 'annex')
  yield* windowSteps(kit, base, building, annex ? Math.sign(annex.x) : 0)
  yield
  downpipes(kit, base, building, [-1, 1])
  const x = farm.side * (building.length / 2 - farmLayout.chimney.inset)
  stack(kit, base, building, x)
  if ((building.stacks ?? 1) > 1) stack(kit, base, building, -x)
}

function* annex(kit: ClutterKit, base: THREE.Matrix4, building: Building): Steps<void> {
  yield* shell(kit, base, building)
  opening(
    kit,
    base,
    building,
    0,
    building.floor + 1.3,
    { x: false, out: -1, at: -building.width / 2 },
    {
      width: 0.7,
      height: 0.9,
    },
  )
}

function* porch(kit: ClutterKit, base: THREE.Matrix4, building: Building): Steps<void> {
  yield* shell(kit, base, building)
  entrance(kit, base, building, 0, { x: true, out: 1, at: building.length / 2 })
}

function* barn(kit: ClutterKit, base: THREE.Matrix4, building: Building): Steps<void> {
  yield* shell(kit, base, building)
  const { length, width, wall, floor, walls } = building
  const doorTone = scaled(walls, 0.45)
  const high = Math.min(wall - 0.5, 3.9)
  kit.box(
    at(base, length / 2 + 0.04, floor + high / 2, 0),
    0.08,
    high,
    Math.min(4, width - 2),
    doorTone,
  )
  kit.box(
    at(base, length / 2 + 0.06, floor + high + 0.08, 0),
    0.1,
    0.1,
    Math.min(4, width - 2) + 1,
    gutter,
  )
  kit.box(at(base, 0, floor + 1.1, -width / 2 - 0.04), 1.2, 2.2, 0.08, doorTone)
  downpipes(kit, base, building, [1])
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
  finished(farmGeometrySteps(kit, farm, anchor))
}

export function* farmGeometrySteps(kit: ClutterKit, farm: Farmstead, anchor: number): Steps<void> {
  const origin = new THREE.Matrix4().makeRotationY(farm.yaw)
  origin.setPosition(farm.x, 0, anchor - farm.s)
  const base = new THREE.Matrix4()
  for (const building of farm.buildings) {
    base
      .copy(origin)
      .multiply(step.makeTranslation(building.x, 0, building.z))
      .multiply(piece.makeRotationY(building.yaw))
    if (building.kind === 'house') yield* house(kit, base, building, farm)
    else if (building.kind === 'barn') yield* barn(kit, base, building)
    else if (building.kind === 'annex') yield* annex(kit, base, building)
    else if (building.kind === 'porch') yield* porch(kit, base, building)
    else hayShed(kit, base, building)
    yield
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
    place.setPosition(bale.x, bale.y + farmLayout.bale.rise, anchor - bale.s)
    kit.slab(place, polygon(12, farmLayout.bale.radius), 1.2, bale.wrap, scaled(bale.wrap, 1.15))
  }
  for (const machine of farm.machines) {
    yield
    machineGeometry(kit, machine, anchor)
  }
}

export const farmSolidity = {
  wall: 0.8,
  inset: 0.56,
  pitch: 1,
  bale: { radius: 0.75, height: 1.44 },
  machine: { tractor: 4200, trailer: 2600 },
}

export function farmSolids(farm: Farmstead): Trunk[] {
  const solids: Trunk[] = []
  const { wall, inset, pitch } = farmSolidity
  for (const building of farm.buildings) {
    const radius = building.width / 2
    const top = building.floor + building.wall + building.rise
    const count = Math.max(1, Math.ceil(building.length / building.width))
    const place = (bx: number, bz: number, size: number) => {
      const { lx, lz } = localPoint(building, bx, bz)
      const point = framePoint(farm.x, farm.s, farm.yaw, lx, lz)
      solids.push({ x: point.x, s: point.s, radius: size, top, material: 'masonry' })
    }
    for (let index = 0; index < count; index++)
      place(
        count > 1
          ? -building.length / 2 +
              radius +
              (index * (building.length - radius * 2)) / Math.max(1, count - 1)
          : 0,
        0,
        radius,
      )
    const halfLength = Math.max(0, building.length / 2 - inset)
    const halfWidth = Math.max(0, building.width / 2 - inset)
    const along = Math.max(1, Math.ceil((halfLength * 2) / pitch))
    const across = Math.max(1, Math.ceil((halfWidth * 2) / pitch))
    for (let step = 0; step <= along; step++) {
      const bx = -halfLength + (step / along) * halfLength * 2
      place(bx, -halfWidth, wall)
      place(bx, halfWidth, wall)
    }
    for (let step = 1; step < across; step++) {
      const bz = -halfWidth + (step / across) * halfWidth * 2
      place(-halfLength, bz, wall)
      place(halfLength, bz, wall)
    }
  }
  if (farm.silo) {
    const point = framePoint(farm.x, farm.s, farm.yaw, farm.silo.x, farm.silo.z)
    solids.push({
      x: point.x,
      s: point.s,
      radius: farm.silo.radius,
      top: farm.silo.base + farm.silo.height,
      material: 'masonry',
    })
  }
  for (const bale of farm.bales)
    solids.push({
      x: bale.x,
      s: bale.s,
      radius: farmSolidity.bale.radius,
      top: bale.y + farmSolidity.bale.height,
      material: 'bale',
    })
  for (const machine of farm.machines) solids.push(...machineSolids(machine))
  return solids
}

export function machineSolids(machine: Machine): Trunk[] {
  const { length, width } = machineSize[machine.kind]
  const radius = width / 2
  const count = Math.max(2, Math.ceil(length / width))
  const reach = Math.max(0, length / 2 - radius)
  return Array.from({ length: count }, (_, index) => {
    const along = -reach + (index / (count - 1)) * reach * 2
    const point = framePoint(machine.x, machine.s, machine.yaw, 0, along)
    return {
      x: point.x,
      s: point.s,
      radius,
      top: machine.y + 2.6,
      material: 'car' as const,
      mass: farmSolidity.machine[machine.kind],
    }
  })
}

export function farmClutter(world: World, start: number, length: number, extra: Machine[] = []) {
  return finished(farmClutterSteps(world, start, length, extra))
}

export function* farmClutterSteps(
  world: World,
  start: number,
  length: number,
  extra: Machine[] = [],
): Steps<{ geometry: THREE.BufferGeometry | null; solids: Trunk[]; farms: Farmstead[] }> {
  const kit = new ClutterKit()
  const solids: Trunk[] = []
  const farms = farmsteadsBetween(world, start, start + length)
  for (const farm of farms) {
    yield* farmGeometrySteps(kit, farm, start)
    yield
    solids.push(...farmSolids(farm))
  }
  for (const machine of extra) {
    yield
    machineGeometry(kit, machine, start)
    solids.push(...machineSolids(machine))
  }
  yield
  return { geometry: yield* kit.geometrySteps(), solids, farms }
}
