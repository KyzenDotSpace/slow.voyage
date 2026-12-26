import alderUrl from '../../assets/scenes/forest/alder.avif'
import bareAlderUrl from '../../assets/scenes/forest/alder-bare.avif'
import hemlockUrl from '../../assets/scenes/forest/hemlock.avif'
import mapleUrl from '../../assets/scenes/forest/maple.avif'
import bareMapleUrl from '../../assets/scenes/forest/maple-bare.avif'
import tallMapleUrl from '../../assets/scenes/forest/maple-tall.avif'
import bareTallMapleUrl from '../../assets/scenes/forest/maple-tall-bare.avif'
import nurseLogUrl from '../../assets/scenes/forest/nurse-log.glb?url'
import snowyNurseLogUrl from '../../assets/scenes/forest/nurse-log-snow.glb?url'
import salalUrl from '../../assets/scenes/forest/salal.avif'
import salmonberryUrl from '../../assets/scenes/forest/salmonberry.avif'
import bareSalmonberryUrl from '../../assets/scenes/forest/salmonberry-bare.avif'
import snagUrl from '../../assets/scenes/forest/snag.glb?url'
import swordFernUrl from '../../assets/scenes/forest/sword-fern.glb?url'
import type { FieldTones, RoadsideKind, Scene } from './scene'
import { scatteredRocks, smallBush, stockRocks, stump } from './stock'

const fern = { url: swordFernUrl, solid: 0, glow: 3.2, buried: true } as const

const kinds: Record<string, RoadsideKind> = {
  ...stockRocks,
  stump,
  smallBush,
  swordLarge: { ...fern, part: 'sword_large', size: [1.8, 2.6] },
  swordWide: { ...fern, part: 'sword_wide', size: [1.6, 2.3] },
  swordSmall: { ...fern, part: 'sword_small', size: [1.0, 1.6] },
  nurseLog: {
    url: nurseLogUrl,
    size: [3.4, 5.2],
    solid: 0.22,
    lying: true,
    rise: 0.25,
    glow: 1.8,
    looks: { winter: 'snowyNurseLog' },
  },
  snowyNurseLog: {
    url: snowyNurseLogUrl,
    size: [3.4, 5.2],
    solid: 0.22,
    lying: true,
    rise: 0.25,
    glow: 1.8,
  },
  snag: { url: snagUrl, size: [1.9, 3], solid: 0.31, rise: 4.12, glow: 1.8 },
}

const ferns = [
  'swordLarge',
  'swordLarge',
  'swordLarge',
  'swordWide',
  'swordWide',
  'swordWide',
  'swordSmall',
  'swordSmall',
]

const field: FieldTones = {
  dry: '#5f6a36',
  dryness: 0.06,
  shade: [0.6, 0.74, 0.56],
  rock: '#5b6656',
  soil: '#3a2e22',
  gravel: '#5e5240',
}

