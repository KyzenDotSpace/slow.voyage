import { describe, expect, test } from 'bun:test'
import {
  bikeLayout,
  CarDamage,
  type Chassis,
  corners,
  damageLayout,
  edgePoint,
  type Impact,
  lampState,
  onRim,
  partLayout,
  severityOf,
  tyreFlat,
} from './damage'

const chassis: Chassis = {
  footprint: { front: 2.1, rear: 2, halfWidth: 0.85 },
  wheelbase: 2.7,
  track: 1.55,
  engineRear: false,
  wheels: 4,
}

function fresh() {
  const damage = new CarDamage()
  damage.configure(chassis)
  return damage
}

const headOn = (speed: number, material: Impact['material'] = 'tree'): Impact => ({
  x: 0,
  s: chassis.footprint.front,
  normalX: 0,
  normalS: 1,
  speed,
  material,
})

const frontRight = (speed: number): Impact => ({
  x: 0.8,
  s: 1.45,
  normalX: 1,
  normalS: 0.3,
  speed,
  material: 'rail',
})

function drive(damage: CarDamage, seconds: number, speed: number) {
  for (let t = 0; t < seconds; t += 1 / 60) damage.step(1 / 60, speed)
}

describe('impact energy', () => {
  test('low speed nudges from traffic, rails and trees leave the car untouched', () => {
    for (const material of ['car', 'rail', 'tree', 'rock'] as const) {
      const damage = fresh()
      for (const speed of [0.5, 1.5, 2.5, damageLayout.threshold]) {
        expect(damage.strike({ ...headOn(speed, material) })).toBe(0)
      }
      expect(damage.damaged).toBe(false)
      expect(damage.drain()).toEqual([])
    }
  })

  test('severity grows with approach speed and with how hard the obstacle is', () => {
    expect(severityOf(8, 'tree')).toBeGreaterThan(severityOf(6, 'tree'))
    expect(severityOf(10, 'tree')).toBeGreaterThan(severityOf(10, 'rail'))
    expect(severityOf(10, 'rail')).toBeGreaterThan(severityOf(10, 'fence'))
    expect(severityOf(10, 'bale')).toBeLessThan(0.2)
    expect(severityOf(10, 'water')).toBe(0)
    expect(severityOf(200, 'masonry')).toBe(damageLayout.most)
  })

  test('a contact reported at the car centre is moved out to the bodywork along the normal', () => {
    const footprint = chassis.footprint
    expect(edgePoint({ ...headOn(10), s: 0 }, footprint)).toEqual({ x: 0, s: footprint.front })
    const side = edgePoint({ ...headOn(10), s: 0.3, normalX: -1, normalS: 0 }, footprint)
    expect(side).toEqual({ x: -footprint.halfWidth, s: 0.3 })
    const corner = edgePoint({ ...headOn(10), s: 0, normalX: 1, normalS: 1 }, footprint)
    expect(corner.x).toBeCloseTo(footprint.halfWidth, 6)
    expect(corner.s).toBeCloseTo(footprint.halfWidth, 6)
  })
})

