import { describe, expect, it, test } from 'bun:test'
import {
  cleanDirt,
  type DirtConditions,
  type DirtState,
  dirtLayers,
  dirtLevel,
  dirtRates,
  dirtTone,
  groundCover,
  groundCovers,
  keepDirt,
  loadDirt,
  stepDirt,
  stillConditions,
  surveyGround,
  washDirt,
  wornDirt,
} from './dirt'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'

const highway: DirtConditions = { ...stillConditions(), speed: 30 }
const track: DirtConditions = {
  ...stillConditions(),
  speed: 15,
  tarmac: 0,
  offroad: 1,
  cover: groundCovers.bare,
}

function saturation(hex: string) {
  const { red, green, blue } = channels(hex)
  const top = Math.max(red, green, blue)
  return top ? (top - Math.min(red, green, blue)) / top : 0
}

function drive(
  state: DirtState,
  conditions: DirtConditions,
  seconds: number,
  overrides: Partial<DirtConditions> = {},
) {
  const step = 1 / 30
  const applied = { ...conditions, ...overrides }
  for (let elapsed = 0; elapsed < seconds - step / 2; elapsed += step)
    stepDirt(state, applied, step)
  return state
}

function dirty(layers: Partial<DirtState>) {
  return { ...cleanDirt(), ...layers }
}

function channels(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return { red: value >> 16, green: (value >> 8) & 255, blue: value & 255 }
}

