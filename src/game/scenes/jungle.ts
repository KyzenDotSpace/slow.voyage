import calatheaUrl from '../../assets/scenes/jungle/calathea.glb?url'
import pachiraUrl from '../../assets/scenes/jungle/pachira.glb?url'
import type { RoadsideKind, Scene } from './scene'
import {
  fernSmall,
  fernTall,
  fernWide,
  scatteredRocks,
  stockRocks,
  stump,
  wideShrub,
} from './stock'

const pachira: RoadsideKind = { url: pachiraUrl, size: [1.2, 2.2], solid: 0, glow: 1.4 }
const calathea: RoadsideKind = { url: calatheaUrl, size: [0.7, 1.2], solid: 0, glow: 1.8 }

export const jungle: Scene = {
  title: 'Monsoon Jungle',
  subtitle: 'Thick canopy. Falling water.',
  swatch: 'linear-gradient(180deg, #bcd3c4 0 36%, #3f7a3a 37% 70%, #2c5a2c 71%)',
  road: [30, 5, 13.5],
  relief: 1.35,
  terrace: 0,
  passSpacing: 0,
  coast: 'none',
  sand: false,
  shore: true,
  ice: false,
  seasons: {
    winter: {
      ground: { base: '#465e32', light: '#809949' },
      field: {
        dry: '#927e45',
        dryness: 0.23,
        shade: [0.66, 0.77, 0.58],
        rock: '#555c50',
        soil: '#574132',
        gravel: '#5c4c38',
      },
    },
  },
  snowLine: null,
  treeLine: null,
  woodland: { threshold: -0.6, evergreen: 0.04, start: 11 },
  roadside: {
    trees: 56,
    shrubs: 400,
    conifers: 0,
    narrow: 0.3,
    stature: 1.35,
    thicket: 0.92,
    reach: 10,
  },
  grass: 14000,
  ground: { base: '#4c7a33', light: '#7aa646' },
  field: {
    dry: '#8ba24c',
    dryness: 0.08,
    shade: [0.68, 0.82, 0.58],
    rock: '#5f5c4d',
    soil: '#5b4630',
    gravel: '#5a4a36',
  },
  air: { fog: 0.42 },
  reflection: '#2f4a26',
  foliage: '#c9eeb0',
  map: { low: [66, 108, 52], high: [118, 158, 76] },
  falls: 8,
  palms: 34,
  kinds: { ...stockRocks, stump, fernTall, fernWide, fernSmall, wideShrub, pachira, calathea },
  rocks: scatteredRocks(5),
  cutting: ['boulder', 'boulder', 'slab'],
  flora: [
    {
      kinds: [
        'fernTall',
        'fernWide',
        'fernSmall',
        'stump',
        'pachira',
        'pachira',
        'pachira',
        'calathea',
        'calathea',
        'wideShrub',
      ],
      count: 18,
    },
    {
      kinds: ['fernTall', 'fernWide', 'fernSmall', 'calathea', 'calathea', 'pachira'],
      count: 120,
      band: [4.3, 12],
      bias: 1.6,
      slope: 0.7,
    },
  ],
  herds: { species: ['elephant', 'deer', 'elephant', 'goat'] },
  landmarks: ['lookout', 'cabin', 'cairn', 'tower'],
  dust: '#8f6a45',
  grime: '#8a6342',
  mud: '#3a2618',
  damp: 0.5,
  sound: { climate: 'lush', snowUnderfoot: true },
}
