import { expect, test } from 'bun:test'
import {
  benchmarkCpu,
  type DeviceTraits,
  deviceCeiling,
  deviceKey,
  lowerRememberedTier,
  markQualityChosen,
  playerChoseQuality,
  recallLevel,
  recallTier,
  rememberLevel,
  StrainVisit,
  startingTier,
  strainedTier,
  strongDesktop,
  tierForScore,
  tierPlan,
  weakerTier,
} from './device-tier'

const desktop: DeviceTraits = {
  renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
  memory: 8,
  cores: 10,
  ratio: 2,
  pixels: 1512 * 982,
  mobile: false,
}

const modest: DeviceTraits = {
  ...desktop,
  renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)',
}

function memoryStore() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

test('a capable desktop may reach ultra', () => {
  expect(deviceCeiling(desktop)).toBe('ultra')
  expect(
    deviceCeiling({ ...desktop, renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)' }),
  ).toBe('ultra')
})

test('software renderers, weak graphics and tiny memory start on low', () => {
  expect(deviceCeiling({ ...desktop, renderer: 'ANGLE (Google, SwiftShader Device)' })).toBe('low')
  expect(deviceCeiling({ ...desktop, renderer: 'Mali-G52 MC2' })).toBe('low')
  expect(deviceCeiling({ ...desktop, renderer: 'Adreno (TM) 506' })).toBe('low')
  expect(
    deviceCeiling({ ...desktop, renderer: 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)' }),
  ).toBe('low')
  expect(deviceCeiling({ ...desktop, memory: 2 })).toBe('low')
  expect(deviceCeiling({ ...desktop, cores: 2 })).toBe('low')
})

test('phones, four core machines and huge screens stop at high', () => {
  expect(deviceCeiling({ ...desktop, renderer: 'Apple GPU', mobile: true })).toBe('high')
  expect(deviceCeiling({ ...desktop, renderer: 'Adreno (TM) 740', mobile: true })).toBe('high')
  expect(deviceCeiling({ ...desktop, cores: 4 })).toBe('high')
  expect(deviceCeiling({ ...desktop, memory: 4 })).toBe('high')
  expect(
    deviceCeiling({
      ...desktop,
      renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)',
      pixels: 3840 * 2160,
    }),
  ).toBe('high')
})

test('the warm-up score decides within the device ceiling', () => {
  expect(tierForScore(15, 'ultra')).toBe('ultra')
  expect(tierForScore(6, 'ultra')).toBe('high')
  expect(tierForScore(2.2, 'ultra')).toBe('low')
  expect(tierForScore(15, 'high')).toBe('high')
  expect(tierForScore(15, 'low')).toBe('low')
  expect(tierForScore(6, 'ultra', true)).toBe('ultra')
  expect(tierForScore(2.2, 'ultra', true)).toBe('high')
  expect(tierForScore(2.2, 'low', true)).toBe('low')
  expect(strongDesktop(desktop)).toBe(true)
  expect(strongDesktop({ ...desktop, mobile: true })).toBe(false)
  expect(
    strongDesktop({ ...desktop, renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)' }),
  ).toBe(false)
  expect(weakerTier('ultra')).toBe('high')
  expect(weakerTier('low')).toBe('low')
})

test('the warm-up benchmark stays well under the loading budget', () => {
  let clock = 0
  const slowest = benchmarkCpu(() => {
    clock += 40
    return clock
  })
  expect(clock).toBeLessThanOrEqual(tierPlan.benchmarkCap + 200)
  expect(slowest).toBeGreaterThan(0)
  let readings = 0
  const calm = benchmarkCpu(() => {
    readings++
    return 0
  })
  expect(calm).toBeGreaterThan(slowest)
  expect(readings).toBe(1 + (2 * tierPlan.benchmarkUnits) / tierPlan.burstUnits)
  expect(benchmarkCpu()).toBeGreaterThan(0)
})

test('a busy start is measured again on the next visit instead of being remembered', () => {
  const store = memoryStore()
  let measured = 0
  const measure = () => {
    measured++
    return measured === 1 ? 6 : 15
  }
  expect(startingTier(store, modest, measure)).toBe('high')
  expect(recallTier(store, deviceKey(modest))).toBeNull()
  expect(startingTier(store, modest, measure)).toBe('ultra')
  expect(measured).toBe(2)
})

test('a drive that could not keep up starts the next visit lower', () => {
  const store = memoryStore()
  expect(startingTier(store, desktop, () => 15)).toBe('ultra')
  lowerRememberedTier(store, 'high', desktop)
  expect(startingTier(store, desktop, () => 15)).toBe('high')
})

test('a busy moment on a strong desktop never leaves it on low', () => {
  const store = memoryStore()
  expect(startingTier(store, desktop, () => 1.4)).toBe('high')
  lowerRememberedTier(store, 'low', desktop)
  lowerRememberedTier(store, 'low', desktop)
  expect(startingTier(store, desktop, () => 15)).toBe('high')
  expect(startingTier(memoryStore(), { ...desktop, cores: 2 }, () => 1.4)).toBe('low')
})

test('a lowered start lasts half a day, then the device is measured again', () => {
  for (const traits of [desktop, modest]) {
    const store = memoryStore()
    const morning = 1_000_000
    expect(startingTier(store, traits, () => 15, morning)).toBe('ultra')
    lowerRememberedTier(store, 'high', traits, morning)
    expect(startingTier(store, traits, () => 15, morning + tierPlan.remembered - 1)).toBe('high')
    expect(startingTier(store, traits, () => 15, morning + tierPlan.remembered)).toBe('ultra')
  }
})

test('a level remembered before measurements expired is measured afresh', () => {
  const store = memoryStore()
  const key = deviceKey(desktop)
  store.setItem(tierPlan.storageKey, JSON.stringify({ version: 1, key, tier: 'low', score: 1.4 }))
  expect(startingTier(store, desktop, () => 15)).toBe('ultra')
})

test('a quality picked in Settings is remembered as the player choice', () => {
  const store = memoryStore()
  expect(playerChoseQuality(store)).toBe(false)
  markQualityChosen(store)
  expect(playerChoseQuality(store)).toBe(true)
  expect(playerChoseQuality(null)).toBe(false)
})

test('one busy visit drops only that visit', () => {
  const store = memoryStore()
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
  const visit = new StrainVisit(store)
  expect(visit.strained('ultra', modest)).toBe('high')
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
})

test('strain reported again within one visit is still one busy visit', () => {
  const store = memoryStore()
  startingTier(store, modest, () => 15)
  const visit = new StrainVisit(store)
  visit.strained('ultra', modest)
  expect(visit.strained('high', modest)).toBe('low')
  visit.calm()
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
  new StrainVisit(store).strained('ultra', modest)
  expect(startingTier(store, modest, () => 15)).toBe('high')
})

test('two busy visits start the next one lower for the rest of the half day', () => {
  const store = memoryStore()
  const morning = 1_000_000
  startingTier(store, modest, () => 15, morning)
  new StrainVisit(store).strained('ultra', modest, morning + 1000)
  new StrainVisit(store).strained('ultra', modest, morning + 2000)
  expect(startingTier(store, modest, () => 15, morning + 3000)).toBe('high')
  expect(startingTier(store, modest, () => 15, morning + 1000 + tierPlan.remembered)).toBe('ultra')
})

test('a clean visit after a busy one forgets the strain', () => {
  const store = memoryStore()
  startingTier(store, modest, () => 15)
  new StrainVisit(store).strained('ultra', modest)
  new StrainVisit(store).calm()
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
  new StrainVisit(store).strained('ultra', modest)
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
})

test('a clean visit after two busy ones restores the higher tier', () => {
  const store = memoryStore()
  startingTier(store, modest, () => 15)
  new StrainVisit(store).strained('ultra', modest)
  new StrainVisit(store).strained('ultra', modest)
  expect(startingTier(store, modest, () => 15)).toBe('high')
  new StrainVisit(store).calm()
  expect(startingTier(store, modest, () => 15)).toBe('ultra')
})

test('a visit that turns busy after a calm stretch still counts as busy', () => {
  const store = memoryStore()
  startingTier(store, modest, () => 15)
  new StrainVisit(store).strained('ultra', modest)
  const later = new StrainVisit(store)
  later.calm()
  later.strained('ultra', modest)
  later.calm()
  expect(startingTier(store, modest, () => 15)).toBe('high')
})

test('a clean visit never undoes a drop the graphics card asked for', () => {
  const store = memoryStore()
  startingTier(store, modest, () => 15)
  new StrainVisit(store).strained('ultra', modest)
  lowerRememberedTier(store, 'high', modest)
  new StrainVisit(store).calm()
  expect(startingTier(store, modest, () => 15)).toBe('high')
})

test('strain keeps a strong desktop at high and works without storage', () => {
  const store = memoryStore()
  startingTier(store, desktop, () => 6)
  expect(new StrainVisit(store).strained('high', desktop)).toBe('high')
  expect(new StrainVisit(store).strained('high', desktop)).toBe('high')
  expect(startingTier(store, desktop, () => 1)).toBe('high')
  const visit = new StrainVisit(null)
  visit.calm()
  expect(visit.strained('high', modest)).toBe('low')
})

test('one visit with an overloaded graphics card leaves the next start alone', () => {
  const store = memoryStore()
  const visit = new StrainVisit(store)
  visit.dropped('high', desktop)
  visit.dropped('high', desktop)
  visit.calm()
  expect(startingTier(store, desktop, () => 15)).toBe('ultra')
})

test('a second visit with an overloaded graphics card starts the next one lower', () => {
  const store = memoryStore()
  const morning = 1_000_000
  new StrainVisit(store).dropped('high', desktop, morning)
  new StrainVisit(store).dropped('high', desktop, morning + 1000)
  expect(startingTier(store, desktop, () => 15, morning + 2000)).toBe('high')
  new StrainVisit(store).calm(morning + 3000)
  expect(startingTier(store, desktop, () => 15, morning + 4000)).toBe('high')
  expect(startingTier(store, desktop, () => 15, morning + tierPlan.remembered)).toBe('ultra')
})

test('a good visit between two overloaded ones keeps the start level', () => {
  const store = memoryStore()
  new StrainVisit(store).dropped('high', desktop)
  new StrainVisit(store).calm()
  new StrainVisit(store).dropped('high', desktop)
  expect(startingTier(store, desktop, () => 15)).toBe('ultra')
})

test('strain seen by the start probe picks a level and leaves no memory', () => {
  const store = memoryStore()
  expect(strainedTier('high', modest)).toBe('low')
  expect(strainedTier('low', modest)).toBe('low')
  expect(strainedTier('high', desktop)).toBe('high')
  expect(store.getItem(tierPlan.storageKey)).toBeNull()
})

test('the level of the last visit is kept for the next start', () => {
  const store = memoryStore()
  expect(recallLevel(store)).toBeNull()
  rememberLevel(store, 'plain')
  expect(recallLevel(store)).toBe('plain')
  store.setItem(tierPlan.levelKey, 'something else')
  expect(recallLevel(store)).toBeNull()
  expect(recallLevel(null)).toBeNull()
})
