import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { dirtTone, groundCovers } from './dirt'
import {
  dripLayout,
  dripLevel,
  effectsLayout,
  effectsLevel,
  plumeRates,
  RoadEffects,
  stillPlume,
  stoneShare,
  wheelPlume,
} from './effects'
import { beamAir, beamHaze } from './lamps'
import type { Landscape } from './landscapes'
import { particleBudget, particleKind } from './particles'
import type { CarPhysics } from './physics'
import { roadways } from './road'
import { defaults, type World } from './world'

const wheel = {
  onRoad: true,
  sand: false,
  slip: 0,
  locked: false,
  puddle: 0,
  shelter: 0,
  contact: true,
}
const dry = { wet: false, snowy: false, wading: false, cover: 0.8, tyres: 0 }

function plume(
  overrides: Partial<typeof wheel>,
  speed: number,
  ground: typeof dry & { damp?: number } = dry,
) {
  return wheelPlume(stillPlume(), { ...wheel, ...overrides }, speed, ground)
}

test('quality picks the effects level', () => {
  expect(effectsLevel(false, 'ultra', true)).toBe('ultra')
  expect(effectsLevel(false, 'high', false)).toBe('high')
  expect(effectsLevel(false, 'low', false)).toBe('off')
  expect(effectsLevel(true, 'ultra', false)).toBe('off')
})

test('sliding and locked tyres smoke on dry asphalt only', () => {
  expect(plume({ slip: 0.2 }, 20).kind).toBe(null)
  expect(plume({ slip: 0.7 }, 20).kind).toBe('smoke')
  expect(plume({ slip: 0.9 }, 0.5).kind).toBe('smoke')
  expect(plume({ locked: true }, 15).kind).toBe('smoke')
  expect(plume({ slip: 0.7 }, 20, { ...dry, wet: true }).kind).toBe('spray')
})

test('dust grows with speed and thins on lush grass', () => {
  const slow = plume({ onRoad: false }, 6)
  const fast = plume({ onRoad: false }, 24)
  expect(slow.kind).toBe('dust')
  expect(fast.strength).toBeGreaterThan(slow.strength)
  const grass = plume({ onRoad: false }, 24, { ...dry, cover: groundCovers.lush })
  const sand = plume({ onRoad: false }, 24, { ...dry, cover: groundCovers.sand })
  expect(grass.strength).toBeLessThan(fast.strength / 2)
  expect(sand.strength).toBeGreaterThan(fast.strength)
  expect(plume({ onRoad: false }, 1).kind).toBe(null)
})

test('wet ground off the road throws muddy spray instead of dust', () => {
  const mire = plume({ onRoad: false }, 24, { ...dry, wet: true })
  expect(mire.kind).toBe('spray')
  expect(mire.soil).toBe(true)
  expect(mire.strength).toBeGreaterThan(plume({ onRoad: false }, 8, { ...dry, wet: true }).strength)
  expect(plume({}, 24, { ...dry, wet: true }).soil).toBe(false)
  expect(plume({ onRoad: false }, 1, { ...dry, wet: true }).kind).toBe(null)
  expect(plume({ onRoad: false }, 24, { ...dry, wet: true, snowy: true }).kind).toBe('dust')
})

test('wheelspin off the road throws a denser roost, even at a crawl', () => {
  const rolling = plume({ onRoad: false }, 12)
  const spinning = plume({ onRoad: false, slip: 0.9 }, 12)
  expect(rolling.roost).toBe(0)
  expect(spinning.roost).toBeGreaterThan(0.9)
  expect(spinning.strength).toBeGreaterThan(rolling.strength * 1.8)
  const stuck = plume({ onRoad: false, slip: 0.9 }, 0.5)
  expect(stuck.kind).toBe('dust')
  expect(stuck.strength).toBeGreaterThan(plume({ onRoad: false }, 6).strength)
  expect(plume({ onRoad: false, slip: 0.2 }, 0.5).kind).toBe(null)
})

