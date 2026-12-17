import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import { apronHeight, buildGarage, type GarageMaterials } from './garage-building'
import type { BayCar } from './garage-plan'
import { buildBayRig } from './garage-rig'
import { carryLayout, type GarageHooks, GarageSession } from './garage-session'
import {
  type Garage,
  garageFrame,
  garageLayout,
  garagePoint,
  garageSurface,
  garagesNear,
  padLayout,
  padWeight,
} from './garages'
import { groundSurface } from './ground-grid'
import { landscapeIds } from './landscapes'
import { roadCoordinates, roadPoint, roadways } from './road'
import { defaults, type Landscape, World } from './world'

const { bay, front, back, half, door, apron } = garageLayout

const cars: Record<string, BayCar> = {
  coupe: {
    halfWidth: 0.93,
    front: 2.25,
    rear: 2.3,
    height: 1.28,
    clearance: 0.11,
    wheelbase: 2.46,
    lifts: true,
  },
  pickup: {
    halfWidth: 1.04,
    front: 2.68,
    rear: 2.79,
    height: 1.9,
    clearance: 0.22,
    wheelbase: 3.4,
    lifts: true,
  },
}

function ground(world: World, x: number, s: number) {
  return groundSurface(world, x, s)?.height ?? world.height(x, s)
}

function sites(seeds: number[], landscapes: readonly Landscape[] = landscapeIds) {
  const list: { world: World; garage: Garage }[] = []
  for (const landscape of landscapes)
    for (const seed of seeds) {
      const world = new World({ ...defaults, landscape, seed })
      for (const garage of garagesNear(world, 9000, 9000)) list.push({ world, garage })
    }
  return list
}

function materials(): GarageMaterials {
  const plain = () => new THREE.MeshStandardMaterial()
  return {
    body: plain(),
    apron: plain(),
    glass: plain(),
    glow: plain(),
    sign: plain(),
    pool: new THREE.MeshBasicMaterial(),
  }
}

