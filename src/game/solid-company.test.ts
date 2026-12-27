import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { bodyFootprint } from './car-bodies'
import { landscapeIds } from './landscapes'
import { Life, lifeLayout, placeMember, planSlot } from './life'
import { CarPhysics, type Input } from './physics'
import { roadPoint } from './road'
import { headless } from './solid-trials'
import { laneOffset, Traffic, type TrafficDriver } from './traffic'
import { readModel } from './traffic-trials'
import { defaults, type Vehicle, World } from './world'

const coasting: Input = {
  throttle: 0,
  brake: 0,
  regenBrake: 0,
  steer: 0,
  steeringSource: 'analog',
  handbrake: false,
  boost: false,
}
const step = 1 / 120
const speeds = [30 / 3.6, 120 / 3.6]
const riders: Vehicle[] = ['touring', 'motorcycle']

let restore = () => {}

beforeAll(() => {
  restore = headless()
})

afterAll(() => restore())

function meets(world: World, slot: number, index: number, speed: number, side: number) {
  const { settings } = world
  const plan = planSlot(world, slot, settings.life)
  const member = plan?.members[index]
  if (!plan || !member) return null
  const spot = placeMember(world, plan, member, 0, { x: 1e6, s: 0 })
  const footprint = bodyFootprint(settings)
  const yaw = world.road(spot.s).yaw + (side * Math.PI) / 2
  const back = footprint.front + 1.6
  const car = new CarPhysics(world)
  car.reset(spot.s)
  car.x = spot.x + Math.sin(yaw) * back
  car.s = spot.s - Math.cos(yaw) * back
  car.yaw = yaw
  car.suspension.reset(car)
  if (Math.abs(world.surface(car.x, car.s).height - spot.y) > 0.8) return null
  car.speed = speed
  const life = new Life(world)
  car.trunks = (s) => life.obstacles(s)
  let met = false
  for (let time = 0; time < (back + 6) / speed && !met; time += step) {
    const driver = { x: car.x, s: car.s, y: car.y, yaw: car.yaw, speed: car.speed, ...footprint }
    life.update(settings, driver, time, true, true)
    const them = life.placed.find((placed) => placed.member.phase === member.phase)
    if (them && Math.hypot(them.x - car.x, them.s - car.s) > back / 2)
      car.yaw = Math.atan2(car.x - them.x, them.s - car.s)
    const hits = car.hits
    const pace = car.speed
    if (life.knocks.length) met = true
    car.update(step, coasting, settings)
    if (car.hits > hits && car.hitMaterial === 'animal') met = true
    if (car.scrape > 0 && car.scrapeMaterial === 'animal' && car.speed < pace) met = true
  }
  life.dispose()
  return met
}

test.each(landscapeIds)('people and animals of %s are met by a contact', (landscape) => {
  const kinds = new Map<string, number>()
  const lost: string[] = []
  for (const vehicle of riders) {
    const world = new World({ ...defaults, landscape, vehicle, life: 'lively' })
    const tried = new Map<string, number>()
    for (let slot = 2; slot < 12000 / lifeLayout.slot; slot++)
      for (const [index, { kind }] of (planSlot(world, slot, 'lively')?.members ?? []).entries()) {
        const count = tried.get(kind) ?? 0
        if (count >= 2) continue
        tried.set(kind, count + 1)
        kinds.set(kind, count + 1)
        for (const speed of speeds)
          for (let side = 0; side < 4; side++)
            if (meets(world, slot, index, speed, side) === false)
              lost.push(
                `${vehicle} ${kind} at ${slot * lifeLayout.slot} m, ${Math.round(speed)} m/s`,
              )
      }
  }
  expect(kinds.has('person')).toBe(true)
  expect(kinds.size).toBeGreaterThan(1)
  expect(lost).toEqual([])
})

test.each(riders)('a %s and an oncoming car meet in a contact', async (vehicle) => {
  const world = new World({ ...defaults, vehicle, traffic: 'normal' })
  const footprint = bodyFootprint(world.settings)
  for (const speed of speeds)
    for (const across of [-0.6, 0, 0.6]) {
      const traffic = new Traffic(world)
      await traffic.load(readModel)
      traffic.reveal()
      const car = new CarPhysics(world)
      const lane = laneOffset(world.roadway.lane, world.settings.rightHandDrive, -1)
      const place = roadPoint(world.road(900), 900, lane + across)
      car.reset(900)
      car.x = place.x
      car.s = place.s
      car.suspension.reset(car)
      const show = (dt: number) => {
        const player: TrafficDriver = {
          x: car.x,
          s: car.s,
          yaw: car.yaw,
          speed: car.speed,
          ...footprint,
        }
        traffic.update(
          {
            dt,
            clock: 0,
            player,
            eye: new THREE.Vector3(car.x, car.y + 2, 6 - car.s),
            wall: car.s - 250,
            dim: 0,
            forced: false,
            haze: 0,
            fog: 0.001,
            height: 720,
            wet: false,
          },
          true,
        )
      }
      show(0)
      for (const other of [...traffic.cars]) other.s = -1e6
      show(1 / 60)
      const other = traffic.spawn(925, -1, 15, false)
      if (!other) throw new Error('no room for a car')
      other.speed = 15
      car.speed = speed
      for (let time = 0; time < 2 && !car.hits; time += 1 / 60) {
        show(1 / 60)
        car.update(1 / 60, coasting, world.settings)
        traffic.collide(car, footprint)
      }
      expect({ speed, across, hits: car.hits, material: car.hitMaterial }).toEqual({
        speed,
        across,
        hits: 1,
        material: 'car',
      })
      expect(car.speed).toBeLessThan(across ? speed : speed * 0.6)
      traffic.dispose()
    }
})