test('dirty tyres trail a thin haze on dry tarmac that fades as they clean', () => {
  const loaded = plume({}, 20, { ...dry, tyres: 0.9 })
  const fading = plume({}, 20, { ...dry, tyres: 0.3 })
  const offRoad = plume({ onRoad: false }, 20)
  expect(loaded.kind).toBe('dust')
  expect(loaded.reach).toBeLessThan(offRoad.reach)
  expect(loaded.strength).toBeLessThan(offRoad.strength)
  expect(fading.strength).toBeLessThan(loaded.strength)
  expect(plume({}, 20, { ...dry, tyres: 0.02 }).kind).toBe(null)
  expect(plume({}, 20).kind).toBe(null)
  expect(plume({}, 20, { ...dry, tyres: 0.9, wet: true }).kind).toBe('spray')
  expect(plume({ slip: 0.7 }, 20, { ...dry, tyres: 0.9 }).kind).toBe('smoke')
})

function raised(
  onRoad: boolean,
  tyres: number,
  slip = 0,
  soil = 0,
  landscape: Landscape = 'desert',
  shade = 0,
) {
  const effects = new RoadEffects({ value: null })
  effects.setLevel('ultra')
  effects.setScene({ ...defaults, landscape, weather: 'clear' })
  effects.shade = shade
  const speed = 20
  const wheels = [-1, 1].flatMap((localX) =>
    [true, false].map((front) => ({
      ...wheel,
      onRoad,
      slip,
      front,
      localX,
      x: localX * 0.8 + 40,
      s: front ? 1.3 : -1.3,
      ground: 0,
    })),
  )
  const car = { speed, lateralSpeed: 0, yaw: 0, wading: 0, hits: 0, scrape: 0 }
  const physics = { ...car, suspension: { wheels } } as unknown as CarPhysics
  const world = {
    road: () => ({ x: 0, y: 0, dx: 0, yaw: 0 }),
    roadway: roadways.normal,
    film: { damp: false, wet: false, wetness: 0, waterHere: 0, here: soil },
  } as unknown as World
  for (let frame = 1; frame <= 60; frame++)
    effects.update(physics, world, true, frame / 60, 1 / 60, tyres)
  const data = (effects.particles as unknown as { data: Float32Array }).data
  let stones = 0
  const puffs: {
    life: number
    size: number
    opacity: number
    back: number
    rise: number
    light: number
  }[] = []
  for (let at = 0; at < data.length; at += 16) {
    if ((data[at + 3] ?? 0) < 0) continue
    const kind = Math.floor(data[at + 14] ?? 0)
    if (kind === particleKind.stone) {
      stones++
      expect(data[at + 12]).toBeLessThanOrEqual(effectsLayout.stoneSize[1])
      continue
    }
    expect(kind).toBe(particleKind.dust)
    puffs.push({
      life: data[at + 7] ?? 0,
      size: (data[at + 12] ?? 0) * (0.45 + (data[at + 13] ?? 0)),
      opacity: data[at + 11] ?? 0,
      back: data[at + 6] ?? 0,
      rise: data[at + 5] ?? 0,
      light: data[at + 9] ?? 0,
    })
  }
  effects.dispose()
  const mean = (pick: (puff: (typeof puffs)[number]) => number) =>
    puffs.reduce((sum, puff) => sum + pick(puff), 0) / Math.max(1, puffs.length)
  return {
    count: puffs.length,
    stones,
    longest: Math.max(0, ...puffs.map((puff) => puff.life)),
    life: mean((puff) => puff.life),
    size: mean((puff) => puff.size),
    opacity: mean((puff) => puff.opacity),
    back: mean((puff) => puff.back),
    rise: mean((puff) => puff.rise),
    light: mean((puff) => puff.light),
  }
}

test('the plume off the road is bigger and denser than the haze on tarmac and hangs for seconds', () => {
  const plumeOffRoad = raised(false, 0)
  const hazeOnTarmac = raised(true, 0.9)
  expect(raised(true, 0).count).toBe(0)
  expect(hazeOnTarmac.count).toBeGreaterThan(10)
  expect(plumeOffRoad.count).toBeGreaterThan(hazeOnTarmac.count * 2)
  expect(plumeOffRoad.life).toBeGreaterThan(hazeOnTarmac.life)
  expect(plumeOffRoad.life).toBeGreaterThan(2)
  expect(plumeOffRoad.life).toBeLessThan(3.6)
  expect(plumeOffRoad.longest).toBeGreaterThan(4)
  expect(plumeOffRoad.longest).toBeLessThanOrEqual(
    effectsLayout.hangLife[0] + effectsLayout.hangLife[1],
  )
  expect(hazeOnTarmac.life).toBeLessThan(1.5)
  expect(hazeOnTarmac.size).toBeLessThan(1)
  expect(plumeOffRoad.size).toBeLessThan(2.6)
  expect(plumeOffRoad.size).toBeGreaterThan(hazeOnTarmac.size * 1.3)
  expect(plumeOffRoad.opacity).toBeGreaterThan(hazeOnTarmac.opacity)
  const roost = raised(false, 0, 0.9)
  expect(roost.count).toBeGreaterThan(plumeOffRoad.count * 1.5)
  expect(roost.opacity).toBeGreaterThan(plumeOffRoad.opacity)
  expect(roost.back).toBeGreaterThan(plumeOffRoad.back + 1.5)
  expect(plumeOffRoad.stones).toBeGreaterThan(20)
  expect(roost.stones).toBeGreaterThan(plumeOffRoad.stones)
  expect(hazeOnTarmac.stones).toBe(0)
})