describe('body and lamps', () => {
  test('dents sit at the hit point, push inward and deepen with impact speed', () => {
    const gentle = fresh()
    const hard = fresh()
    gentle.strike(headOn(6))
    hard.strike(headOn(22))
    const soft = gentle.dents[0]
    const deep = hard.dents[0]
    expect(soft && deep).toBeTruthy()
    if (!soft || !deep) return
    expect(soft.z).toBeCloseTo(-chassis.footprint.front, 6)
    expect(soft.pushZ).toBeGreaterThan(0.99)
    expect(deep.depth).toBeGreaterThan(soft.depth * 2)
    expect(deep.radius).toBeGreaterThan(soft.radius)
    expect(deep.depth).toBeLessThanOrEqual(damageLayout.dentDepth[2])
  })

  test('repeat hits in one place deepen a dent instead of stacking new ones', () => {
    const damage = fresh()
    damage.strike(headOn(10))
    const first = damage.dents[0]?.depth ?? 0
    damage.strike(headOn(10))
    expect(damage.dents).toHaveLength(1)
    expect(damage.dents[0]?.depth ?? 0).toBeGreaterThan(first)
    for (let hit = 0; hit < 40; hit++)
      damage.strike({ ...headOn(14), x: -0.8 + (hit % 9) * 0.2, s: hit % 2 ? 2.1 : -2 })
    expect(damage.dents.length).toBeLessThanOrEqual(damageLayout.dents)
    expect(damage.scuffs.length).toBeLessThanOrEqual(damageLayout.scuffs)
  })

  test('a head-on crash breaks both headlamps, cracks the windscreen and damages the engine', () => {
    const damage = fresh()
    damage.strike(headOn(20))
    expect(lampState(damage.lamps.headLeft)).toBe('broken')
    expect(lampState(damage.lamps.headRight)).toBe('broken')
    expect(damage.lamps.tailLeft).toBe(1)
    expect(damage.screen.amount).toBeGreaterThan(0)
    expect(damage.engine).toBeLessThan(0.75)
    expect(damage.smoke()).toBeGreaterThan(0)
    expect(damage.fault().power).toBeLessThan(0.9)
    expect(damage.hazards).toBe(true)
    const titles = damage.drain().map((notice) => notice.title)
    expect(titles).toContain('Left headlamp smashed')
    expect(titles).toContain('Windscreen cracked')
    expect(titles).toContain('Engine damaged')
  })

  test('a light tap on the rear corner only cracks the nearby tail lamp', () => {
    const damage = fresh()
    damage.strike({ x: -0.6, s: -2, normalX: -0.3, normalS: -1, speed: 6.5, material: 'pole' })
    expect(lampState(damage.lamps.tailLeft)).toBe('cracked')
    expect(damage.lamps.tailRight).toBe(1)
    expect(damage.lamps.headLeft).toBe(1)
    expect(damage.hazards).toBe(false)
    expect(damage.engine).toBe(1)
  })

  test('scraping along a rail scuffs paint without denting or raising toasts', () => {
    const damage = fresh()
    for (let frame = 0; frame < 60; frame++) damage.scrape(0.85, 0.2, 1, 0, 18, 1 / 60)
    expect(damage.scuffs.length).toBeGreaterThan(0)
    expect(damage.scuffs[0]?.strength ?? 0).toBeGreaterThan(0.2)
    expect(damage.dents).toHaveLength(0)
    expect(damage.drain()).toEqual([])
    damage.scrape(0.85, 0.2, 1, 0, 1, 1 / 60)
    expect(damage.scuffs).toHaveLength(1)
  })
})

