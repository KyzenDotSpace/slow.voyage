import birchScrubUrl from '../../assets/scenes/highlands/birch-scrub.avif'
import bareBirchScrubUrl from '../../assets/scenes/highlands/birch-scrub-bare.avif'
import brackenUrl from '../../assets/scenes/highlands/bracken.glb?url'
import birchUrl from '../../assets/scenes/highlands/downy-birch.avif'
import bareBirchUrl from '../../assets/scenes/highlands/downy-birch-bare.avif'
import erraticUrl from '../../assets/scenes/highlands/erratic.glb?url'
import fankUrl from '../../assets/scenes/highlands/fank.glb?url'
import heatherUrl from '../../assets/scenes/highlands/heather.glb?url'
import hagUrl from '../../assets/scenes/highlands/peat-hag.glb?url'
import snowHagUrl from '../../assets/scenes/highlands/peat-hag-snow.glb?url'
import silverBirchUrl from '../../assets/scenes/highlands/silver-birch.avif'
import bareSilverBirchUrl from '../../assets/scenes/highlands/silver-birch-bare.avif'
import tussockUrl from '../../assets/scenes/highlands/tussock.glb?url'
import willowUrl from '../../assets/scenes/highlands/willow.avif'
import bareWillowUrl from '../../assets/scenes/highlands/willow-bare.avif'
import {
  latticeValue,
  roadHills,
  roadWave,
  smoothStep,
  swellLayout,
  terrainField,
  type Wave,
} from '../field'
import type { FieldTones, FloraGroup, Landform, MoorTones, RoadsideKind, Scene } from './scene'
import { hillBrush, smallBush, stockRocks } from './stock'

type Span = RoadsideKind['size']

const part = (url: string, name: string, size: Span, glow: number): RoadsideKind => ({
  url,
  part: name,
  size,
  solid: 0,
  glow,
})

const heathery = (name: string, size: Span, glow: number): RoadsideKind => ({
  ...part(heatherUrl, name, size, glow),
  drooping: true,
})

const bank = { size: [2.6, 4.4], solid: 0.42, rise: 0.39, glow: 1.3 } as const

const kinds: Record<string, RoadsideKind> = {
  ...stockRocks,
  smallBush: { ...smallBush, grade: hillBrush },
  heather: {
    ...heathery('heather_bloom', [0.55, 2.05], 3),
    looks: { autumn: 'heatherBrown', winter: 'heatherFrost' },
  },
  heatherDark: {
    ...heathery('heather_green', [0.65, 2.25], 2.5),
    looks: { autumn: 'heatherBrown', winter: 'heatherFrost' },
  },
  heatherBrown: heathery('heather_rust', [1.1, 2.2], 2),
  heatherFrost: heathery('heather_rust', [1.1, 2.2], 1.5),
  deerGrass: {
    ...part(tussockUrl, 'tussock_green', [0.7, 1.3], 2.2),
    grade: { tone: [1.04, 0.95, 0.95], keep: 0.64, cast: 0.2, through: 0.24 },
    looks: { autumn: 'deerGrassTawny', winter: 'deerGrassStraw' },
  },
  deerGrassTawny: part(tussockUrl, 'tussock_gold', [0.7, 1.3], 2),
  deerGrassStraw: part(tussockUrl, 'tussock_straw', [0.7, 1.3], 1.7),
  bracken: {
    ...part(brackenUrl, 'bracken_green', [2, 3.2], 2.6),
    grade: { tone: [1.04, 0.92, 1.05], keep: 0.6, cast: 0.2, through: 0.2 },
    looks: { autumn: 'brackenRust' },
  },
  brackenRust: part(brackenUrl, 'bracken_rust', [2, 3.2], 2.2),
  erratic: { url: erraticUrl, size: [2.2, 3.7], rock: true, solid: 0.42, rise: 0.52 },
  hag: { url: hagUrl, ...bank, looks: { winter: 'snowyHag' } },
  snowyHag: { url: snowHagUrl, ...bank },
  fank: { url: fankUrl, size: [6.4, 7.6], solid: 0.5, rise: 0.2, glow: 1.6 },
}

const dry = { altitude: [1.8, 600] } as const

