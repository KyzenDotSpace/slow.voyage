import { bodyFootprint } from './car-bodies'
import type { RoadUser } from './following'
import { clash } from './friend-crash'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import { roadCoordinates, roadPoint } from './road'
import { type Make, roadsideField } from './traffic-trials'
import { defaults, random, type Settings, vehicles, World } from './world'

export const step = 1 / 60

export interface Friend {
  ahead: number
  offset?: number
  speed?: number
  direction?: 1 | -1
  careful?: boolean
  rightHandDrive?: boolean
  move?: (friend: RoadUser, time: number, car: CarPhysics) => void
}

type Watch = (moment: {
  time: number
  car: CarPhysics
  pilot: Pilot
  users: readonly RoadUser[]
  touches: number
}) => void

export function trial(
  friends: Friend[],
  {
    settings = {},
    speed = 30,
    seconds = 40,
    make = World,
    start = 300,
    offset = 1,
    turned = 0,
    watch,
  }: {
    settings?: Partial<Settings>
    speed?: number
    seconds?: number
    make?: Make
    start?: number
    offset?: number
    turned?: number
    watch?: Watch
  } = {},
) {
  const world = new make({ ...defaults, seed: 5, ...settings, traffic: 'off' })
  const car = new CarPhysics(world)
  car.reset(start, offset * car.lane)
  car.speed = speed
  car.yaw += turned
  const users = friends.map(({ ahead, offset = 1, speed = 0, direction = 1, rightHandDrive }) => ({
    s: start + ahead,
    offset: offset * car.lane,
    direction,
    speed,
    halfLength: 2.3,
    halfWidth: 0.95,
    rightHandDrive: rightHandDrive ?? world.settings.rightHandDrive,
  }))
  const field = obstacleField(world)
  const roadside = roadsideField(world)
  car.trunks = function* (s) {
    yield* field(s)
    yield* roadside(s)
  }
  car.fences = fenceField(world)
  car.traffic = () => users
  const pilot = new Pilot(3)
  const footprint = bodyFootprint(world.settings)
  const centre = (footprint.front - footprint.rear) / 2
  const seen = { touches: 0, still: 0, longest: 0, wide: 0 }
  for (let turn = 0; turn < seconds / step; turn++) {
    const time = turn * step
    car.update(step, pilot.drive(car, step), world.settings)
    for (const [index, user] of users.entries()) {
      friends[index]?.move?.(user, time, car)
      const gap = car.s - user.s - user.halfLength - footprint.rear
      const across = Math.abs(roadCoordinates(world, car.x, car.s).distance - user.offset)
      const closing = user.speed - car.speed
      const inWay = across < footprint.halfWidth + user.halfWidth + 0.3
      const wary = friends[index]?.careful && inWay && gap > 0 && closing > 0
      if (wary && gap < 6 + user.speed * 0.8 + closing ** 2 / 10)
        user.speed = Math.max(0, user.speed - 9 * step)
      user.s += user.direction * user.speed * step
      const road = world.road(user.s)
      const place = roadPoint(road, user.s, user.offset)
      const contact = clash(
        {
          x: car.x - Math.sin(car.yaw) * centre,
          along: car.s + Math.cos(car.yaw) * centre,
          yaw: car.yaw,
          speed: car.speed,
          lateralSpeed: 0,
          yawRate: 0,
          halfLength: (footprint.front + footprint.rear) / 2,
          halfWidth: footprint.halfWidth,
        },
        {
          x: place.x,
          along: place.s,
          yaw: road.yaw,
          speed: user.direction * user.speed,
          lateralSpeed: 0,
          yawRate: 0,
          halfLength: user.halfLength,
          halfWidth: user.halfWidth,
        },
        1500,
        1500,
      )
      if (contact) seen.touches++
    }
    watch?.({ time, car, pilot, users, touches: seen.touches })
    seen.still = Math.abs(car.speed) < 0.5 ? seen.still + step : 0
    seen.longest = Math.max(seen.longest, seen.still)
    const across = Math.abs(roadCoordinates(world, car.x, car.s).distance)
    seen.wide = Math.max(seen.wide, across + footprint.halfWidth - world.roadway.halfWidth)
  }
  return { car, users, seen }
}

type Habit = 'parked' | 'steady' | 'weaving' | 'stop and go' | 'braking'
const habits: readonly Habit[] = ['parked', 'steady', 'weaving', 'stop and go', 'braking']

function wanderer(roll: () => number, ahead: number): Friend & { habit: Habit } {
  const habit = habits[Math.floor(roll() * habits.length)] ?? 'parked'
  const pace = habit === 'parked' ? 0 : 6 + roll() * 16
  const offset = habit === 'parked' ? -1.2 + roll() * 2.6 : 0.8 + roll() * 0.4
  const since = 3 + roll() * 8
  const home = { offset: Number.NaN }
  return {
    habit,
    ahead,
    offset,
    careful: true,
    speed: pace,
    move: (friend, time) => {
      if (habit === 'steady' || habit === 'weaving')
        friend.speed = Math.min(pace, friend.speed + 2 * step)
      if (Number.isNaN(home.offset)) home.offset = friend.offset
      if (habit === 'weaving') friend.offset = home.offset + Math.sin(time * 0.6) * 0.9
      if (habit === 'stop and go') {
        const wanted = time % 16 < 8 ? pace : 0
        const change = wanted > friend.speed ? 3 : 5
        const off = wanted - friend.speed
        friend.speed += Math.sign(off) * Math.min(Math.abs(off), change * step)
      }
      if (habit === 'braking' && time > since) friend.speed = Math.max(0, friend.speed - 8 * step)
    },
  }
}

export function randomTrial(seed: number, watch?: Watch) {
  const roll = random(seed)
  const pick = <T>(from: readonly T[]) => from[Math.floor(roll() * from.length)] as T
  const friends: (Friend & { habit: Habit })[] = []
  for (let index = 0, ahead = 140; index < 1 + Math.floor(roll() * 3); index++) {
    ahead += 60 + roll() * 180
    friends.push(wanderer(roll, ahead))
  }
  const settings: Partial<Settings> = {
    landscape: pick(landscapeIds),
    vehicle: pick(vehicles),
    weather: pick(['clear', 'clear', 'overcast', 'rain', 'fog', 'storm'] as const),
    seed: 1 + Math.floor(roll() * 50),
  }
  const start = 300 + Math.floor(roll() * 3000)
  const run = trial(friends, { settings, speed: 18 + roll() * 10, seconds: 60, start, watch })
  const name = `${seed}: ${settings.vehicle} in ${settings.landscape}, ${settings.weather}, ${friends
    .map(({ habit, ahead, offset }) => `${habit} at ${ahead.toFixed(0)} m (${offset?.toFixed(1)})`)
    .join(', ')}`
  return { name, friends, ...run }
}
