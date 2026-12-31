import birchUrl from '../../assets/scenes/fjord/birch.avif'
import bareBirchUrl from '../../assets/scenes/fjord/birch-bare.avif'
import scrubUrl from '../../assets/scenes/fjord/birch-scrub.avif'
import bareScrubUrl from '../../assets/scenes/fjord/birch-scrub-bare.avif'
import slimBirchUrl from '../../assets/scenes/fjord/birch-slim.avif'
import bareSlimBirchUrl from '../../assets/scenes/fjord/birch-slim-bare.avif'
import rowanUrl from '../../assets/scenes/fjord/rowan.avif'
import bareRowanUrl from '../../assets/scenes/fjord/rowan-bare.avif'
import settlementUrl from '../../assets/scenes/fjord/settlement.glb?url'
import tundraUrl from '../../assets/scenes/fjord/tundra.glb?url'
import willowUrl from '../../assets/scenes/fjord/willow.avif'
import bareWillowUrl from '../../assets/scenes/fjord/willow-bare.avif'
import { roadHills, roadWave, smoothStep, swellLayout, terrainField, type Wave } from '../field'
import type { FieldTones, Footing, Landform, RoadsideKind, Scene } from './scene'
import {
  bush,
  fernSmall,
  fernTall,
  hillBrush,
  hillFern,
  scatteredRocks,
  shrub,
  slab,
  smallBush,
  stockRocks,
  stump,
} from './stock'
import { taper } from './taper'

type Span = RoadsideKind['size']

const plant = (part: string, size: Span): RoadsideKind => ({
  url: tundraUrl,
  part,
  size,
  solid: 0,
  glow: 1.6,
})

const brush = (part: string, size: Span): RoadsideKind => ({
  ...plant(part, size),
  drooping: true,
})

const building = (
  part: string,
  size: Span,
  solid: number,
  rise: number,
  footing: readonly Footing[],
): RoadsideKind => ({
  url: settlementUrl,
  part,
  size,
  solid,
  rise,
  glow: 1.5,
  footing,
})

const footings = {
  rorbu: [{ x: 0, z: -0.023, width: 0.9, depth: 0.76 }],
  sjohus: [{ x: 0, z: 0, width: 0.892, depth: 0.63 }],
  naust: [{ x: 0, z: 0, width: 0.92, depth: 0.526 }],
  hjell: [-0.433, -0.146, 0.143, 0.433].flatMap((x) =>
    [-0.175, 0.175].map((z) => ({ x, z, radius: 0.014 })),
  ),
}

const bedrock: RoadsideKind = { ...slab, size: [3.5, 8] }

const kinds: Record<string, RoadsideKind> = {
  ...stockRocks,
  stump,
  fernTall: { ...fernTall, grade: hillFern },
  fernSmall: { ...fernSmall, grade: hillFern },
  shrub: { ...shrub, grade: hillBrush },
  bush: { ...bush, grade: hillBrush },
  smallBush: { ...smallBush, grade: hillBrush },
  bedrock,
  juniper: {
    ...brush('juniper', [0.9, 1.9]),
    glow: 2.4,
    grade: { tone: [0.98, 0.92, 1.04], keep: 0.62, cast: 0.2, through: 0.16 },
  },
  heather: { ...brush('heather_summer', [1.2, 2.6]), glow: 1.5, looks: { autumn: 'fadedHeather' } },
  fadedHeather: { ...brush('heather_autumn', [1.2, 2.6]), glow: 1.5 },
  dwarfBirch: {
    ...brush('birch_summer', [1.1, 2.2]),
    grade: { tone: [1.06, 0.92, 0.98], keep: 0.62, cast: 0.2, through: 0.2 },
    looks: { autumn: 'turnedBirch' },
  },
  turnedBirch: brush('birch_autumn', [1.1, 2.2]),
  cottongrass: plant('cottongrass', [0.7, 1.1]),
  rorbu: {
    ...building('rorbu', [7, 8.6], 0.36, 0.73, footings.rorbu),
    looks: { winter: 'snowyRorbu' },
  },
  sjohus: {
    ...building('sjohus', [7.8, 9.4], 0.38, 0.9, footings.sjohus),
    looks: { winter: 'snowySjohus' },
  },
  naust: {
    ...building('naust', [8, 10], 0.34, 0.49, footings.naust),
    looks: { winter: 'snowyNaust' },
  },
  snowyRorbu: building('rorbu_snow', [7, 8.6], 0.36, 0.73, footings.rorbu),
  snowySjohus: building('sjohus_snow', [7.8, 9.4], 0.38, 0.9, footings.sjohus),
  snowyNaust: building('naust_snow', [8, 10], 0.34, 0.49, footings.naust),
  hjell: building('hjell', [11, 15], 0.25, 0.49, footings.hjell),
}

