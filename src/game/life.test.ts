import { expect, test } from 'bun:test'
import type * as THREE from 'three'
import type { Trunk } from './collision'
import { garageLayout, garagesNear, keptClear } from './garages'
import { landscapeIds } from './landscapes'
import {
  clearOf,
  Life,
  lifeLayout,
  type Member,
  placeMember,
  planSlot,
  planSteps,
  stroll,
  walkRange,
  wander,
  wanderLayout,
} from './life'
import { guardrailAt, roadCoordinates, roadPoint } from './road'
import { chevronSpots, roadsideLayout } from './roadside'
import { villageClearing } from './shores'
import { defaults, random, shoreHeight, World } from './world'

const cells = Math.round(12000 / lifeLayout.slot)

function plans(world: World, level: 'quiet' | 'lively') {
  return Array.from({ length: cells }, (_, slot) => planSlot(world, slot, level)).filter(
    (plan) => plan !== null,
  )
}

test('roadside life is absent when switched off', () => {
  const world = new World({ ...defaults, life: 'none' })
  for (let slot = 0; slot < cells; slot++) expect(planSlot(world, slot, 'none')).toBeNull()
})

test('every landscape has walkers and herds, more when lively', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const lively = plans(world, 'lively')
    const quiet = plans(world, 'quiet')
    expect(lively.some((plan) => plan.walkers)).toBe(true)
    expect(lively.some((plan) => !plan.walkers)).toBe(true)
    expect(lively.length).toBeGreaterThan(quiet.length)
  }
})

test('the same road always meets the same company', () => {
  const world = new World({ ...defaults })
  for (let slot = 0; slot < cells; slot += 7)
    expect(planSlot(world, slot, 'lively')).toEqual(planSlot(world, slot, 'lively'))
})

test('nobody walks or grazes on the carriageway or in the water', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    for (const plan of plans(world, 'lively'))
      for (const member of plan.members)
        for (const time of [0, 7.3, 31, 96.5, 240]) {
          const far = { x: world.road(0).x + 900, s: -900 }
          const spot = placeMember(world, plan, member, time, far)
          const offset = Math.abs(roadCoordinates(world, spot.x, spot.s).distance)
          expect(offset).toBeGreaterThan(world.roadway.halfWidth + 0.9)
          expect(spot.y).toBeGreaterThan(shoreHeight)
          expect(Number.isFinite(spot.yaw + spot.step + spot.stride + spot.graze)).toBe(true)
        }
  }
})

test('herds never graze on garage, crossing or village forecourts', () => {
  for (const landscape of landscapeIds)
    for (const seed of [defaults.seed, 42]) {
      const world = new World({ ...defaults, landscape, seed })
      for (const plan of plans(world, 'lively')) {
        if (plan.walkers) continue
        for (const member of plan.members)
          for (const time of [0, 7.3, 31, 96.5, 240]) {
            const far = { x: world.road(0).x + 900, s: -900 }
            const spot = placeMember(world, plan, member, time, far)
            expect(keptClear(world, spot.x, spot.s)).toBe(false)
            expect(villageClearing(world, spot.x, spot.s)).toBe(false)
          }
      }
    }
  const highlands = new World({ ...defaults, landscape: 'highlands', seed: 42 })
  const garage = garagesNear(highlands, 655, 50)[0]
  expect(garage).toBeDefined()
  for (const plan of plans(highlands, 'lively'))
    if (!plan.walkers && plan.side === garage?.side)
      for (const member of plan.members)
        expect(Math.abs(plan.base + member.along - (garage?.s ?? 0))).toBeGreaterThan(
          garageLayout.clearing,
        )
})

test('walkers step further from the road as a car draws near', () => {
  const world = new World({ ...defaults })
  const plan = plans(world, 'lively').find((candidate) => candidate.walkers)
  const member = plan?.members[0]
  if (!plan || !member) throw new Error('No walkers were planned')
  const away = placeMember(world, plan, member, 12, { x: 0, s: -5000 })
  const passing = placeMember(world, plan, member, 12, { x: away.x, s: away.s })
  const offset = (spot: { x: number; s: number }) =>
    Math.abs(roadCoordinates(world, spot.x, spot.s).distance)
  expect(offset(passing)).toBeGreaterThan(offset(away) + 1)
})