test('ground still damp from rain gives no dust and no stones until it dries', () => {
  const damp = raised(false, 0, 0.9, 0.5)
  expect(damp.count).toBe(0)
  expect(damp.stones).toBe(0)
  expect(raised(false, 0, 0.9, effectsLayout.dustDry).count).toBe(0)
  const drying = raised(false, 0, 0, effectsLayout.dustDry * 0.6)
  expect(drying.count).toBeGreaterThan(0)
  expect(drying.count).toBeLessThan(raised(false, 0).count * 0.6)
  const dirty = { ...dry, tyres: 0.9 }
  expect(plume({}, 24, dirty).kind).toBe('dust')
  expect(wheelPlume(stillPlume(), wheel, 24, { ...dirty, soil: 0.5 }).kind).toBeNull()
  const sprayed = wheelPlume(stillPlume(), { ...wheel, onRoad: false }, 24, { ...dry, wet: true })
  expect(sprayed.kind).toBe('spray')
  expect(stoneShare(sprayed, 1, 24, false)).toBe(0)
})

test('the plume keeps thickening past road speed but stays inside the pool of the high level', () => {
  const steady = plume({ onRoad: false }, effectsLayout.dustGale[0])
  const flatOut = plume({ onRoad: false }, 36)
  expect(flatOut.strength).toBeGreaterThan(steady.strength * 1.2)
  const wildest = wheelPlume(
    stillPlume(),
    { ...wheel, onRoad: false, slip: 1, lateralSpeed: 12 },
    45,
    { ...dry, cover: groundCovers.sand },
  )
  expect(wildest.strength).toBe(effectsLayout.dustMost)
  const { hangShare, hangLife, dustLife, stoneRate } = effectsLayout
  const life =
    hangShare * (hangLife[0] + hangLife[1] / 2) + (1 - hangShare) * (dustLife[0] + dustLife[1] / 2)
  const wheels = 2 + 2 * effectsLayout.frontDust
  for (const level of ['high', 'ultra'] as const) {
    const { capacity, rate } = particleBudget[level]
    const puffs = plumeRates.dust * wildest.strength * life
    const stones = stoneRate * stoneShare(wildest, groundCovers.sand, 45, false) * 1.25
    expect((puffs + stones) * wheels * rate).toBeLessThan(capacity)
  }
})

test('loose ground flicks stones, lush grass only under wheelspin and snow never', () => {
  const rolling = plume({ onRoad: false }, 20)
  expect(stoneShare(rolling, groundCovers.bare, 20, false)).toBeGreaterThan(0.5)
  expect(stoneShare(rolling, groundCovers.lush, 20, false)).toBe(0)
  expect(stoneShare(rolling, groundCovers.snow, 20, true)).toBe(0)
  const spinning = plume({ onRoad: false, slip: 0.9 }, 8, { ...dry, cover: groundCovers.lush })
  expect(stoneShare(spinning, groundCovers.lush, 8, false)).toBeGreaterThan(0)
})

test('wet roads throw spray that builds with speed and standing water', () => {
  const wet = { ...dry, wet: true }
  expect(plume({}, 5, wet).kind).toBe(null)
  const light = plume({}, 18, wet)
  expect(light.kind).toBe('spray')
  expect(plume({}, 28, wet).strength).toBeGreaterThan(light.strength)
  expect(plume({ puddle: 0.6 }, 18, wet).strength).toBeGreaterThan(light.strength)
  expect(light.water).toBe(0)
  expect(plume({ puddle: 0.6 }, 18, wet).water).toBeGreaterThan(0.5)
  expect(plume({ onRoad: false }, 10, { ...wet, wading: true }).water).toBe(1)
  expect(plume({ contact: false }, 28, wet).kind).toBe(null)
})

