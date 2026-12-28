import archUrl from '../../assets/scenes/canyon/arch.glb?url'
import brushUrl from '../../assets/scenes/canyon/brush.glb?url'
import cottonwoodUrl from '../../assets/scenes/canyon/cottonwood.avif'
import bareCottonwoodUrl from '../../assets/scenes/canyon/cottonwood-bare.avif'
import tallCottonwoodUrl from '../../assets/scenes/canyon/cottonwood-tall.avif'
import bareTallCottonwoodUrl from '../../assets/scenes/canyon/cottonwood-tall-bare.avif'
import hoganUrl from '../../assets/scenes/canyon/hogan.glb?url'
import hoodooUrl from '../../assets/scenes/canyon/hoodoo.glb?url'
import juniperUrl from '../../assets/scenes/canyon/juniper.avif'
import oldJuniperUrl from '../../assets/scenes/canyon/juniper-old.avif'
import pinyonUrl from '../../assets/scenes/canyon/pinyon.avif'
import pricklypearUrl from '../../assets/scenes/canyon/pricklypear.glb?url'
import rabbitbrushUrl from '../../assets/scenes/canyon/rabbitbrush.glb?url'
import blockUrl from '../../assets/scenes/canyon/sandstone-block.glb?url'
import slabstoneUrl from '../../assets/scenes/canyon/sandstone-slab.glb?url'
import yuccaUrl from '../../assets/scenes/canyon/yucca.glb?url'
import { latticeValue, roadHills, roadWave, smoothStep, swellLayout, type Wave } from '../field'
import type { FieldTones, FloraGroup, RoadsideKind, Scene } from './scene'
import { dryPlant } from './stock'

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))
const dice = (column: number, row: number, seed: number) =>
  (latticeValue(column, row, seed) + 1) / 2
const spread = (range: readonly [number, number], amount: number) =>
  range[0] + (range[1] - range[0]) * amount

export function ledge(across: number) {
  const t = Math.min(1, Math.max(0, across))
  const talus = 0.36 * Math.min(1, t / 0.56) ** 1.8
  const cliff = 0.55 * share((t - 0.5) / 0.2) + 0.45 * share((t - 0.64) / 0.3)
  return talus + 0.64 * cliff
}

export function stepped(value: number, step: number, riser: number, hold: number) {
  if (hold === 0) return value + 0
  const scaled = value / step
  const level = Math.floor(scaled)
  const climb = ledge((scaled - level - (1 - riser) / 2) / riser)
  return value + ((level + climb) * step - value) * hold
}

function smoothNoise(x: number, s: number, cell: number, seed: number) {
  const u = x / cell
  const v = s / cell
  const column = Math.floor(u)
  const row = Math.floor(v)
  const across = smoothStep(u - column)
  const along = smoothStep(v - row)
  const near =
    latticeValue(column, row, seed) +
    (latticeValue(column + 1, row, seed) - latticeValue(column, row, seed)) * across
  const far =
    latticeValue(column, row + 1, seed) +
    (latticeValue(column + 1, row + 1, seed) - latticeValue(column, row + 1, seed)) * across
  return near + (far - near) * along
}

export function hummocks(x: number, s: number, away: number, seed: number) {
  if (away <= 6 || away >= 230) return 0
  const fade = share((away - 6) / 8) * (1 - share((away - 140) / 90))
  if (fade <= 0) return 0
  return (smoothNoise(x, s, 12, seed + 401) * 0.3 + smoothNoise(x, s, 5, seed + 433) * 0.16) * fade
}

export function rimCountry(s: number, seed: number) {
  return share(0.44 + roadWave(s, 3400, seed + 311) * 0.8)
}

interface Monuments {
  cell: number
  cos: number
  sin: number
  salt: number
  chance: readonly [valley: number, rim: number]
  reach: readonly [number, number]
  slim: readonly [number, number]
  girth: number
  height: readonly [number, number]
  apron: readonly [number, number]
  skirt: number
  wall: number
  ledge: number
  crown: number
}

function monuments(
  cell: number,
  heading: number,
  salt: number,
  rest: Omit<Monuments, 'cell' | 'cos' | 'sin' | 'salt'>,
): Monuments {
  return { cell, cos: Math.cos(heading), sin: Math.sin(heading), salt, ...rest }
}

