import { describe, expect, it, test } from 'bun:test'
import { obstacleMaterials } from './collision'
import { grindKinds } from './road-sound'
import {
  boostSound,
  boostVoice,
  brakeSquealLevel,
  cryVoice,
  doppler,
  earshot,
  echoPitch,
  freshTyreSignals,
  gravelGrains,
  gravelLevel,
  gravelRate,
  hornVoices,
  impactVoice,
  listening,
  looseGround,
  mixLevels,
  passing,
  roadLevel,
  scrapeGrind,
  scrapeLevel,
  scrubLevel,
  skidLevel,
  squealLevel,
  squealPitch,
  squealRoughness,
  type TyreWheel,
  thumpStrength,
  tirePitch,
  tyreSignals,
  wadeLevel,
  wetLevel,
  windLayers,
  windLevel,
} from './sound-design'
import type { Vehicle } from './world'

describe('tire and road sounds', () => {
  it('squeals only past normal cornering slip and while moving on tarmac', () => {
    expect(squealLevel(0.05, 25, false)).toBe(0)
    expect(squealLevel(0.3, 25, false)).toBeGreaterThan(0.3)
    expect(squealLevel(0.6, 25, false)).toBeCloseTo(1, 6)
    expect(squealLevel(0.6, 0, false)).toBe(0)
    expect(squealLevel(0.6, 25, true)).toBe(0)
  })

  it('increases squeal steadily with slip', () => {
    let previous = 0
    for (let slip = 0; slip <= 1; slip += 0.02) {
      const level = squealLevel(slip, 20, false)
      expect(level).toBeGreaterThanOrEqual(previous)
      previous = level
    }
  })

  it('pitches tire squeal by vehicle', () => {
    expect(tirePitch.motorcycle).toBeGreaterThan(tirePitch.touring)
    expect(tirePitch.bus).toBeLessThan(tirePitch.touring)
  })

  it('swaps road hum for gravel crunch off the tarmac, softer in sand', () => {
    expect(roadLevel(30, false)).toBeGreaterThan(0)
    expect(roadLevel(30, true)).toBe(0)
    expect(gravelLevel(20, false, false, 0)).toBe(0)
    expect(gravelLevel(20, true, false, 0)).toBeGreaterThan(gravelLevel(20, true, true, 0))
    expect(gravelLevel(20, true, false, 0.5)).toBeGreaterThan(gravelLevel(20, true, false, 0))
    expect(gravelLevel(0, true, false, 0.5)).toBe(0)
  })

  it('builds wind with speed and stays silent at rest', () => {
    expect(windLevel(0)).toBe(0)
    expect(windLevel(40)).toBeGreaterThan(windLevel(20) * 3)
    expect(windLevel(80)).toBe(windLevel(50))
  })

  it('squeals the brakes only near a stop under real pedal', () => {
    expect(brakeSquealLevel(2.5, 1)).toBeCloseTo(1, 6)
    expect(brakeSquealLevel(2.5, 0.1)).toBe(0)
    expect(brakeSquealLevel(20, 1)).toBe(0)
    expect(brakeSquealLevel(0, 1)).toBe(0)
  })

  it('scrapes metal loudest and never scrapes water', () => {
    expect(scrapeLevel('rail', 15)).toBeCloseTo(1, 6)
    expect(scrapeLevel('tree', 15)).toBeLessThan(scrapeLevel('rail', 15))
    expect(scrapeLevel('bale', 15)).toBeLessThan(scrapeLevel('rock', 15))
    expect(scrapeLevel('water', 15)).toBe(0)
    expect(scrapeLevel('rail', 0)).toBe(0)
  })

  it('grinds each scraped material with its own texture', () => {
    expect(scrapeGrind.rail).toBe(grindKinds.metal)
    expect(scrapeGrind.car).toBe(grindKinds.metal)
    expect(scrapeGrind.fence).toBe(grindKinds.wood)
    expect(scrapeGrind.pole).toBe(grindKinds.wood)
    expect(scrapeGrind.rock).toBe(grindKinds.stone)
    expect(scrapeGrind.masonry).toBe(grindKinds.stone)
    expect(scrapeGrind.bale).toBe(grindKinds.soft)
  })

  it('splashes only when moving through water', () => {
    expect(wadeLevel(0, 10)).toBe(0)
    expect(wadeLevel(0.3, 0)).toBe(0)
    expect(wadeLevel(0.3, 10)).toBeGreaterThan(0.5)
  })
})

