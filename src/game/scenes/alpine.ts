import alpenroseUrl from '../../assets/scenes/alpine/alpenrose.glb?url'
import arveUrl from '../../assets/scenes/alpine/arve.glb?url'
import barnUrl from '../../assets/scenes/alpine/barn.glb?url'
import chaletUrl from '../../assets/scenes/alpine/chalet.glb?url'
import churchUrl from '../../assets/scenes/alpine/church.glb?url'
import flowersUrl from '../../assets/scenes/alpine/flowers.glb?url'
import larchUrl from '../../assets/scenes/alpine/larch.avif'
import bareLarchUrl from '../../assets/scenes/alpine/larch-bare.avif'
import blockUrl from '../../assets/scenes/alpine/rock-block.glb?url'
import cragUrl from '../../assets/scenes/alpine/rock-crag.glb?url'
import erraticUrl from '../../assets/scenes/alpine/rock-erratic.glb?url'
import ledgeUrl from '../../assets/scenes/alpine/rock-ledge.glb?url'
import spruceUrl from '../../assets/scenes/alpine/spruce.avif'
import { latticeValue, smoothStep } from '../field'
import type { FieldTones, RoadsideKind, Scene } from './scene'
import { hillBrush, smallBush, stump } from './stock'

const block: RoadsideKind = { url: blockUrl, size: [0.5, 1.4], rock: true, solid: 0.42, rise: 0.44 }
const ledge: RoadsideKind = { url: ledgeUrl, size: [0.7, 1.7], rock: true, solid: 0.42, rise: 0.26 }
const erratic: RoadsideKind = {
  url: erraticUrl,
  size: [1.4, 3.6],
  rock: true,
  solid: 0.42,
  rise: 0.57,
}
const crag: RoadsideKind = { url: cragUrl, size: [3.4, 7], rock: true, solid: 0.4, rise: 0.79 }
const meadowGold: RoadsideKind = {
  url: flowersUrl,
  part: 'meadow_gold',
  size: [2.4, 3.6],
  solid: 0,
  glow: 1.35,
}
const meadowViolet: RoadsideKind = {
  url: flowersUrl,
  part: 'meadow_violet',
  size: [2.4, 3.6],
  solid: 0,
  glow: 1.35,
}
const sprigGold: RoadsideKind = { ...meadowGold, part: 'sprig_gold', size: [1.3, 1.9] }
const sprigViolet: RoadsideKind = { ...meadowViolet, part: 'sprig_violet', size: [1.3, 1.9] }
const alpenroseBloom: RoadsideKind = {
  url: alpenroseUrl,
  part: 'alpenrose_bloom',
  drooping: true,
  size: [1.3, 2.6],
  solid: 0,
  glow: 1.9,
}
const alpenroseGreen: RoadsideKind = {
  url: alpenroseUrl,
  part: 'alpenrose_green',
  drooping: true,
  size: [1.3, 2.6],
  solid: 0,
  glow: 1.9,
  grade: { tone: [1, 0.9, 0.95], keep: 0.62, cast: 0.2, through: 0.18 },
}
const arve: RoadsideKind = {
  url: arveUrl,
  size: [3.2, 5.4],
  solid: 0.05,
  rise: 1.52,
  glow: 2.4,
  grade: { tone: [0.86, 0.84, 0.94], keep: 0.64, cast: 0.2, through: 0.16 },
}
const barn: RoadsideKind = {
  url: barnUrl,
  size: [5.6, 7],
  solid: 0.4,
  rise: 0.65,
  glow: 1.6,
  footing: [{ x: 0, z: 0, width: 0.82, depth: 0.725 }],
}
const chalet: RoadsideKind = {
  url: chaletUrl,
  footing: [{ x: 0, z: -0.048, width: 0.775, depth: 0.69 }],
  size: [10.5, 12.5],
  solid: 0.4,
  rise: 0.67,
  glow: 1.6,
}
const church: RoadsideKind = {
  url: churchUrl,
  size: [16, 19],
  solid: 0.3,
  rise: 1.54,
  glow: 1.5,
  footing: [
    { x: 0, z: -0.11, width: 0.446, depth: 0.742 },
    { x: 0, z: 0.363, width: 0.245, depth: 0.245 },
  ],
}

const limestone = { rock: '#74736d', soil: '#665c4a', gravel: '#8e8778' }
const meadow: FieldTones = {
  dry: '#8c9a56',
  dryness: 0.22,
  shade: [0.7, 0.82, 0.62],
  patchwork: 0.8,
  grit: 0.5,
  ...limestone,
}

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))

