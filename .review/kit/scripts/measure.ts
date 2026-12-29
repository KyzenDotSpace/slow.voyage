const load = (name: string) => import(`${process.env.GAME}/src/game/${name}.ts`)

export const { neutralInput } = await load('controls')
export const { CarPhysics } = await load('physics')
export const { roadPoint } = await load('road')
export const { crossingsIn } = await load('crossings')
export const { defaults, World } = await load('world')
export const step: number = new (await load('simulation-clock')).SimulationClock().step

export const lying = (car: any) =>
  car.suspension.metrics.trackWidth > 0 && !car.suspension.standing(car)

export const moves = (car: any) =>
  Math.hypot(car.verticalSpeed, car.rollRate, car.pitchRate, car.speed, car.lateralSpeed)

export function air(car: any, world: any) {
  const cr = Math.cos(car.roll),
    sr = Math.sin(car.roll),
    cp = Math.cos(car.pitch),
    sp = Math.sin(car.pitch),
    sy = Math.sin(car.yaw),
    cy = Math.cos(car.yaw)
  const hull = car.suspension.hull
  const wheels = car.suspension.wheels.map((wheel: any) => ({
    x: wheel.localX,
    y: 0,
    s: wheel.localS,
  }))
  let lowest = 1e9
  for (const point of [...(hull.length ? hull : [{ x: 0, y: 1.1, s: 0 }]), ...wheels]) {
    const back = -point.s
    const x =
      car.x + point.x * (cy * cr + sy * sp * sr) + point.y * (-cy * sr + sy * sp * cr) + back * sy * cp
    const y = car.y + point.x * cp * sr + point.y * cp * cr - back * sp
    const s =
      car.s -
      (point.x * (-sy * cr + cy * sp * sr) + point.y * (sy * sr + cy * sp * cr) + back * cy * cp)
    lowest = Math.min(lowest, y - world.surface(x, s, car.y).height)
  }
  return lowest
}

export function energy(car: any) {
  const metrics = car.suspension.metrics
  const pitching = (metrics.wheelbase * 1.5) ** 2 / 12
  const rolling = car.suspension.rollInertia() / metrics.mass
  const motion =
    car.verticalSpeed ** 2 +
    car.speed ** 2 +
    car.lateralSpeed ** 2 +
    pitching * car.pitchRate ** 2 +
    rolling * car.rollRate ** 2
  return (
    car.y + metrics.centerOfMassHeight * Math.cos(car.pitch) * Math.cos(car.roll) + motion / 19.62
  )
}

export const setting = (landscape: string, seed: number, vehicle: string) => ({
  ...defaults,
  landscape,
  seed,
  vehicle,
  traffic: 'off',
})

export function launch(world: any, n: number) {
  const at = 1700 + n * 397
  const aside = (n % 2 ? 1 : -1) * (15 + ((n * 11) % 60))
  const road = world.road(at)
  const place = roadPoint(road, at, aside)
  const car = new CarPhysics(world)
  car.reset(at)
  car.x = place.x
  car.s = place.s
  car.y = world.surface(place.x, place.s, road.y + 60).height
  car.yaw = road.yaw + n * 1.7
  car.speed = 8 + (n % 4) * 5
  const wanted = car.speed
  car.suspension.reset(car)
  const input = (t: number) => ({
    ...neutralInput,
    throttle: t < 12 && car.speed < wanted ? 0.6 : 0,
    steer: t < 12 ? Math.sin((t * 60) / 90 + n) * 0.3 : 0,
  })
  return { car, input }
}

export function follow(car: any, advance: (t: number) => number, from: number, until: number) {
  let restAt = -1,
    turned = 0,
    drivesFrom = from * step
  for (let i = from; i * step < until; i++) {
    const t = i * step
    turned += Math.abs(advance(t))
    restAt = moves(car) < 0.4 ? (restAt < 0 ? t : restAt) : -1
    if (restAt >= 0 && t > restAt + 3) return restAt
    if (lying(car) || turned > 0.3) {
      turned = 0
      drivesFrom = t
    } else if (t > drivesFrom + 5) return drivesFrom
  }
  return -1
}

export function turnOf(before: number, after: number) {
  const turn = after - before
  if (turn > 3) return turn - 2 * Math.PI
  if (turn < -3) return turn + 2 * Math.PI
  return turn
}
