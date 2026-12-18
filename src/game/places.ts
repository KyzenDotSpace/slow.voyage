import type { Landscape } from './landscapes'
import { random } from './world'

export const placeStretch = 3200

const regionKinds: Record<Landscape, readonly string[]> = {
  highlands: ['Moor', 'Fells', 'Downs'],
  alpine: ['Pass', 'Heights', 'Col'],
  desert: ['Basin', 'Flats', 'Mesa'],
  forest: ['Forest', 'Woods', 'Weald'],
  canyon: ['Canyon', 'Breaks', 'Gorge'],
  fjord: ['Sound', 'Waters', 'Inlet'],
  jungle: ['Reserve', 'Valley', 'Wilds'],
}

const regionRoots = [
  'Alder',
  'Ashen',
  'Bramble',
  'Cinder',
  'Cold',
  'Corrie',
  'Ember',
  'Fallow',
  'Gale',
  'Hollin',
  'Kestrel',
  'Lantern',
  'Marrow',
  'Morrow',
  'Quill',
  'Raven',
  'Sorrel',
  'Tamber',
  'Thistle',
  'Umber',
  'Vesper',
  'Wren',
]

const placeHeads: Record<Landscape, readonly string[]> = {
  highlands: ['Heather', 'Peat', 'Cairn', 'Gorse', 'Lark', 'Burn', 'Stag', 'Bracken'],
  alpine: ['Edel', 'Scree', 'Ibex', 'Glacier', 'Larch', 'Chamois', 'Crag', 'Snowmelt'],
  desert: ['Dust', 'Sage', 'Mirage', 'Ochre', 'Saltbush', 'Dune', 'Coyote', 'Sun'],
  forest: ['Fern', 'Moss', 'Pine', 'Owl', 'Birch', 'Hazel', 'Rowan', 'Spruce'],
  canyon: ['Red', 'Arch', 'Juniper', 'Shale', 'Hawk', 'Rust', 'Butte', 'Echo'],
  fjord: ['Tern', 'Skerry', 'Kelp', 'Seal', 'Mist', 'Cove', 'Gull', 'Tide'],
  jungle: ['Orchid', 'Vine', 'Heron', 'Monsoon', 'Teak', 'Kingfisher', 'Lotus', 'Liana'],
}

const placeTails = [
  ' Bend',
  ' Rise',
  ' Hollow',
  ' Crossing',
  ' Reach',
  ' Ridge',
  ' Corner',
  ' Run',
  'water',
  'field',
  'combe',
  'ford',
]

export interface Place {
  region: string
  name: string
  ahead: number
}

const mix = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return h ^ (h >>> 16)
}

const pick = <T>(list: readonly T[], draw: () => number) =>
  list[Math.floor(draw() * list.length) % list.length] as T

export function regionName(seed: number, landscape: Landscape) {
  const draw = random(mix(seed, -1))
  return `${pick(regionRoots, draw)} ${pick(regionKinds[landscape], draw)}`
}

const shuffledHeads = (seed: number, landscape: Landscape, block: number) => {
  const draw = random(mix(seed, block))
  const order = placeHeads[landscape].map((_, index) => index)
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(draw() * (index + 1))
    ;[order[index], order[swap]] = [order[swap] as number, order[index] as number]
  }
  return order
}

const headIndex = (seed: number, landscape: Landscape, stretch: number) => {
  const count = placeHeads[landscape].length
  const block = Math.floor(stretch / count)
  const order = shuffledHeads(seed, landscape, block)
  if (block > 0 && order[0] === shuffledHeads(seed, landscape, block - 1)[count - 1])
    [order[0], order[1]] = [order[1] as number, order[0] as number]
  return order[stretch % count] as number
}

export function placeName(seed: number, landscape: Landscape, stretch: number) {
  const draw = random(mix(stretch, seed))
  return `${placeHeads[landscape][headIndex(seed, landscape, stretch)]}${pick(placeTails, draw)}`
}

export function placeAt(seed: number, landscape: Landscape, travelled: number): Place {
  const along = Math.max(0, travelled)
  const stretch = Math.floor(along / placeStretch)
  return {
    region: regionName(seed, landscape),
    name: placeName(seed, landscape, stretch),
    ahead: (stretch + 1) * placeStretch - along,
  }
}