const shoreline = { band: [14, 110], bias: 1, slope: 0.18, altitude: [1.4, 4.5] } as const

const strand = { band: [440, 480], slope: 0.25, altitude: [1.4, 14] } as const

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))

const road = [17.5, 2, 12.5] as const

export const fjordDatum = 9

const hillWave: Wave = { value: 0, derivative: 0 }

const roadLevel = (s: number, seed: number) =>
  road[0] +
  roadWave(s, swellLayout.span, seed + 499) * road[1] +
  roadHills(s + 129, seed + 951, hillWave).value * road[2]

export const fjordShore = {
  from: 120,
  full: 400,
  foot: 12,
  keep: 520,
  out: 760,
  sink: 30,
  ease: 22,
  height: 150,
  swell: 110,
  least: 60,
  crown: 1.2,
  crag: 70,
  ridge: 0.7,
  point: 12,
} as const

export const fjordBluffs = {
  length: 420,
  gate: 0.35,
  soft: 0.25,
  near: 46,
  spread: 30,
  ragged: 8,
  notch: 40,
  crest: 70,
  breaks: 70,
  ramp: 0.2,
  knuckle: 9,
  buttress: 8,
  low: 14,
  high: 30,
  steep: 2.2,
  brow: 12,
  browLeast: 8,
  browShare: 0.7,
  toe: 6,
  toeLeast: 5,
  toeShare: 0.35,
  ledge: 9,
  ledgeLeast: 16,
  ledgeSoft: 8,
  ledgeAt: 0.45,
  ledgeWander: 0.15,
  ledgeBend: 8,
  ledgeGate: -0.2,
  talus: 0.2,
  apron: 1.4,
  lip: 0.5,
  rag: 0.4,
  crown: 14,
  tail: 130,
  meadow: 1.8,
  lawn: 36,
  lawnSoft: 26,
} as const

export const fjordRange = {
  line: 800,
  wander: 200,
  width: 150,
  crest: 300,
  gap: -0.3,
  soft: 0.2,
  ribs: 46,
  flutes: 17,
  apron: 0.36,
  skirt: 0.2,
  wooded: 0.6,
  toe: 8,
  bench: 40,
  tread: 0.55,
  ledges: 0.4,
  shelf: 90,
  landing: 18,
  strand: -3.6,
  lift: 2,
  round: 30,
} as const

const bench = (value: number, step: number, tread: number, strength: number) => {
  const level = value / step
  const floor = Math.floor(level)
  const stepped = (floor + share((level - floor - tread) / (1 - tread))) * step
  return value + strength * (stepped - value)
}

interface Along {
  s: number
  seed: number
  bluff: number
  edge: number
  cliff: number
  datum: number
  standing: number
  line: number
  tall: number
  strand: number
  wooded: number
  ledged: number
  lip: number
  broken: number
  ledge: number
  ledgeAt: number
}

const remembered: (Along | null)[] = [null, null]