describe('wheels and tyres', () => {
  test('a kerbed front right wheel bends, leaks and then goes flat', () => {
    const damage = fresh()
    damage.strike(frontRight(14))
    const tyre = damage.tyres.frontRight
    expect(Math.abs(tyre.bend)).toBeGreaterThan(damageLayout.bendFelt)
    expect(tyre.leak).toBeGreaterThan(0)
    expect(damage.tyres.rearLeft.leak).toBe(0)
    const told = damage.drain().map((notice) => notice.title)
    expect(told).toContain('Front right tyre losing pressure')
    expect(told).toContain('Front right wheel bent')
    drive(damage, 2, 15)
    expect(tyre.pressure).toBeLessThan(1)
    expect(tyreFlat(tyre)).toBe(false)
    drive(damage, 40, 15)
    expect(tyreFlat(tyre)).toBe(true)
    expect(damage.drain().map((notice) => notice.title)).toContain('Front right tyre flat')
  })

  test('a damaged front right corner pulls the car right and costs that wheel grip', () => {
    const damage = fresh()
    damage.strike(frontRight(14))
    const bent = damage.fault()
    expect(bent.pull).toBeLessThan(-0.005)
    expect(bent.grip.frontRight).toBeLessThan(bent.grip.frontLeft)
    drive(damage, 60, 15)
    const flat = damage.fault()
    expect(flat.pull).toBeLessThan(bent.pull)
    expect(flat.grip.frontRight).toBeLessThan(0.5)
    expect(flat.drag).toBeGreaterThan(bent.drag)
    const mirrored = fresh()
    mirrored.strike({ ...frontRight(14), x: -0.8, normalX: -1 })
    expect(mirrored.fault().pull).toBeCloseTo(-bent.pull, 6)
  })

  test('a violent wheel strike bursts the tyre, which shreds down to the rim as you keep driving', () => {
    const damage = fresh()
    damage.strike({ x: 0.9, s: -1.3, normalX: 1, normalS: 0, speed: 30, material: 'rock' })
    const tyre = damage.tyres.rearRight
    expect(tyre.burst).toBe(true)
    expect(tyreFlat(tyre)).toBe(true)
    expect(damage.drain().map((notice) => notice.title)).toContain('Rear right tyre burst')
    expect(onRim(tyre)).toBe(false)
    drive(damage, 3, 15)
    expect(onRim(tyre)).toBe(true)
    expect(damage.fault().grip.rearRight).toBeLessThan(0.3)
    expect(damage.drain().map((notice) => notice.title)).toContain(
      'Rear right tyre down to the rim',
    )
  })

  test('two flat tyres are summarised in one toast', () => {
    const damage = fresh()
    damage.strike({ x: 0.9, s: 1.3, normalX: 1, normalS: 0, speed: 30, material: 'masonry' })
    damage.strike({ x: 0.9, s: -1.3, normalX: 1, normalS: 0, speed: 30, material: 'masonry' })
    damage.drain()
    drive(damage, 0.1, 5)
    const notices = damage.drain()
    expect(notices.map((notice) => notice.title)).toContain('2 tyres burst')
    const summary = notices.find((notice) => notice.title === '2 tyres burst')
    expect(summary?.card).toBe('wheels')
    expect(summary?.tone).toBe('danger')
    expect(summary?.wheels).toEqual(['fr', 'rr'])
  })

  test('rocks under a wheel can puncture a tyre without denting the body', () => {
    const damage = fresh()
    damage.strike({
      x: -0.77,
      s: 1.35,
      normalX: 0,
      normalS: 0,
      speed: 12,
      material: 'rock',
      under: true,
    })
    expect(damage.tyres.frontLeft.leak).toBeGreaterThan(0)
    expect(damage.dents).toHaveLength(0)
    expect(damage.lamps.headLeft).toBe(1)
  })

  test('motorcycles only have a front and rear tyre to damage', () => {
    const damage = new CarDamage()
    damage.configure({ ...chassis, wheels: 2, footprint: { front: 1, rear: 1.1, halfWidth: 0.38 } })
    damage.strike({ x: 0.3, s: 0.7, normalX: 1, normalS: 0.5, speed: 30, material: 'rail' })
    expect(damage.tyres.frontRight.pressure).toBe(1)
    expect(damage.tyres.frontRight.bend).toBe(0)
    expect(damage.tyres.frontLeft.bend).toBeGreaterThan(0)
    const notices = damage.drain().filter((notice) => notice.card === 'wheels')
    expect(notices.length).toBeGreaterThan(0)
    for (const notice of notices) {
      expect(notice.plan).toBe('bike')
      expect(notice.title).toMatch(/^(Front|Rear) (tyre|wheel) /)
    }
  })

  test('a motorcycle reports one headlamp and never a windscreen', () => {
    const damage = new CarDamage()
    damage.configure({ ...chassis, wheels: 2, footprint: { front: 1, rear: 1.1, halfWidth: 0.38 } })
    damage.strike({ x: 0, s: 1, normalX: 0, normalS: 1, speed: 30, material: 'rock' })
    const titles = damage.drain().map((notice) => notice.title)
    expect(damage.screen.amount).toBe(0)
    expect(titles.some((title) => title.includes('Windscreen'))).toBe(false)
    expect(titles.some((title) => /Left|Right/.test(title))).toBe(false)
    expect(titles.filter((title) => title.startsWith('Headlamp'))).toHaveLength(1)
  })
})