export const canyonMonuments = {
  mesas: monuments(760, 0.41, 101, {
    chance: [0.46, 0.3],
    reach: [130, 220],
    slim: [1.15, 2],
    girth: 62,
    height: [70, 120],
    apron: [0.3, 0.5],
    skirt: 88,
    wall: 11,
    ledge: 20,
    crown: 0.45,
  }),
  buttes: monuments(430, -0.63, 211, {
    chance: [0.46, 0.22],
    reach: [48, 96],
    slim: [1, 1.6],
    girth: 32,
    height: [62, 135],
    apron: [0.28, 0.48],
    skirt: 80,
    wall: 7,
    ledge: 10,
    crown: 0.3,
  }),
  spires: monuments(260, 1.07, 307, {
    chance: [0.34, 0.1],
    reach: [22, 48],
    slim: [1, 2.2],
    girth: 20,
    height: [46, 104],
    apron: [0.1, 0.18],
    skirt: 34,
    wall: 7,
    ledge: 0,
    crown: 0.5,
  }),
}

interface Monument {
  along: number
  across: number
  reach: number
  bound: number
  height: number
  cos: number
  sin: number
  slim: number
  first: number
  flutes: number
  apron: number
  crest: number
}

function survey(kind: Monuments, c: number, r: number, seed: number): Monument | null {
  const { cell, sin, cos } = kind
  const salt = seed + kind.salt
  const pick = dice(c, r, salt)
  if (pick >= Math.max(kind.chance[0], kind.chance[1])) return null
  const along = (c + dice(c, r, salt + 1)) * cell
  const across = (r + dice(c, r, salt + 2)) * cell
  if (pick >= spread(kind.chance, rimCountry(along * sin + across * cos, seed))) return null
  const reach = spread(kind.reach, dice(c, r, salt + 3))
  const shape = dice(c, r, salt + 5)
  const slim = Math.max(1, Math.min(spread(kind.slim, dice(c, r, salt + 6)), reach / kind.girth))
  return {
    along,
    across,
    reach,
    bound: reach * 1.32 + kind.skirt,
    height: spread(kind.height, dice(c, r, salt + 4)),
    cos: Math.cos(shape * Math.PI),
    sin: Math.sin(shape * Math.PI),
    slim,
    first: shape * 71.3,
    flutes: Math.max(3, Math.round((reach * (1 + 1 / slim) * Math.PI) / 26)),
    apron: spread(kind.apron, dice(c, r, salt + 7)),
    crest:
      dice(c, r, salt + 8) < kind.crown
        ? Math.max((reach / slim) * 0.5, kind.wall * 2 + kind.ledge + 8)
        : Number.POSITIVE_INFINITY,
  }
}

const surveyed = 64

class Survey {
  columns = new Float64Array(surveyed).fill(Number.NaN)
  rows = new Float64Array(surveyed)
  seeds = new Float64Array(surveyed)
  found: (Monument | null)[] = Array(surveyed).fill(null)
  constructor(readonly kind: Monuments) {}
  at(c: number, r: number, seed: number) {
    const slot = ((c & 7) << 3) | (r & 7)
    if (this.columns[slot] !== c || this.rows[slot] !== r || this.seeds[slot] !== seed) {
      this.columns[slot] = c
      this.rows[slot] = r
      this.seeds[slot] = seed
      this.found[slot] = survey(this.kind, c, r, seed)
    }
    return this.found[slot] ?? null
  }
}

const surveys = Object.values(canyonMonuments).map((kind) => new Survey(kind))

function standing(known: Survey, x: number, s: number, seed: number, ground: number, fade: number) {
  const { kind } = known
  const { cell, cos, sin } = kind
  const along = x * cos + s * sin
  const across = s * cos - x * sin
  const column = Math.floor(along / cell - 0.5)
  const row = Math.floor(across / cell - 0.5)
  let best = ground
  for (let index = 0; index < 4; index++) {
    const monument = known.at(column + (index & 1), row + (index >> 1), seed)
    if (!monument) continue
    const offsetAlong = along - monument.along
    const offsetAcross = across - monument.across
    const apart = offsetAlong * offsetAlong + offsetAcross * offsetAcross
    if (apart > monument.bound * monument.bound) continue
    const lift = monument.height - ground
    if (lift < 6) continue
    const { reach, slim, first, apron } = monument
    const long = (offsetAlong * monument.cos + offsetAcross * monument.sin) / reach
    const short = ((offsetAcross * monument.cos - offsetAlong * monument.sin) / reach) * slim
    const radius = Math.sqrt(long * long + short * short)
    const metres = radius > 1e-6 ? Math.sqrt(apart) / radius : reach
    const skirt = Math.min(kind.skirt, Math.max(18, (apron * lift) / 0.6))
    if ((1.27 - radius) * metres + 2.2 <= -skirt) continue
    const angle = Math.atan2(short, long)
    const outline =
      1 +
      0.13 * Math.sin(angle * 3 + first) +
      0.09 * Math.sin(angle * 5 + first * 1.7) +
      0.05 * Math.sin(angle * 8 + first * 2.9)
    const inside =
      (outline - radius) * metres + 1.2 * Math.sin(angle * monument.flutes + first * 4.3)
    if (inside <= -skirt) continue
    let raised: number
    if (inside <= 0) raised = apron * ((inside + skirt) / skirt) ** 1.6
    else {
      const lower = share(inside / kind.wall)
      const upper = share((inside - kind.wall - kind.ledge) / kind.wall)
      raised = apron + (1 - apron) * (0.58 * lower + 0.42 * upper)
      raised += 0.24 * share((inside - monument.crest) / (kind.wall * 2.5))
    }
    best = Math.max(best, ground + lift * raised * fade)
  }
  return best
}

