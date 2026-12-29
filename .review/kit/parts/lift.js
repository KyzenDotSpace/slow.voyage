import { writeFileSync } from 'node:fs'
import { CarPhysics } from './src/game/physics'
import { Suspension } from './src/game/suspension'

const { reset, update } = CarPhysics.prototype
const rows = []
const open = new Set()
const wanted = process.env.TRACE === undefined ? -1 : Number(process.env.TRACE)
const two = (value) => +value.toFixed(2)
const gravity = 9.81
let started = 0
let traced = false

const middle = (car) =>
  car.y + car.suspension.metrics.centerOfMassHeight * Math.cos(car.roll) * Math.cos(car.pitch)
const speedOf = (car) => Math.hypot(car.speed, car.lateralSpeed, car.verticalSpeed)
const energyHeight = (car) => speedOf(car) ** 2 / 2 / gravity + car.y

function close(car) {
  const r = car.lift
  if (r && r.index >= 0)
    rows[r.index] = [
      two(r.high),
      two(r.up),
      two(car.verticalSpeed),
      r.up > 4 || (r.up > 0.5 && Math.abs(car.verticalSpeed) > 1) ? 1 : 0,
      two(r.climb),
      two(r.rise),
      two(r.riseAt),
      car.suspension.vehicle,
      two(r.x),
      two(r.s),
      two(r.yaw),
      two(r.speed),
      two(r.fromX),
      two(r.fromS),
    ]
  car.lift = null
  open.delete(car)
}

function tell(car, r, before) {
  const gain = energyHeight(car) - before
  if (r.n % 12 && gain < 0.2) return
  const ground = car.world.surface(car.x, car.s, car.y)
  console.log(
    `${r.time.toFixed(3)} s`,
    `x ${car.x.toFixed(2)} s ${car.s.toFixed(2)}`,
    `above ground ${(car.y - ground.height).toFixed(2)}`,
    `slope ${Math.hypot(ground.slopeX, ground.slopeS).toFixed(2)}`,
    `forward ${car.speed.toFixed(1)} side ${car.lateralSpeed.toFixed(1)} up ${car.verticalSpeed.toFixed(1)}`,
    `roll ${car.roll.toFixed(2)} pitch ${car.pitch.toFixed(2)} hits ${car.hits}`,
    `energy as height ${energyHeight(car).toFixed(2)}`,
    gain >= 0.2 ? `GAINED ${gain.toFixed(2)} m IN THIS STEP` : '',
  )
}

CarPhysics.prototype.reset = function (...rest) {
  if (this.lift) close(this)
  reset.apply(this, rest)
  if (globalThis.liftSkip) return
  this.lift = {
    index: -1,
    n: 0,
    high: 0,
    up: 0,
    low: Number.POSITIVE_INFINITY,
    climb: 0,
    rise: 0,
    riseAt: 0,
    time: 0,
    fromX: 0,
    fromS: 0,
  }
  open.add(this)
}

CarPhysics.prototype.update = function (dt, ...rest) {
  const r = this.lift
  if (r && !globalThis.liftSkip && r.n === 0) {
    r.index = started++
    r.x = r.lastX = this.x
    r.s = r.lastS = this.s
    r.yaw = this.yaw
    r.speed = this.speed
    r.last = middle(this)
    if (wanted >= 0 && r.index > wanted) process.exit(0)
  }
  const follow = r && !globalThis.liftSkip && r.index === wanted
  const before = follow ? energyHeight(this) : 0
  traced = follow
  update.call(this, dt, ...rest)
  traced = false
  if (!r || globalThis.liftSkip) return
  r.time += dt
  if (follow) tell(this, r, before)
  if (++r.n <= 10 || r.n % 2) return
  const ground = this.world.surface(this.x, this.s, this.y).height
  const high = middle(this)
  r.up = this.y - ground
  if (r.up > r.high) r.high = r.up
  if (r.up > 1.5) {
    r.low = Math.min(r.low, this.y)
    r.climb = Math.max(r.climb, this.y - r.low)
  } else r.low = Number.POSITIVE_INFINITY
  if (high - ground <= 2.2) {
    r.last = high
    r.lastX = this.x
    r.lastS = this.s
  } else if (high - r.last > r.rise) {
    r.rise = high - r.last
    r.riseAt = r.time
    r.fromX = r.lastX
    r.fromS = r.lastS
  }
}

if (wanted >= 0)
  for (const name of ['carry', 'update']) {
    const own = Suspension.prototype[name]
    if (typeof own !== 'function') continue
    Suspension.prototype[name] = function (...rest) {
      const car = [...open].find((other) => other.suspension === this)
      const from = traced && car ? energyHeight(car) : 0
      const result = own.apply(this, rest)
      if (traced && car && energyHeight(car) - from > 0.2)
        console.log(`  suspension.${name} added ${(energyHeight(car) - from).toFixed(2)} m`)
      return result
    }
  }

process.on('exit', () => {
  for (const car of [...open]) close(car)
  if (process.env.LIFT) writeFileSync(process.env.LIFT, JSON.stringify(rows))
})