const alongRoad = (s: number, side: number, seed: number): Along => {
  const known = remembered[side]
  if (known && known.s === s && known.seed === seed) return known
  const cliffs = fjordBluffs
  const range = fjordRange
  const bluffStanding = share(
    (roadWave(s + 61, cliffs.length, seed + 9001 + side * 41) - cliffs.gate) / cliffs.soft,
  )
  const along: Along = {
    s,
    seed,
    bluff: bluffStanding,
    edge:
      cliffs.near +
      cliffs.spread * (0.5 + 0.5 * roadWave(s + 5, 300, seed + 9109 + side * 7)) +
      cliffs.ragged * roadWave(s, cliffs.notch, seed + 9157 + side * 5) +
      cliffs.buttress *
        (0.6 * roadWave(s + 11, 34, seed + 9511 + side * 3) +
          0.4 * roadWave(s + 5, 21, seed + 9533 + side * 7)),
    cliff:
      bluffStanding *
      (cliffs.low +
        (cliffs.high - cliffs.low) * (0.5 + 0.5 * roadWave(s + 19, 230, seed + 9203 + side))),
    datum: fjordDatum - roadLevel(s, seed),
    standing: share((roadWave(s + 300, 800, seed + 3301 + side * 577) - range.gap) / range.soft),
    line:
      range.line +
      range.wander * roadWave(s, 1700, seed + 2203 + side * 911) +
      range.ribs * roadWave(s + 13, 170, seed + 5501 + side * 71) +
      range.flutes * roadWave(s + 7, 64, seed + 5903 + side * 37),
    tall: 0.75 + 0.45 * roadWave(s + 90, 620, seed + 4409 + side * 353),
    strand: share((roadWave(s + 170, 520, seed + 7741 + side * 19) + 0.25) / 0.3),
    wooded:
      range.wooded +
      (1 - range.wooded) * (0.5 + 0.5 * roadWave(s + 41, 380, seed + 6607 + side * 29)),
    ledged: range.ledges * share(0.5 + 0.8 * roadWave(s + 23, 260, seed + 8123 + side * 13)),
    lip:
      0.7 * roadWave(s + 31, cliffs.crest, seed + 9377 + side * 3) +
      0.3 * roadWave(s + 3, cliffs.crest * 0.4, seed + 9413 + side * 11),
    broken:
      cliffs.ramp +
      (1 - cliffs.ramp) *
        share((roadWave(s + 57, cliffs.breaks, seed + 9467 + side * 17) + 0.15) / 0.35),
    ledge: 0,
    ledgeAt: 0,
  }
  along.ledge = share((roadWave(s + 83, 110, seed + 9601 + side * 23) - cliffs.ledgeGate) / 0.3)
  along.ledgeAt =
    cliffs.ledgeAt + cliffs.ledgeWander * roadWave(s + 29, 60, seed + 9643 + side * 31)
  remembered[side] = along
  return along
}

const corner = (value: number, width: number) =>
  value <= -width / 2 ? 0 : value >= width / 2 ? value : (value + width / 2) ** 2 / (2 * width)

const bluffSteep: number = fjordBluffs.steep

const fit = (height: number, foot: number, head: number) =>
  Math.min(1, (2 * height) / (bluffSteep * (foot + head)))

const steps = (ramp: number, height: number, foot: number, head: number, slope = bluffSteep) =>
  height - corner(height - corner(ramp, slope * foot), slope * head)

const shelve = (height: number, flat: number, landing: number) =>
  height < flat ? height + landing * (flat - height) : height