const flora: FloraGroup[] = [
  {
    ...dry,
    kinds: ['smallBush', 'deerGrass', 'deerGrass', 'heatherDark'],
    count: 6,
    band: [8, 50],
    bias: 1.4,
  },
  {
    ...dry,
    kinds: ['heather', 'heather', 'heatherDark', 'heatherDark', 'heatherDark'],
    count: 215,
    patch: 'heather',
    band: [4.6, 50],
    bias: 1.8,
  },
  { ...dry, kinds: ['deerGrass'], count: 160, band: [4.6, 50], bias: 1.6, patch: 'grass' },
  {
    kinds: ['bracken'],
    count: 50,
    band: [6, 56],
    bias: 1.3,
    slope: 0.6,
    patch: 'bracken',
    altitude: [3, 90],
    seasons: ['summer', 'autumn'],
  },
  {
    ...dry,
    kinds: ['erratic'],
    count: 2.5,
    band: [12, 70],
    bias: 1,
  },
  {
    ...dry,
    kinds: ['hag'],
    count: 1.6,
    band: [12, 60],
    bias: 1,
    slope: 0.1,
  },
  { ...dry, kinds: ['fank'], count: 0.25, band: [18, 50], bias: 1, slope: 0.06 },
]

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))

const road = [24, 5, 13.5] as const

const golden = [-0.6, 0.1] as const

export const glen = {
  foot: 180,
  footWander: 90,
  spur: 70,
  spurLength: 300,
  far: 760,
  farWander: 160,
  coastFrom: 0.3,
  coastSpan: 0.45,
  open: 520,
  openGate: 0.1,
  moor: 0.35,
  openSoft: 0.3,
  height: 220,
  heightWander: 110,
  peak: 190,
  peakLength: 560,
  shoulder: 60,
  shoulderLength: 230,
  across: 40,
  gap: -0.3,
  gapSoft: 0.3,
  apron: 60,
  apronShare: 0.08,
  slope: 0.62,
  crag: 0.34,
  cragLeast: 0,
  cragMost: 110,
  cragLength: 380,
  steep: 2,
  dome: 0.32,
  round: 26,
  gully: 26,
  gullyLength: 240,
  gullyWidth: 0.16,
  notch: 0.14,
  notchLength: 170,
  rough: 0.2,
  wave: 0.3,
  plateau: 0.25,
  bank: 1.2,
  bankSoft: 1.2,
  bankTop: 5,
  drop: 2,
  dropSoft: 1.2,
  hummock: 2.4,
  hummockReach: 6,
  hummockSpan: 24,
} as const

interface Along {
  s: number
  seed: number
  foot: number
  top: number
  crag: number
  gully: number
}

const remembered: (Along | null)[] = [null, null]

const hillWave: Wave = { value: 0, derivative: 0 }

const roadLevel = (s: number, seed: number) =>
  road[0] +
  roadWave(s, swellLayout.span, seed + 499) * road[1] +
  roadHills(s + 129, seed + 951, hillWave).value * road[2]

const lattice = (x: number, s: number, seed: number) => {
  const column = Math.floor(x)
  const row = Math.floor(s)
  const across = smoothStep(x - column)
  const along = smoothStep(s - row)
  const near =
    latticeValue(column, row, seed) +
    (latticeValue(column + 1, row, seed) - latticeValue(column, row, seed)) * across
  const far =
    latticeValue(column, row + 1, seed) +
    (latticeValue(column + 1, row + 1, seed) - latticeValue(column, row + 1, seed)) * across
  return near + (far - near) * along
}

const hummocks = (x: number, s: number, seed: number) => {
  const span = glen.hummockSpan
  return (
    lattice(x / span, s / span, seed) +
    0.45 * lattice((x + 37) / (span / 2), (s - 19) / (span / 2), seed + 7)
  )
}

const notch = (value: number, width: number) => Math.exp(-((value / width) ** 2))

const corner = (value: number, width: number) =>
  value <= -width / 2 ? 0 : value >= width / 2 ? value : (value + width / 2) ** 2 / (2 * width)

const span = (value: number, length: number, width: number) =>
  corner(value, width) - corner(value - length, width)