describe('garage floor', () => {
  it('finds garages on both sides of the road', () => {
    const found = sites([defaults.seed, 7, 1234])
    expect(found.length).toBeGreaterThan(40)
    expect(found.some((site) => site.garage.side === 1)).toBe(true)
    expect(found.some((site) => site.garage.side === -1)).toBe(true)
  })
  it('levels the terrain under the building and forecourt to the floor', () => {
    for (const { world, garage } of sites([defaults.seed, 7, 1234])) {
      const frame = garageFrame(world, garage)
      const surface = garageSurface(garage)
      for (let u = -half - 1; u <= half + 1; u += 1.5)
        for (let v = front - 2.5; v <= back + 1; v += 1.25) {
          const point = garagePoint(frame, u, v)
          const height = ground(world, point.x, point.s)
          expect(Math.abs(height - garage.pad)).toBeLessThan(0.02)
          expect(surface - height).toBeGreaterThan(0.005)
          expect(surface - height).toBeLessThan(0.04)
        }
    }
  })
  it('never moves the road and fades out away from the site', () => {
    expect(padWeight(0, 2, roadways.narrow.halfWidth)).toBe(0)
    expect(padWeight(0, 3.7, padLayout.edge)).toBe(0)
    expect(padWeight(0, 12, 12)).toBe(1)
    expect(padWeight(padLayout.side + padLayout.sideFade, 12, 12)).toBe(0)
    expect(padWeight(0, padLayout.back + padLayout.backFade, 25)).toBe(0)
    expect(padWeight(0, -12, 12)).toBe(0)
    for (const { world, garage } of sites([defaults.seed, 99])) {
      for (let along = -40; along <= 40; along += 4) {
        const road = world.road(garage.s + along)
        const verge = world.roadway.halfWidth + 0.6
        for (const offset of [-verge, -2, 0, 2, verge]) {
          const here = world.height(road.x + offset, garage.s + along)
          expect(here).toBeCloseTo(world.natural(road.x + offset, garage.s + along), 9)
        }
        const far = road.x - garage.side * 14
        expect(world.height(far, garage.s + along)).toBeCloseTo(
          world.natural(far, garage.s + along),
          9,
        )
      }
    }
  })
  it('connects the road, the apron and the bay floor without a step', () => {
    for (const { world, garage } of sites([defaults.seed, 7, 1234])) {
      const frame = garageFrame(world, garage)
      const surface = garageSurface(garage)
      for (const u of [door.from + 1, bay.u, door.to - 1]) {
        const edge = garagePoint(frame, u, apron.v)
        const across = roadCoordinates(world, edge.x, edge.s)
        const kerb = roadPoint(
          across.road,
          across.s,
          garage.side * (world.roadway.halfWidth - 0.05),
        )
        const road = world.surface(kerb.x, kerb.s).height
        expect(Math.abs(apronHeight(world, frame, u, apron.v) - road)).toBeLessThan(0.05)
        let last = apronHeight(world, frame, u, apron.v)
        let steepest = 0
        for (let v = apron.v; v <= front; v += 0.2) {
          const height = apronHeight(world, frame, u, v)
          const point = garagePoint(frame, u, v)
          expect(height).toBeGreaterThan(ground(world, point.x, point.s))
          expect(height - ground(world, point.x, point.s)).toBeLessThan(0.03)
          steepest = Math.max(steepest, Math.abs(height - last) / 0.2)
          last = height
        }
        expect(steepest).toBeLessThan(0.16)
        expect(Math.abs(surface - last)).toBeLessThan(0.02)
      }
    }
  })
  it('seats the walls in the ground on every side', () => {
    for (const { world, garage } of sites([defaults.seed, 7, 1234])) {
      const frame = garageFrame(world, garage)
      const corners = [
        [-half - 0.6, front - 0.6],
        [half + 0.6, front - 0.6],
        [-half - 0.6, back + 0.6],
        [half + 0.6, back + 0.6],
        [0, back + 0.6],
        [-half - 0.6, (front + back) / 2],
        [half + 0.6, (front + back) / 2],
      ] as const
      for (const [u, v] of corners) {
        const point = garagePoint(frame, u, v)
        expect(Math.abs(ground(world, point.x, point.s) - garage.pad)).toBeLessThan(0.03)
      }
    }
  })
  it('leaves the doorway open from the floor to the lintel', () => {
    const [site] = sites([defaults.seed], [defaults.landscape])
    if (!site) throw new Error('No garage')
    const { world, garage } = site
    const made = buildGarage(world, garage, materials())
    made.group.updateMatrixWorld(true)
    const solid = made.group.children[0]
    if (!(solid instanceof THREE.Mesh)) throw new Error('No building')
    const caster = new THREE.Raycaster()
    const dir = new THREE.Vector3(garage.side, 0, 0).transformDirection(made.group.matrixWorld)
    for (const u of [door.from + 0.5, bay.u, door.to - 0.5])
      for (const y of [0.12, 0.4, 0.8, 1.6, 3, door.height - 0.2]) {
        const from = made.group.localToWorld(new THREE.Vector3(garage.side * (front - 3), y, -u))
        caster.set(from, dir)
        caster.far = 6
        expect(caster.intersectObject(solid).length).toBe(0)
      }
    const wall = made.group.localToWorld(new THREE.Vector3(garage.side * (front - 3), 0.4, -6))
    caster.set(wall, dir)
    expect(caster.intersectObject(solid).length).toBeGreaterThan(0)
  })
  it('keeps the wheels on the surface all the way from the road into the bay', () => {
    const found = sites([defaults.seed, 7, 1234], landscapeIds.slice(0, 4))
    const picked = [
      ...found.filter((site) => site.garage.side === 1).slice(0, 4),
      ...found.filter((site) => site.garage.side === -1).slice(0, 4),
    ]
    expect(picked.length).toBeGreaterThan(4)
    for (const [index, { world, garage }] of picked.entries()) {
      const car = index % 2 ? cars.pickup : cars.coupe
      if (!car) throw new Error('No car')
      const frame = garageFrame(world, garage)
      const scene = new THREE.Scene()
      const group = new THREE.Group()
      group.position.set(frame.x, frame.y, -frame.s)
      group.rotation.y = frame.yaw
      scene.add(group)
      const rig = buildBayRig(garage.side, new THREE.MeshBasicMaterial())
      group.add(rig.group)
      group.updateMatrixWorld(true)
      const hooks = {
        car: () => car,
        ground: (x: number, z: number) => ground(world, x, -z),
        slope: () => 0,
        calm: () => false,
        wheelCount: () => 4,
        wheelSize: () => ({ radius: 0.32, width: 0.21 }),
        wheelHub: (wheel: number, target: THREE.Vector3) => {
          const { pose } = session
          const side = wheel % 2 === 0 ? -1 : 1
          return target
            .set(side * (car.halfWidth - 0.12), 0.32, ((wheel < 2 ? -1 : 1) * car.wheelbase) / 2)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.yaw)
            .add(new THREE.Vector3(pose.x, pose.y, pose.z))
        },
        hiss: () => {},
        washing: () => {},
      } as unknown as GarageHooks
      const session = new GarageSession(scene, { site: () => ({ group, rig }) }, hooks)
      session.roadway = world.roadway
      const lane = (index % 3) - 1
      const s = garage.s - 30
      const road = world.road(s)
      const x = road.x + lane * world.roadway.lane
      const start = { x, y: world.surface(x, s).height, z: -s, yaw: road.yaw }
      expect(session.enter(garage, start, 6)).toBe(true)
      const surface = garageSurface(garage)
      const local = new THREE.Vector3()
      for (let frameIndex = 0; frameIndex < 4000 && session.phase === 'entering'; frameIndex++) {
        rig.open = 1
        session.update(1 / 60, () => {})
        const { pose } = session
        const reach = car.wheelbase / 2
        for (const end of [-1, 1]) {
          const wx = pose.x - Math.sin(pose.yaw) * reach * end
          const wz = pose.z - Math.cos(pose.yaw) * reach * end
          const contact = pose.y + Math.sin(session.slope) * reach * end
          local.set(wx, 0, wz)
          group.worldToLocal(local)
          const inside = garage.side * local.x > front
          const under = inside ? surface : ground(world, wx, -wz)
          expect(contact - under).toBeGreaterThan(-0.035)
          expect(contact - under).toBeLessThan(0.09)
        }
      }
      expect(session.phase).toBe('ready')
      expect(session.pose.y).toBeCloseTo(surface, 3)
      expect(session.slope).toBe(0)
      const parked = group.worldToLocal(
        new THREE.Vector3(session.pose.x, session.pose.y, session.pose.z),
      )
      expect(parked.y).toBeCloseTo(carryLayout.floor, 3)
      expect(-parked.z).toBeCloseTo(bay.u, 2)
      for (let wheel = 0; wheel < 4; wheel++) {
        const hub = group.worldToLocal(hooks.wheelHub(wheel, local))
        const patch = session.props.shades.find(
          (mesh) =>
            mesh.visible && Math.hypot(mesh.position.x - hub.x, mesh.position.z - hub.z) < 0.01,
        )
        expect(patch?.position.y).toBeCloseTo(carryLayout.floor, 1)
      }
      session.dispose()
    }
  })
})