describe('repair', () => {
  test('repair restores every system and the car drives like new', () => {
    const damage = fresh()
    damage.strike(headOn(25))
    damage.strike(frontRight(30))
    drive(damage, 5, 20)
    expect(damage.damaged).toBe(true)
    const body = damage.bodyVersion
    expect(damage.repair()).toBe(true)
    expect(damage.damaged).toBe(false)
    expect(damage.bodyVersion).toBeGreaterThan(body)
    const fault = damage.fault()
    expect(fault.pull).toBe(0)
    expect(fault.drag).toBe(0)
    expect(fault.power).toBe(1)
    for (const corner of corners) expect(fault.grip[corner]).toBe(1)
    expect(damage.repair()).toBe(false)
  })

  test('the same toast is not repeated while it is still fresh', () => {
    const damage = fresh()
    damage.strike({ x: -0.6, s: -2, normalX: -0.3, normalS: -1, speed: 6.5, material: 'pole' })
    expect(damage.drain()).toHaveLength(1)
    damage.strike({ x: -0.6, s: -2, normalX: -0.3, normalS: -1, speed: 6.5, material: 'pole' })
    const again = damage.drain().map((notice) => notice.key)
    expect(again.filter((key) => key === 'tailLeft-cracked')).toHaveLength(0)
  })
})