const alongGlen = (s: number, side: number, seed: number): Along => {
  const known = remembered[side]
  if (known && known.s === s && known.seed === seed) return known
  const sign = side === 0 ? -1 : 1
  const coastward = Math.min(1, Math.max(0, 0.5 + roadWave(s, 2600, seed + 1029) * sign))
  const across = share((coastward - glen.coastFrom) / glen.coastSpan)
  const open = share(
    (roadWave(s + 900, 3400, seed + 3307 + side * 59) - glen.openGate) / glen.openSoft,
  )
  const spur = roadWave(s + 5, glen.spurLength, seed + 3203 + side * 7)
  const near =
    glen.foot +
    glen.footWander * (0.5 + 0.5 * roadWave(s + 17, 900, seed + 3101 + side * 13)) -
    glen.spur * spur +
    glen.open * open
  const far = glen.far + glen.farWander * roadWave(s + 41, 1300, seed + 3401 + side * 17)
  const standing = share(
    (roadWave(s + 300, 1100, seed + 3511 + side * 23) - glen.gap) / glen.gapSoft,
  )
  const peak = Math.max(0, roadWave(s + 50, glen.peakLength, seed + 3607 + side * 31))
  const crest =
    (glen.height +
      glen.heightWander * roadWave(s + 300, 1500, seed + 3701 + side * 37) +
      glen.peak * peak * peak +
      glen.shoulder * roadWave(s + 70, glen.shoulderLength, seed + 3709 + side * 41) +
      glen.across * across) *
    (0.08 + 0.92 * standing) *
    (1 - glen.moor * open) *
    (1 - glen.notch * notch(roadWave(s + 23, glen.notchLength, seed + 3803 + side), 0.1))
  const crag =
    glen.cragLeast +
    (glen.crag - glen.cragLeast) *
      share((roadWave(s + 130, glen.cragLength, seed + 3851 + side * 43) + 0.15) / 0.6)
  const along: Along = {
    s,
    seed,
    foot: near + (far - near) * across,
    top: roadLevel(s, seed) + crest,
    crag: crag * (0.4 + 0.6 * standing),
    gully: notch(roadWave(s + 11, glen.gullyLength, seed + 3907 + side * 3), glen.gullyWidth),
  }
  remembered[side] = along
  return along
}

const levelled = new Float64Array([Number.NaN, 0, 0])

const recallLevel = (s: number, seed: number) => {
  levelled[0] = s
  levelled[1] = seed
  levelled[2] = roadLevel(s, seed)
}

const mountains: Landform = (ground, x, s, distance, seed) => {
  if (levelled[0] !== s || levelled[1] !== seed) recallLevel(s, seed)
  const level = levelled[2] as number
  const near = 1 - share(Math.abs(level + ground) / glen.hummockReach)
  const hummock = near > 0 ? glen.hummock * near * hummocks(x, s, seed + 4219) : 0
  const raised = ground + hummock
  const above = level + raised
  const relief =
    above <= 0
      ? raised - glen.drop * share(-above / glen.dropSoft)
      : raised + glen.bank * share(above / glen.bankSoft) * (1 - share(above / glen.bankTop))
  const along = alongGlen(s, distance < 0 ? 0 : 1, seed)
  const climb = Math.abs(distance) - along.foot
  if (climb <= 0) return relief
  const rise = along.top - level - relief
  if (rise <= 0) return relief
  const apron = rise * glen.apronShare
  const crag = Math.min(rise * along.crag, glen.cragMost)
  const lower = rise - apron - crag - rise * glen.dome * (1 - along.crag)
  const dome = rise - apron - crag - lower
  const round = glen.round
  const cut = glen.gully * along.gully * share((climb - glen.apron) / 80)
  const at1 = glen.apron
  const at2 = at1 + lower / glen.slope
  const at3 = at2 + crag / glen.steep
  const rough = terrainField(x * 2.6 + 700, s * 2.6 - 300, seed + 4111)
  const reach = climb - cut + glen.wave * rough
  const lift =
    (apron / glen.apron) * span(reach, glen.apron, round) +
    glen.slope * span(reach - at1, at2 - at1, round * 2) +
    glen.steep * span(reach - at2, at3 - at2, round) +
    dome * share((reach - at3) / (dome / 0.3))
  const crumpled = 1 + glen.rough * (rough / 160) * share(lift / 60)
  const behind = share((reach - at3) / 300)
  return relief + lift * crumpled + behind * glen.plateau * rise * (rough / 160)
}

const moor: MoorTones = {
  grass: '#8b8263',
  heather: '#30363a',
  bloom: '#5e4c62',
  bracken: '#5f4b37',
  moss: '#505933',
  peat: '#2c231a',
  crag: '#97958d',
  path: '#94825f',
  breakup: 0.25,
}

const field: FieldTones = {
  moor,
  dry: '#7a6e48',
  dryness: 0.42,
  shade: [0.85, 0.86, 0.82],
  rock: '#5c5f60',
  soil: '#4a402c',
  gravel: '#6b5f4c',
  patchwork: 0.8,
  grit: 0.5,
}