const bluff = (relief: number, x: number, s: number, away: number, along: Along, seed: number) => {
  const cliffs = fjordBluffs
  const standing = along.bluff
  if (standing <= 0) return relief
  const edge =
    along.edge + cliffs.knuckle * (terrainField(x * 4.7 + 610, s * 4.7 - 830, seed + 9311) / 60)
  const fractures = terrainField(x * 12.3 + s * 4.1, s * 17.6, seed + 8341)
  const climb = away - edge - fractures * 0.042 * standing * share(away / 40)
  const floor = along.datum - fjordDatum + cliffs.meadow
  const lawn = standing * (1 - share((-climb - cliffs.lawn) / cliffs.lawnSoft))
  const ground = relief < floor ? relief + lawn * (floor - relief) : relief
  if (climb <= 0) return ground
  const height = along.cliff * (1 + cliffs.rag * along.lip) * along.broken
  const rock = height * (1 - cliffs.talus)
  const wall = rock / cliffs.steep
  const steep = bluffSteep
  const brow = Math.min(cliffs.brow, Math.max(cliffs.browLeast, wall * cliffs.browShare))
  const toe = Math.min(cliffs.toe, Math.max(cliffs.toeLeast, wall * cliffs.toeShare))
  const start = wall * cliffs.lip
  const ramp = steep * (climb - start)
  const gentle = steep * fit(rock, toe, brow)
  const single = steps(gentle * (climb - start), rock, toe, brow, gentle)
  const shelf =
    along.ledge *
    share((rock - cliffs.ledgeLeast) / cliffs.ledgeSoft) *
    share(0.63 + fractures * 0.011)
  const tread = cliffs.ledge * shelf
  let risen = single
  if (shelf > 0) {
    const lower = rock * along.ledgeAt
    const upper = rock - lower
    const below = fit(lower, toe, cliffs.ledgeBend)
    const above = fit(upper, cliffs.ledgeBend, brow)
    const bend = cliffs.ledgeBend * Math.min(below, above)
    const stepped =
      steps(ramp, lower, toe * below, bend) +
      steps(ramp - lower - steep * cliffs.ledge, upper, bend, brow * above)
    risen = single + shelf * (stepped - single)
  }
  const talus = height * cliffs.talus * share(climb / (start + wall * cliffs.apron))
  const back = 1 - share((climb - start - wall - tread - brow / 2 - cliffs.crown) / cliffs.tail)
  return ground + (talus + risen) * back
}

const walls: Landform = (ground, x, s, distance, seed) => {
  const away = Math.abs(distance)
  const along = alongRoad(s, distance < 0 ? 0 : 1, seed)
  const relief = bluff(ground, x, s, away, along, seed)
  const shore = fjordShore
  const reach = share((away - shore.from) / (shore.full - shore.from))
  if (reach <= 0) return relief
  const kept = 1 - share((away - shore.keep) / (shore.out - shore.keep))
  const rise = Math.max(0, relief - shore.foot) * kept
  const rough = terrainField(x * 2.3 + 900, s * 2.3 - 500, seed + 97)
  const jagged = Math.max(0, 1 - taper(rough, shore.point) / 60)
  const datum = along.datum
  let near = datum - shore.sink
  if (rise > 0) {
    const massif = terrainField(x * 0.6 + 4100, s * 0.6 - 2300, seed + 311)
    const top =
      Math.max(shore.least, shore.height * (1 + massif / shore.swell)) *
      (0.7 + 0.6 * jagged * jagged)
    const lifted = 1 - Math.exp(-rise / shore.ease)
    const crest = terrainField(x * 3.4 - 1700, s * 3.4 + 2900, seed + 131)
    const ridge = Math.max(0, 1 - Math.abs(crest) / shore.crag)
    near +=
      (shore.sink + top) * lifted +
      rise * shore.crown +
      top * shore.ridge * lifted * lifted * (ridge * ridge - 0.35)
  }
  const range = fjordRange
  const standing = along.standing
  if (standing <= 0) return relief + reach * (near - relief)
  const line = along.line + rough * 0.5
  const tall = range.crest * standing * along.tall * (0.8 + 0.4 * jagged) * (1 + rough / 1400)
  if (tall <= 0) return relief + reach * (near - relief)
  const inside = range.width * (0.7 + tall / 500) * 0.8
  const span = away < line ? inside : inside * 1.44
  const up = Math.max(0, 1 - taper(away - line, range.round) / span)
  const foot = line - inside
  const landing =
    along.strand *
    share((away - foot + range.shelf * (0.6 + 0.4 * jagged)) / range.landing) *
    (1 - share((away - foot - 30) / 20))
  const flat = datum + range.strand + range.lift * share(0.5 + rough / 400)
  if (up <= 0) return relief + reach * (shelve(near, flat, landing) - relief)
  const apron = range.apron * along.wooded
  const skirt = range.skirt * along.wooded
  const face =
    away > line
      ? up ** 0.8
      : up < apron
        ? (skirt * up) / apron
        : skirt + (1 - skirt) * ((up - apron) / (1 - apron)) ** 0.8
  const height = (range.toe + tall) * face
  const step = range.bench * (0.6 + 0.3 * jagged + 0.5 * share(0.5 + rough / 90))
  const climbed = bench(height, step, range.tread, along.ledged)
  const far = datum - range.toe + climbed
  return relief + reach * (shelve(Math.max(near, far), flat, landing) - relief)
}