test('walkers in a group drift apart and together and keep their pace honest', () => {
  const world = new World({ ...defaults })
  const plan = plans(world, 'lively').find(
    (candidate) => candidate.walkers && candidate.members.length > 1,
  )
  const [first, second] = plan?.members ?? []
  if (!plan || !first || !second) throw new Error('No walking group was planned')
  const far = { x: world.road(0).x + 900, s: -900 }
  const gaps: number[] = []
  const tick = 0.05
  for (let time = 0; time < 40; time += 0.5) {
    const a = placeMember(world, plan, first, time, far)
    const b = placeMember(world, plan, second, time, far)
    gaps.push(Math.hypot(a.x - b.x, a.s - b.s))
    const later = placeMember(world, plan, first, time + tick, far)
    const covered = Math.hypot(later.x - a.x, later.s - a.s) / tick
    if (stroll(time * first.pace + first.phase - first.along).headOut === 0)
      expect(Math.abs(covered - a.pace)).toBeLessThan(0.2)
  }
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.3)
})

const roamers = Array.from({ length: 60 }, (_, index) => ({
  phase: (index * 7.31) % 100,
  roam: 1.5 + ((index * 0.37) % 1) * 2.5,
  heading: (index * 1.7) % (Math.PI * 2),
  pace: 0.5 + ((index * 0.61) % 1) * 0.4,
}))

test('a grazing animal reports exactly the ground it covers and stands still between walks', () => {
  const tick = 0.05
  let walked = 0
  let stood = 0
  for (const member of roamers) {
    let before = wander(member, 0)
    for (let time = tick; time < 120; time += tick) {
      const now = wander(member, time)
      const covered = Math.hypot(now.x - before.x, now.s - before.s) / tick
      if (now.cycle === before.cycle) {
        expect(Math.abs(covered - (now.speed + before.speed) / 2)).toBeLessThan(0.12)
        if (now.speed === 0 && before.speed === 0) {
          expect(covered).toBe(0)
          stood++
        } else walked++
      }
      before = now
    }
  }
  expect(walked).toBeGreaterThan(1000)
  expect(stood).toBeGreaterThan(walked)
})

test('every walk goes somewhere at a walking pace and faces the way it travels', () => {
  const tick = 0.05
  for (const member of roamers) {
    let before = wander(member, 0)
    for (let time = tick; time < 120; time += tick) {
      const now = wander(member, time)
      expect(now.length).toBeGreaterThan(1)
      expect(now.speed).toBeLessThan(member.pace * 2.4)
      expect(Math.hypot(now.x, now.s)).toBeLessThan(member.roam * 1.25)
      const stepX = now.x - before.x
      const stepS = now.s - before.s
      const step = Math.hypot(stepX, stepS)
      if (now.cycle === before.cycle && step > 0.01)
        expect((stepX * now.headX + stepS * now.headS) / step).toBeGreaterThan(0.9)
      let turn = Math.atan2(now.headS, now.headX) - Math.atan2(before.headS, before.headX)
      turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
      expect(turn / tick).toBeLessThan(5)
      before = now
    }
  }
  expect(wanderLayout.share).toBeLessThan(0.7)
})

test('a placed animal strides only while it moves', () => {
  const world = new World({ ...defaults })
  const far = { x: world.road(0).x + 900, s: -900 }
  let striding = 0
  let resting = 0
  for (const plan of plans(world, 'lively')) {
    if (plan.walkers) continue
    for (const member of plan.members.slice(0, 2))
      for (let time = 0; time < 60; time += 0.7) {
        const spot = placeMember(world, plan, member, time, far)
        const next = placeMember(world, plan, member, time + 0.05, far)
        const covered = Math.hypot(next.x - spot.x, next.s - spot.s) / 0.05
        if (spot.stride > 0.08) {
          expect(spot.pace).toBeGreaterThan(0.02)
          expect(covered).toBeGreaterThan(0.01)
          striding++
        } else if (spot.pace === 0 && next.pace === 0) {
          expect(covered).toBe(0)
          resting++
        }
      }
  }
  expect(striding).toBeGreaterThan(20)
  expect(resting).toBeGreaterThan(20)
})

