import camelthornUrl from '../../assets/scenes/desert/camelthorn.avif'
import dryCamelthornUrl from '../../assets/scenes/desert/camelthorn-dry.avif'
import cobbleUrl from '../../assets/scenes/desert/cobble.glb?url'
import deadvleiUrl from '../../assets/scenes/desert/deadvlei.glb?url'
import devilthornUrl from '../../assets/scenes/desert/devilthorn.glb?url'
import doleriteUrl from '../../assets/scenes/desert/dolerite.glb?url'
import dollarbushUrl from '../../assets/scenes/desert/dollarbush.glb?url'
import flagstoneUrl from '../../assets/scenes/desert/flagstone.glb?url'
import hoodiaUrl from '../../assets/scenes/desert/hoodia.glb?url'
import kokerboomUrl from '../../assets/scenes/desert/kokerboom.glb?url'
import kopjeUrl from '../../assets/scenes/desert/kopje.glb?url'
import milkbushUrl from '../../assets/scenes/desert/milkbush.avif'
import dryMilkbushUrl from '../../assets/scenes/desert/milkbush-dry.avif'
import saltbushUrl from '../../assets/scenes/desert/saltbush.avif'
import drySaltbushUrl from '../../assets/scenes/desert/saltbush-dry.avif'
import shepherdUrl from '../../assets/scenes/desert/shepherd.avif'
import dryShepherdUrl from '../../assets/scenes/desert/shepherd-dry.avif'
import snagUrl from '../../assets/scenes/desert/snag.glb?url'
import tussockUrl from '../../assets/scenes/desert/tussock.glb?url'
import welwitschiaUrl from '../../assets/scenes/desert/welwitschia.glb?url'
import windpumpUrl from '../../assets/scenes/desert/windpump.glb?url'
import { latticeValue, smoothStep } from '../field'
import type { FieldTones, Landform, PlantGrade, RoadsideKind, Scene } from './scene'
import { dryPlant, quiver } from './stock'

const paleWood: PlantGrade = { tone: [1.4, 1.22, 0.98], keep: 0.72, through: 0, fill: 1.5 }

const road = [20, 3, 12.5] as const

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))

const unit = (column: number, row: number, seed: number) =>
  (latticeValue(column, row, seed) + 1) / 2

function drift(x: number, s: number, scale: number, seed: number) {
  const u = x / scale
  const v = s / scale
  const column = Math.floor(u)
  const row = Math.floor(v)
  const tx = smoothStep(u - column)
  const ts = smoothStep(v - row)
  const near = latticeValue(column, row, seed) * (1 - tx) + latticeValue(column + 1, row, seed) * tx
  const far =
    latticeValue(column, row + 1, seed) * (1 - tx) + latticeValue(column + 1, row + 1, seed) * tx
  return near * (1 - ts) + far * ts
}

export const pan = {
  floor: road[0] - road[1] - road[2] - 3.5,
  ease: 0.35,
  ceiling: road[0] - 5,
} as const

function panned(relief: number) {
  const above = (relief + pan.floor) / pan.ease
  return above > 30 ? relief : -pan.floor + pan.ease * Math.log1p(Math.exp(above))
}

export const dunes = {
  sea: 2100,
  cover: 0.3,
  edge: 0.42,
  turn: 2.5,
  spacing: 760,
  windward: 0.7,
  toe: 0.86,
  height: 92,
  brink: 0.0025,
  wander: [640, 190, 180, 30],
  swell: 420,
  arms: { turn: 3.78, spacing: 1150, windward: 0.6, toe: 0.9, height: 0.62, wander: 260, soft: 3 },
  ripple: { spacing: 170, turn: -0.35, height: 8 },
  clear: 95,
  rise: 190,
} as const

const heading = [Math.cos(dunes.turn), Math.sin(dunes.turn)] as const
const reaching = [Math.cos(dunes.arms.turn), Math.sin(dunes.arms.turn)] as const
const rippling = [Math.cos(dunes.ripple.turn), Math.sin(dunes.ripple.turn)] as const

function crest(phase: number, windward: number, toe: number) {
  const along = phase - Math.floor(phase)
  const half =
    along < windward
      ? along / (2 * windward)
      : 0.5 + 0.5 * Math.min(1, (along - windward) / ((1 - windward) * toe))
  const hollow = Math.cos(Math.PI * half)
  const sharp = Math.sqrt(dunes.brink)
  return (
    1 - (Math.sqrt(hollow * hollow + dunes.brink) - sharp) / (Math.sqrt(1 + dunes.brink) - sharp)
  )
}