describe('loose parts', () => {
  const mirrorS = chassis.wheelbase / 2 - partLayout.mirrorBack
  const side = (speed: number, s: number, material: Impact['material'] = 'tree'): Impact => ({
    x: chassis.footprint.halfWidth,
    s,
    normalX: 1,
    normalS: 0,
    speed,
    material,
  })

  test('a firm side hit at the door mirror knocks that mirror off once, a brush leaves it', () => {
    const damage = fresh()
    damage.strike(side(10, mirrorS))
    expect([...damage.lost]).toEqual(['mirrorRight'])
    expect(damage.drainFalls().map((fall) => fall.part)).toEqual(['mirrorRight'])
    damage.strike(side(12, mirrorS))
    expect(damage.drainFalls()).toEqual([])
    const brushed = fresh()
    brushed.strike(side(6, mirrorS, 'rail'))
    expect(brushed.lost.size).toBe(0)
  })

  test('grinding along a rail at speed tears off the mirror on that side only', () => {
    const fast = fresh()
    fast.scrape(chassis.footprint.halfWidth, mirrorS, 1, 0, 10, 1 / 60)
    expect([...fast.lost]).toEqual(['mirrorRight'])
    const slow = fresh()
    slow.scrape(chassis.footprint.halfWidth, mirrorS, 1, 0, 5, 1 / 60)
    expect(slow.lost.size).toBe(0)
  })

  test('a lamp unit falls out only when a heavy hit smashes it', () => {
    const lampX = -chassis.footprint.halfWidth * 0.68
    const cracked = fresh()
    cracked.strike({ ...headOn(7), x: lampX })
    expect(lampState(cracked.lamps.headLeft)).toBe('cracked')
    expect(cracked.lost.has('lampHeadLeft')).toBe(false)
    const smashed = fresh()
    smashed.strike({ ...headOn(14), x: lampX })
    expect(lampState(smashed.lamps.headLeft)).toBe('broken')
    expect(smashed.lost.has('lampHeadLeft')).toBe(true)
    expect(smashed.lost.has('lampHeadRight')).toBe(false)
  })

  test('a hard blow on a wheel pops its hub cap', () => {
    const damage = fresh()
    damage.strike(side(12, chassis.wheelbase / 2))
    expect(damage.lost.has('capFrontRight')).toBe(true)
    expect(damage.lost.has('capRearRight')).toBe(false)
    expect(damage.lost.has('mirrorRight')).toBe(false)
  })

  test('a corner hit leaves the bumper hanging there, low enough to drag after a big one', () => {
    const corner = { ...headOn(9), x: -0.7, normalX: -0.4 }
    const light = fresh()
    light.strike({ ...corner, speed: 7 })
    expect(light.bumpers.frontLeft).toBe(0)
    const hung = fresh()
    hung.strike(corner)
    expect(hung.bumpers.frontLeft).toBeGreaterThan(0)
    expect(hung.bumperTouching('frontLeft')).toBe(false)
    expect(hung.bumpers.frontRight).toBe(0)
    const first = hung.bumpers.frontLeft
    hung.strike({ ...corner, speed: 12 })
    expect(hung.bumpers.frontLeft).toBeGreaterThan(first)
    const centred = fresh()
    centred.strike(headOn(17))
    expect(corners.every((name) => centred.bumpers[name] === 0)).toBe(true)
    const wrecked = fresh()
    wrecked.strike({ ...corner, speed: 17 })
    expect(wrecked.bumperTouching('frontLeft')).toBe(true)
  })

  test('parts stay off and bumpers stay down until a repair puts everything back', () => {
    const damage = fresh()
    damage.strike({ ...headOn(17), x: -0.7, normalX: -0.4 })
    damage.strike(side(12, mirrorS))
    drive(damage, 30, 20)
    expect(damage.lost.size).toBeGreaterThan(0)
    expect(damage.bumperTouching('frontLeft')).toBe(true)
    expect(damage.damaged).toBe(true)
    damage.repair()
    expect(damage.lost.size).toBe(0)
    expect(damage.drainFalls()).toEqual([])
    expect(corners.every((name) => damage.bumpers[name] === 0)).toBe(true)
    expect(damage.damaged).toBe(false)
  })

  test('a motorcycle sheds no car parts', () => {
    const damage = new CarDamage()
    damage.configure({ ...chassis, wheels: 2 })
    damage.strike({ ...headOn(17), x: -0.5 })
    damage.strike(side(12, mirrorS))
    expect(damage.lost.size).toBe(0)
    expect(corners.every((name) => damage.bumpers[name] === 0)).toBe(true)
  })

  test('losing parts raises no new damage cards', () => {
    const damage = fresh()
    damage.strike(side(10, mirrorS, 'rail'))
    damage.scrape(chassis.footprint.halfWidth, mirrorS, 1, 0, 10, 1 / 60)
    expect(damage.lost.size).toBeGreaterThan(0)
    expect(damage.drain().every((notice) => !/mirror|cap|bumper/i.test(notice.title))).toBe(true)
  })
})