const canyonRoad = [46, 6, 13.5] as const

const hillWave: Wave = { value: 0, derivative: 0 }

export function canyonRoadLevel(s: number, seed: number) {
  const [base, swell, hills] = canyonRoad
  return (
    base +
    roadWave(s, swellLayout.span, seed + 499) * swell +
    roadHills(s + 129, seed + 951, hillWave).value * hills
  )
}

const stretch = new Float64Array([Number.NaN, 0, 0, 0])

function recallStretch(s: number, seed: number) {
  stretch[0] = s
  stretch[1] = seed
  stretch[2] = rimCountry(s, seed)
  stretch[3] = Number.NaN
}

function stretchLevel(s: number, seed: number) {
  if (Number.isNaN(stretch[3] as number)) stretch[3] = canyonRoadLevel(s, seed)
  return stretch[3] as number
}

export function canyonLand(relief: number, x: number, s: number, distance: number, seed: number) {
  const away = Math.abs(distance)
  if (stretch[0] !== s || stretch[1] !== seed) recallStretch(s, seed)
  const rim = stretch[2] as number
  const walled = share((rim - 0.4) / 0.45)
  const open = share((away - 16) / 110)
  const rise = Math.max(relief, 0)
  const patch = 0.5 + 0.5 * Math.sin(x * 0.013 + 1.7 * Math.sin(s * 0.009 + seed))
  const benches = away < 210 ? 0.8 * share(patch * 2 - 0.5) * (1 - share((away - 90) / 120)) : 0
  const swell = stepped(rise * 0.16 * (0.3 + 0.7 * open), 7, 0.5, benches)
  const walls = walled > 0 ? stepped(rise * share((away - 26) / 90), 28, 0.75, 0.8) : swell
  const sunk =
    Math.min(relief, 0) * (0.3 + 1.15 * rim) * (0.25 + 0.5 * rim + (0.75 - 0.5 * rim) * open)
  const floor = 20 + 190 * rim * rim
  const depth = -floor * (1 - Math.exp(sunk / floor))
  const hold = 0.92 * share(rim * 1.6) * share(-depth / 12)
  const waterline = hold > 0 ? stretchLevel(s, seed) + 20 : 0
  const drowned = stepped(depth + waterline, 30, 0.55, hold) - waterline
  const ground = swell + (walls - swell) * walled + drowned + hummocks(x, s, away, seed)
  const clear = 235 - 140 * rim + 40 * roadWave(s, 900, seed + 77)
  const room = away - clear + 16 * Math.sin(s * 0.047 + 2 * Math.sin(x * 0.031))
  if (room <= 0) return ground
  const fade = share(room / 90)
  let height = ground
  for (const known of surveys) height = Math.max(height, standing(known, x, s, seed, ground, fade))
  return height
}