function wave(x: number, s: number, scale: number, seed: number) {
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

const massif = {
  from: 110,
  over: 330,
  foot: 25,
  shoulder: 115,
  ridge: 205,
  rugged: 105,
  craggy: 90,
  rough: 150,
  jag: [260, 120],
} as const

export const alpine: Scene = {
  title: 'Alpine Pass',
  subtitle: 'A little closer to the clouds.',
  swatch: 'linear-gradient(180deg, #a9c6e4 0 30%, #e6ebee 31% 44%, #9aa39c 45% 55%, #5f8f3a 56%)',
  road: [100, 14, 14],
  relief: 2.4,
  terrace: 0,
  passSpacing: 6000,
  coast: 'none',
  sand: false,
  shore: true,
  snowLine: 155,
  treeLine: 205,
  woodland: { threshold: -0.26, evergreen: 0.82, start: 60 },
  roadside: {
    trees: 30,
    shrubs: 48,
    conifers: 0.5,
    narrow: 0.3,
    stature: 1.5,
    thicket: 0.3,
    scree: 0.8,
  },
  grass: 10000,
  scatter: {
    near: 14,
    far: 5,
    pieces: [
      {
        shape: 'stone',
        share: 0.7,
        size: [0.03, 0.15],
        tall: 0.55,
        dark: '#6e6b62',
        light: '#aaa698',
      },
      {
        shape: 'cone',
        share: 0.3,
        size: [0.06, 0.12],
        tall: 1,
        dark: '#553a24',
        light: '#94714a',
        under: true,
      },
    ],
  },
  ground: { base: '#486a32', light: '#80964a' },
  field: meadow,
  seasons: {
    autumn: {
      ground: { base: '#5f7a3c', light: '#93a052' },
      field: { ...meadow, dry: '#b49a58', dryness: 0.3, shade: [0.78, 0.84, 0.6] },
    },
    winter: {
      snow: true,
      ground: { base: '#dbe3e6', light: '#f3f6f5' },
      field: {
        dry: '#dfe6e7',
        dryness: 0.08,
        shade: [0.86, 0.92, 0.98],
        rock: '#878d90',
        soil: '#a4aaa6',
        gravel: '#c6cdcd',
      },
    },
  },
  asphalt: '#9c9a95',
  reflection: '#4c6a3a',
  foliage: null,
  map: { low: [84, 126, 60], high: [142, 172, 92] },
  falls: 7,
  palms: 0,
  kinds: {
    block,
    ledge,
    erratic,
    crag,
    stump,
    smallBush: { ...smallBush, grade: hillBrush },
    meadowGold,
    meadowViolet,
    sprigGold,
    sprigViolet,
    alpenroseBloom,
    alpenroseGreen,
    arve,
    barn,
    chalet,
    church,
  },
  rocks: { count: 7, large: 'erratic', small: ['block', 'ledge'] },
  cutting: ['erratic', 'erratic', 'crag', 'block'],
  cover: ['alpenroseGreen', 'alpenroseGreen', 'smallBush'],
  flora: [
    {
      kinds: ['alpenroseGreen', 'alpenroseGreen', 'smallBush', 'stump'],
      count: 6,
      band: [9, 44],
      bias: 1.6,
      slope: 0.5,
    },
    {
      kinds: ['meadowGold', 'meadowGold', 'meadowGold', 'meadowViolet'],
      count: 44,
      band: [5.5, 46],
      bias: 1.3,
      slope: 0.14,
      altitude: [0, 110],
      seasons: ['summer'],
    },
    {
      kinds: ['meadowViolet', 'meadowViolet', 'meadowGold'],
      count: 30,
      band: [5.5, 46],
      bias: 1.3,
      slope: 0.14,
      altitude: [104, 400],
      seasons: ['summer'],
    },
    {
      kinds: ['sprigGold', 'sprigGold', 'sprigViolet'],
      count: 100,
      band: [5.5, 46],
      bias: 1.3,
      slope: 0.3,
      altitude: [0, 110],
      seasons: ['summer'],
    },
    {
      kinds: ['sprigViolet', 'sprigViolet', 'sprigGold'],
      count: 70,
      band: [5.5, 46],
      bias: 1.3,
      slope: 0.3,
      altitude: [104, 400],
      seasons: ['summer'],
    },
    {
      kinds: ['meadowViolet', 'sprigViolet'],
      count: 10,
      band: [5.5, 46],
      bias: 1.3,
      slope: 0.14,
      seasons: ['autumn'],
    },
    {
      kinds: ['alpenroseBloom'],
      count: 6,
      band: [8, 46],
      bias: 1.4,
      slope: 0.45,
      altitude: [98, 400],
      seasons: ['summer'],
    },
    {
      kinds: ['arve'],
      count: 3,
      band: [13, 46],
      bias: 1,
      slope: 0.7,
      altitude: [110, 400],
      far: { share: 0.1, levels: 2 },
    },
    {
      kinds: ['barn'],
      count: 1,
      band: [15, 46],
      bias: 1,
      slope: 0.12,
      altitude: [0, 150],
      far: { share: 0.3, levels: 2 },
    },
    {
      kinds: ['chalet'],
      count: 0.4,
      band: [20, 46],
      bias: 1,
      slope: 0.08,
      altitude: [0, 128],
      far: { share: 0.08, levels: 2 },
    },
    {
      kinds: ['church'],
      count: 0.1,
      band: [26, 46],
      bias: 1,
      slope: 0.06,
      altitude: [0, 120],
      far: { share: 0.008, levels: 2 },
    },
    {
      kinds: ['block', 'block', 'ledge'],
      count: 8,
      band: [12, 46],
      bias: 1,
      slope: 0.6,
      altitude: [112, 400],
    },
    {
      kinds: ['crag'],
      count: 1,
      band: [20, 46],
      bias: 1,
      slope: 0.6,
      altitude: [116, 400],
      far: { share: 0.05, levels: 2 },
    },
    {
      kinds: ['alpenroseGreen', 'alpenroseGreen', 'smallBush'],
      count: 40,
      band: [4.6, 16],
      bias: 1.5,
      slope: 0.6,
    },
    {
      kinds: ['alpenroseGreen', 'alpenroseGreen', 'smallBush'],
      count: 40,
      band: [9, 34],
      bias: 1.2,
      slope: 0.75,
      climb: 0.18,
      clumped: true,
    },
    {
      kinds: ['arve', 'alpenroseGreen', 'alpenroseGreen'],
      count: 6,
      band: [10, 34],
      bias: 1.2,
      slope: 0.7,
      climb: 0.18,
      clumped: true,
      altitude: [110, 400],
    },
  ],
  trees: {
    conifer: { leafed: spruceUrl },
    slender: { leafed: larchUrl, bare: bareLarchUrl, turn: [-0.8, -0.1] },
  },
  air: {
    fog: 0.15,
    haze: '#f2f6ff',
    sky: '#cfe0ff',
    sun: '#fff9ee',
    sunlight: 1.1,
    ambient: 0.94,
    aerial: 0.8,
    falloff: 900,
    valley: 0.6,
    deck: { top: 84, floor: 70, swell: 10 },
  },
  landform: (relief, x, s, distance, seed) => {
    const away = share((Math.abs(distance) - massif.from) / massif.over)
    if (away === 0 || relief <= 0) return relief
    const lift = away * share((relief - massif.foot) / massif.shoulder)
    if (lift === 0) return relief
    const warp = wave(x, s, 387, seed + 231) * 102 + wave(x, s, 126, seed + 292) * 24
    const strike = x * 0.84 + s * 0.54 + warp
    const dip = s * 0.84 - x * 0.54 - warp * 0.43
    const range = 0.38 + 0.62 * share(wave(strike, dip, 900, seed + 311) * 0.9 + 0.4)
    const ridge = 1 - Math.abs(wave(strike * 0.61, dip, 420, seed + 733))
    const coarse = (1 - Math.abs(wave(strike, dip * 1.55, massif.jag[0], seed + 947))) ** 2
    const fine =
      (1 - Math.abs(wave(strike + coarse * 31, dip * 1.64, massif.jag[1], seed + 829))) ** 2
    const spur = wave(strike + dip * 0.28, dip * 1.75 + coarse * 19, 112, seed + 811)
    const fluting = 1 - Math.sqrt((spur + 0.45 * fine - 0.15) ** 2 + 0.009)
    const rugged = share((relief - massif.craggy) / massif.rough) * massif.rugged
    return (
      relief +
      lift *
        range *
        (ridge * ridge * massif.ridge +
          (coarse * 0.56 + fine * 0.34 + (fluting * fluting - 0.22) * 0.32) * rugged)
    )
  },
  leafage: {
    tone: [1.2, 1.17, 1.06],
    turned: [0.92, 0.95, 1.4],
    keep: 0.62,
    flatten: 0.18,
    under: 0.56,
    through: 0.48,
    evergreen: [0.72, 0.67, 0.86],
    shrub: [0.94, 0.9, 0.96],
    variety: [0.16, 0.34],
    crowded: 0.2,
    turf: {
      tone: [1.05, 0.88, 0.65],
      keep: 0.5,
      worn: 0.1,
      sparse: 0.26,
      through: 0.2,
      straw: { summer: '#9c9468', autumn: '#9c8558' },
    },
  },
  herds: { species: ['cow', 'cow', 'goat', 'cow', 'deer'], ceiling: 150 },
  landmarks: ['cabin', 'cairn', 'mast', 'lookout'],
  harbours: {
    villages: 0.55,
    boats: 0.45,
    walls: ['#efe8d8', '#f3eee2', '#e6d5b0', '#d9c7a3', '#c98d5a'],
    roofs: ['#5a3a2a', '#4a3a30', '#9a4a32', '#6b6660'],
  },
  weathering: { wet: 0, lichen: { tones: ['#a67c46', '#a9ada0'], cover: 0.6 } },
  dust: '#aca69a',
  grime: '#8d877b',
  mud: '#433e36',
  damp: 0.1,
  sound: { climate: 'temperate', snowUnderfoot: true },
}