test('a road still soaked after the rain throws spray and no dry smoke', () => {
  const after = { ...dry, wet: true, damp: 0.9 }
  expect(plume({}, 20, after).kind).toBe('spray')
  expect(plume({ slip: 0.7 }, 20, after).kind).toBe('spray')
  expect(plume({}, 20, { ...after, damp: 0.12 }).strength).toBeLessThan(
    plume({}, 20, after).strength,
  )
})

const soaked = {
  film: { damp: true, wet: true, wetness: 1, waterHere: 1, here: 1 },
} as unknown as World
const parched = {
  film: { damp: false, wet: false, wetness: 0, waterHere: 0, here: 0 },
} as unknown as World

function sprayed(speed: number, puddle = 0, shelter = 0, keep?: (effects: RoadEffects) => void) {
  const effects = new RoadEffects({ value: null })
  effects.setLevel('ultra')
  effects.setScene({ ...defaults, weather: 'rain' })
  const wheels = [-1, 1].flatMap((localX) =>
    [true, false].map((front) => ({
      ...wheel,
      puddle,
      shelter,
      front,
      localX,
      x: localX * 0.8,
      s: front ? 1.3 : -1.3,
      ground: 0,
    })),
  )
  const car = {
    speed,
    lateralSpeed: 0,
    yaw: 0,
    wading: 0,
    hits: 0,
    scrape: 0,
    shelter,
    x: 0,
    y: 0,
    s: 0,
  }
  const physics = { ...car, suspension: { wheels } } as unknown as CarPhysics
  for (let frame = 1; frame <= 30; frame++) {
    for (const each of wheels) each.s = (each.front ? 1.3 : -1.3) + (speed * frame) / 60
    effects.update(physics, soaked, true, frame / 60, 1 / 60)
  }
  const data = (effects.particles as unknown as { data: Float32Array }).data
  const thrown: { kind: number; front: boolean; back: number; out: number; up: number }[] = []
  for (let at = 0; at < data.length; at += 16) {
    if ((data[at + 3] ?? 0) < 0) continue
    const behind = (data[at + 2] ?? 0) + speed * (data[at + 3] ?? 0)
    const front = behind < 0
    thrown.push({
      kind: Math.floor(data[at + 14] ?? 0),
      front,
      back: behind + (front ? 1.3 : -1.3),
      out: Math.abs(data[at] ?? 0) - 0.8,
      up: data[at + 1] ?? 0,
    })
  }
  keep?.(effects)
  effects.dispose()
  return thrown
}

test('no spray or wake under a tunnel roof, but the body drips for a moment after entering', () => {
  let dripping = 0
  const covered = sprayed(effectsLayout.dropFull + 5, 0.6, 1, (effects) => {
    dripping = effects.dripping
  })
  expect(covered.some((particle) => particle.kind === particleKind.mist)).toBe(false)
  const drips = covered.filter((particle) => particle.kind === particleKind.drop)
  expect(drips.length).toBeGreaterThan(0)
  expect(dripping).toBeGreaterThan(dripLayout.seconds - 1)
  expect(sprayed(effectsLayout.dropFull + 5, 0.6).some((p) => p.kind === particleKind.mist)).toBe(
    true,
  )
  expect(dripLevel(dripLayout.seconds)).toBe(1)
  expect(dripLevel(dripLayout.seconds / 2)).toBeLessThan(0.5)
  expect(dripLevel(0)).toBe(0)
})

test('spray leaves the back of each contact patch, mostly from the rear tyres', () => {
  const thrown = sprayed(26)
  const mist = thrown.filter((particle) => particle.kind === particleKind.mist)
  const drops = thrown.filter((particle) => particle.kind === particleKind.drop)
  expect(mist.length).toBeGreaterThan(40)
  expect(drops.length).toBeGreaterThan(40)
  for (const particle of thrown) {
    expect(particle.back).toBeGreaterThan(-0.1)
    expect(particle.back).toBeLessThan(0.45)
    expect(Math.abs(particle.out)).toBeLessThan(0.25)
    expect(particle.up).toBeGreaterThan(0)
    expect(particle.up).toBeLessThan(0.4)
  }
  const front = mist.filter((particle) => particle.front).length
  expect(front).toBeGreaterThan(0)
  expect(front).toBeLessThan((mist.length - front) * 0.7)
})