const higher = (first: number, second: number, soft: number) =>
  (first + second + Math.sqrt((first - second) ** 2 + soft * soft)) / 2

export function duneSea(x: number, s: number, seed: number) {
  return share((drift(x, s, dunes.sea, seed + 3301) + dunes.cover) / dunes.edge)
}

function duneField(x: number, s: number, seed: number) {
  const sea = duneSea(x, s, seed)
  if (sea <= 0) return 0
  const [broad, fine, sway, quiver] = dunes.wander
  const bend = drift(x, s, broad, seed + 3307) * sway + drift(x, s, fine, seed + 3313) * quiver
  const across = x * heading[0] + s * heading[1] + bend
  const swell = 0.72 + 0.28 * drift(x, s, dunes.swell, seed + 3319)
  const arms = dunes.arms
  const reach =
    x * reaching[0] + s * reaching[1] + drift(x, s, broad, seed + 3323) * arms.wander + bend * 0.3
  const main = dunes.height * swell * crest(across / dunes.spacing, dunes.windward, dunes.toe)
  const arm =
    dunes.height *
    arms.height *
    (0.6 + 0.4 * drift(x, s, dunes.swell * 1.3, seed + 3329)) *
    crest(reach / arms.spacing, arms.windward, arms.toe)
  const ripple = dunes.ripple
  const small = x * rippling[0] + s * rippling[1] + bend * 0.4
  return (
    sea *
    (higher(main, arm, arms.soft) -
      arms.soft / 2 +
      ripple.height * crest(small / ripple.spacing, 0.6, 1))
  )
}

interface Outcrops {
  cell: number
  chance: number
  radius: readonly [number, number]
  height: readonly [number, number]
  stretch: number
  lobes: number
  steep: number
  ribs: number
  groove: number
  knobs: number
  salt: number
  clear: number
  rise: number
}

export const inselbergs: Outcrops = {
  cell: 1100,
  chance: 0.42,
  radius: [90, 165],
  height: [108, 150],
  stretch: 0.9,
  lobes: 3,
  steep: 2.6,
  ribs: 11,
  groove: 0.45,
  knobs: 0.05,
  salt: 4409,
  clear: 170,
  rise: 120,
}

export const kopjes: Outcrops = {
  cell: 360,
  chance: 0.3,
  radius: [30, 54],
  height: [13, 22],
  stretch: 0.8,
  lobes: 2,
  steep: 1.6,
  ribs: 5,
  groove: 0.1,
  knobs: 0.04,
  salt: 5501,
  clear: 78,
  rise: 46,
}

function outcrops(x: number, s: number, seed: number, form: Outcrops) {
  const column = Math.floor(x / form.cell - 0.5)
  const row = Math.floor(s / form.cell - 0.5)
  let lift = 0
  for (let i = 0; i <= 1; i++)
    for (let j = 0; j <= 1; j++) {
      const c = column + i
      const r = row + j
      const salt = seed + form.salt
      if (unit(c, r, salt) >= form.chance) continue
      const radius = form.radius[0] + unit(c, r, salt + 3) * (form.radius[1] - form.radius[0])
      const height =
        ((form.height[0] + unit(c, r, salt + 6) * (form.height[1] - form.height[0])) * radius) /
        form.radius[1]
      const middleX = (c + 0.5 + latticeValue(c, r, salt + 1) * 0.26) * form.cell
      const middleS = (r + 0.5 + latticeValue(c, r, salt + 2) * 0.26) * form.cell
      if (Math.hypot(x - middleX, s - middleS) > radius * (2.2 + form.stretch)) continue
      const warp = radius * 0.17
      const wx = x + drift(x, s, radius * 1.1, salt + 9) * warp
      const ws = s + drift(x, s, radius * 1.1, salt + 10) * warp
      for (let lobe = 0; lobe < form.lobes; lobe++) {
        const pick = salt + 20 + lobe * 13
        const spread = lobe ? radius * 0.75 : 0
        const size = lobe ? 0.55 + unit(c, r, pick) * 0.35 : 1
        const dx = wx - middleX - latticeValue(c, r, pick + 1) * spread
        const ds = ws - middleS - latticeValue(c, r, pick + 2) * spread
        const long = 1 + unit(c, r, pick + 3) * form.stretch
        const turn = latticeValue(c, r, pick + 4) * Math.PI
        const u = (dx * Math.cos(turn) + ds * Math.sin(turn)) / long
        const v = ds * Math.cos(turn) - dx * Math.sin(turn)
        const reach = Math.hypot(u, v) / (radius * size)
        if (reach >= 1) continue
        const crag =
          0.86 +
          0.12 * drift(x, s, Math.max(46, radius * 0.42), salt + 7) +
          0.1 * drift(x, s, Math.max(30, radius * 0.16), salt + 8) +
          form.knobs * drift(x, s, 24, salt + 12)
        const ribs = form.ribs + lobe * 2
        const twist = drift(x, s, radius * 0.6, salt + 11 + lobe) * 2.4
        const runnel =
          1 - form.groove * reach ** 2 * (1 - Math.cos(ribs * Math.atan2(v, u) + twist)) * 0.5
        lift += height * size * size * (1 - smoothStep(reach ** form.steep)) * crag * runnel
      }
    }
  return lift
}