export const forest: Scene = {
  title: 'Old Forest',
  subtitle: 'Giant firs. Moss and mist.',
  swatch: 'linear-gradient(180deg, #c9d0cf 0 38%, #3e5a3a 39% 70%, #2c4430 71%)',
  road: [34, 6, 13.5],
  relief: 1.15,
  terrace: 0,
  passSpacing: 0,
  coast: 'none',
  sand: false,
  shore: true,
  snowLine: null,
  treeLine: null,
  woodland: {
    threshold: -0.58,
    evergreen: 0.72,
    start: 10.5,
    gather: 1.6,
    under: 0.5,
    underFade: [40, 70],
    undergrowth: 1,
    emergent: 0.1,
    young: 0.3,
  },
  roadside: {
    trees: 52,
    shrubs: 220,
    conifers: 0.7,
    narrow: 0.12,
    stature: 2.1,
    thicket: 0.45,
    under: 1.5,
    reach: 10.5,
  },
  grass: 2400,
  scatter: null,
  ground: { base: '#4b4a2e', light: '#61793a' },
  field,
  seasons: {
    autumn: {
      ground: { base: '#4b4a2e', light: '#6a7038' },
      field: { ...field, dry: '#7e7440', dryness: 0.16, shade: [0.7, 0.72, 0.54] },
    },
    winter: {
      snow: true,
      ground: { base: '#c9d2d4', light: '#e9eef0' },
      field: {
        dry: '#5d6a52',
        dryness: 0.18,
        shade: [0.86, 0.9, 0.93],
        rock: '#6a7068',
        soil: '#5c5a52',
        gravel: '#b2b8b6',
      },
    },
  },
  air: {
    fog: 2.2,
    layers: 0.0026,
    haze: '#f2e4d2',
    sky: '#f3e9dc',
    sun: '#fbf5e6',
    sunlight: 0.86,
    ambient: 1.1,
    clearShade: 0.55,
    low: {
      fog: 1.5,
      ambient: 2.1,
      clearShade: 1,
      layers: 0.0044,
      haze: '#f6ead6',
      sky: '#e2ece6',
      sun: '#fae6c8',
      sunlight: 1,
    },
    night: {
      layers: 0.0052,
      haze: '#e2e6e0',
      sky: '#f3f1ec',
      sun: '#f4f2ea',
      sunlight: 0.62,
      ambient: 1.35,
      clearShade: 1,
    },
  },
  reflection: '#34463a',
  foliage: null,
  map: { low: [48, 74, 44], high: [86, 108, 64] },
  falls: 4,
  palms: 0,
  kinds,
  rocks: scatteredRocks(4),
  cutting: ['boulder', 'boulder', 'slab'],
  flora: [
    { kinds: ['swordLarge', 'swordWide', 'smallBush', 'stump'], count: 8 },
    {
      kinds: [...ferns, 'smallBush', 'smallBush'],
      count: 420,
      band: [4.3, 12],
      bias: 1.7,
      slope: 0.7,
    },
    {
      kinds: [...ferns, 'smallBush'],
      count: 420,
      band: [4.3, 30],
      bias: 1.3,
      climb: 0.55,
      slope: 1.3,
    },
    {
      kinds: [...ferns, ...ferns, 'smallBush', 'smallBush', 'stump'],
      count: 1600,
      band: [12, 44],
      bias: 1,
      slope: 0.6,
      woodland: 0.35,
      light: 0.55,
      far: { share: 0.6, levels: 2 },
    },
    {
      kinds: ['nurseLog', 'nurseLog', 'nurseLog', 'snag'],
      count: 12,
      band: [9, 45],
      bias: 1.3,
      slope: 0.3,
    },
    {
      kinds: ['boulder', 'stone', 'stone', 'slab'],
      count: 16,
      band: [7, 40],
      bias: 1.2,
      slope: 0.9,
    },
    {
      kinds: ['smallBush', 'smallBush', 'swordWide'],
      count: 90,
      band: [4.6, 12],
      bias: 1.4,
      slope: 0.7,
    },
  ],
  boles: 0.45,
  trees: {
    conifer: { leafed: hemlockUrl },
    broadleaf: { leafed: tallMapleUrl, bare: bareTallMapleUrl, turn: [-1, -0.5] },
    spreading: { leafed: mapleUrl, bare: bareMapleUrl, turn: [-1, -0.4] },
    slender: { leafed: alderUrl, bare: bareAlderUrl, turn: [-1, -0.7] },
    bush: { leafed: salalUrl },
    leafyBush: { leafed: salmonberryUrl, bare: bareSalmonberryUrl, turn: [-0.6, 0.3] },
  },
  herds: { species: ['deer'] },
  landmarks: ['lookout', 'cabin', 'cairn', 'mast'],
  harbours: {
    villages: 0.45,
    boats: 0.4,
    walls: ['#e9d9b5', '#d8a86a', '#c9785a', '#efe6d2', '#e3c38f'],
    roofs: ['#a24a30', '#8e3f2a', '#b5583a'],
  },
  weathering: { wet: 0 },
  dust: '#7d6a52',
  grime: '#6c5c48',
  mud: '#2a2118',
  damp: 0.25,
  sound: { climate: 'temperate', snowUnderfoot: true },
}
