import { expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { crossfall, type Roadway, roadWidths, roadways } from './road'
import {
  ConditionWindow,
  conditionRowLength,
  type DrainSample,
  levelBed,
  paintConditionRow,
  potholeDepth,
  puddleBreakAt,
  puddleDepth,
  type RoadBed,
  roadConditionAt,
  roadConditionLayout,
  skidAt,
  skidLayout,
} from './road-condition'
import { defaults, World } from './world'

const seed = defaults.seed
const roadway = roadways[defaults.roadWidth]
const samples = Array.from({ length: 4000 }, (_, index) => ({
  s: index * 0.61,
  distance: ((index * 37) % 100) / 100 - 0.5,
})).map(({ s, distance }) => ({ s, distance: distance * roadway.halfWidth * 2 }))

function likeness(first: number, second: number, from = 0, shift = 0) {
  let water = 0
  let scarred = 0
  let matched = 0
  for (const { s, distance } of samples) {
    const here = roadConditionAt(levelBed(first, roadway), from + s, distance)
    const there = roadConditionAt(levelBed(second, roadway), from + s + shift, distance)
    water += Math.abs(here.water - there.water) / samples.length
    if (here.damage > 0.2 || here.patch > 0.5 || there.damage > 0.2 || there.patch > 0.5) {
      scarred++
      if (Math.abs(here.damage - there.damage) < 0.02 && Math.abs(here.patch - there.patch) < 0.02)
        matched++
    }
  }
  return { water, scarred, matched: matched / Math.max(1, scarred) }
}

test('the road never wears the same way twice, at the old period or any other', () => {
  for (const period of [600, 1200, 2400, 4800, 7200, 2400 * 13, 96000, 2400 * 4096, 5e7]) {
    for (const from of [0, 31000, 4.2e6]) {
      const like = likeness(seed, seed, from, period)
      expect(like.water).toBeGreaterThan(0.05)
      expect(like.scarred).toBeGreaterThan(samples.length * 0.03)
      expect(like.matched).toBeLessThan(0.35)
    }
  }
  expect(likeness(seed, seed).water).toBe(0)
})

test('each world seed wears its road differently', () => {
  for (const other of [seed + 1, 7, 99999]) {
    const like = likeness(seed, other)
    expect(like.water).toBeGreaterThan(0.05)
    expect(like.matched).toBeLessThan(0.35)
  }
})

test('wear is as varied a long way down the road as at the start', () => {
  for (const from of [0, 5e5, 5e7]) {
    let total = 0
    let spread = 0
    let holes = 0
    for (const { s, distance } of samples) {
      const here = roadConditionAt(levelBed(seed, roadway), from + s, distance)
      total += here.water / samples.length
      spread += Math.abs(here.water - 0.45) / samples.length
      if (here.damage > 0.5) holes++
    }
    expect(total).toBeGreaterThan(0.3)
    expect(total).toBeLessThan(0.6)
    expect(spread).toBeGreaterThan(0.05)
    expect(holes).toBeGreaterThan(2)
  }
})

function drawn(
  window: ConditionWindow,
  { halfWidth }: Roadway,
  s: number,
  distance: number,
  channel: number,
) {
  const { rows, columns } = roadConditionLayout
  const across = Math.max(0, Math.min(1, distance / (halfWidth * 2) + 0.5)) * columns - 0.5
  const along = s / conditionRowLength - 0.5
  const column = Math.max(0, Math.min(columns - 2, Math.floor(across)))
  const row = Math.floor(along)
  const blendAcross = Math.max(0, Math.min(1, across - column))
  const blendAlong = along - row
  const texel = (r: number, c: number) =>
    window.data[((((r % rows) + rows) % rows) * columns + c) * 4 + channel] ?? 0
  return (
    ((texel(row, column) * (1 - blendAcross) + texel(row, column + 1) * blendAcross) *
      (1 - blendAlong) +
      (texel(row + 1, column) * (1 - blendAcross) + texel(row + 1, column + 1) * blendAcross) *
        blendAlong) /
    255
  )
}

test.each(roadWidths)(
  'the window the road shader samples holds exactly the %s pavement the wheels feel',
  (width) => {
    const roadway = roadways[width]
    const window = new ConditionWindow()
    const { rows, behind, span } = roadConditionLayout
    const keys = ['water', 'dirt', 'damage', 'patch'] as const
    let at = 180
    const first = window.cover(levelBed(seed, roadway), at)
    expect(first.fresh).toBe(true)
    expect(first.dirty.length).toBe(rows)
    for (const move of [0, 0.3, 37.4, 512, -260, 1900, 0.01, 6e6, 44.4, -3, 5e7]) {
      const before = window.first
      at += move
      const update = window.cover(levelBed(seed, roadway), at)
      const advanced = Math.abs(window.first - before)
      expect(update.fresh).toBe(advanced >= rows)
      expect(update.dirty.length).toBe(Math.min(rows, advanced))
      expect(new Set(update.dirty).size).toBe(update.dirty.length)
      for (let sample = 0; sample < 300; sample++) {
        const s = at - behind + 1 + ((sample * 7.919) % (span - 2))
        const distance = (((sample * 37) % 100) / 100 - 0.5) * roadway.halfWidth * 2
        const felt = roadConditionAt(levelBed(seed, roadway), s, distance)
        for (const [channel, key] of keys.entries())
          expect(drawn(window, roadway, s, distance, channel)).toBeCloseTo(felt[key], 10)
      }
    }
    expect(window.cover(levelBed(seed + 1, roadway), at).fresh).toBe(true)
    const other = roadWidths.find((choice) => choice !== width) ?? width
    expect(window.cover(levelBed(seed + 1, roadways[other]), at).fresh).toBe(true)
  },
)

test('the window reaches past every stretch of road that is drawn', () => {
  const { behind, span } = roadConditionLayout
  expect(behind).toBeGreaterThanOrEqual(250 + 160 + 120)
  expect(span - behind).toBeGreaterThanOrEqual(15 * 120)
})

test('only a broken road has potholes, and they stay shallow', () => {
  let deepest = 0
  for (const { s, distance } of samples) {
    expect(potholeDepth('worn', levelBed(seed, roadway), s, distance)).toBe(0)
    expect(potholeDepth('fresh', levelBed(seed, roadway), s, distance)).toBe(0)
    deepest = Math.max(deepest, potholeDepth('broken', levelBed(seed, roadway), s, distance))
  }
  expect(deepest).toBeGreaterThan(0.03)
  expect(deepest).toBeLessThanOrEqual(roadConditionLayout.potholeDepth)
})

test('puddles gather only in the wet and spread in a storm', () => {
  const covered = (weather: string) =>
    samples.filter(
      ({ s, distance }) =>
        puddleDepth(
          weather,
          levelBed(seed, roadway),
          s,
          distance,
          undefined,
          puddleBreakAt(seed, distance, s),
        ) > 0.5,
    ).length
  expect(covered('clear')).toBe(0)
  expect(covered('rain')).toBeGreaterThan(samples.length * 0.05)
  expect(covered('storm')).toBeGreaterThan(covered('rain'))
  expect(covered('storm')).toBeLessThan(samples.length * 0.6)
})

test('a broken road lowers the pavement under a wheel', () => {
  const smooth = new World({ ...defaults })
  const broken = new World({ ...defaults, roadWear: 'broken' })
  let dropped = 0
  for (let s = 0; s < 1200; s += 0.5) {
    const road = smooth.road(s)
    const x = road.x + Math.cos(road.yaw) * 1.4
    const gap = smooth.surface(x, s).height - broken.surface(x, s).height
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(broken.surface(x, s).onRoad).toBe(true)
    dropped = Math.max(dropped, gap)
  }
  expect(dropped).toBeGreaterThan(0.02)
})

test('autodrive holds a potholed road for a minute and feels the holes', () => {
  const settings = { ...defaults, roadWear: 'broken' as const }
  const car = new CarPhysics(new World(settings))
  car.reset(0)
  let deepest = 0
  for (let step = 0; step < 60 * 120; step++) {
    car.update(1 / 120, car.autoInput(settings.cruiseSpeed), settings)
    if (step > 240) expect(car.offroad).toBe(false)
    for (const wheel of car.suspension.wheels)
      deepest = Math.max(deepest, car.world.road(wheel.s).y - wheel.ground)
  }
  expect(car.hits).toBe(0)
  expect(car.distance).toBeGreaterThan(900)
  expect(deepest).toBeGreaterThan(0.02)
})

test('standing water drags a wheel and takes grip only in the wet', () => {
  const soaked = new CarPhysics(new World({ ...defaults, weather: 'storm' }))
  const dry = new CarPhysics(new World({ ...defaults }))
  let wettest = 0
  for (const car of [soaked, dry]) {
    car.reset(0)
    for (let step = 0; step < 40 * 120; step++) {
      car.update(1 / 120, car.autoInput(22), car.world.settings)
      for (const wheel of car.suspension.wheels) {
        if (car === dry) expect(wheel.puddle).toBe(0)
        else wettest = Math.max(wettest, wheel.puddle)
      }
    }
    expect(car.hits).toBe(0)
    expect(car.offroad).toBe(false)
  }
  expect(wettest).toBeGreaterThan(0.5)
  expect(soaked.distance).toBeGreaterThan(500)
})

test('puddle edges wander with the same breakup the road shader draws, without changing cover', () => {
  let plain = 0
  let broken = 0
  let moved = 0
  for (const { s, distance } of samples) {
    const before = puddleDepth('rain', levelBed(seed, roadway), s, distance) > 0.5
    const after =
      puddleDepth(
        'rain',
        levelBed(seed, roadway),
        s,
        distance,
        undefined,
        puddleBreakAt(seed, distance, s),
      ) > 0.5
    if (before) plain++
    if (after) broken++
    if (before !== after) moved++
  }
  expect(moved).toBeGreaterThan(samples.length * 0.01)
  expect(Math.abs(broken - plain)).toBeLessThan(plain * 0.2)
  expect(puddleBreakAt(seed, 4, 9)).toBe(puddleBreakAt(seed, 4, 9))
  expect(puddleBreakAt(seed, 4, 9)).not.toBe(puddleBreakAt(seed + 1, 4, 9))
  const reach = roadConditionLayout.puddleBreak.reduce((sum, { amount }) => sum + amount / 2, 0)
  for (let x = -3; x <= 3; x += 0.7)
    expect(Math.abs(puddleBreakAt(seed, x, x * 13))).toBeLessThanOrEqual(reach)
})

function shaped(drain: Partial<DrainSample>, key: string): RoadBed {
  const sample = { grade: 0, bank: 0, sag: 0, deck: false, ...drain }
  return { seed, roadway, key, drain: () => sample }
}

function cover(bed: RoadBed, weather = 'storm') {
  let wet = 0
  for (const { s, distance } of samples)
    if (puddleDepth(weather, bed, s, distance, undefined, puddleBreakAt(seed, distance, s)) > 0.5)
      wet++
  return wet / samples.length
}

test('water pools on flat road and in dips, thins on grades without vanishing, and drains off bridge decks', () => {
  const flat = cover(shaped({}, 'flat'))
  expect(flat).toBeGreaterThan(0.05)
  for (const [grade, name] of [
    [0.04, 'climb'],
    [-0.06, 'descent'],
  ] as const) {
    const sloped = cover(shaped({ grade }, name))
    expect(sloped).toBeLessThan(flat * 0.6)
    expect(sloped).toBeGreaterThan(flat * 0.1)
  }
  expect(cover(shaped({ grade: 0.12 }, 'steep'))).toBeLessThan(
    cover(shaped({ grade: 0.04 }, 'climb')),
  )
  expect(cover(shaped({ grade: 0.04, sag: 0.3 }, 'dip'))).toBeGreaterThan(flat)
  expect(cover(shaped({ deck: true }, 'deck'))).toBe(0)
})

test('water runs off the crown and the banking and lies along the low edge', () => {
  const side = (bed: RoadBed, low: boolean) => {
    let wet = 0
    let seen = 0
    for (let index = 0; index < 20000; index++) {
      const s = index * 0.61
      const distance = (low ? -1 : 1) * (roadway.halfWidth - 0.4)
      seen++
      if (puddleDepth('storm', bed, s, distance) > 0.5) wet++
    }
    return wet / seen
  }
  const middle = (bed: RoadBed) => {
    let wet = 0
    for (let index = 0; index < 20000; index++)
      if (puddleDepth('storm', bed, index * 0.61, roadway.lane / 2) > 0.5) wet++
    return wet / 20000
  }
  const crowned = shaped({}, 'crowned')
  expect(side(crowned, true)).toBeGreaterThan(middle(crowned) * 2)
  const banked = shaped({ bank: 0.06 }, 'banked')
  const lowSide = crossfall(0.06, -roadway.halfWidth) < crossfall(0.06, roadway.halfWidth)
  expect(side(banked, lowSide)).toBeGreaterThan(side(banked, !lowSide) * 2)
})

test('a real road keeps its puddles off the bridge decks it crosses', () => {
  const world = new World({ ...defaults, landscape: 'fjord', seed: 7 })
  const bed = world.bed
  for (let s = 9460; s < 9540; s += 0.5)
    for (const distance of [-2, 0, 2]) expect(puddleDepth('storm', bed, s, distance)).toBe(0)
  expect(world.bed).toBe(bed)
})

test('rain leaves standing puddles on rolling roads, not only on the level', () => {
  for (const landscape of ['fjord', 'forest'] as const) {
    const bed = new World({ ...defaults, landscape }).bed
    const share = (weather: string) => {
      let wet = 0
      let seen = 0
      for (let s = 0; s < 3000; s += 1.5)
        for (let distance = -3; distance <= 3; distance += 0.5) {
          seen++
          if (
            puddleDepth(
              weather,
              bed,
              s,
              distance,
              undefined,
              puddleBreakAt(bed.seed, distance, s),
            ) > 0.5
          )
            wet++
        }
      return wet / seen
    }
    expect(share('rain')).toBeGreaterThan(0.06)
    expect(share('rain')).toBeLessThan(0.18)
    expect(share('storm')).toBeGreaterThan(share('rain'))
  }
})

test('rain pools in the wheel ruts and along the edge in short broken patches, leaving the crown mostly dry', () => {
  const track = roadway.lane - 0.12
  const wet = { edge: 0, rut: 0, crown: 0 }
  const seen = { edge: 0, rut: 0, crown: 0 }
  const runs: number[] = []
  for (const other of [seed, 7]) {
    const bed = levelBed(other, roadway)
    let run = 0
    for (let s = 200; s < 1700; s += 0.5) {
      for (const distance of [-3.6, -track, -0.3, 0.3, track, 3.6]) {
        const out = Math.abs(distance)
        const zone = out > 3 ? 'edge' : out > 1 ? 'rut' : 'crown'
        const pooled =
          puddleDepth('rain', bed, s, distance, undefined, puddleBreakAt(other, distance, s)) > 0.5
        wet[zone] += pooled ? 1 : 0
        seen[zone]++
        if (distance === track) {
          if (pooled) run += 0.5
          else if (run > 0) {
            runs.push(run)
            run = 0
          }
        }
      }
    }
  }
  const share = (zone: keyof typeof wet) => wet[zone] / seen[zone]
  expect(share('edge')).toBeGreaterThan(share('crown') * 4)
  expect(share('rut')).toBeGreaterThan(share('crown') * 3)
  expect(share('rut')).toBeLessThan(0.5)
  runs.sort((a, b) => a - b)
  expect(runs[runs.length >> 1] ?? 0).toBeLessThan(5)
})

const wheelsFeel = {
  highlands: 3222173406,
  alpine: 309906334,
  desert: 3140875762,
  forest: 1385743073,
  canyon: 3438464134,
  fjord: 907403518,
  jungle: 4008209121,
} as const

test('the water, dirt and potholes the wheels feel are untouched by the skid marks', () => {
  const row = new Uint8Array(roadConditionLayout.columns * 4)
  for (const landscape of landscapeIds) {
    const bed = new World({ ...defaults, landscape }).bed
    let sum = 2166136261
    for (let index = 0; index < 3000; index++) {
      paintConditionRow(bed, index, row, 0)
      for (let cell = 0; cell < row.length; cell++)
        if (cell % 4 < 3) sum = Math.imul(sum ^ (row[cell] ?? 0), 16777619)
    }
    expect(sum >>> 0).toBe(wheelsFeel[landscape])
  }
})

test('old skid marks lie before bends in the lane that enters them and never on a straight', () => {
  expect(skidLayout.level).toBeLessThan(0.3)
  const straight = levelBed(seed, roadway)
  for (let s = 0; s < 4000; s += 2)
    for (const side of [1, -1] as const) expect(skidAt(straight, s, side)).toBe(0)
  for (const landscape of landscapeIds) {
    const { bed } = new World({ ...defaults, landscape })
    for (const side of [1, -1] as const) {
      let marked = 0
      let total = 0
      let runs = 0
      let last = 0
      const reach = skidLayout.look + skidLayout.length[1] / 2
      for (let step = 0; step < 12000; step++) {
        const level = skidAt(bed, step * 0.5, side)
        total++
        expect(level).toBeLessThanOrEqual(skidLayout.level)
        if (level > 0) {
          marked++
          if (last === 0) runs++
        }
        if (level > 0.1 && step % 7 === 0) {
          let most = 0
          for (let ahead = 0; ahead <= reach; ahead += 2)
            most = Math.max(most, Math.abs(bed.drain(step * 0.5 + side * ahead).bank))
          expect(most).toBeGreaterThanOrEqual(skidLayout.bend * 0.9)
        }
        last = level
      }
      expect(marked / total).toBeGreaterThan(0.005)
      expect(marked / total).toBeLessThan(0.12)
      expect(runs).toBeGreaterThan(5)
    }
  }
})