test('droplets fly only at speed and standing water throws more of everything', () => {
  const slow = sprayed(effectsLayout.dropStart - 1)
  expect(slow.some((particle) => particle.kind === particleKind.mist)).toBe(true)
  expect(slow.some((particle) => particle.kind === particleKind.drop)).toBe(false)
  expect(sprayed(effectsLayout.sprayStart - 1)).toHaveLength(0)
  expect(sprayed(26, 1).length).toBeGreaterThan(sprayed(26).length * 1.3)
})

test('beams thicken in fog and rain', () => {
  const clear = beamHaze(0.0018, false, true)
  expect(beamHaze(0.008, false, true)).toBeGreaterThan(clear)
  expect(beamHaze(0.0032, true, true)).toBeGreaterThan(clear)
  expect(beamHaze(0.008, true, true)).toBeLessThanOrEqual(1)
  expect(beamHaze(0.009, false, true, 1)).toBeGreaterThan(beamHaze(0.009, false, true) + 0.5)
  expect(beamHaze(0.004, true, true, 0)).toBeLessThanOrEqual(1)
  expect(beamHaze(0.009, true, true, 1)).toBeLessThanOrEqual(beamAir.most)
})

test('a rail strike throws short lived white hot sparks', () => {
  const effects = new RoadEffects({ value: null })
  effects.setLevel('ultra')
  effects.setScene({ ...defaults })
  const car = {
    x: 0,
    s: 0,
    y: 0,
    speed: 25,
    lateralSpeed: 0,
    yaw: 0,
    wading: 0,
    hits: 1,
    hitMaterial: 'rail',
    hitStrength: 1,
    scrape: 0,
    suspension: { wheels: [] },
  }
  effects.update(car as unknown as CarPhysics, parched, true, 1, 1 / 60)
  const data = (effects.particles as unknown as { data: Float32Array }).data
  let sparks = 0
  for (let at = 0; at < data.length; at += 16) {
    if ((data[at + 3] ?? 0) < 0) continue
    expect(Math.floor(data[at + 14] ?? 0)).toBe(particleKind.spark)
    expect(data[at + 7]).toBeGreaterThanOrEqual(effectsLayout.sparkLife[0])
    expect(data[at + 7]).toBeLessThanOrEqual(effectsLayout.sparkLife[1])
    expect(data[at + 8]).toBeGreaterThan(12)
    sparks++
  }
  expect(sparks).toBeGreaterThan(40)
  effects.dispose()
})

test('dust stays behind a car that brakes as hard as it can', () => {
  const { vertexShader } = new RoadEffects({ value: null }).particles.mesh.material
  const drag = Number(/kind < 1\.5 \? ([\d.]+)/.exec(vertexShader)?.[1])
  expect(drag).toBeGreaterThan(1)
  const carry = Math.max(effectsLayout.dustCarry, effectsLayout.hangCarry) * 1.25
  for (let speed = 0; speed <= 60; speed++) {
    const drift = (speed * carry) / drag
    const braking = speed ** 2 / (2 * 9)
    expect(drift - braking).toBeLessThan(1.2)
  }
})

test('dust in a damp forest is thinner and keeps the dark tone of its soil', () => {
  const plain = raised(false, 0, 0, 0, 'canyon')
  const forest = raised(false, 0, 0, 0, 'forest')
  expect(forest.opacity).toBeLessThan(plain.opacity * 0.9)
  const { dampSunlit, dustSunlit } = effectsLayout
  expect(dampSunlit).toBe(0.18)
  const { plume } = dirtTone({ ...defaults, landscape: 'forest' })
  const pale = new THREE.Color('#fff4e2')
  const tinted = (share: number) => new THREE.Color(plume).lerp(pale, share).g
  expect(forest.light).toBeLessThan(tinted(dampSunlit + (dustSunlit - dampSunlit) * 0.3))
})

test('dust from a damp forest floor stays low and soon settles, and under trees it is darker', () => {
  const plain = raised(false, 0, 0, 0, 'canyon')
  const forest = raised(false, 0, 0, 0, 'forest')
  expect(forest.life).toBeLessThan(plain.life * 0.85)
  expect(forest.rise).toBeLessThan(plain.rise * 0.7)
  const shaded = raised(false, 0, 0, 0, 'forest', 0.6)
  expect(shaded.light).toBeCloseTo(forest.light * (1 - 0.6 * effectsLayout.shadeDeep), 4)
})
