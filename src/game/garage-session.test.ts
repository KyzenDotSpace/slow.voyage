import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import { castRay, type Mark, markGap, roomSolids, type Solid } from './garage-clearance'
import { inspect } from './garage-judge'
import { type BayCar, bayPlan, liftGeometry, liftRise } from './garage-plan'
import { buildBayRig, stepDoor } from './garage-rig'
import { exitLane } from './garage-route'
import {
  type Audit,
  type GarageHooks,
  type GarageJob,
  GarageSession,
  type Pose,
} from './garage-session'
import { type Garage, garageLayout } from './garages'
import { type CoverKind, coverKinds } from './grime'
import { roadways } from './road'
import { random } from './world'

const { bay, front } = garageLayout

type TestCar = BayCar & { track: number; radius: number; width: number }

const cars: Record<string, TestCar> = {
  coupe: {
    halfWidth: 0.93,
    front: 2.25,
    rear: 2.3,
    height: 1.28,
    clearance: 0.11,
    wheelbase: 2.46,
    lifts: true,
    track: 1.6,
    radius: 0.33,
    width: 0.25,
  },
  pickup: {
    halfWidth: 1.04,
    front: 2.68,
    rear: 2.79,
    height: 1.9,
    clearance: 0.22,
    wheelbase: 3.4,
    lifts: true,
    track: 1.6,
    radius: 0.33,
    width: 0.25,
  },
  hatchback: {
    halfWidth: 0.88,
    front: 1.89,
    rear: 1.85,
    height: 1.45,
    clearance: 0.14,
    wheelbase: 2.3,
    lifts: true,
    track: 1.38,
    radius: 0.3,
    width: 0.22,
  },
}

function bench(side: 1 | -1, car: TestCar) {
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  group.position.set(40, 3, -120)
  group.rotation.y = 0.6
  scene.add(group)
  const material = new THREE.MeshBasicMaterial()
  const rig = buildBayRig(side, material)
  group.add(rig.group)
  group.updateMatrixWorld(true)
  const log: string[] = []
  const state = {
    fills: { paint: 0, foam: 0, rinse: 0, dry: 0 } as Record<CoverKind, number>,
    stamps: { paint: 0, foam: 0, rinse: 0, dry: 0 } as Record<CoverKind, number>,
    washes: { paint: 0, foam: 0, rinse: 0, dry: 0 } as Record<CoverKind, number>,
    tops: 0,
    tint: '',
    sheen: 0,
    grime: 0.8,
    hiss: 0,
    reach: 0,
    washing: false,
    scrubs: 0,
    off: 0,
  }
  const clean = () => {
    for (const kind of coverKinds) state.fills[kind] = state.stamps[kind] = 0
  }
  const garage: Garage = { id: 1, s: 120, side, x: 40, floor: 3, pad: 3.04, yaw: 0 }
  const session: { current: GarageSession | null } = { current: null }
  const across = car.track / 2
  const rests = [
    [-across, car.wheelbase / 2],
    [across, car.wheelbase / 2],
    [-across, -car.wheelbase / 2],
    [across, -car.wheelbase / 2],
  ] as const
  const mark = (world: THREE.Vector3): Mark => {
    const local = group.worldToLocal(world.clone())
    return { u: -local.z, v: side * local.x, y: local.y }
  }
  const body = () =>
    (session.current?.audit().solids ?? []).filter(
      (solid) => solid.name === 'car' || solid.name === 'wheel',
    )
  const hooks: GarageHooks = {
    cover: (kind, point, _radius, top) => {
      if (kind === 'paint' && state.washing) state.scrubs++
      else state.stamps[kind]++
      if (state.washing) state.washes[kind]++
      if (top) state.tops++
      const at = mark(point)
      let nearest = 9
      for (const solid of body()) nearest = Math.min(nearest, Math.abs(markGap(solid, at)))
      state.off = Math.max(state.off, nearest)
      const live = session.current
      if (!live) return
      const from = live.crew
        .map((member) => group.localToWorld(member.root.position.clone()))
        .reduce((best, spot) => Math.min(best, Math.hypot(spot.x - point.x, spot.z - point.z)), 99)
      state.reach = Math.max(state.reach, from)
    },
    coverFill: (kind, level) => {
      log.push(`fill ${kind} ${level} after ${state.stamps[kind]}`)
      state.fills[kind] = level
      if (!level) state.stamps[kind] = 0
    },
    coverRaise: (kind, level) => {
      if (level >= 1) log.push(`raised ${kind} after ${state.stamps[kind]}`)
      state.fills[kind] = Math.max(state.fills[kind], level)
    },
    washing: (on) => {
      state.washing = on
    },
    probe: (from, toward, hit) => {
      const a = mark(from)
      const b = mark(toward)
      const found = castRay(body(), a, b)
      const far = Math.hypot(b.u - a.u, b.v - a.v, b.y - a.y)
      if (!found || found.distance > far) return false
      const t = found.distance / far
      hit.point.copy(from).lerp(toward, t)
      hit.normal
        .set(side * found.normal.v, found.normal.y, -found.normal.u)
        .transformDirection(group.matrixWorld)
      hit.paint = found.solid.name === 'car'
      return true
    },
    paintTint: (color) => {
      state.tint = color
    },
    slide: () => {},
    washed: () => {
      clean()
      state.grime = 0
      log.push('washed')
    },
    painted: (color) => {
      state.fills.paint = state.stamps.paint = 0
      log.push(`painted ${color}`)
    },
    sheen: (level) => {
      state.sheen = level
    },
    cleared: () => {
      clean()
      log.push('cleared')
    },
    wheelSwap: (index, style) => log.push(`swap ${index} ${style}`),
    wheelsFitted: (style, finish) => log.push(`fitted ${style} ${finish}`),
    wheelProp: () => new THREE.Group(),
    exhaustRemoved: () => log.push('disconnected'),
    exhaustFitted: (exhaust) => log.push(`exhaust ${exhaust}`),
    hiss: (level) => {
      state.hiss = level
    },
    ratchet: () => {},
    blip: (strength) => log.push(`blip ${strength}`),
    wheelCount: () => 4,
    wheelHub: (index, target) => {
      const live = session.current
      const [x, z] = rests[index] ?? [0, 0]
      if (!live) return target.set(0, 0, 0)
      const lift = Math.max(0, live.lift - liftGeometry.droop)
      target.set(x, car.radius + lift, z)
      target.applyAxisAngle(new THREE.Vector3(0, 1, 0), live.pose.yaw)
      return target.add(new THREE.Vector3(live.pose.x, live.pose.y, live.pose.z))
    },
    wheelSize: () => ({ radius: car.radius, width: car.width }),
    tailpipes: (targets) => {
      const live = session.current
      targets[0] = (targets[0] ?? new THREE.Vector3()).set(
        live?.pose.x ?? 0,
        (live?.pose.y ?? 0) + 0.3,
        live?.pose.z ?? 0,
      )
      return 1
    },
    car: () => car,
    ground: () => 2.6,
    slope: () => 0,
    calm: () => false,
  }
  const made = new GarageSession(scene, { site: () => ({ group, rig }) }, hooks)
  session.current = made
  const start = group.localToWorld(new THREE.Vector3(side * 1.8, -0.4, 14.5))
  const pose: Pose = { x: start.x, y: start.y, z: start.z, yaw: 0.6 }
  return { session: made, group, rig, garage, log, state, pose, scene }
}