test('walkers turn round on a small walked arc instead of flipping on the spot', () => {
  const lap = (lifeLayout.stride + Math.PI * lifeLayout.turn) * 2
  const tick = 0.02
  let before = stroll(0)
  let reversed = 0
  for (let travelled = tick; travelled < lap * 2.2; travelled += tick) {
    const now = stroll(travelled)
    expect(Math.hypot(now.along - before.along, now.out - before.out)).toBeCloseTo(tick, 3)
    expect(Math.hypot(now.headAlong, now.headOut)).toBeCloseTo(1, 9)
    expect(now.headAlong * before.headAlong + now.headOut * before.headOut).toBeGreaterThan(0.99)
    expect(now.out).toBeGreaterThanOrEqual(-1e-9)
    if (Math.sign(now.headAlong) !== Math.sign(before.headAlong)) reversed++
    before = now
  }
  expect(reversed).toBeGreaterThanOrEqual(4)
  const world = new World({ ...defaults })
  const plan = plans(world, 'lively').find((candidate) => candidate.walkers)
  const member = plan?.members[0]
  if (!plan || !member) throw new Error('No walkers were planned')
  const far = { x: world.road(0).x + 900, s: -900 }
  let last = placeMember(world, plan, member, 0, far)
  for (let time = 0.05; time < (lap / member.pace) * 1.1; time += 0.05) {
    const spot = placeMember(world, plan, member, time, far)
    const covered = Math.hypot(spot.x - last.x, spot.s - last.s) / 0.05
    expect(covered).toBeGreaterThan(member.pace * 0.6)
    expect(covered).toBeLessThan(member.pace * 1.4)
    let turn = spot.yaw - last.yaw
    turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
    expect(turn / 0.05).toBeLessThan((member.pace / lifeLayout.turn) * 1.5)
    last = spot
  }
})

test('nobody on foot ever touches a guard rail, a sign, a marker post or a garage', () => {
  const lap = ((lifeLayout.stride + Math.PI * lifeLayout.turn) * 2) / 1.15
  let walked = 0
  for (const landscape of landscapeIds)
    for (const seed of [defaults.seed]) {
      const world = new World({ ...defaults, landscape, seed })
      for (const plan of plans(world, 'lively')) {
        if (!plan.walkers) continue
        const { from, to } = walkRange(plan.base)
        const signs = chevronSpots(world, from - 30, to - from + 60)
        const garages = garagesNear(world, plan.base, 400)
        for (const member of plan.members)
          for (const near of [false, true])
            for (let time = member.phase % 1; time < lap * 1.05; time += 1.3) {
              const far = { x: world.road(0).x + 900, s: -900 }
              const quiet = placeMember(world, plan, member, time, far)
              const spot = near ? placeMember(world, plan, member, time, quiet) : quiet
              walked++
              const { distance, s } = roadCoordinates(world, spot.x, spot.s)
              expect(distance * plan.side).toBeGreaterThan(world.roadway.railOffset + 0.5)
              expect(s).toBeGreaterThan(from)
              expect(s).toBeLessThan(to)
              for (const reach of [-2.7, -1.3, 0, 1.3, 2.7])
                expect(guardrailAt(world, s + reach, plan.side)).toBe(false)
              const body = lifeLayout.body * member.scale
              for (const sign of signs)
                if (sign.side === plan.side)
                  expect(Math.hypot(sign.x - spot.x, sign.s - spot.s)).toBeGreaterThanOrEqual(
                    body + 0.4,
                  )
              const post = Math.round(s / roadsideLayout.postSpacing) * roadsideLayout.postSpacing
              const marker = roadPoint(
                world.road(post),
                post,
                plan.side * roadsideLayout.postOffset,
              )
              expect(Math.hypot(marker.x - spot.x, marker.s - spot.s)).toBeGreaterThanOrEqual(
                body + 0.06,
              )
              for (const garage of garages)
                expect(Math.abs(garage.s - s)).toBeGreaterThan(garageLayout.apron.u + 10)
            }
      }
    }
  expect(walked).toBeGreaterThan(3000)
})