describe('windscreen stars', () => {
  const corner = (x: number, speed: number, material: Impact['material'] = 'tree'): Impact => ({
    x,
    s: chassis.footprint.front,
    normalX: 0,
    normalS: 1,
    speed,
    material,
  })

  test('a frontal hit stars the screen on the side it landed', () => {
    const left = fresh()
    left.strike(corner(-0.6, 14))
    const right = fresh()
    right.strike(corner(0.6, 14))
    expect(left.screen.stars).toHaveLength(1)
    expect(left.screen.stars[0]?.x ?? 0).toBeLessThan(-0.3)
    expect(right.screen.stars[0]?.x ?? 0).toBeGreaterThan(0.3)
  })

  test('a tall obstacle stars the screen higher than a low one', () => {
    const deer = fresh()
    deer.strike(corner(0, 16, 'animal'))
    const rock = fresh()
    rock.strike(corner(0, 16, 'rock'))
    expect(deer.screen.stars[0]?.up ?? 0).toBeGreaterThan((rock.screen.stars[0]?.up ?? 0) + 0.2)
  })

  test('another hit in the same place grows that star, a hit elsewhere starts a new one', () => {
    const damage = fresh()
    damage.strike(corner(-0.6, 13))
    const first = damage.screen.stars[0]?.amount ?? 0
    damage.strike(corner(-0.55, 13))
    expect(damage.screen.stars).toHaveLength(1)
    expect(damage.screen.stars[0]?.amount ?? 0).toBeGreaterThan(first)
    damage.strike(corner(0.6, 13))
    expect(damage.screen.stars).toHaveLength(2)
    for (let hit = 0; hit < 6; hit++) damage.strike(corner(hit % 2 ? 0.1 : -0.2, 13, 'animal'))
    expect(damage.screen.stars.length).toBeLessThanOrEqual(damageLayout.stars)
    expect(damage.screen.stars.every((star) => star.amount <= 1)).toBe(true)
  })

  test('a light knock leaves the glass whole and a repair clears every star', () => {
    const damage = fresh()
    damage.strike(corner(0, 7))
    expect(damage.screen.stars).toHaveLength(0)
    damage.strike(corner(0, 18))
    expect(damage.screen.stars.length).toBeGreaterThan(0)
    damage.repair()
    expect(damage.screen.stars).toHaveLength(0)
    expect(damage.screen.amount).toBe(0)
  })
})

describe('side and rear glass', () => {
  const side = (x: number, s: number, speed: number): Impact => ({
    x,
    s,
    normalX: Math.sign(x),
    normalS: 0,
    speed,
    material: 'tree',
  })

  test('a hard hit on a door shatters that door glass only', () => {
    const damage = fresh()
    const door = chassis.wheelbase / 2 - partLayout.mirrorBack - 0.5
    damage.strike(side(chassis.footprint.halfWidth, door, 13))
    expect([...damage.panes]).toEqual(['sideFrontRight'])
    expect(damage.drainShattered()).toEqual(['sideFrontRight'])
    expect(damage.drainShattered()).toEqual([])
    damage.strike(side(chassis.footprint.halfWidth, door, 14))
    expect(damage.drainShattered()).toEqual([])
  })

  test('a brush along the door leaves the glass whole', () => {
    const damage = fresh()
    damage.strike(side(-chassis.footprint.halfWidth, 0, 7))
    expect(damage.panes.size).toBe(0)
  })

  test('a hit behind the door breaks the rear side glass, a heavy rear hit breaks the back screen', () => {
    const damage = fresh()
    const quarter = chassis.wheelbase / 2 - partLayout.mirrorBack - 1.5
    damage.strike(side(-chassis.footprint.halfWidth, quarter, 14))
    expect(damage.panes.has('sideRearLeft')).toBe(true)
    damage.strike({
      x: 0,
      s: -chassis.footprint.rear,
      normalX: 0,
      normalS: -1,
      speed: 14,
      material: 'tree',
    })
    expect(damage.panes.has('rear')).toBe(true)
  })

  test('glass stays broken until a repair, and a motorcycle has none to break', () => {
    const damage = fresh()
    damage.strike(side(chassis.footprint.halfWidth, 0.2, 15))
    expect(damage.damaged).toBe(true)
    damage.repair()
    expect(damage.panes.size).toBe(0)
    const bike = new CarDamage()
    bike.configure({ ...chassis, wheels: 2 })
    bike.strike(side(0.4, 0.2, 15))
    expect(bike.panes.size).toBe(0)
  })
})