type Bench = ReturnType<typeof bench>

function fail(session: GarageSession, text: string): never {
  const status = session.status()
  throw new Error(`${text} during ${status.step || status.phase} on the ${session.shot} shot`)
}

function at(mark: Mark) {
  return `${mark.u.toFixed(2)}, ${mark.v.toFixed(2)}, ${mark.y.toFixed(2)}`
}

export function judge(session: GarageSession, audit: Audit = session.audit()) {
  const found = inspect(session, audit)
  if (found.length) fail(session, found[0] as string)
}

function run(rigged: Bench, until: () => boolean, limit = 150) {
  let time = 0
  let settled: Pose | null = null
  let speed = 0
  let swept = 0
  const eye = rigged.session.camera.clone()
  const look = rigged.session.look.clone()
  let cuts = rigged.session.cuts
  while (!until()) {
    stepDoor(rigged.rig, 1 / 30)
    rigged.session.update(1 / 30, (pose, pace) => {
      settled = pose
      speed = pace
    })
    if (rigged.session.active) {
      judge(rigged.session)
      const { camera } = rigged.session
      const seen = rigged.session.look.clone().sub(camera).normalize()
      if (rigged.session.cuts === cuts && time > 0) {
        swept = Math.max(swept, seen.angleTo(look) * 30)
        if (camera.distanceTo(eye) * 30 > 9)
          fail(rigged.session, `The camera jumped ${(camera.distanceTo(eye) * 30).toFixed(1)} m/s`)
      }
      cuts = rigged.session.cuts
      eye.copy(camera)
      look.copy(seen)
    }
    time += 1 / 30
    if (time > limit) throw new Error(`Still ${rigged.session.phase} after ${limit} seconds`)
  }
  return { time, settled: settled as Pose | null, speed, swept }
}