test('a walker steps around every tree and rock in the way without ever overlapping one', () => {
  const world = new World({ ...defaults })
  const plan = plans(world, 'lively').find((candidate) => candidate.walkers)
  if (!plan) throw new Error('No walkers were planned')
  const rng = random(5)
  const { from, to } = walkRange(plan.base)
  const scenery: Trunk[] = []
  for (let index = 0; index < 60; index++) {
    const s = from + rng() * (to - from)
    const reach = 4.2 + world.roadway.widening + rng() * 3.4
    const point = roadPoint(world.road(s), s, plan.side * reach)
    scenery.push({ x: point.x, s: point.s, radius: 0.15 + rng() * 0.7, top: 2, material: 'tree' })
  }
  const far = { x: world.road(0).x + 900, s: -900 }
  let stepped = 0
  for (const member of plan.members) {
    let last: { x: number; s: number } | null = null
    for (let time = 0; time < 110; time += 0.05) {
      const free = placeMember(world, plan, member, time, far)
      const spot = placeMember(world, plan, member, time, far, () => scenery)
      if (Math.hypot(free.x - spot.x, free.s - spot.s) > 0.01) stepped++
      for (const solid of scenery)
        expect(Math.hypot(solid.x - spot.x, solid.s - spot.s)).toBeGreaterThanOrEqual(
          solid.radius + lifeLayout.body * member.scale,
        )
      if (last) expect(Math.hypot(spot.x - last.x, spot.s - last.s)).toBeLessThan(6.5)
      last = { x: spot.x, s: spot.s }
    }
  }
  expect(stepped).toBeGreaterThan(20)
  const spot = { x: 1, s: 1 }
  clearOf(spot, 0.3, { x: 1, s: 0 }, [{ x: 1, s: 1, radius: 0.5, top: 2, material: 'tree' }])
  expect(Math.hypot(spot.x - 1, spot.s - 1)).toBeGreaterThanOrEqual(0.8)
})

test('farmers potter about their yards and gates while joggers run the verge', () => {
  const world = new World({ ...defaults })
  const all = Array.from({ length: Math.round(60_000 / lifeLayout.slot) }, (_, slot) =>
    planSlot(world, slot, 'lively'),
  ).filter((plan) => plan !== null)
  const tending = all.filter((plan) => plan.activity === 'tend')
  const jogging = all.filter((plan) => plan.activity === 'jog')
  expect(tending.length).toBeGreaterThan(2)
  expect(jogging.length).toBeGreaterThan(2)
  const far = { x: world.road(0).x + 900, s: -900 }
  for (const plan of tending) {
    expect(plan.walkers).toBe(false)
    for (const member of plan.members) {
      let moved = 0
      let still = 0
      for (let time = 0; time < 90; time += 0.5) {
        const spot = placeMember(world, plan, member, time, far)
        expect(spot.kind).toBe('person')
        expect(
          Math.hypot(spot.x - (member.home?.x ?? 0), spot.s - (member.home?.s ?? 0)),
        ).toBeLessThan(member.roam * 1.3)
        if (spot.pace > 0) moved++
        else still++
      }
      expect(moved).toBeGreaterThan(10)
      expect(still).toBeGreaterThan(moved * 0.8)
    }
  }
  for (const plan of jogging) {
    expect(plan.walkers).toBe(true)
    expect(plan.members.length).toBe(1)
    expect(plan.members[0]?.pace ?? 0).toBeGreaterThan(lifeLayout.jogPace[0] - 0.01)
  }
})