export const wash = {
  scale: 1500,
  level: 0.12,
  width: 0.05,
  bank: 0.45,
  depth: 2.8,
  clear: 34,
  rise: 40,
} as const

function riverbed(x: number, s: number, seed: number) {
  const off = Math.abs(drift(x, s, wash.scale, seed + 6607) - wash.level) / wash.width
  return off >= 1 ? 0 : wash.depth * share((1 - off) / wash.bank)
}

const summit = 190

export const bornhardt = {
  base: 34,
  band: 30,
  lift: 0.7,
  knobs: 44,
  clear: 170,
  rise: 120,
} as const

function bornhardtLift(relief: number, x: number, s: number, away: number, seed: number) {
  if (relief <= bornhardt.base || away <= bornhardt.clear) return 0
  const rocky = share((relief - bornhardt.base) / bornhardt.band)
  const knobs = 0.8 + 0.4 * drift(x, s, bornhardt.knobs, seed + 7703)
  return (
    rocky *
    (relief - bornhardt.base) *
    bornhardt.lift *
    knobs *
    share((away - bornhardt.clear) / bornhardt.rise)
  )
}

const landform: Landform = (relief, x, s, distance, seed) => {
  const away = Math.abs(distance)
  const floor = panned(relief)
  if (away <= wash.clear) return floor
  const sand = share((away - dunes.clear) / dunes.rise)
  const dune = sand > 0 ? duneField(x, s, seed) * sand : 0
  const open = 1 - share(dune / 14)
  const knolls =
    away > kopjes.clear && open > 0
      ? outcrops(x, s, seed, kopjes) * share((away - kopjes.clear) / kopjes.rise) * open
      : 0
  const peaks =
    away > inselbergs.clear
      ? summit *
        -Math.expm1(-outcrops(x, s, seed, inselbergs) / summit) *
        share((away - inselbergs.clear) / inselbergs.rise)
      : 0
  const bed = open > 0 ? riverbed(x, s, seed) * share((away - wash.clear) / wash.rise) * open : 0
  const rock = bornhardtLift(relief, x, s, away, seed)
  return panned(relief * (1 - 0.3 * sand)) + dune + knolls + peaks + rock - bed
}