describe('impact voices', () => {
  const kinds = (material: Parameters<typeof impactVoice>[0], ...rest: [number, boolean?]) =>
    impactVoice(material, 0.8, 'touring', rest[0], rest[1]).layers.map((layer) => layer.kind)

  it('builds every material from its own layers', () => {
    const recipes = new Set(
      obstacleMaterials.map((material) => JSON.stringify(impactVoice(material, 0.8, 'touring'))),
    )
    expect(recipes.size).toBe(obstacleMaterials.length)
  })

  it('rings a metal rail with long inharmonic modes and a scrape', () => {
    const voice = impactVoice('rail', 0.6, 'touring')
    const modes = voice.layers.filter((layer) => layer.kind === 'mode')
    expect(modes.length).toBeGreaterThanOrEqual(4)
    const base = modes[1]?.frequency ?? 1
    for (const partial of modes.slice(2))
      expect(
        Math.abs(partial.frequency / base - Math.round(partial.frequency / base)),
      ).toBeGreaterThan(0.05)
    const scrape = voice.layers.find((layer) => layer.kind === 'noise' && layer.hold > 0.2)
    expect(scrape).toBeDefined()
    expect(voice.length).toBeGreaterThan(1.2)
  })

  it('rustles leaves after a tree thud and creaks only when struck hard', () => {
    const soft = impactVoice('tree', 0.3, 'touring')
    const hard = impactVoice('tree', 1, 'touring')
    const rustle = soft.layers.find(
      (layer) => layer.kind === 'noise' && layer.filter === 'highpass',
    )
    expect(rustle?.at).toBeGreaterThanOrEqual(0.08)
    expect(rustle?.at).toBeLessThanOrEqual(0.2)
    expect(soft.layers.some((layer) => layer.kind === 'creak')).toBe(false)
    expect(hard.layers.some((layer) => layer.kind === 'creak')).toBe(true)
  })

  it('splinters a fence only when it breaks', () => {
    expect(kinds('fence', 0, true)).toContain('creak')
    expect(kinds('fence', 0, false)).not.toContain('creak')
    const broke = impactVoice('fence', 1, 'touring', 0, true)
    const knock = impactVoice('fence', 1, 'touring', 0, false)
    expect(broke.length).toBeGreaterThan(knock.length)
  })

  it('adds glass to a car crash only at high energy', () => {
    const ring = (strength: number) =>
      impactVoice('car', strength, 'touring', 1400).layers.some(
        (layer) => layer.kind === 'grains' && layer.ring,
      )
    expect(ring(0.3)).toBe(false)
    expect(ring(0.6)).toBe(false)
    expect(ring(1)).toBe(true)
  })

  it('thumps a car deeper when the other car is heavier', () => {
    const thump = (other: number) => {
      const layer = impactVoice('car', 0.7, 'touring', other).layers[0]
      return layer?.kind === 'thump' ? layer : null
    }
    expect(thump(9400)?.to ?? 0).toBeLessThan(thump(1000)?.to ?? 0)
    expect(thump(9400)?.gain ?? 0).toBeGreaterThan(thump(1000)?.gain ?? 0)
  })

  it('sounds deeper for the heavy bus and lighter for the motorcycle', () => {
    const first = (vehicle: Parameters<typeof impactVoice>[2]) => {
      const layer = impactVoice('pole', 0.7, vehicle).layers[0]
      return layer?.kind === 'thump' ? layer : null
    }
    expect(first('bus')?.from ?? 0).toBeLessThan(first('touring')?.from ?? 0)
    expect(first('motorcycle')?.from ?? 0).toBeGreaterThan(first('touring')?.from ?? 0)
    expect(first('bus')?.gain ?? 0).toBeGreaterThan(first('motorcycle')?.gain ?? 0)
  })
})