function rested(rigged: Bench) {
  const { session, rig } = rigged
  expect(session.phase).toBe('ready')
  expect(session.job).toBeNull()
  expect(session.lift).toBe(0)
  expect(session.status().progress).toBe(0)
  for (const place of session.wheelPlaces) expect(place.held).toBe(false)
  for (const carriage of rig.carriages)
    expect(carriage.position.y).toBeCloseTo(liftGeometry.rest, 5)
  for (const arm of rig.arms) {
    expect(Math.abs(Math.sin(arm.rotation.y))).toBeLessThan(1e-6)
    expect((arm.userData.pad as THREE.Object3D).position.x).toBeLessThanOrEqual(liftGeometry.tucked)
  }
  for (const member of session.crew) expect(member.tool === 'none' || member.stowing).toBe(true)
  expect(session.mist.active).toBe(false)
  expect(session.water.active).toBe(false)
  expect(session.props.hubs.every((hub) => !hub.visible)).toBe(true)
  expect(session.props.jets.every((jet) => !jet.visible)).toBe(true)
  expect(session.standing.every((state) => state === 'parked')).toBe(true)
  expect(session.trolleys.every((trolley) => trolley.parent !== null)).toBe(true)
  expect(session.stands.every((stand) => stand.parent !== null)).toBe(true)
  for (const [index, stand] of session.stands.entries()) {
    const tray = session.props.trays[index]
    expect(tray?.parent).toBe(stand)
    expect(tray?.visible).toBe(true)
  }
  expect(session.guns.every((gun) => gun.visible)).toBe(true)
  expect(session.splash.active).toBe(false)
  expect(rigged.state.hiss).toBe(0)
  expect(rigged.state.washing).toBe(false)
}

const jobs: GarageJob[] = [
  { kind: 'wash' },
  { kind: 'paint', color: '#1f6fd0' },
  { kind: 'wheels', style: 'mesh', finish: 'bronze' },
  { kind: 'exhaust', exhaust: 'sport' },
]

const outcome: Record<GarageJob['kind'], string> = {
  wash: 'washed',
  paint: 'painted #1f6fd0',
  wheels: 'fitted mesh bronze',
  exhaust: 'exhaust sport',
}

const longest: Record<GarageJob['kind'], number> = { wash: 35, paint: 30, wheels: 38, exhaust: 39 }