export const highlands: Scene = {
  title: 'The Highlands',
  subtitle: 'Heather glens. Low cloud.',
  swatch: 'linear-gradient(180deg, #ccd4d8 0 34%, #6e7478 35% 52%, #6b6a4a 53% 70%, #4d5a36 71%)',
  road,
  relief: 1,
  terrace: 0,
  passSpacing: 0,
  coast: 'side',
  sand: false,
  shore: false,
  ice: false,
  peat: { bed: '#2a2118', tint: '#a49a8a' },
  snowLine: null,
  treeLine: 70,
  woodland: { threshold: 0.3, evergreen: 0.55, start: 50 },
  roadside: { trees: 4, shrubs: 12, conifers: 0.4, narrow: 0.2, thicket: 0.2, scree: 0.7 },
  grass: 6000,
  scatter: {
    near: 13,
    far: 5,
    pieces: [
      {
        shape: 'stone',
        share: 0.62,
        size: [0.04, 0.14],
        tall: 0.8,
        dark: '#4a4b46',
        light: '#7c7c74',
      },
      {
        shape: 'stone',
        share: 0.38,
        size: [0.05, 0.18],
        tall: 0.9,
        dark: '#33281c',
        light: '#5e4a34',
      },
    ],
  },
  ground: { base: '#4c5a32', light: '#7c8a4c' },
  field,
  seasons: {
    autumn: {
      ground: { base: '#3e4a2e', light: '#6e7442' },
      field: {
        ...field,
        moor: {
          ...moor,
          grass: '#927a48',
          heather: '#43352a',
          bloom: '#5c4038',
          bracken: '#83441f',
          moss: '#4f5228',
        },
        dry: '#5c3624',
        dryness: 0.38,
        shade: [0.72, 0.82, 0.7],
        rock: '#4e4c4c',
        soil: '#45402e',
      },
    },
    winter: {
      snow: true,
      ground: { base: '#d9e0e4', light: '#f1f4f6' },
      field: {
        dry: '#c9c6ba',
        dryness: 0.12,
        shade: [0.86, 0.91, 0.96],
        rock: '#959ba2',
        soil: '#b8bcb8',
        gravel: '#b7bcbc',
      },
    },
  },
  air: {
    fog: 0.2,
    haze: '#d6dde2',
    sky: '#dde6ee',
    sun: '#f6f2ea',
    sunlight: 0.95,
    ambient: 1.06,
    clearShade: 0.74,
    aerial: 0.85,
    falloff: 260,
    valley: 0.6,
    deck: { top: 13, floor: 6, swell: 5 },
    low: {
      fog: 0.3,
      haze: '#a8b2d4',
      sky: '#f2e2d6',
      sun: '#f2eee8',
      sunlight: 0.85,
      ambient: 1.6,
      clearShade: 1,
    },
    night: { ambient: 3.6, clearShade: 1, sunlight: 1.2, aerial: 1, valley: 0.5 },
  },
  landform: mountains,
  sheer: 56,
  asphalt: '#9c9a95',
  reflection: '#3e4834',
  foliage: null,
  map: null,
  falls: 6,
  palms: 0,
  kinds,
  rocks: { count: 7, large: 'erratic', small: ['stone', 'slab'] },
  cutting: ['erratic', 'erratic', 'slab'],
  flora,
  trees: {
    broadleaf: { leafed: birchUrl, bare: bareBirchUrl, turn: golden },
    spreading: { leafed: silverBirchUrl, bare: bareSilverBirchUrl, turn: golden },
    bush: { leafed: birchScrubUrl, bare: bareBirchScrubUrl, turn: golden },
    leafyBush: { leafed: willowUrl, bare: bareWillowUrl, turn: golden },
    slender: { leafed: silverBirchUrl, bare: bareSilverBirchUrl, turn: golden },
  },
  leafage: {
    tone: [1.28, 1.23, 1.16],
    turned: [0.92, 0.95, 1.4],
    keep: 0.62,
    flatten: 0.18,
    under: 0.56,
    through: 0.48,
    evergreen: [0.74, 0.7, 0.9],
    shrub: [1.1, 1.08, 1.14],
    variety: [0.16, 0.34],
    crowded: 0.2,
    turf: {
      tone: [1.16, 1, 0.78],
      keep: 0.55,
      worn: 0.04,
      sparse: 0.26,
      through: 0.2,
      straw: { summer: '#80735c', autumn: '#80603f' },
    },
  },
  herds: { species: ['deer', 'sheep', 'deer', 'cow', 'sheep'] },
  landmarks: ['cairn', 'cabin', 'cairn', 'barn'],
  harbours: {
    villages: 0.4,
    boats: 0.25,
    walls: ['#e8e6df', '#cfcac0', '#b8b2a5', '#f0eee8'],
    roofs: ['#3f4448', '#4b5054', '#55493f'],
  },
  weathering: { lichen: { tones: ['#8f9159', '#adb2a4'], cover: 0.65 } },
  dust: '#a09a86',
  grime: '#857f70',
  mud: '#33291f',
  damp: 0.35,
  sound: { climate: 'temperate', snowUnderfoot: true },
}
