import { describe, expect, test } from 'bun:test'
import { tierPlan } from './device-tier'
import {
  cameras,
  decodeSettings,
  drivesOnTheLeft,
  freshSeed,
  loadSettings,
  nextCamera,
  rebuildsScene,
} from './settings'
import { defaults } from './world'

test('changing camera walks every normal view and leaves the cinematic setting alone', () => {
  const seen = cameras.map((camera) => nextCamera(camera, false))
  expect(seen).toEqual([
    { camera: 'bonnet' },
    { camera: 'door' },
    { camera: 'cockpit' },
    { camera: 'cinematic' },
    { camera: 'chase' },
  ])
})

test('changing camera during cinematic autodrive leaves it for the next normal view', () => {
  for (const camera of cameras) {
    const change = nextCamera(camera, true)
    expect(change).toEqual({ ...nextCamera(camera, false), cinematicAutodrive: false })
    expect(change.camera).not.toBe(camera)
  }
})

describe('saved preferences', () => {
  test('custom bindings survive storage with measured ranges and independent devices', () => {
    const settings = {
      ...defaults,
      controllerMode: 'custom' as const,
      controllerBindings: {
        steerLeft: {
          deviceId: 'Portable wheel',
          kind: 'axis' as const,
          index: 0,
          from: 0.04,
          to: -0.86,
        },
        throttle: { deviceId: 'Portable pedals', kind: 'axis' as const, index: 1, from: 1, to: -1 },
      },
    }
    expect(decodeSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  })
  test('preserves stopped and reverse cruise targets and clamps powered reverse', () => {
    for (const speed of [-5, -3, 0, 3, 45, 77.5, 182])
      expect(decodeSettings({ cruiseSpeed: speed }).cruiseSpeed).toBe(speed)
    expect(decodeSettings({ cruiseSpeed: -100 }).cruiseSpeed).toBe(-5)
  })
  test('keeps supercar models and garage choices and rejects unknown ones', () => {
    const kept = decodeSettings({
      supercarModel: 'longtail',
      wheelStyle: 'turbine',
      rimFinish: 'bronze',
      exhaust: 'sport',
    })
    expect(kept.supercarModel).toBe('longtail')
    expect(kept.wheelStyle).toBe('turbine')
    expect(kept.rimFinish).toBe('bronze')
    expect(kept.exhaust).toBe('sport')
    const rejected = decodeSettings({
      supercarModel: 'hovercar',
      wheelStyle: 'square',
      rimFinish: 'gold',
      exhaust: 'straight',
    })
    expect(rejected.supercarModel).toBe(defaults.supercarModel)
    expect(rejected.wheelStyle).toBe(defaults.wheelStyle)
    expect(rejected.rimFinish).toBe(defaults.rimFinish)
    expect(rejected.exhaust).toBe(defaults.exhaust)
  })
  test('rejects unsupported choices and invalid numeric data', () => {
    const settings = decodeSettings({
      vehicle: 'unknown',
      season: null,
      weather: 'tornado',
      volume: Number.NaN,
      power: '2',
      camera: {},
      autodriveMode: 'unknown',
      onePedal: 'yes',
      cruiseSpeed: Number.NaN,
      controllerEnabled: 'yes',
      controllerDeadzone: Number.NaN,
      mouseEnabled: 'yes',
      tachometer: 'yes',
      callouts: 'off',
      mouseSensitivity: Number.NaN,
    })
    expect(settings).toEqual(defaults)
  })
  test('clamps bounded settings and ignores unrelated properties', () => {
    const settings = decodeSettings({
      volume: 900,
      grip: -10,
      seed: 1e8,
      power: 50,
      cruiseSpeed: 900,
      controllerDeadzone: 1,
      mouseSensitivity: -1,
      color: 'url(example)',
      extra: true,
    })
    expect(settings.volume).toBe(1)
    expect(settings.grip).toBe(0.2)
    expect(settings.power).toBe(2)
    expect(settings.cruiseSpeed).toBe(230)
    expect(settings.controllerDeadzone).toBe(0.4)
    expect(settings.mouseSensitivity).toBe(0.5)
    expect(settings.seed).toBe(99999)
    expect(settings.color).toBe(defaults.color)
    expect('extra' in settings).toBe(false)
  })
  test('round-trips supported preferences', () => {
    const preferences = {
      ...defaults,
      vehicle: 'bus' as const,
      season: 'winter' as const,
      weather: 'rain' as const,
      volume: 0,
      grip: 0.2,
      onePedal: true,
      autodriveMode: 'steer' as const,
      cruiseSpeed: 12.5,
      controllerEnabled: false,
      controllerDeadzone: 0.08,
      mouseEnabled: true,
      mouseSensitivity: 1.5,
      units: 'mi' as const,
      tachometer: true,
      callouts: false,
      color: '#b65a44',
    }
    expect(decodeSettings(JSON.parse(JSON.stringify(preferences)))).toEqual(preferences)
  })
  test('driving callouts are on by default and a saved choice sticks', () => {
    expect(defaults.callouts).toBe(true)
    expect(decodeSettings({ callouts: false }).callouts).toBe(false)
    expect(decodeSettings({}).callouts).toBe(true)
  })
  test('every detail level survives storage and unknown levels fall back to the default', () => {
    for (const quality of ['ultra', 'high', 'low'] as const)
      expect(decodeSettings(JSON.parse(JSON.stringify({ ...defaults, quality }))).quality).toBe(
        quality,
      )
    expect(decodeSettings({ quality: 'extreme' }).quality).toBe(defaults.quality)
    expect(defaults.quality).toBe('ultra')
  })
  test('roadside rocks stay on unless a saved choice turns them off', () => {
    expect(decodeSettings({}).rocks).toBe(true)
    expect(decodeSettings({ rocks: false }).rocks).toBe(false)
    expect(decodeSettings({ rocks: 'no' }).rocks).toBe(true)
  })
  test('recovers safely from absent or malformed storage', () => {
    for (const input of [undefined, null, [], 'invalid', 12])
      expect(decodeSettings(input)).toEqual(defaults)
  })
})

describe('fresh drives', () => {
  test('the device tier picks the quality until the player chooses one in Settings', () => {
    const stored = new Map<string, string>([
      ['slow-voyage-settings', JSON.stringify({ quality: 'ultra', laneCruise: true })],
    ])
    const store = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    }
    const saved = loadSettings(
      () => 0.25,
      store,
      () => 'low',
    )
    expect(saved.quality).toBe('low')
    expect(saved.laneCruise).toBe(true)
    stored.set(tierPlan.chosenKey, 'yes')
    expect(
      loadSettings(
        () => 0.25,
        store,
        () => 'low',
      ).quality,
    ).toBe('ultra')
  })
  test('unavailable storage still starts on the device tier', () => {
    const broken = {
      getItem: () => {
        throw new Error('unavailable')
      },
      setItem: () => {},
    }
    expect(
      loadSettings(
        () => 0.25,
        broken,
        () => 'high',
      ).quality,
    ).toBe('high')
    expect(
      loadSettings(
        () => 0.25,
        null,
        () => 'low',
      ).quality,
    ).toBe('low')
  })
  test('a fresh seed can land anywhere in the seed range', () => {
    expect(freshSeed(() => 0)).toBe(0)
    expect(freshSeed(() => 0.5)).toBe(50000)
    expect(freshSeed(() => 0.9999999)).toBe(99999)
    const seeds = new Set(Array.from({ length: 50 }, () => freshSeed()))
    expect(seeds.size).toBeGreaterThan(40)
  })

  test('every drive opens on a new road while keeping the saved preferences', () => {
    const stored = new Map<string, string>([
      ['slow-voyage-settings', JSON.stringify({ landscape: 'alpine', seed: 42 })],
    ])
    const store = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    }
    const first = loadSettings(
      () => 0.25,
      store,
      () => 'ultra',
    )
    const second = loadSettings(
      () => 0.75,
      store,
      () => 'ultra',
    )
    expect(first.landscape).toBe('alpine')
    expect(first.seed).toBe(25000)
    expect(second.seed).toBe(75000)
  })
})