test('a slot planned in many small steps is the slot planned in one go', () => {
  for (const landscape of landscapeIds) {
    const sliced = new World({ ...defaults, landscape, seed: 11 })
    const whole = new World({ ...defaults, landscape, seed: 11 })
    let rests = 0
    for (let slot = 0; slot < 60; slot++) {
      const steps = planSteps(sliced, slot, 'lively')
      let step = steps.next()
      while (!step.done) {
        rests++
        step = steps.next()
      }
      expect(step.value).toEqual(planSlot(whole, slot, 'lively'))
    }
    expect(rests).toBeGreaterThan(300)
  }
})

test('the shade under a creature fades out from its middle instead of ending on a hard disc', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    const life = new Life(new World({ ...defaults, landscape: 'desert' }))
    const shade = Reflect.get(life, 'shade') as THREE.InstancedMesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >
    const { data, width, height } = (shade.material.alphaMap as THREE.DataTexture).image as {
      data: Uint8Array
      width: number
      height: number
    }
    const row = Array.from(
      { length: width / 2 },
      (_, at) => (data[((height / 2) * width + width / 2 + at) * 4 + 1] ?? 0) / 255,
    )
    expect(row[0]).toBeGreaterThan(0.95)
    expect(row.at(-1)).toBeLessThan(0.05)
    for (const [at, level] of row.entries()) {
      const next = row[at + 1] ?? 0
      expect(next).toBeLessThanOrEqual(level)
      expect(level - next).toBeLessThan(0.1)
    }
    life.dispose()
  } finally {
    Reflect.set(globalThis, 'document', previousDocument)
  }
})

test('the stain under a struck animal is painted on a dark ground, so its blots keep their soft edges', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  const painted: { ink: unknown; area: number[] }[] = []
  const context = {
    fillStyle: null as unknown,
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect(...area: number[]) {
      painted.push({ ink: this.fillStyle, area })
    },
  }
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  })
  try {
    new Life(new World({ ...defaults, landscape: 'desert' })).dispose()
    expect(painted[0]).toEqual({ ink: '#000000', area: [0, 0, 128, 128] })
    expect(painted.length).toBeGreaterThan(20)
    for (const { ink } of painted.slice(1)) expect(ink).toBeObject()
  } finally {
    Reflect.set(globalThis, 'document', previousDocument)
  }
})

test('company is planned and rehearsed before the car comes near, never in the frame it appears', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    const settings = { ...defaults, landscape: 'highlands' as const }
    const world = new World(settings)
    const life = new Life(world)
    const known = new Set<Member>()
    let strangers = 0
    let placed = 0
    let frame = 0
    life.stage = {
      has: () => true,
      begin() {},
      place(spot) {
        placed++
        if (frame > 0 && !known.has(spot.member)) strangers++
        known.add(spot.member)
      },
      rehearse(members) {
        for (const member of members) known.add(member)
        return true
      },
      end() {},
    }
    const settle = Reflect.get(life, 'settlePlan') as (...values: unknown[]) => unknown
    const shade = Reflect.get(life, 'shade') as THREE.InstancedMesh
    let sent = 0
    let late = 0
    Reflect.set(life, 'settlePlan', (...values: unknown[]) => {
      if (frame > 0) late++
      return settle.apply(life, values)
    })
    const from = 900
    for (; frame < 1500; frame++) {
      const s = from + (frame * 200) / 3.6 / 60
      const road = world.road(s)
      const car = {
        x: road.x + 2,
        y: road.y,
        s,
        yaw: road.yaw,
        speed: 55,
        halfWidth: 0.9,
        front: 2,
        rear: 2,
      }
      life.update(settings, car, frame / 60, true, true)
      if (shade.count) sent++
      expect(shade.instanceMatrix.version).toBe(sent)
      if (shade.count)
        expect(shade.instanceMatrix.updateRanges).toEqual([{ start: 0, count: shade.count * 16 }])
    }
    expect(sent).toBeGreaterThan(0)
    expect(placed).toBeGreaterThan(1000)
    expect({ late, strangers }).toEqual({ late: 0, strangers: 0 })
    const plans = Reflect.get(life, 'plans') as Map<number, unknown>
    for (const [slot, plan] of plans) expect(plan).toEqual(planSlot(world, slot, 'lively'))
  } finally {
    if (previousDocument) Reflect.set(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