describe('garage session', () => {
  for (const side of [1, -1] as const)
    for (const [name, car] of Object.entries(cars))
      it(`keeps everyone and everything apart on every frame of a ${name} visit on side ${side}`, () => {
        const rigged = bench(side, car)
        const { session, garage, pose, log, state, rig, group } = rigged
        expect(session.enter(garage, pose, 4)).toBe(true)
        expect(session.status().phase).toBe('entering')
        let opened = 0
        const drive = run(rigged, () => {
          if (rig.open > 0 && rig.open < 1) opened += 1 / 30
          return session.phase !== 'entering'
        })
        expect(drive.time).toBeGreaterThan(2.5)
        expect(drive.time).toBeLessThan(30)
        expect(rig.open).toBe(1)
        expect(opened).toBeGreaterThan(1.5)
        expect(opened).toBeLessThan(2.1)
        const parked = group.worldToLocal(
          new THREE.Vector3(session.pose.x, session.pose.y, session.pose.z),
        )
        expect(-parked.z).toBeCloseTo(bay.u, 4)
        expect(side * parked.x).toBeCloseTo(bay.v, 4)
        expect(parked.y).toBeCloseTo(0.06, 4)
        rested(rigged)
        for (const job of jobs) {
          log.length = 0
          state.off = 0
          expect(session.choose(job)).toBe(true)
          expect(session.choose(job)).toBe(false)
          expect(session.leave()).toBe(false)
          let highest = 0
          let held = 0
          let last = 0
          let busy = [0, 0]
          const took = run(rigged, () => {
            highest = Math.max(highest, session.lift)
            held = Math.max(held, session.wheelPlaces.filter((place) => place.held).length)
            const progress = session.status().progress
            if (session.phase === 'working') {
              expect(progress).toBeGreaterThanOrEqual(last - 1e-9)
              last = progress
              const people = session.audit().people
              busy = busy.map(
                (count, index) =>
                  count +
                  (session.crew[index]?.tool !== 'none' || people[index]?.carried.length ? 1 : 0),
              )
            }
            return session.phase !== 'working'
          })
          expect(took.time).toBeGreaterThan(6)
          expect(took.time).toBeLessThan(longest[job.kind])
          expect(took.swept).toBeLessThan(2.2)
          expect(session.status().done.length).toBeGreaterThan(4)
          expect(log).toContain(outcome[job.kind])
          expect(state.off).toBeLessThan(0.05)
          for (const count of busy) expect(count / 30).toBeGreaterThan(took.time * 0.3)
          run(rigged, () => session.crew.every((member) => !member.walking && !member.stowing), 20)
          rested(rigged)
          if (job.kind === 'wheels') {
            expect(highest).toBeCloseTo(liftGeometry.rise, 4)
            expect(held).toBe(2)
            for (let wheel = 0; wheel < 4; wheel++)
              expect(log.indexOf(`swap ${wheel} mesh`)).toBeGreaterThanOrEqual(0)
            expect(log.indexOf('fitted mesh bronze')).toBeGreaterThan(log.indexOf('swap 3 mesh'))
          }
          if (job.kind === 'exhaust') {
            expect(highest).toBeCloseTo(liftRise(car, liftGeometry.high), 4)
            expect(log.filter((entry) => entry.startsWith('blip')).length).toBe(3)
            expect(log.filter((entry) => entry === 'exhaust sport')).toHaveLength(1)
            expect(log.indexOf('disconnected')).toBeGreaterThanOrEqual(0)
            expect(log.indexOf('disconnected')).toBeLessThan(log.indexOf('exhaust sport'))
            expect(log.indexOf('exhaust sport')).toBeLessThan(log.indexOf('blip 0.75'))
          }
          if (job.kind === 'wash') {
            expect(state.grime).toBe(0)
            expect(log.some((entry) => entry.startsWith('raised'))).toBe(false)
            expect(state.washes.rinse).toBeGreaterThan(110)
            expect(state.washes.dry).toBeGreaterThan(60)
            expect(state.scrubs).toBeGreaterThan(90)
          }
          if (job.kind === 'paint') {
            expect(state.tint).toBe('#1f6fd0')
            const cured = log.filter((entry) => entry.startsWith('raised paint'))
            expect(cured.length).toBe(1)
            expect(Number(cured[0]?.split(' ').pop())).toBeGreaterThan(400)
            expect(state.tops).toBeGreaterThan(50)
          }
        }
        expect(state.reach).toBeLessThan(3.6)
        expect(session.leave()).toBe(true)
        let stopped = 0
        let backwards = 0
        let far = Number.POSITIVE_INFINITY
        const out = run(rigged, () => {
          const local = group.worldToLocal(new THREE.Vector3(session.pose.x, 0, session.pose.z))
          if (stopped === 0) far = Math.min(far, side * local.x)
          if (session.active && session.speed === 0 && backwards > 0) stopped += 1 / 30
          if (session.active && session.speed > 0 && stopped === 0) backwards += 1 / 30
          return !session.active
        })
        const left = out.settled as Pose | null
        if (!left) throw new Error('The car never left')
        const road = group.worldToLocal(new THREE.Vector3(left.x, left.y, left.z))
        expect(side * road.x).toBeCloseTo(exitLane(side, 1), 2)
        expect(-road.z - bay.u).toBeGreaterThan(4)
        expect(Math.cos(left.yaw - pose.yaw)).toBeGreaterThan(0.995)
        expect(out.speed).toBeGreaterThan(4)
        expect(out.time).toBeLessThan(22)
        expect(stopped).toBeLessThan(1)
        expect(far).toBeGreaterThan(roadways.narrow.lane - 0.05)
        expect(rig.wanted).toBe(0)
        expect(session.crew.every((member) => member.root.parent === null)).toBe(true)
        session.dispose()
      })
  for (const side of [1, -1] as const)
    for (const [name, car] of Object.entries(cars))
      it(`skips any job at any moment and leaves everyone and everything in sight for a ${name} on side ${side}`, () => {
        for (const job of jobs)
          for (const after of [0, 0.4, 2.2, 4.9, 7.3, 11.6, 16.2, 21.5, 27.8]) {
            const rigged = bench(side, car)
            const { session, garage, pose, log, state } = rigged
            session.enter(garage, pose)
            expect(session.skip()).toBe(true)
            expect(session.phase).toBe('ready')
            expect(session.skip()).toBe(false)
            session.update(1 / 30, () => {})
            session.choose(job)
            let time = 0
            while (time < after && session.phase === 'working') {
              session.update(1 / 30, () => {})
              time += 1 / 30
            }
            const working = session.phase === 'working'
            const cuts = session.cuts
            expect(session.skip()).toBe(working)
            session.update(1 / 30, () => {})
            if (working) expect(session.cuts).toBeGreaterThan(cuts)
            expect(log).toContain(outcome[job.kind])
            const plan = bayPlan(car)
            for (const [index, member] of session.crew.entries()) {
              expect(member.root.parent).not.toBeNull()
              expect(member.root.visible).toBe(true)
              if (!working) continue
              const home = plan.home(index === 0 ? 1 : -1)
              expect(-member.root.position.z).toBeCloseTo(home.u, 4)
              expect(side * member.root.position.x).toBeCloseTo(home.v, 4)
              expect(member.walking).toBe(false)
              expect(member.tool).toBe('none')
            }
            if (working) {
              rested(rigged)
              judge(session)
            }
            if (job.kind === 'wheels') {
              for (let wheel = 0; wheel < 4; wheel++) expect(log).toContain(`swap ${wheel} mesh`)
              if (working && after > 0) {
                const spent = session.audit().solids.filter((solid) => solid.name === 'spent')
                expect(spent.length).toBe(4)
              }
            }
            if (job.kind === 'exhaust' && working)
              expect(session.props.parts[0]?.visible).toBe(true)
            run(
              rigged,
              () => session.crew.every((member) => !member.walking && !member.stowing),
              20,
            )
            rested(rigged)
            expect(state.fills.foam + state.fills.rinse + state.fills.dry).toBe(0)
            expect(session.choose({ kind: 'wash' })).toBe(true)
            session.dispose()
          }
      })
  it('sprays only while the trigger is held and only where the mist lands', () => {
    const car = cars.coupe as TestCar
    const rigged = bench(1, car)
    const { session, garage, pose, state } = rigged
    session.enter(garage, pose)
    session.skip()
    session.choose({ kind: 'paint', color: '#1f6fd0' })
    let before = 0
    let quiet = 0
    run(rigged, () => {
      const stamped = state.stamps.paint > before
      before = state.stamps.paint
      const aiming = session.crew.some(
        (member) => member.tool === 'spray' && member.reached === false,
      )
      if (!stamped && state.hiss > 0) quiet++
      expect(aiming || !stamped).toBe(true)
      return session.phase !== 'working'
    })
    expect(quiet).toBeLessThan(3)
    expect(state.off).toBeLessThan(0.05)
    session.dispose()
  })
  it('lays a contact shadow under the car and each mechanic and fades it as the car rises', () => {
    const car = cars.coupe as TestCar
    const rigged = bench(1, car)
    const { session, garage, pose } = rigged
    session.enter(garage, pose)
    session.skip()
    session.update(1 / 30, () => {})
    const [under, ...feet] = session.props.shades
    if (!under) throw new Error('No shadow')
    const parked = rigged.group.worldToLocal(
      new THREE.Vector3(session.pose.x, session.pose.y, session.pose.z),
    )
    expect(under.position.x).toBeCloseTo(parked.x, 4)
    expect(under.position.z).toBeCloseTo(parked.z, 4)
    expect(under.position.y - parked.y).toBeLessThan(0.02)
    expect(under.scale.z).toBeGreaterThan(car.front + car.rear)
    for (const [index, member] of session.crew.entries()) {
      const foot = feet[index]
      expect(foot?.position.x).toBeCloseTo(member.root.position.x, 4)
      expect(foot?.position.z).toBeCloseTo(member.root.position.z, 4)
    }
    const grounded = (under.material as THREE.MeshBasicMaterial).opacity
    session.choose({ kind: 'exhaust', exhaust: 'sport' })
    run(rigged, () => session.lift > 0.8)
    expect((under.material as THREE.MeshBasicMaterial).opacity).toBeLessThan(grounded * 0.5)
    session.dispose()
  })
  for (const side of [1, -1] as const)
    it(`drives in from any stop around the forecourt in one smooth go on side ${side}`, () => {
      const car = cars.coupe as TestCar
      const walls = roomSolids().filter((solid) => solid.name === 'wall' || solid.name === 'roof')
      const starts: [number, number, number][] = []
      for (const [u, v] of [
        [bay.u, front - 3],
        [bay.u + 2.2, front - 3.6],
        [bay.u - 2.6, front - 2.8],
        [garageLayout.door.to + 2.2, front - 2],
        [garageLayout.door.from - 2.4, front - 2],
        [8, front - 2.5],
        [14, 5],
        [-16, 5],
        [12, -1.5],
        [-22, 1.5],
        [-30, -1.5],
        [20, 1.5],
        [20, 6],
        [-12, -3.5],
        [bay.u, front + 0.5],
        [bay.u + 1.5, front - 0.8],
      ] as [number, number][])
        for (const heading of [
          0,
          Math.PI / 2,
          Math.PI,
          -Math.PI / 2,
          Math.PI / 4,
          (-3 * Math.PI) / 4,
        ])
          starts.push([u, v, heading])
      const cornersAt = (u: number, v: number, heading: number): Mark[] =>
        (
          [
            [car.front, car.halfWidth],
            [car.front, -car.halfWidth],
            [-car.rear, car.halfWidth],
            [-car.rear, -car.halfWidth],
            [car.front, 0],
            [-car.rear, 0],
          ] as const
        ).map(([du, dv]) => ({
          u: u + Math.cos(heading) * du - Math.sin(heading) * dv,
          v: v + Math.sin(heading) * du + Math.cos(heading) * dv,
          y: 0.6,
        }))
      let tried = 0
      for (const [u, v, heading] of starts) {
        const { door, half } = garageLayout
        const blocked = (corner: Mark) =>
          corner.v > front - 0.3 &&
          Math.abs(corner.u) < half + 0.2 &&
          (corner.u < door.from + 0.1 || corner.u > door.to - 0.1)
        if (cornersAt(u, v, heading).some(blocked)) continue
        tried++
        const rigged = bench(side, car)
        const { session, group, garage } = rigged
        const local = new THREE.Vector3(side * v, -0.4, -u)
        const world = group.localToWorld(local.clone())
        const ahead = new THREE.Vector3(
          side * Math.sin(heading),
          0,
          -Math.cos(heading),
        ).transformDirection(group.matrixWorld)
        const label = `${u.toFixed(1)}, ${v.toFixed(1)} facing ${heading.toFixed(2)}`
        expect(
          session.enter(
            garage,
            { x: world.x, y: world.y, z: world.z, yaw: Math.atan2(-ahead.x, -ahead.z) },
            0,
          ),
        ).toBe(true)
        let last: THREE.Vector3 | null = null
        let sign = 0
        let flips = 0
        let stalled = 0
        let moved = false
        let time = 0
        let previous: number | null = null
        let lastAccel: number | null = null
        let pushing = 0
        let surges = 0
        let surged = Number.NEGATIVE_INFINITY
        let jerk = 0
        while (session.phase === 'entering') {
          stepDoor(rigged.rig, 1 / 30)
          session.update(1 / 30, () => {})
          time += 1 / 30
          if (time > 40) throw new Error(`Still entering from ${label}`)
          if (session.phase !== 'entering') break
          judge(session)
          const here = group.worldToLocal(new THREE.Vector3(session.pose.x, 0, session.pose.z))
          const spot = { u: -here.z, v: side * here.x }
          const facing = group
            .worldToLocal(
              new THREE.Vector3(-Math.sin(session.pose.yaw), 0, -Math.cos(session.pose.yaw)).add(
                new THREE.Vector3(session.pose.x, 0, session.pose.z),
              ),
            )
            .sub(here)
          const along = { u: -facing.z, v: side * facing.x }
          for (const [du, dv] of [
            [car.front, car.halfWidth],
            [car.front, -car.halfWidth],
            [-car.rear, car.halfWidth],
            [-car.rear, -car.halfWidth],
            [car.front, 0],
            [-car.rear, 0],
          ] as const) {
            const corner: Mark = {
              u: spot.u + along.u * du - along.v * dv,
              v: spot.v + along.v * du + along.u * dv,
              y: 0.6,
            }
            for (const wall of walls)
              if (markGap(wall, corner) < 0)
                throw new Error(`The car hits the ${wall.name} at ${at(corner)} from ${label}`)
          }
          const signed = session.speed * (session.legDirection ?? 1)
          if (previous !== null) {
            const accel = (signed - previous) * 30
            if (Math.abs(accel) > 0.4) {
              const now = Math.sign(accel)
              if (pushing !== 0 && now !== pushing) {
                if (time - surged < 0.4) surges++
                surged = time
              }
              pushing = now
            }
            if (lastAccel !== null) jerk = Math.max(jerk, Math.abs(accel - lastAccel) * 30)
            lastAccel = accel
          }
          previous = signed
          if (last) {
            const step = here.clone().sub(last)
            const pace = step.length() * 30
            const forward = step.x * facing.x + step.z * facing.z
            if (pace > 0.05) {
              moved = true
              const now = Math.sign(forward)
              if (now !== 0 && sign !== 0 && now !== sign) flips++
              if (now !== 0) sign = now
            } else if (moved) stalled += 1 / 30
          }
          last = here
        }
        expect(session.phase).toBe('ready')
        if (jerk > 80) throw new Error(`The car jerked at ${jerk.toFixed(0)} m/s3 from ${label}`)
        if (surges > 2)
          throw new Error(`The car surged back and forth ${surges} times from ${label}`)
        expect(session.turns).toBeLessThanOrEqual(2)
        if (flips > session.turns)
          throw new Error(
            `The car changed direction ${flips} times for ${session.turns} planned from ${label}`,
          )
        if (stalled > 1)
          throw new Error(`The car stood still for ${stalled.toFixed(1)} s from ${label}`)
        session.dispose()
      }
      expect(tried).toBeGreaterThan(60)
    }, 240000)
  it('moves the car and the camera evenly at jittery frame rates, with at most one stop', () => {
    const jitter = random(17)
    const offset = (series: number[][], times: number[], index: number) => {
      let size = 0
      for (const column of [0, 1, 2]) {
        const xs: number[] = []
        const ys: number[] = []
        for (let near = index - 3; near <= index + 3; near++) {
          if (near === index) continue
          xs.push((times[near] as number) - (times[index] as number))
          ys.push((series[near] as number[])[column] as number)
        }
        const sums = [0, 0, 0, 0, 0]
        const moments = [0, 0, 0]
        for (const [k, x] of xs.entries()) {
          for (let power = 0; power < 5; power++) sums[power] = (sums[power] as number) + x ** power
          for (let power = 0; power < 3; power++)
            moments[power] = (moments[power] as number) + (ys[k] as number) * x ** power
        }
        const m = [
          [sums[0], sums[1], sums[2]],
          [sums[1], sums[2], sums[3]],
          [sums[2], sums[3], sums[4]],
        ] as number[][]
        const det = (q: number[][]) =>
          (q[0]?.[0] as number) *
            ((q[1]?.[1] as number) * (q[2]?.[2] as number) -
              (q[1]?.[2] as number) * (q[2]?.[1] as number)) -
          (q[0]?.[1] as number) *
            ((q[1]?.[0] as number) * (q[2]?.[2] as number) -
              (q[1]?.[2] as number) * (q[2]?.[0] as number)) +
          (q[0]?.[2] as number) *
            ((q[1]?.[0] as number) * (q[2]?.[1] as number) -
              (q[1]?.[1] as number) * (q[2]?.[0] as number))
        const fitted =
          det([
            [moments[0] as number, m[0]?.[1] as number, m[0]?.[2] as number],
            [moments[1] as number, m[1]?.[1] as number, m[1]?.[2] as number],
            [moments[2] as number, m[2]?.[1] as number, m[2]?.[2] as number],
          ]) / det(m)
        size = Math.hypot(size, ((series[index] as number[])[column] as number) - fitted)
      }
      return size
    }
    const car = cars.coupe as TestCar
    for (const side of [1, -1] as const)
      for (const [u, v, heading, reverses] of [
        [bay.u + 0.3, 6.2, Math.PI / 2 + 0.08, 0],
        [bay.u + 8.5, 9.3, 0, 1],
        [bay.u + 8.5, 9.3, Math.PI, 1],
        [bay.u - 14, 1.5, 0, 0],
      ] as const) {
        const rigged = bench(side, car)
        const { session, garage, group, rig } = rigged
        const local = new THREE.Vector3(side * v, -0.4, -u)
        const ahead = new THREE.Vector3(side * Math.sin(heading), 0, -Math.cos(heading))
        ahead.applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y)
        const spot = group.localToWorld(local)
        session.enter(
          garage,
          { x: spot.x, y: spot.y, z: spot.z, yaw: Math.atan2(-ahead.x, -ahead.z) },
          0,
        )
        expect(session.turns).toBe(reverses)
        for (const phase of ['entering', 'leaving'] as const) {
          if (phase === 'leaving') {
            for (let frame = 0; frame < 30; frame++) session.update(1 / 30, () => {})
            session.leave()
          }
          const times: number[] = []
          const cars: number[][] = []
          const views: number[][] = []
          const yaws: number[][] = []
          let clock = 0
          while (session.phase === phase && clock < 60) {
            const dt = 1 / (55 + 65 * jitter())
            clock += dt
            stepDoor(rig, dt)
            session.update(dt, () => {})
            if (session.phase !== phase) break
            times.push(clock)
            const at = new THREE.Vector3(session.pose.x, session.pose.y + 0.6, session.pose.z)
            cars.push(at.toArray())
            const sight = at.clone().sub(session.camera).normalize()
            const look = session.look.clone().sub(session.camera).normalize()
            views.push(sight.sub(look).toArray())
            const last = (yaws[yaws.length - 1]?.[0] as number | undefined) ?? session.pose.yaw
            yaws.push([
              last +
                Math.atan2(Math.sin(session.pose.yaw - last), Math.cos(session.pose.yaw - last)),
              0,
              0,
            ])
          }
          let worst = 0
          let worstView = 0
          let worstTurn = 0
          let still = 0
          const stops: number[] = []
          const starts: number[] = []
          let moved = false
          for (let index = 3; index < times.length - 3; index++) {
            const step = new THREE.Vector3()
              .fromArray(cars[index] as number[])
              .distanceTo(new THREE.Vector3().fromArray(cars[index - 1] as number[]))
            const dt = (times[index] as number) - (times[index - 1] as number)
            if (step < 1e-5) still += dt
            else {
              if (still > 0.05) (moved ? stops : starts).push(still)
              still = 0
              moved = true
            }
            if (step < 0.004) continue
            worst = Math.max(worst, offset(cars, times, index) / step)
            const turn = new THREE.Vector3()
              .fromArray(views[index] as number[])
              .distanceTo(new THREE.Vector3().fromArray(views[index - 1] as number[]))
            if (turn > 2e-4) worstView = Math.max(worstView, offset(views, times, index) / turn)
            const yaw = Math.abs((yaws[index]?.[0] as number) - (yaws[index - 1]?.[0] as number))
            if (yaw > 2e-3) worstTurn = Math.max(worstTurn, offset(yaws, times, index) / yaw)
          }
          expect(worst).toBeLessThan(0.04)
          expect(worstView).toBeLessThan(0.12)
          expect(worstTurn).toBeLessThan(0.2)
          const turns = phase === 'entering' ? reverses : 1
          expect(stops.length).toBe(turns)
          if (phase === 'leaving') {
            expect(starts.length).toBe(1)
            stops.push(...starts)
          }
          for (const pause of stops) {
            expect(pause).toBeGreaterThan(0.28)
            expect(pause).toBeLessThan(0.52)
          }
        }
        session.dispose()
      }
  })
  it('keeps the body level through slow and uneven frames', () => {
    const car = cars.coupe as TestCar
    const rigged = bench(1, car)
    const { session, garage, pose, rig } = rigged
    session.enter(garage, pose, 8)
    let frame = 0
    while (session.phase === 'entering' && frame < 4000) {
      const dt = frame % 3 === 0 ? 0.25 : frame % 3 === 1 ? 0.004 : 0.09
      stepDoor(rig, dt)
      session.update(dt, () => {})
      expect(Math.abs(session.pitch)).toBeLessThanOrEqual(0.05)
      expect(Math.abs(session.lean)).toBeLessThanOrEqual(0.05)
      expect(
        Number.isFinite(session.pose.x + session.pose.y + session.pose.z + session.pose.yaw),
      ).toBe(true)
      frame++
    }
    expect(session.phase).toBe('ready')
    for (let settle = 0; settle < 40; settle++) session.update(0.1, () => {})
    expect(Math.abs(session.pitch)).toBeLessThan(0.002)
    expect(Math.abs(session.lean)).toBeLessThan(0.002)
    session.dispose()
  })
  it('skips the drive in and the drive out', () => {
    const car = cars.pickup as TestCar
    const rigged = bench(1, car)
    const { session, garage, pose, rig } = rigged
    session.enter(garage, pose, 6)
    for (let frame = 0; frame < 20; frame++) session.update(1 / 30, () => {})
    session.skip()
    expect(rig.open).toBe(1)
    rested(rigged)
    expect(session.leave()).toBe(true)
    for (let frame = 0; frame < 10; frame++) session.update(1 / 30, () => {})
    expect(session.skip()).toBe(true)
    let settled: Pose | null = null
    let pace = 0
    session.update(1 / 30, (spot, speed) => {
      settled = spot
      pace = speed
    })
    expect(session.active).toBe(false)
    const left = settled as Pose | null
    if (!left) throw new Error('The car never left')
    const road = rigged.group.worldToLocal(new THREE.Vector3(left.x, left.y, left.z))
    expect(road.x).toBeCloseTo(exitLane(1, 1), 2)
    expect(Math.cos(left.yaw - pose.yaw)).toBeGreaterThan(0.995)
    expect(pace).toBeGreaterThan(4)
    session.dispose()
  })
  it('puts everything back when the garage is torn down in the middle of a job', () => {
    const car = cars.coupe as TestCar
    for (const job of jobs) {
      const rigged = bench(1, car)
      const { session, garage, pose, log, rig, state } = rigged
      session.enter(garage, pose)
      session.skip()
      session.choose(job)
      for (let frame = 0; frame < 30 * 9; frame++) session.update(1 / 30, () => {})
      session.finish()
      expect(session.active).toBe(false)
      expect(log).toContain('cleared')
      expect(log).not.toContain(outcome[job.kind])
      expect(session.lift).toBe(0)
      expect(session.wheelPlaces.length).toBe(0)
      expect(state.hiss).toBe(0)
      expect(state.washing).toBe(false)
      for (const carriage of rig.carriages)
        expect(carriage.position.y).toBeCloseTo(liftGeometry.rest, 5)
      session.dispose()
    }
  })
  it('never lets the judge pass a body, a hand or a carried thing inside a solid', () => {
    const car = cars.coupe as TestCar
    const rigged = bench(1, car)
    const { session, garage, pose } = rigged
    session.enter(garage, pose)
    session.skip()
    session.update(1 / 30, () => {})
    judge(session)
    const audit = session.audit()
    const person = audit.people[0]
    if (!person) throw new Error('No mechanic')
    const inside = {
      ...audit,
      people: [{ ...person, body: { ...person.body, u: bay.u + 0.5, v: bay.v } }],
    }
    expect(() => judge(session, inside)).toThrow(/inside the car/)
    const reaching = { ...audit, people: [{ ...person, hands: [{ u: bay.u, v: bay.v, y: 0.7 }] }] }
    expect(() => judge(session, reaching)).toThrow(/hand in the car/)
    const item = {
      name: 'held',
      solid: audit.solids[0] as Solid,
      marks: [{ u: person.body.u, v: person.body.v, y: 1 }],
    }
    const through = { ...audit, people: [{ ...person, carried: [item] }] }
    expect(() => judge(session, through)).toThrow(/own body/)
    const beside = {
      ...audit,
      moving: true,
      people: [
        { ...person, body: { ...person.body, u: bay.u + car.halfWidth + 0.6, v: bay.v + 1.4 } },
      ],
    }
    expect(() => judge(session, beside)).toThrow(/from the moving/)
    const close = {
      ...audit,
      people: [],
      lens: { u: bay.u + car.halfWidth + 1.2, v: front + 2, y: 1.4 },
    }
    expect(() => judge(session, close)).toThrow(/from the car/)
    session.dispose()
  })
})