test('right-hand drive follows an Indian timezone or language until chosen', () => {
  expect(drivesOnTheLeft('Asia/Kolkata', ['en-US'])).toBe(true)
  expect(drivesOnTheLeft('Asia/Calcutta', [])).toBe(true)
  expect(drivesOnTheLeft('Europe/Berlin', ['hi-IN', 'en'])).toBe(true)
  expect(drivesOnTheLeft('America/New_York', ['en-US'])).toBe(false)
  expect(decodeSettings({ rightHandDrive: true }).rightHandDrive).toBe(true)
  expect(decodeSettings({ rightHandDrive: 'yes' }).rightHandDrive).toBe(false)
})

test('a change of landscape, season, road, units, rocks or quality rebuilds the scene and the rest do not', () => {
  expect(rebuildsScene(defaults, { ...defaults })).toBe(false)
  expect(rebuildsScene(defaults, { ...defaults, landscape: 'desert' })).toBe(true)
  expect(
    rebuildsScene(defaults, {
      ...defaults,
      season: defaults.season === 'winter' ? 'summer' : 'winter',
    }),
  ).toBe(true)
  expect(
    rebuildsScene(defaults, {
      ...defaults,
      quality: defaults.quality === 'ultra' ? 'low' : 'ultra',
    }),
  ).toBe(true)
  expect(
    rebuildsScene(defaults, { ...defaults, units: defaults.units === 'km' ? 'mi' : 'km' }),
  ).toBe(true)
  expect(rebuildsScene(defaults, { ...defaults, daylight: 'night' })).toBe(false)
  expect(rebuildsScene(defaults, { ...defaults, color: '#ff0000' })).toBe(false)
})