describe('motorcycle damage', () => {
  const bike = () => {
    const damage = new CarDamage()
    damage.configure({ ...chassis, wheels: 2, footprint: { front: 1, rear: 1.1, halfWidth: 0.38 } })
    return damage
  }

  test('a glancing scrape bends the mirror and lever on that side and leaves the bike up', () => {
    const damage = bike()
    damage.strike({ x: 0.38, s: 0.4, normalX: 1, normalS: 0, speed: 6.8, material: 'pole' })
    expect(damage.bends.mirrorRight).toBeGreaterThan(0.2)
    expect(damage.bends.leverRight).toBeGreaterThan(0.15)
    expect(damage.bends.leverRight).toBeLessThan(damage.bends.mirrorRight)
    expect(damage.bends.mirrorLeft).toBe(0)
    expect(damage.takeSpill()).toBeNull()
    expect(damage.damaged).toBe(true)
    damage.repair()
    expect(damage.bends.mirrorRight).toBe(0)
    expect(damage.damaged).toBe(false)
  })

  test('a head-on knock from 15 km/h tips the bike, a slower nudge or a side scrape leaves it up, and a car never falls', () => {
    const front = bike()
    front.strike({ x: 0, s: 1, normalX: 0, normalS: 1, speed: 15, material: 'tree' })
    expect(front.takeSpill()?.severity).toBeGreaterThanOrEqual(bikeLayout.throw)
    expect(front.takeSpill()).toBeNull()
    const knock = bike()
    knock.strike({ x: 0, s: 1, normalX: 0, normalS: 1, speed: 15 / 3.6, material: 'pole' })
    expect(knock.takeSpill()?.severity).toBeLessThan(bikeLayout.throw)
    const nudge = bike()
    nudge.strike({ x: 0, s: 1, normalX: 0, normalS: 1, speed: 12 / 3.6, material: 'pole' })
    expect(nudge.takeSpill()).toBeNull()
    const scrape = bike()
    scrape.strike({ x: 0.38, s: 0.5, normalX: 1, normalS: 0, speed: 6, material: 'rail' })
    expect(scrape.takeSpill()).toBeNull()
    const flank = bike()
    flank.strike({ x: -0.38, s: 0, normalX: -1, normalS: 0, speed: 8, material: 'tree' })
    expect(flank.takeSpill()?.normalX).toBe(-1)
    const car = fresh()
    car.strike(headOn(30))
    expect(car.takeSpill()).toBeNull()
    expect(car.bends.mirrorLeft + car.bends.mirrorRight).toBe(0)
  })

  test('clipping a pole or rail at speed brings the bike down, a slow touch or a wire does not', () => {
    const glance = { x: 0.38, s: 0.6, normalX: 1, normalS: 0, speed: 2 }
    const pole = bike()
    pole.strike({ ...glance, material: 'pole', pace: 80 / 3.6 })
    expect(pole.takeSpill()?.pace).toBeCloseTo(80 / 3.6)
    const rail = bike()
    rail.strike({ ...glance, material: 'rail', pace: 40 / 3.6 })
    expect(rail.takeSpill()).not.toBeNull()
    const slow = bike()
    slow.strike({ ...glance, material: 'rail', pace: 25 / 3.6 })
    expect(slow.takeSpill()).toBeNull()
    const brush = bike()
    brush.strike({ ...glance, speed: 1, material: 'rail', pace: 90 / 3.6 })
    expect(brush.takeSpill()).toBeNull()
    const wire = bike()
    wire.strike({ ...glance, material: 'wire', pace: 80 / 3.6 })
    expect(wire.takeSpill()).toBeNull()
    const car = fresh()
    car.strike({ ...glance, material: 'pole', pace: 80 / 3.6 })
    expect(car.takeSpill()).toBeNull()
  })

  test('landing on its side bends that side and scuffs the flank it slides on', () => {
    const damage = bike()
    const before = damage.bodyVersion
    damage.topple(-1)
    expect(damage.bends.mirrorLeft).toBeGreaterThanOrEqual(0.9)
    expect(damage.bends.leverLeft).toBeGreaterThanOrEqual(0.75)
    expect(damage.bends.mirrorRight).toBe(0)
    expect(damage.scuffs.length).toBeGreaterThanOrEqual(2)
    for (const scuff of damage.scuffs) expect(scuff.x).toBeLessThan(0)
    expect(damage.bodyVersion).toBeGreaterThan(before)
  })
})