function brightness(hex: string) {
  const { red, green, blue } = channels(hex)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const landscapes: readonly Landscape[] = landscapeIds
const summerTone = (landscape: Landscape) => dirtTone({ landscape, season: 'summer' })

describe('dirt', () => {
  it('leaves only a slow, light film on a dry highway', () => {
    const tenMinutes = drive(cleanDirt(), highway, 600)
    expect(dirtLevel(tenMinutes)).toBeGreaterThan(0.01)
    expect(dirtLevel(tenMinutes)).toBeLessThan(0.08)
    expect(tenMinutes.mud + tenMinutes.crust + tenMinutes.spatter).toBe(0)
    const allDay = drive(cleanDirt(), highway, 6 * 3600)
    expect(dirtLevel(allDay)).toBeLessThanOrEqual(dirtRates.film.ceiling)
    expect(dirtLevel(drive(cleanDirt(), highway, 600, { speed: 0 }))).toBe(0)
  })

  it('builds dirt many times faster off the road, more so with speed and wheel slip', () => {
    const tenMinutesOfHighway = dirtLevel(drive(cleanDirt(), highway, 600))
    const oneMinuteOffRoad = dirtLevel(drive(cleanDirt(), track, 60))
    expect(oneMinuteOffRoad).toBeGreaterThan(tenMinutesOfHighway * 2)
    const highwayMinute = dirtLevel(drive(cleanDirt(), highway, 60))
    expect(oneMinuteOffRoad).toBeGreaterThan(highwayMinute * 10)
    const quarterMinute = dirtLevel(drive(cleanDirt(), track, 15))
    const crawling = dirtLevel(drive(cleanDirt(), track, 15, { speed: 5 }))
    const flatOut = dirtLevel(drive(cleanDirt(), track, 15, { speed: 24 }))
    expect(crawling).toBeLessThan(quarterMinute)
    expect(flatOut).toBeGreaterThan(quarterMinute)
    const sliding = drive(cleanDirt(), track, 15, { slip: 0.5 })
    expect(sliding.dust).toBeGreaterThan(drive(cleanDirt(), track, 15).dust * 1.15)
    const forever = drive(cleanDirt(), track, 3600)
    expect(forever.dust).toBeLessThanOrEqual(dirtRates.loose.ceiling)
    expect(forever.mud).toBe(0)
  })

  it('coats the body clearly within half a minute off the road, far beyond the highway', () => {
    const halfMinute = (landscape: Landscape, seconds = 30) => {
      const { sand, grass, damp } = landscapeProfiles[landscape]
      return drive(cleanDirt(), track, seconds, {
        cover: groundCover(false, sand, false, grass),
        damp,
      })
    }
    expect(halfMinute('desert', 20).dust).toBeGreaterThan(0.35)
    expect(halfMinute('desert').dust).toBeGreaterThan(0.45)
    expect(dirtLevel(halfMinute('highlands'))).toBeGreaterThan(0.25)
    expect(halfMinute('canyon').dust).toBeGreaterThan(0.35)
    const highwayHalfMinute = dirtLevel(drive(cleanDirt(), highway, 30, { speed: 28 }))
    expect(highwayHalfMinute).toBeLessThan(0.01)
    expect(dirtLevel(halfMinute('highlands'))).toBeGreaterThan(highwayHalfMinute * 20)
  })

  it('throws dry dust off desert sand but cakes mud off the damp jungle and highland floor', () => {
    const offRoad = (landscape: Landscape, season: 'summer' | 'winter' = 'summer') => {
      const { sand, grass, damp } = landscapeProfiles[landscape]
      const wheels = [{ contact: true, onRoad: false, sand, slip: 0, puddle: 0 }]
      const ground = surveyGround(stillConditions(), wheels, 15, 0, grass, damp, {
        weather: 'clear',
        season,
        landscape,
        daylight: 'day',
      })
      return drive(cleanDirt(), ground, 40)
    }
    const desert = offRoad('desert')
    expect(desert.mud + desert.crust).toBe(0)
    expect(desert.dust).toBeGreaterThan(0.5)
    for (const landscape of ['jungle', 'highlands'] as const) {
      const damp = offRoad(landscape)
      expect(damp.mud + damp.crust).toBeGreaterThan(0.3)
      expect(damp.mud + damp.crust).toBeGreaterThan(damp.dust * 2)
    }
    expect(landscapeProfiles.jungle.damp).toBeGreaterThan(landscapeProfiles.highlands.damp)
    expect(landscapeProfiles.highlands.damp).toBeGreaterThan(landscapeProfiles.canyon.damp)
    const snowy = offRoad('highlands', 'winter')
    expect(snowy.mud + snowy.crust).toBe(0)
    const warmWinter = offRoad('jungle', 'winter')
    expect(warmWinter.mud + warmWinter.crust).toBeGreaterThan(0.3)
  })

  it('follows the ground: sand and bare earth are dusty, lush grass is not', () => {
    const cover = (landscape: Landscape, sand = false, verge = false) =>
      groundCover(false, sand, verge, landscapeProfiles[landscape].grass)
    expect(cover('desert', true)).toBeGreaterThan(cover('desert', false, true))
    expect(cover('desert', false, true)).toBeGreaterThan(cover('desert'))
    expect(cover('desert')).toBeGreaterThan(cover('forest'))
    expect(cover('canyon')).toBeGreaterThan(cover('highlands'))
    expect(cover('forest')).toBeGreaterThan(cover('jungle'))
    expect(cover('jungle')).toBeLessThan(cover('desert') / 3)
    expect(groundCover(true, false, false, 14000)).toBe(groundCovers.snow)
    const desert = drive(cleanDirt(), track, 60, { cover: cover('desert') })
    const jungle = drive(cleanDirt(), track, 60, { cover: cover('jungle') })
    expect(desert.dust).toBeGreaterThan(jungle.dust * 3)
  })

  it('colours dust and mud for the ground it came from', () => {
    for (const landscape of landscapes) {
      const tone = summerTone(landscape)
      if (landscape !== 'desert')
        expect(brightness(summerTone('desert').plume)).toBeGreaterThan(brightness(tone.plume))
      expect(brightness(tone.mud)).toBeLessThan(brightness(tone.film) * 0.75)
      expect(saturation(tone.film)).toBeLessThan(saturation(tone.plume) + 0.05)
      const redness = channels(tone.plume).red / channels(tone.plume).blue
      const canyon = channels(summerTone('canyon').plume)
      if (landscape !== 'canyon') expect(canyon.red / canyon.blue).toBeGreaterThan(redness)
      if (landscape !== 'jungle' && landscape !== 'forest') {
        expect(brightness(tone.mud)).toBeGreaterThan(brightness(summerTone('jungle').mud))
        expect(brightness(tone.mud)).toBeGreaterThan(brightness(summerTone('forest').mud))
        expect(brightness(tone.plume)).toBeGreaterThan(brightness(summerTone('forest').plume))
      }
    }
    expect(summerTone('desert')).toEqual({
      plume: landscapeProfiles.desert.dust,
      film: landscapeProfiles.desert.grime,
      mud: landscapeProfiles.desert.mud,
    })
    expect(summerTone('desert')).toBe(summerTone('desert'))
    expect(dirtTone({ landscape: 'desert', season: 'winter' })).toBe(
      dirtTone({ landscape: 'forest', season: 'winter' }),
    )
  })

  it('rinses loose dust in rain, faster at speed and in a storm, and adds no road film', () => {
    const dusty = () => dirty({ dust: 0.5, spatter: 0.5 })
    const parked = drive(dusty(), highway, 10, { weather: 'rain', speed: 0 })
    const cruising = drive(dusty(), highway, 10, { weather: 'rain' })
    const storm = drive(dusty(), highway, 10, { weather: 'storm' })
    expect(parked.dust).toBeLessThan(0.5)
    expect(cruising.dust).toBeLessThan(parked.dust - 0.1)
    expect(storm.dust).toBeLessThan(cruising.dust)
    expect(cruising.spatter).toBeLessThan(0.5)
    const rinsed = drive(dusty(), highway, 120, { weather: 'rain' })
    expect(rinsed.dust).toBe(0)
    expect(rinsed.spatter).toBe(0)
    expect(dirtLevel(drive(cleanDirt(), highway, 600, { weather: 'rain' }))).toBe(0)
  })

  it('wets the body in rain, puddles and water, and dries it with airflow and clear skies', () => {
    expect(drive(cleanDirt(), highway, 5, { weather: 'rain' }).wet).toBe(1)
    expect(drive(cleanDirt(), highway, 2, { puddle: 1 }).wet).toBe(1)
    expect(drive(cleanDirt(), track, 1, { wading: 0.3 }).wet).toBe(1)
    expect(drive(cleanDirt(), highway, 60).wet).toBe(0)
    const soaked = () => dirty({ wet: 1 })
    const parked = drive(soaked(), highway, 20, { speed: 0 })
    const cruising = drive(soaked(), highway, 20)
    const overcast = drive(soaked(), highway, 20, { weather: 'overcast' })
    const fog = drive(soaked(), highway, 20, { weather: 'fog' })
    expect(parked.wet).toBeLessThan(1)
    expect(parked.wet).toBeGreaterThan(0.5)
    expect(cruising.wet).toBeLessThan(parked.wet - 0.3)
    expect(overcast.wet).toBeGreaterThan(cruising.wet)
    expect(fog.wet).toBeGreaterThan(overcast.wet)
    expect(drive(soaked(), highway, 90, { speed: 0 }).wet).toBe(0)
    expect(drive(soaked(), highway, 60, { weather: 'rain' }).wet).toBe(1)
  })

  it('cakes dirt onto a wet body as mud several times faster than dust settles on a dry one', () => {
    const dry = drive(cleanDirt(), track, 5)
    const wet = drive(dirty({ wet: 1 }), track, 5)
    expect(dry.mud).toBe(0)
    expect(wet.mud).toBeGreaterThan(wet.dust * 10)
    expect(dirtLevel(wet)).toBeGreaterThan(dirtLevel(dry) * 4)
    const downpour = drive(cleanDirt(), track, 60, { weather: 'rain' })
    expect(downpour.dust).toBe(0)
    expect(downpour.mud).toBeGreaterThan(drive(cleanDirt(), track, 10).dust * 2)
    const forever = drive(cleanDirt(), track, 3600, { weather: 'rain' })
    expect(forever.mud).toBeLessThanOrEqual(dirtRates.rinse.held)
    expect(forever.mud).toBeGreaterThan(dirtRates.rinse.held * 0.9)
  })

  it('rinses a dusty body on a wet road and cakes it thickly in dust once the rain stops', () => {
    const dusty = drive(cleanDirt(), track, 30, { cover: groundCovers.sand })
    expect(dusty.dust).toBeGreaterThan(0.45)
    const washed = drive({ ...dusty }, highway, 35, { weather: 'rain', speed: 14 })
    expect(dirtLevel(washed)).toBeLessThan(0.05)
    expect(washed.wet).toBe(1)
    const inRain = drive({ ...washed }, track, 25, { weather: 'rain' })
    expect(inRain.mud).toBeLessThanOrEqual(dirtRates.rinse.held)
    const afterRain = drive({ ...washed }, track, 25)
    expect(afterRain.mud).toBeGreaterThan(0.8)
    expect(afterRain.mud).toBeGreaterThan(inRain.mud * 2)
    expect(afterRain.mud).toBeGreaterThan(dusty.dust * 1.5)
    const baked = drive({ ...afterRain }, highway, 90)
    expect(baked.crust).toBeGreaterThan(0.6)
  })

  it('dries mud into a crust that slowly sheds at speed on dry tarmac', () => {
    const muddy = () => dirty({ mud: 0.6, wet: 1 })
    const fresh = drive(muddy(), highway, 10)
    expect(fresh.mud).toBeGreaterThan(0.5)
    const cured = drive(muddy(), highway, 60)
    expect(cured.mud).toBe(0)
    expect(cured.crust).toBeGreaterThan(0.45)
    const before = cured.crust
    const shed = drive({ ...cured }, highway, 300)
    expect(shed.crust).toBeLessThan(before * 0.5)
    expect(shed.crust).toBeGreaterThan(before * 0.15)
    expect(drive({ ...cured }, highway, 300, { speed: 10 }).crust).toBe(before)
    expect(drive({ ...cured }, track, 300, { cover: 0 }).crust).toBe(before)
  })

  it('softens crust in rain and removes mud more slowly than loose dust', () => {
    const crusted = drive(dirty({ crust: 0.5 }), highway, 20, { weather: 'rain' })
    expect(crusted.crust).toBeLessThan(0.3)
    expect(crusted.mud).toBeGreaterThan(0.1)
    const mixed = drive(dirty({ dust: 0.5, mud: 0.5 }), highway, 15, { weather: 'rain' })
    expect(0.5 - mixed.dust).toBeGreaterThan((0.5 - mixed.mud) * 2.5)
    expect(mixed.mud).toBeLessThan(0.5)
    const patient = drive(dirty({ mud: 0.5, crust: 0.3 }), highway, 600, { weather: 'storm' })
    expect(dirtLevel(patient)).toBe(0)
  })

  it('washes the body in a water crossing and makes mud quickly on the far bank', () => {
    const filthy = dirty({ dust: 0.4, spatter: 0.6, mud: 0.3, crust: 0.3, tyres: 1 })
    const before = dirtLevel(filthy)
    const shallow = drive({ ...filthy }, track, 3, { wading: 0.1, speed: 5 })
    const deep = drive({ ...filthy }, track, 3, { wading: 0.6, speed: 5 })
    expect(dirtLevel(shallow)).toBeLessThan(before)
    expect(dirtLevel(deep)).toBeLessThan(dirtLevel(shallow) - 0.2)
    const crossed = drive({ ...filthy }, track, 8, { wading: 0.6, speed: 5 })
    expect(dirtLevel(crossed)).toBe(0)
    expect(crossed.wet).toBe(1)
    expect(crossed.tyres).toBe(0)
    const farBank = drive({ ...crossed }, track, 20)
    const neverWet = drive(cleanDirt(), track, 20)
    expect(farBank.mud).toBeGreaterThan(0.1)
    expect(dirtLevel(farBank)).toBeGreaterThan(dirtLevel(neverWet) * 2.5)
  })

  it('throws a roost of dirt low on the body when the wheels spin off the road', () => {
    const spinning = drive(cleanDirt(), track, 10, { speed: 3, slip: 0.9 })
    const rolling = drive(cleanDirt(), track, 10, { speed: 3, slip: 0.1 })
    expect(rolling.spatter).toBe(0)
    expect(spinning.spatter).toBeGreaterThan(0.1)
    expect(spinning.spatter).toBeGreaterThan(spinning.dust * 5)
    expect(drive(cleanDirt(), highway, 10, { slip: 0.9 }).spatter).toBe(0)
    const stuck = drive(cleanDirt(), track, 10, { speed: 3, slip: 0.9, weather: 'rain' })
    expect(stuck.spatter).toBe(0)
    expect(stuck.mud).toBeGreaterThan(spinning.spatter)
  })

  it('carries dirt on the tyres back onto the tarmac for a short distance', () => {
    const loaded = drive(cleanDirt(), track, 4)
    expect(loaded.tyres).toBeGreaterThan(0.7)
    const grassy = drive(cleanDirt(), track, 4, { cover: groundCovers.lush }).tyres
    expect(grassy).toBeGreaterThan(0.2)
    expect(grassy).toBeLessThan(loaded.tyres * 0.5)
    const metres = (distance: number, overrides: Partial<DirtConditions> = {}) =>
      drive({ ...loaded }, highway, distance / 20, { speed: 20, ...overrides }).tyres
    expect(metres(20)).toBeGreaterThan(loaded.tyres * 0.3)
    expect(metres(60)).toBeLessThan(metres(20))
    expect(metres(200)).toBeLessThan(0.02)
    expect(metres(20, { weather: 'rain' })).toBeLessThan(metres(20) * 0.5)
    expect(drive(cleanDirt(), highway, 600).tyres).toBe(0)
  })

  it('keeps the pale salt film of winter roads and does not rinse it in snowfall', () => {
    const summer = drive(cleanDirt(), highway, 300)
    const winter = drive(cleanDirt(), highway, 300, { snow: true })
    const snowfall = drive(cleanDirt(), highway, 300, { snow: true, weather: 'storm' })
    expect(winter.dust).toBeGreaterThan(summer.dust * 5)
    expect(snowfall.dust).toBeGreaterThan(winter.dust)
    expect(snowfall.wet).toBe(0)
    const tone = dirtTone({ landscape: 'canyon', season: 'winter' })
    expect(brightness(tone.film)).toBeGreaterThan(brightness(summerTone('canyon').film))
    const { red, blue } = channels(tone.film)
    expect(Math.abs(red - blue)).toBeLessThan(16)
  })

  it('reads the wheels for tarmac, dirt, cover, standing water and the hardest spinning tyre', () => {
    const wheel = { contact: true, onRoad: true, sand: false, slip: 0, puddle: 0 }
    const wheels = [
      { ...wheel, puddle: 0.4 },
      { ...wheel, contact: false, slip: 1 },
      { ...wheel, onRoad: false, slip: 0.6 },
      { ...wheel, onRoad: false, sand: true, slip: 0.2 },
    ]
    const seen = surveyGround(stillConditions(), wheels, -12, 0, 14000, 0.5, {
      weather: 'rain',
      season: 'summer',
      landscape: 'forest',
      daylight: 'day',
    })
    expect(seen.speed).toBe(12)
    expect(seen.tarmac).toBe(0.25)
    expect(seen.offroad).toBe(0.5)
    expect(seen.slip).toBe(0.6)
    expect(seen.cover).toBeCloseTo((groundCovers.lush + groundCovers.sand) / 2, 6)
    expect(seen.puddle).toBe(0.4)
    expect(seen.weather).toBe('rain')
    expect(seen.damp).toBe(0.5)
    const airborne = surveyGround(
      stillConditions(),
      [{ ...wheel, contact: false }],
      20,
      -1,
      0,
      0.5,
      {
        weather: 'clear',
        season: 'winter',
        landscape: 'alpine',
        daylight: 'day',
      },
    )
    expect(airborne.tarmac + airborne.offroad).toBe(0)
    expect(airborne.wading).toBe(0)
    expect(airborne.damp).toBe(0)
    expect(dirtLevel(drive(cleanDirt(), airborne, 60))).toBe(0)
  })

  it('never leaves a layer outside its range and ignores a paused clock', () => {
    const state = cleanDirt()
    const weathers = ['clear', 'overcast', 'rain', 'storm', 'fog'] as const
    for (let round = 0; round < 400; round++)
      drive(state, track, 3, {
        speed: (round * 7) % 40,
        slip: (round % 5) / 4,
        offroad: (round % 3) / 2,
        tarmac: 1 - (round % 3) / 2,
        cover: (round % 4) * 0.4,
        puddle: (round % 6) / 5,
        wading: round % 11 === 0 ? 0.4 : 0,
        weather: weathers[round % weathers.length] ?? 'clear',
        snow: round % 9 < 3,
      })
    for (const level of Object.values(state)) {
      expect(level).toBeGreaterThanOrEqual(0)
      expect(level).toBeLessThanOrEqual(1)
    }
    expect(state.mud + state.crust).toBeLessThanOrEqual(1 + 1e-9)
    const frozen = { ...state }
    expect(stepDirt(state, track, 0)).toEqual(frozen)
    expect(washDirt(state)).toEqual(cleanDirt())
  })

  it('keeps every layer per vehicle and rejects damaged storage', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    }
    keepDirt(storage, {
      touring: dirty({ dust: 0.4, mud: 0.2, wet: 0.5 }),
      supercar: dirty({ crust: 2, tyres: -1 }),
    })
    expect(loadDirt(storage)).toEqual({
      touring: dirty({ dust: 0.4, mud: 0.2, wet: 0.5 }),
      supercar: dirty({ crust: 1 }),
    })
    store.set('slow-voyage-grime', '{"pickup":0.4,"bus":{"dust":"thick","mud":0.3}}')
    expect(loadDirt(storage)).toEqual({ bus: dirty({ mud: 0.3 }) })
    store.set('slow-voyage-grime', '{broken')
    expect(loadDirt(storage)).toEqual({})
    expect(loadDirt(null)).toEqual({})
  })
})