const field: FieldTones = {
  dry: '#958c5c',
  dryness: 0.42,
  shade: [0.68, 0.8, 0.66],
  patchwork: 0.7,
  grit: 0.4,
  rock: '#6d6a64',
  soil: '#4f4a3c',
  gravel: '#96999b',
}

export const fjord: Scene = {
  title: 'Northern Lakes',
  subtitle: 'Sheer walls. Still water.',
  swatch:
    'linear-gradient(180deg, #c3d3de 0 26%, #eef2f3 27% 34%, #6f757c 35% 58%, #3f5a3a 59% 66%, #2c4658 67%)',
  road,
  relief: 1.25,
  terrace: 0,
  passSpacing: 0,
  coast: 'both',
  sand: false,
  shore: false,
  ice: false,
  snowLine: 90,
  treeLine: 110,
  woodland: {
    threshold: 0.02,
    evergreen: 0.42,
    start: 40,
    gather: 2,
    crowns: [0.6, 1.25],
    under: 0.45,
    emergent: 0.14,
    young: 0.22,
  },
  roadside: {
    trees: 13,
    shrubs: 120,
    under: 2,
    crowns: [0.7, 1.3],
    conifers: 0.32,
    narrow: 0.3,
    stature: 1.4,
    thicket: 0.55,
    scree: 0.6,
  },
  grass: 5600,
  scatter: {
    near: 14,
    far: 5,
    pieces: [
      {
        shape: 'stone',
        share: 0.6,
        size: [0.04, 0.17],
        tall: 0.95,
        dark: '#5a5e62',
        light: '#a6a9a8',
      },
      {
        shape: 'stone',
        share: 0.4,
        size: [0.06, 0.16],
        tall: 0.7,
        dark: '#2e3c1c',
        light: '#58663a',
      },
    ],
  },
  ground: { base: '#465e36', light: '#7a8652' },
  field,
  seasons: {
    autumn: {
      ground: { base: '#596450', light: '#858a66' },
      field: {
        dry: '#a08d5a',
        dryness: 0.4,
        shade: [0.8, 0.8, 0.66],
        rock: '#566070',
        soil: '#4a4638',
        gravel: '#96979a',
      },
    },
    winter: {
      snow: true,
      ground: { base: '#dde5ec', light: '#f3f6f9' },
      field: {
        dry: '#d3dbde',
        dryness: 0.08,
        shade: [0.86, 0.91, 0.95],
        rock: '#5a6068',
        soil: '#5a6066',
        gravel: '#bcc5c8',
      },
    },
  },
  air: {
    fog: 0.36,
    haze: '#d3dde6',
    sky: '#e2ecff',
    sun: '#fff7ec',
    sunlight: 1.12,
    ambient: 0.94,
    clearShade: 0.83,
    aerial: 0.75,
    falloff: 800,
    valley: 0.5,
    deck: { top: 10, floor: 3, swell: 4 },
    low: {
      fog: 0.6,
      haze: '#fff3e4',
      sky: '#f0f6ff',
      sun: '#fcecd8',
      sunlight: 1.02,
      clearShade: 1,
    },
    night: { clearShade: 1 },
  },
  landform: walls,
  groundDetail: 1.125,
  sheer: 52,
  crags: true,
  asphalt: '#9c9a95',
  reflection: '#3f5340',
  foliage: '#e4e6da',
  map: { low: [96, 122, 74], high: [146, 150, 142] },
  falls: 12,
  palms: 0,
  kinds,
  rocks: scatteredRocks(9),
  cutting: ['bedrock', 'boulder', 'boulder'],
  cover: ['heather', 'heather', 'juniper', 'fernSmall', 'dwarfBirch'],
  flora: [
    { kinds: ['stump', 'fernTall', 'fernSmall', 'shrub', 'bush', 'smallBush'], count: 5 },
    { kinds: ['juniper', 'juniper', 'juniper', 'stump'], count: 4 },
    { kinds: ['bedrock'], count: 4, band: [15, 70], bias: 1.4, slope: 0.5 },
    { kinds: ['heather'], count: 14, bias: 1.8, seasons: ['summer', 'autumn'], clumped: true },
    {
      kinds: ['dwarfBirch'],
      count: 5,
      band: [8, 44],
      altitude: [5, 220],
      seasons: ['summer', 'autumn'],
      clumped: true,
    },
    {
      kinds: ['cottongrass'],
      count: 5,
      band: [6, 30],
      slope: 0.2,
      altitude: [1.5, 14],
      seasons: ['summer'],
    },
    { ...shoreline, kinds: ['rorbu', 'rorbu', 'naust'], count: 2, far: { share: 0.6, levels: 2 } },
    { ...shoreline, kinds: ['sjohus'], count: 0.5 },
    { ...shoreline, kinds: ['hjell'], count: 0.7, band: [14, 80] },
    {
      ...strand,
      kinds: ['rorbu', 'rorbu', 'sjohus', 'naust'],
      count: 0.2,
      far: { share: 1.5, levels: 2 },
    },
    {
      kinds: [
        'fernTall',
        'fernSmall',
        'fernSmall',
        'heather',
        'heather',
        'smallBush',
        'juniper',
        'cottongrass',
      ],
      count: 180,
      band: [14, 90],
      bias: 1.3,
      slope: 0.7,
      seasons: ['summer', 'autumn'],
      clumped: true,
      understorey: true,
    },
    {
      kinds: ['heather', 'heather', 'juniper', 'fernSmall', 'smallBush'],
      count: 110,
      band: [4.6, 16],
      bias: 1.5,
      slope: 0.6,
      seasons: ['summer', 'autumn'],
      clumped: true,
    },
  ],
  trees: {
    broadleaf: { leafed: birchUrl, bare: bareBirchUrl, turn: [-0.9, -0.2] },
    spreading: { leafed: rowanUrl, bare: bareRowanUrl, turn: [0.3, 1] },
    slender: { leafed: slimBirchUrl, bare: bareSlimBirchUrl, turn: [-0.9, -0.2] },
    bush: { leafed: willowUrl, bare: bareWillowUrl, turn: [-0.7, 0] },
    leafyBush: { leafed: scrubUrl, bare: bareScrubUrl, turn: [-0.8, 0] },
  },
  leafage: {
    tone: [1.16, 1.2, 1.1],
    turned: [0.92, 0.95, 1.4],
    keep: 0.68,
    flatten: 0.18,
    under: 0.57,
    through: 0.5,
    evergreen: [0.74, 0.7, 0.92],
    shrub: [0.96, 0.93, 1],
    variety: [0.15, 0.36],
    crowded: 0.18,
    turf: {
      tone: [1.08, 0.94, 0.72],
      keep: 0.52,
      worn: 0.04,
      sparse: 0.26,
      through: 0.2,
      straw: { summer: '#8c865e', autumn: '#957c4c' },
    },
  },
  herds: { species: ['sheep', 'deer', 'sheep', 'cow'] },
  landmarks: ['lighthouse', 'cabin', 'cairn', 'lookout'],
  harbours: {
    villages: 0.5,
    boats: 0.55,
    walls: ['#a8352c', '#b8402f', '#e9e3d4', '#d9b25a', '#f2efe6', '#7d2b26'],
    roofs: ['#2f3133', '#3b3a36', '#5a3b2c'],
  },
  weathering: { lichen: { tones: ['#9c7a4a', '#a3a99b'], cover: 0.6 } },
  dust: '#a09a86',
  grime: '#857f70',
  mud: '#3a3731',
  damp: 0.25,
  sound: { climate: 'temperate', snowUnderfoot: true },
}