test('the boost voice swells while held and dies away as the tank empties', () => {
  const start = boostVoice(0, 1)
  const held = boostVoice(boostSound.rise, 1)
  const spent = boostVoice(boostSound.rise, 0)
  expect(held.hiss).toBeGreaterThan(start.hiss)
  expect(held.pitch).toBeGreaterThan(start.pitch * 2)
  expect(held.band).toBeCloseTo(boostSound.band[1], 6)
  expect(boostVoice(boostSound.rise * 4, 1)).toEqual(held)
  expect(spent.hiss).toBe(0)
  expect(spent.whine).toBe(0)
})

test('screams are higher and longer than shouts and fade with distance', () => {
  for (const voice of ['man', 'woman'] as const) {
    const scream = cryVoice(voice, true, 0.5)
    const shout = cryVoice(voice, false, 0.5)
    expect(scream.pitch).toBeGreaterThan(shout.pitch * 1.3)
    expect(scream.length).toBeGreaterThan(shout.length * 1.8)
    expect(scream.peak).toBeGreaterThan(shout.peak)
  }
  for (const scream of [true, false]) {
    const man = cryVoice('man', scream, 1)
    const woman = cryVoice('woman', scream, 0)
    expect(woman.pitch).toBeGreaterThan(man.pitch * 1.4)
    expect(woman.formants[1]?.frequency ?? 0).toBeGreaterThan(man.formants[1]?.frequency ?? 0)
    expect(man.rasp).toBeGreaterThan(woman.rasp)
  }
  expect(earshot(0)).toBe(1)
  expect(earshot(16)).toBeCloseTo(0.5, 6)
  expect(earshot(80)).toBeLessThan(0.05)
})

describe('tyres on tarmac and gravel', () => {
  it('scrubs before it squeals and drops in pitch as the slide deepens', () => {
    expect(scrubLevel(0.08, 25, false)).toBeGreaterThan(0)
    expect(squealLevel(0.08, 25, false)).toBe(0)
    expect(scrubLevel(0.02, 25, false)).toBe(0)
    expect(scrubLevel(0.3, 25, true)).toBe(0)
    expect(scrubLevel(0.3, 0, false)).toBe(0)
    expect(squealPitch('touring', 1, 25)).toBeLessThan(squealPitch('touring', 0.1, 25))
    expect(squealPitch('touring', 0.5, 40)).toBeGreaterThan(squealPitch('touring', 0.5, 8))
    expect(squealPitch('bus', 0.5, 20)).toBeLessThan(squealPitch('motorcycle', 0.5, 20))
  })

  it('throws more stones the faster the car rolls on gravel, and none on tarmac or sand', () => {
    expect(gravelRate(20, false, false)).toBe(0)
    expect(gravelRate(20, true, true)).toBe(0)
    expect(gravelRate(0, true, false)).toBe(0)
    expect(gravelRate(5, true, false)).toBeGreaterThan(gravelGrains.slowest)
    expect(gravelRate(25, true, false)).toBeCloseTo(gravelGrains.fastest, 6)
    expect(gravelRate(25, true, false)).toBeGreaterThan(gravelRate(8, true, false) * 2)
  })
})

describe('wind', () => {
  it('adds a whistle and buffeting only at speed and sways with gusts', () => {
    const town = windLayers(12, 0, 'roadster')
    const fast = windLayers(45, 0, 'roadster')
    expect(town.whistle).toBe(0)
    expect(town.buffet).toBe(0)
    expect(fast.whistle).toBeGreaterThan(0.1)
    expect(fast.buffet).toBeGreaterThan(1)
    expect(fast.rush).toBeGreaterThan(town.rush * 8)
    expect(fast.band).toBeGreaterThan(town.band)
    expect(fast.whistlePitch).toBeGreaterThan(town.whistlePitch)
    expect(windLayers(40, 1).rush).toBeGreaterThan(windLayers(40, -1).rush * 1.5)
    expect(windLayers(0, 1).rush).toBe(0)
  })

  it('blows hardest on open vehicles and stays a background hush in closed cabins', () => {
    const rush = (vehicle: Vehicle) => windLayers(50, 0, vehicle).rush
    expect(rush('motorcycle')).toBeGreaterThan(rush('touring') * 2)
    expect(rush('roadster')).toBeGreaterThan(rush('touring') * 1.8)
    expect(rush('touring')).toBeGreaterThan(rush('bus'))
    expect(windLayers(50, 0, 'pickup').whistle).toBeGreaterThan(
      windLayers(50, 0, 'touring').whistle,
    )
    expect(rush('touring') * mixLevels.wind).toBeLessThan(mixLevels.engine * 0.15)
    expect(rush('motorcycle') * mixLevels.wind).toBeLessThan(mixLevels.engine * 0.3)
  })
})