describe('the dirt model never holds an invalid number', () => {
  const broken = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]

  test('bad wheel, ground or speed readings leave every layer a number between 0 and 1', () => {
    for (const bad of broken)
      for (const field of [
        'speed',
        'slip',
        'cover',
        'puddle',
        'offroad',
        'tarmac',
        'wading',
        'damp',
      ] as const) {
        const state = cleanDirt()
        state.dust = 0.3
        const conditions = {
          speed: 20,
          slip: 0.4,
          cover: 0.9,
          puddle: 0,
          offroad: 1,
          tarmac: 0,
          wading: 0,
          damp: 0,
          weather: 'clear' as const,
          snow: false,
          [field]: bad,
        }
        for (let step = 0; step < 120; step++) stepDirt(state, conditions, 1 / 60)
        for (const layer of dirtLayers) {
          expect(Number.isFinite(state[layer])).toBe(true)
          expect(state[layer]).toBeGreaterThanOrEqual(0)
          expect(state[layer]).toBeLessThanOrEqual(1)
        }
      }
  })

  test('a layer that is already invalid is cleared on the next step and a bad step length changes nothing', () => {
    const state = cleanDirt()
    state.mud = Number.NaN
    state.wet = Number.POSITIVE_INFINITY
    const conditions = {
      speed: 10,
      slip: 0,
      cover: 0.5,
      puddle: 0,
      offroad: 0,
      tarmac: 1,
      wading: 0,
      damp: 0,
      weather: 'clear' as const,
      snow: false,
    }
    stepDirt(state, conditions, Number.NaN)
    for (const layer of dirtLayers) expect(Number.isFinite(state[layer])).toBe(true)
    stepDirt(state, conditions, 1 / 60)
    for (const layer of dirtLayers) expect(Number.isFinite(state[layer])).toBe(true)
  })
})

test('a car starts a journey lightly dusted, never showroom clean, and washes back to clean', () => {
  const worn = wornDirt()
  expect(worn.dust).toBeGreaterThanOrEqual(0.15)
  expect(worn.dust).toBeLessThanOrEqual(0.25)
  expect(worn.mud + worn.crust + worn.wet).toBe(0)
  expect(dirtLevel(worn)).toBeGreaterThan(0.15)
  expect(dirtLevel(worn)).toBeLessThan(0.3)
  const tenMinutes = drive(wornDirt(), highway, 600)
  expect(tenMinutes.dust).toBeGreaterThanOrEqual(worn.dust * 0.95)
  expect(dirtLevel(washDirt(worn))).toBe(0)
  expect(wornDirt()).not.toBe(wornDirt())
})