const dolerite: RoadsideKind = {
  url: doleriteUrl,
  size: [1.2, 3.2],
  rock: true,
  solid: 0.42,
  rise: 0.62,
}
const cobble: RoadsideKind = {
  url: cobbleUrl,
  size: [0.5, 1.2],
  rock: true,
  solid: 0.42,
  rise: 0.44,
}
const flagstone: RoadsideKind = {
  url: flagstoneUrl,
  size: [0.7, 1.6],
  rock: true,
  solid: 0.42,
  rise: 0.12,
}
const kopje: RoadsideKind = { url: kopjeUrl, size: [5, 9], rock: true, solid: 0.42, rise: 0.53 }
const kokerboom: RoadsideKind = {
  url: kokerboomUrl,
  size: [2.4, 4.2],
  solid: 0.16,
  rise: 1.24,
  glow: 2.1,
  grade: paleWood,
}
const snag: RoadsideKind = {
  url: snagUrl,
  size: [3.2, 5.5],
  solid: 0.06,
  rise: 0.93,
  footing: [
    { x: 0, z: 0.03, radius: 0.055 },
    { x: 0.1, z: -0.06, radius: 0.05, under: 0.3 },
    { x: 0.2, z: -0.12, radius: 0.04, under: 0.375 },
    { x: 0.33, z: -0.2, radius: 0.04, under: 0.372 },
    { x: 0.44, z: -0.25, radius: 0.04, under: 0.38 },
    { x: -0.12, z: -0.1, radius: 0.05, under: 0.37 },
    { x: -0.24, z: -0.28, radius: 0.05, under: 0.36 },
    { x: -0.28, z: -0.36, radius: 0.05, under: 0.35 },
    { x: -0.27, z: -0.42, radius: 0.05, under: 0.31 },
  ],
  glow: 1.3,
  grade: { ...paleWood, tone: [3.8, 3.1, 2.3], dusk: 1 },
}
const hoodia: RoadsideKind = {
  url: hoodiaUrl,
  size: [0.6, 1.1],
  solid: 0,
  glow: 1.5,
  grade: { ...dryPlant, tone: [1.7, 1.6, 1.45], fill: 1.8 },
}
const welwitschia: RoadsideKind = {
  url: welwitschiaUrl,
  size: [1.4, 3.2],
  solid: 0,
  glow: 1.6,
  grade: { ...dryPlant, tone: [1.35, 1.2, 1.1], fill: 1.4 },
}
const tussock: RoadsideKind = {
  url: tussockUrl,
  size: [0.5, 1],
  solid: 0,
  glow: 1.5,
  grade: { ...dryPlant, tone: [1.8, 1.5, 1.05], fill: 1.8, dusk: 0.35 },
}
const devilthorn: RoadsideKind = {
  url: devilthornUrl,
  size: [1.2, 2.6],
  solid: 0,
  glow: 1.6,
  grade: { ...dryPlant, keep: 0.56, fill: 1, dusk: 0.47 },
}
const scrub: RoadsideKind = {
  url: dollarbushUrl,
  drooping: true,
  size: [0.7, 1.5],
  solid: 0,
  glow: 1.7,
  grade: { ...dryPlant, tone: [1.5, 1.28, 1.2], keep: 0.55, fill: 1.5, dusk: 0.52 },
}
const windpump: RoadsideKind = {
  url: windpumpUrl,
  footing: [
    { x: -0.213, z: -0.04, radius: 0.29 },
    { x: 0.265, z: -0.05, width: 0.27, depth: 0.27 },
  ],
  size: [6, 7.5],
  solid: 0.45,
  rise: 1.38,
  glow: 1.2,
  grade: { tone: [1, 1, 1], keep: 0.72, fill: 0 },
}
const deadvlei: RoadsideKind = {
  url: deadvleiUrl,
  footing: [
    { x: 0.003, z: -0.006, radius: 0.032 },
    { x: 0.233, z: 0.125, radius: 0.02 },
  ],
  size: [9, 16],
  solid: 0.035,
  rise: 0.56,
  glow: 5,
  grade: { ...paleWood, tone: [1.1, 1, 0.85], dusk: 0.9 },
}

const highest = road[0] + road[1] + road[2]

const rock = '#4e3d36'
const gravel = '#b2a288'

const field: FieldTones = {
  dry: '#c4ae8a',
  dryness: 0.4,
  shade: [0.93, 0.91, 0.88],
  rock: '#9f8160',
  soil: '#9a7c5a',
  gravel: '#b8ae9e',
  patchwork: 0.85,
  grit: 1.2,
}