describe('crash debris', () => {
  it('scatters more grains the harder the strike', () => {
    const count = (strength: number) =>
      impactVoice('rock', strength, 'touring').layers.reduce(
        (sum, layer) => sum + (layer.kind === 'grains' ? layer.count : 0),
        0,
      )
    expect(count(1)).toBeGreaterThan(count(0.2) * 2)
  })
})

describe('voices', () => {
  it('carry breath and an unsteady pitch, with a softer onset on screams', () => {
    for (const voice of ['man', 'woman'] as const) {
      const scream = cryVoice(voice, true, 0.5)
      const shout = cryVoice(voice, false, 0.5)
      expect(scream.breath).toBeGreaterThan(0)
      expect(shout.breath).toBeGreaterThan(scream.breath)
      expect(scream.jitter).toBeGreaterThan(shout.jitter)
      expect(scream.attack).toBeGreaterThan(shout.attack)
    }
  })
})

describe('tyre signals', () => {
  const wheel = (changes: Partial<TyreWheel>): TyreWheel => ({
    localX: 0,
    contact: true,
    onRoad: true,
    sand: false,
    locked: false,
    slip: 0,
    puddle: 0,
    rollingSpeed: 20,
    lateralSpeed: 0,
    ...changes,
  })

  it('hears each side of the car and tells sliding from spinning and locking', () => {
    const signals = tyreSignals(
      [
        wheel({ localX: -0.7, slip: 0.4, lateralSpeed: 8 }),
        wheel({ localX: 0.7, slip: 0.1, lateralSpeed: 2 }),
        wheel({ localX: -0.7, slip: 0.5 }),
        wheel({ localX: 0.7, slip: 0.9, locked: true }),
      ],
      freshTyreSignals(),
    )
    expect(signals.left).toBeCloseTo(0.5, 6)
    expect(signals.right).toBeCloseTo(0.1, 6)
    expect(signals.spin).toBeCloseTo(0.5, 6)
    expect(signals.locked).toBeCloseTo(0.9, 6)
    expect(signals.tarmac).toBeCloseTo(1, 6)
  })

  it('shares the ground between tarmac, loose ground and sand and ignores airborne wheels', () => {
    const signals = tyreSignals(
      [
        wheel({ puddle: 1 }),
        wheel({ onRoad: false, slip: 1 }),
        wheel({ onRoad: false, sand: true }),
        wheel({ contact: false, slip: 1 }),
      ],
      freshTyreSignals(),
    )
    expect(signals.tarmac).toBeCloseTo(0.25, 6)
    expect(signals.loose).toBeCloseTo(0.5, 6)
    expect(signals.sand).toBeCloseTo(0.25, 6)
    expect(signals.puddle).toBeCloseTo(0.25, 6)
    expect(signals.left).toBe(0)
    expect(tyreSignals([wheel({ localX: 0, slip: 0.3 })], signals).right).toBeCloseTo(0.3, 6)
  })

  it('roughens a squeal as the slide deepens or the wheels spin', () => {
    expect(squealRoughness(0.6, 0)).toBeGreaterThan(squealRoughness(0.2, 0))
    expect(squealRoughness(0.2, 0.4)).toBeGreaterThan(squealRoughness(0.2, 0))
    expect(squealRoughness(1, 1)).toBeLessThanOrEqual(0.85)
  })

  it('skids only with locked wheels that are still travelling', () => {
    expect(skidLevel(0, 20)).toBe(0)
    expect(skidLevel(0.8, 0)).toBe(0)
    expect(skidLevel(0.8, 20)).toBeCloseTo(1, 6)
  })

  it('wets the road in rain and deeper in puddles, and rides softly on grass and snow', () => {
    expect(wetLevel(0, 0, 'clear')).toBe(0)
    expect(wetLevel(1, 0, 'rain')).toBeGreaterThan(0.3)
    expect(wetLevel(1, 1, 'rain')).toBeGreaterThan(wetLevel(1, 0, 'rain'))
    expect(wetLevel(1, 1, 'storm')).toBeLessThanOrEqual(1)
    expect(wetLevel(0.9, 0, 'clear')).toBeGreaterThan(0.3)
    expect(wetLevel(0, 0.8, 'clear')).toBeGreaterThan(0.3)
    expect(looseGround('canyon', 'summer', false)).toEqual({ gravel: 1, grass: 0 })
    expect(looseGround('highlands', 'summer', true).grass).toBeGreaterThan(0.5)
    expect(looseGround('highlands', 'winter', true).gravel).toBeLessThan(
      looseGround('highlands', 'summer', true).gravel,
    )
  })

  it('thumps for a sharp jolt or a landing but not for a gentle ripple', () => {
    expect(thumpStrength(1, false)).toBe(0)
    expect(thumpStrength(10, false)).toBeGreaterThan(0.3)
    expect(thumpStrength(-30, false)).toBe(1)
    expect(thumpStrength(0, true)).toBeGreaterThan(0.3)
  })
})