const sandstone = [1.05, 1.4, 1.66] as const
const block: RoadsideKind = {
  url: blockUrl,
  size: [1.3, 3.2],
  rock: true,
  tint: sandstone,
  solid: 0.4,
  rise: 0.6,
}
const slabstone: RoadsideKind = {
  url: slabstoneUrl,
  size: [0.5, 1.6],
  rock: true,
  tint: sandstone,
  solid: 0.42,
  rise: 0.32,
}
const sage: RoadsideKind = {
  url: brushUrl,
  part: 'sage',
  drooping: true,
  size: [0.8, 1.6],
  solid: 0,
  glow: 1.5,
  grade: { ...dryPlant, tone: [1.14, 1.06, 0.78], fill: 1.5, dusk: 0.47 },
}
const blackbrush: RoadsideKind = {
  url: brushUrl,
  part: 'blackbrush',
  drooping: true,
  size: [0.7, 1.3],
  solid: 0,
  glow: 1.5,
  grade: { ...dryPlant, tone: [1.6, 1.4, 1.15], fill: 1.8, dusk: 0.4 },
}
const rabbitbrushBloom: RoadsideKind = {
  url: rabbitbrushUrl,
  part: 'rabbitbrush_bloom',
  size: [0.7, 1.4],
  solid: 0,
  glow: 1.6,
  grade: { ...dryPlant, tone: [1.5, 1.2, 1.05], fill: 1.8, dusk: 0.4 },
}
const rabbitbrush: RoadsideKind = {
  ...rabbitbrushBloom,
  part: 'rabbitbrush_green',
  looks: { autumn: 'rabbitbrushBloom' },
}
const yuccaDry: RoadsideKind = {
  url: yuccaUrl,
  part: 'yucca_dry',
  size: [0.6, 1],
  solid: 0,
  glow: 1.7,
  grade: { ...dryPlant, tone: [1.4, 1.3, 1.15], fill: 1.8, dusk: 0.45 },
}
const yucca: RoadsideKind = {
  ...yuccaDry,
  part: 'yucca_bloom',
  looks: { autumn: 'yuccaDry', winter: 'yuccaDry' },
}
const pricklypear: RoadsideKind = {
  url: pricklypearUrl,
  size: [0.6, 1.4],
  solid: 0,
  glow: 1.6,
  grade: { ...dryPlant, tone: [1.45, 1.35, 1.2], fill: 1.8, dusk: 0.47 },
}
const hoodoo: RoadsideKind = {
  url: hoodooUrl,
  size: [4, 9],
  rock: true,
  tint: sandstone,
  solid: 0.3,
  rise: 1.03,
}
const arch: RoadsideKind = {
  url: archUrl,
  size: [14, 24],
  rock: true,
  tint: sandstone,
  solid: 0.46,
  rise: 0.66,
}
const hogan: RoadsideKind = {
  url: hoganUrl,
  size: [6.5, 8.5],
  solid: 0.42,
  rise: 0.47,
  glow: 1,
  footing: [
    { x: -0.059, z: 0, radius: 0.415 },
    { x: 0.41, z: 0, width: 0.175, depth: 0.22 },
  ],
}

const brushBand = [5.2, 46] as const
const flora: FloraGroup[] = [
  {
    kinds: ['sage', 'sage', 'scrub', 'pricklypear'],
    count: 12,
    band: brushBand,
    bias: 1.5,
    clumped: true,
  },
  { kinds: ['sage'], count: 16, band: brushBand, bias: 1.3, altitude: [0, 50], clumped: true },
  { kinds: ['scrub'], count: 14, band: brushBand, bias: 1.3, altitude: [44, 400], clumped: true },
  {
    kinds: ['rabbitbrush'],
    count: 6,
    band: [5, 26],
    bias: 2.2,
    altitude: [0, 54],
    clumped: true,
  },
  { kinds: ['yucca'], count: 3, band: [8, 70], bias: 1.2 },
  { kinds: ['pricklypear'], count: 3, band: [6, 44], bias: 1.4, altitude: [38, 400] },
  {
    kinds: ['hoodoo', 'block', 'block'],
    count: 2,
    band: [24, 170],
    bias: 1,
    slope: 0.3,
  },
  {
    kinds: ['arch', ...Array<string>(5).fill('block')],
    count: 1,
    band: [70, 220],
    bias: 1,
    slope: 0.2,
    altitude: [0, 72],
  },
  {
    kinds: ['hogan', ...Array<string>(7).fill('block')],
    count: 1,
    band: [40, 150],
    bias: 1,
    slope: 0.08,
    altitude: [-30, 40],
  },
  {
    kinds: ['sage', 'sage', 'rabbitbrush', 'scrub'],
    count: 40,
    band: [4.8, 14],
    bias: 1.4,
    clumped: true,
  },
]

const field: FieldTones = {
  dry: '#c6b092',
  dryness: 0.36,
  shade: [0.95, 0.9, 0.86],
  rock: '#a56a4e',
  soil: '#8a5a44',
  gravel: '#ac9684',
  patchwork: 0.7,
  grit: 1.2,
  sandy: 0.7,
}