export const desert: Scene = {
  title: 'Desert Highway',
  subtitle: 'Quiet sands. Endless skies.',
  swatch: 'linear-gradient(180deg, #d7c5ae 0 43%, #d0b27f 44% 70%, #b59668 71%)',
  road,
  relief: 0.45,
  terrace: 0,
  passSpacing: 0,
  coast: 'none',
  sand: true,
  shore: false,
  snowLine: null,
  treeLine: 46,
  woodland: null,
  roadside: { trees: 5, shrubs: 6, conifers: 0, narrow: 0, scrub: 0.62, rubble: 0.5 },
  grass: 1200,
  tuftPatches: 16,
  scatter: {
    near: 12,
    far: 5,
    pieces: [
      {
        shape: 'stone',
        share: 0.82,
        size: [0.03, 0.12],
        tall: 0.85,
        dark: '#6e5038',
        light: '#b8946e',
      },
      { shape: 'twig', share: 0.18, size: [0.09, 0.2], tall: 1, dark: '#6e553a', light: '#b09468' },
    ],
  },
  ground: { base: '#aa8c68', light: '#d0ba96' },
  field,
  seasons: {
    summer: {
      ground: { base: '#aa8c68', light: '#cab48e' },
      field: { ...field, rock, gravel },
    },
    autumn: {
      ground: { base: '#c66a36', light: '#efd08a' },
      field: { ...field, dry: '#dfb25c', dryness: 0.34, rock, gravel },
    },
    winter: {
      ground: { base: '#c67446', light: '#e8cc9c' },
      field: {
        ...field,
        dry: '#dcc290',
        dryness: 0.3,
        soil: '#b0714e',
        rock: '#5c4c46',
        gravel: '#cfbda2',
      },
    },
  },
  asphalt: '#e8e5de',
  reflection: '#b58c5e',
  foliage: '#f4ecdc',
  map: { low: [196, 168, 120], high: [226, 201, 152] },
  falls: 0,
  palms: 0,
  kinds: {
    dolerite,
    cobble,
    flagstone,
    kopje,
    quiver: { ...quiver, grade: paleWood },
    kokerboom,
    scrub,
    snag,
    hoodia,
    welwitschia,
    tussock,
    devilthorn,
    windpump,
    deadvlei,
  },
  rocks: { count: 6, large: 'dolerite', small: ['cobble', 'flagstone'] },
  cutting: ['dolerite', 'dolerite', 'flagstone'],
  flora: [
    {
      kinds: ['quiver', 'kokerboom', 'scrub', 'scrub', 'scrub', 'hoodia', 'snag', 'welwitschia'],
      count: 8,
      band: [7.5, 44],
      bias: 2.4,
    },
    { kinds: ['tussock'], count: 80, band: [6.2, 120], bias: 3.4, slope: 0.5, clumped: true },
    {
      kinds: ['kokerboom', 'kokerboom', 'kokerboom', 'kokerboom', 'dolerite', 'kopje'],
      count: 12,
      band: [15, dunes.clear],
      bias: 1.1,
      slope: 0.9,
      altitude: [highest, 1000],
    },
    {
      kinds: ['welwitschia'],
      count: 3,
      band: [10, 84],
      bias: 1.2,
      slope: 0.1,
      altitude: [0, road[0] + 3],
    },
    { kinds: ['windpump'], count: 1, band: [24, 64], bias: 1, slope: 0.016 },
    {
      kinds: ['deadvlei'],
      count: 2,
      band: [26, 150],
      bias: 1,
      slope: 0.02,
      altitude: [0, pan.ceiling],
      far: { share: 0.04, levels: 1 },
    },
    {
      kinds: ['devilthorn'],
      count: 16,
      band: [6.2, 64],
      bias: 1.8,
      slope: 0.3,
      seasons: ['summer'],
      clumped: true,
    },
    {
      kinds: ['tussock', 'tussock', 'scrub'],
      count: 30,
      band: [5, 14],
      bias: 1.4,
      slope: 0.5,
      clumped: true,
    },
    {
      kinds: ['scrub', 'scrub', 'hoodia'],
      count: 6,
      band: [5, 14],
      bias: 1.4,
      slope: 0.5,
      clumped: true,
    },
  ],
  trees: {
    broadleaf: { leafed: camelthornUrl, bare: dryCamelthornUrl },
    spreading: { leafed: shepherdUrl, bare: dryShepherdUrl },
    bush: { leafed: milkbushUrl, bare: dryMilkbushUrl },
    leafyBush: { leafed: saltbushUrl, bare: drySaltbushUrl },
  },
  air: {
    fog: 0.6,
    haze: '#ffe6c4',
    sky: '#d6efff',
    sun: '#fff0d8',
    sunlight: 1.08,
    ambient: 1.06,
    aerial: 1.2,
    falloff: 320,
    valley: 0.5,
  },
  landform,
  leafage: {
    tone: [1.2, 1.15, 1.2],
    turned: [2.8, 2.75, 2.65],
    keep: 0.52,
    flatten: 0.32,
    under: 0.56,
    through: 0.5,
    evergreen: [0.8, 0.76, 0.8],
    shrub: [0.95, 0.97, 1.05],
    stem: [0.1, 0.078, 0.058],
    kinds: {
      broadleaf: [1.75, 1.62, 1.65],
      spreading: [2.8, 2.5, 2.4],
      bush: [1.28, 1.2, 1.08],
      leafyBush: [1.22, 1.12, 1.08],
    },
    calm: { broadleaf: 0.35, spreading: 0.35, bush: 0.35, leafyBush: 0.35 },
    olive: 0.3,
    fill: 1,
    variety: [0.12, 0.2],
    crowded: 0.16,
    dust: { tone: [0.66, 0.64, 0.44], cover: 0.4 },
    turf: {
      tone: [0.75, 0.82, 0.6],
      keep: 0.42,
      worn: 0.34,
      sparse: 0.3,
      through: 0.24,
      straw: { summer: '#cdb27c', autumn: '#c9a968', winter: '#cbb78c' },
    },
  },
  herds: { species: ['deer', 'horse', 'deer', 'elephant'] },
  landmarks: ['tower', 'mast', 'cabin', 'cairn'],
  dust: '#e0c08a',
  grime: '#b39069',
  mud: '#6e5a3e',
  damp: 0,
  sound: { climate: 'hot', snowUnderfoot: false },
}