describe('listening position and passing sounds', () => {
  it('hears mostly exhaust from behind and intake through a muffling cabin on the bonnet', () => {
    const chase = listening('chase', 'touring')
    const bonnet = listening('cockpit', 'touring')
    expect(chase.exhaust).toBeGreaterThan(chase.bay * 2)
    expect(bonnet.bay).toBeGreaterThan(bonnet.exhaust)
    expect(bonnet.muffle).toBeLessThan(4000)
    expect(chase.muffle).toBeGreaterThan(bonnet.muffle * 2)
    expect(bonnet.cabin).toBeGreaterThan(chase.cabin)
    expect(listening('cockpit', 'motorcycle').muffle).toBeGreaterThan(chase.muffle)
  })

  it('rolls the hiss off every outside view the way air and a real microphone do', () => {
    for (const camera of ['chase', 'cinematic', 'bonnet'] as const) {
      const heard = listening(camera, 'touring')
      expect(heard.muffle).toBeGreaterThan(6000)
      expect(heard.muffle).toBeLessThan(12000)
      expect(heard.air).toBeLessThan(-2)
    }
    expect(listening('cockpit', 'touring').air).toBe(0)
  })

  it('raises the pitch of what approaches and lowers what recedes', () => {
    expect(doppler(0)).toBe(1)
    expect(doppler(34.3)).toBeCloseTo(1 / 0.9, 6)
    expect(doppler(-34.3)).toBeCloseTo(1 / 1.1, 6)
    expect(echoPitch(0)).toBe(1)
    expect(echoPitch(30)).toBeGreaterThan(doppler(30))
    const ahead = passing(40, 3, 30)
    const behind = passing(40, 3, 30, 2.5)
    expect(ahead.pitch).toBeGreaterThan(1.05)
    expect(behind.pitch).toBeLessThan(0.95)
    expect(passing(4, -6, 30).pan).toBeLessThan(-0.5)
    expect(passing(4, 6, 30).pan).toBeGreaterThan(0.5)
    expect(passing(90, 0, 0).brightness).toBeLessThan(passing(5, 0, 0).brightness)
    expect(passing(0, 0, 30).distance).toBe(1)
  })

  it('gives the coach the deepest horn', () => {
    for (const [vehicle, pitches] of Object.entries(hornVoices))
      if (vehicle !== 'bus') expect(pitches[0]).toBeGreaterThan(hornVoices.bus[0])
  })
})