export const canyon: Scene = {
  title: 'Red Canyon',
  subtitle: 'Mesas and long shadows.',
  swatch: 'linear-gradient(180deg, #e3c6a8 0 43%, #c9774b 44% 70%, #a55a39 71%)',
  road: canyonRoad,
  relief: 1.3,
  terrace: 0,
  passSpacing: 6000,
  coast: 'none',
  sand: false,
  shore: false,
  snowLine: null,
  treeLine: null,
  woodland: null,
  roadside: { trees: 4, shrubs: 20, conifers: 0.75, narrow: 0, scrub: 0.68, rubble: 0.55 },
  grass: 1600,
  tuftPatches: 14,
  scatter: {
    near: 13,
    far: 5,
    pieces: [
      {
        shape: 'stone',
        share: 0.8,
        size: [0.03, 0.14],
        tall: 0.75,
        dark: '#7c5c48',
        light: '#b8937a',
      },
      {
        shape: 'stone',
        share: 0.2,
        size: [0.03, 0.1],
        tall: 0.75,
        dark: '#94785f',
        light: '#cfb699',
      },
    ],
  },
  ground: { base: '#a46c52', light: '#caa286' },
  field,
  seasons: {
    autumn: {
      ground: { base: '#b25a36', light: '#d98a4e' },
      field: { ...field, dry: '#dfb060', dryness: 0.5, shade: [0.88, 0.72, 0.56] },
    },
    winter: {
      snow: true,
      ground: { base: '#d3d6de', light: '#f5f7fb' },
      field: {
        dry: '#e2ddd8',
        dryness: 0.2,
        shade: [0.92, 0.93, 0.97],
        rock: '#9c664c',
        soil: '#9c7a6c',
        gravel: '#b6a8a2',
      },
    },
  },
  asphalt: '#e8e5de',
  reflection: '#8a5236',
  foliage: '#ebe6d8',
  map: { low: [176, 104, 68], high: [222, 158, 108] },
  falls: 0,
  palms: 0,
  kinds: {
    block,
    slabstone,
    sage,
    scrub: blackbrush,
    rabbitbrush,
    rabbitbrushBloom,
    yucca,
    yuccaDry,
    pricklypear,
    hoodoo,
    arch,
    hogan,
  },
  rocks: { count: 6, large: 'block', small: ['slabstone', 'slabstone'] },
  cutting: ['block', 'block', 'slabstone'],
  flora,
  trees: {
    broadleaf: { leafed: cottonwoodUrl, bare: bareCottonwoodUrl, turn: [-1, -0.4] },
    spreading: { leafed: tallCottonwoodUrl, bare: bareTallCottonwoodUrl, turn: [-1, -0.4] },
    bush: { leafed: juniperUrl },
    leafyBush: { leafed: oldJuniperUrl },
    conifer: { leafed: pinyonUrl },
  },
  air: {
    fog: 0.85,
    haze: '#ffead4',
    sky: '#dae5ff',
    sun: '#fff1dc',
    sunlight: 1.06,
    ambient: 0.96,
    aerial: 1.1,
    falloff: 420,
    valley: 0.9,
  },
  landform: canyonLand,
  groundDetail: 2,
  leafage: {
    tone: [1.18, 1.14, 1.16],
    turned: [2.95, 3, 2.85],
    keep: 0.52,
    flatten: 0.32,
    under: 0.56,
    through: 0.5,
    evergreen: [0.8, 0.74, 0.76],
    shrub: [0.95, 0.96, 1.02],
    stem: [0.082, 0.056, 0.042],
    kinds: {
      broadleaf: [1.6, 1.6, 1.6],
      spreading: [1.7, 1.7, 1.7],
      bush: [1.27, 1.2, 1.12],
      leafyBush: [1.42, 1.34, 1.26],
      conifer: [2.6, 2.1, 1.75],
    },
    calm: { bush: 0.35, leafyBush: 0.35 },
    olive: 0.3,
    fill: 1,
    variety: [0.12, 0.2],
    crowded: 0.16,
    dust: { tone: [0.5, 0.49, 0.36], cover: 0.34 },
    turf: {
      tone: [0.62, 0.92, 0.55],
      keep: 0.42,
      worn: 0.3,
      sparse: 0.3,
      through: 0.24,
      straw: { summer: '#c0a878', autumn: '#c2a062' },
    },
  },
  herds: { species: ['horse', 'sheep', 'horse', 'goat'] },
  landmarks: ['cairn', 'cabin', 'tower'],
  dust: '#bf855a',
  grime: '#b47d5e',
  mud: '#6b4535',
  damp: 0,
  sound: { climate: 'hot', snowUnderfoot: false },
}
