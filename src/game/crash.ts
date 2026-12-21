import { BikeBends } from './bike-bends'
import { Spill } from './bike-spill'
import { bodyFootprint, bodyFor } from './car-bodies'
import {
  bikeLayout,
  CarDamage,
  type Chassis,
  cornerOf,
  corners,
  type DamageNotice,
  hardness,
  lampNames,
  lampState,
} from './damage'
import { DamageSound, type SoundBus } from './damage-sound'
import { DamageView } from './damage-view'
import type { DebrisCar, DebrisGround } from './debris'
import { GlassCubes } from './glass-cubes'
import type { VehicleModel } from './model'
import { PartDebris } from './part-debris'
import type { Particles } from './particles'
import type { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { angleDifference, type Settings } from './world'

export const crashLayout = {
  scrapeHard: 0.7,
  tipped: 0.6,
  turned: 0.6,
  knock: 1.4,
  knockFull: 6,
  tinkle: 0.35,
  lean: 0.08,
}

export interface ResetState {
  damaged: boolean
  offRoad: boolean
  tipped: boolean
  turned: boolean
}

export function resetPlan(state: ResetState) {
  if (!state.damaged) return { repair: false, recover: true }
  return { repair: true, recover: state.offRoad || state.tipped || state.turned }
}

export function turnedAcross(pose: Pick<CarPhysics, 'yaw'>, roadYaw: number) {
  return Math.abs(angleDifference(pose.yaw, roadYaw)) > crashLayout.turned
}

export function tipped(pose: Pick<CarPhysics, 'roll' | 'pitch'>) {
  return Math.abs(pose.roll) > crashLayout.tipped || Math.abs(pose.pitch) > crashLayout.tipped
}

export function chassisFor(settings: Settings): Chassis {
  const body = bodyFor(settings)
  const metrics = vehicleMetrics[settings.vehicle]
  return {
    footprint: bodyFootprint(settings),
    wheelbase: body?.wheelbase ?? metrics.wheelbase,
    track: body?.track[0] ?? metrics.trackWidth,
    engineRear: settings.vehicle === 'supercar',
    wheels: settings.vehicle === 'motorcycle' ? 2 : 4,
  }
}

export function toCar(physics: Pick<CarPhysics, 'x' | 's' | 'yaw'>, x: number, s: number) {
  const dx = x - physics.x
  const ds = s - physics.s
  const cos = Math.cos(physics.yaw)
  const sin = Math.sin(physics.yaw)
  return { x: dx * cos + ds * sin, s: -dx * sin + ds * cos }
}

export function turnToCar(physics: Pick<CarPhysics, 'yaw'>, x: number, s: number) {
  const cos = Math.cos(physics.yaw)
  const sin = Math.sin(physics.yaw)
  return { x: x * cos + s * sin, s: -x * sin + s * cos }
}

interface Tally {
  lamps: number
  screen: number
  panes: number
  burst: number
}

export class Crash {
  damage = new CarDamage()
  view = new DamageView()
  sound = new DamageSound()
  debris = new PartDebris()
  cubes = new GlassCubes()
  bends = new BikeBends()
  spill = new Spill()
  private model: VehicleModel | null = null
  private hits = -1

  fit(settings: Settings) {
    this.damage.configure(chassisFor(settings))
  }

  attach(model: VehicleModel, settings: Settings) {
    this.debris.clear()
    this.cubes.clear()
    this.spill.clear()
    this.bends.attach(null, model.group)
    this.model = settings.vehicle === 'motorcycle' ? model : null
    const chassis = chassisFor(settings)
    const metrics = vehicleMetrics[settings.vehicle]
    this.view.attach(
      model,
      {
        wheelRadius: bodyFor(settings)?.tyres[0].radius ?? metrics.wheelRadius,
        track: chassis.track,
        wheelbase: chassis.wheelbase,
        engineRear: chassis.engineRear,
      },
      settings.vehicle !== 'motorcycle',
    )
    this.damage.mirrorAt = this.view.mirrorSpot()
    this.cubes.fit(model.group, this.view.seat(model))
  }

  get damaged() {
    return this.damage.damaged
  }

  get hazards() {
    return this.damage.hazards
  }

  repair() {
    this.sound.silence()
    this.cubes.clear()
    this.spill.clear()
    this.bends.restore()
    if (this.model) this.model.group.rotation.z = 0
    return this.damage.repair()
  }

  private tally(): Tally {
    const damage = this.damage
    return {
      lamps: lampNames.filter((lamp) => lampState(damage.lamps[lamp]) !== 'intact').length,
      screen: damage.screen.amount,
      panes: damage.panes.size,
      burst: corners.filter((corner) => damage.tyres[corner].burst).length,
    }
  }

  sense(physics: CarPhysics, dt: number, armed: boolean) {
    const damage = this.damage
    if (this.hits < 0) this.hits = physics.hits
    if (physics.hits !== this.hits) {
      this.hits = physics.hits
      if (armed) {
        const before = this.tally()
        const at = toCar(physics, physics.hitX, physics.hitS)
        const normal = turnToCar(physics, physics.hitNormalX, physics.hitNormalS)
        const severity = damage.strike({
          x: at.x,
          s: at.s,
          normalX: normal.x,
          normalS: normal.s,
          speed: physics.hitSpeed,
          material: physics.hitMaterial,
          under: physics.hitUnder,
          over: physics.hitOver || undefined,
          pace: Math.max(Math.hypot(physics.speed, physics.lateralSpeed), physics.hitSpeed),
        })
        if (severity > 0) {
          const after = this.tally()
          if (after.burst > before.burst) this.sound.burst()
          if (
            after.lamps > before.lamps ||
            after.screen > before.screen ||
            after.panes > before.panes
          )
            this.sound.glass(Math.min(1, severity))
        }
      }
    }
    if (armed && physics.scrape > 0 && hardness[physics.scrapeMaterial] >= crashLayout.scrapeHard) {
      const at = toCar(physics, physics.scrapeX, physics.scrapeS)
      const normal = turnToCar(physics, physics.scrapeNormalX, physics.scrapeNormalS)
      damage.scrape(at.x, at.s, normal.x, normal.s, physics.scrape, dt)
    }
    if (armed) damage.step(dt, physics.speed)
    this.apply(physics)
  }

  apply(physics: CarPhysics) {
    const fault = this.damage.fault()
    physics.fault.pull = fault.pull
    physics.fault.power = fault.power
    physics.fault.drag = fault.drag
    for (const wheel of physics.suspension.wheels)
      wheel.grip = fault.grip[cornerOf(wheel.front, wheel.localX)]
  }

  contact(physics: CarPhysics): DebrisCar {
    const { footprint } = this.damage.chassis
    const cos = Math.cos(physics.yaw)
    const sin = Math.sin(physics.yaw)
    return {
      x: physics.x,
      y: physics.y,
      s: physics.s,
      yaw: physics.yaw,
      velocityX: -sin * physics.speed + cos * physics.lateralSpeed,
      velocityS: cos * physics.speed + sin * physics.lateralSpeed,
      front: footprint.front,
      rear: footprint.rear,
      halfWidth: footprint.halfWidth,
      wheels: physics.suspension.wheels,
    }
  }

  frame(
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles | null,
    bus: SoundBus | null,
    quiet: boolean,
    ground: DebrisGround,
  ) {
    const levels = this.view.update(this.damage, physics, seconds, dt, particles)
    const car = this.contact(physics)
    for (const fall of this.damage.drainFalls()) {
      const piece = this.view.detach(fall.part)
      if (piece)
        this.debris.spawn(piece, {
          carX: physics.x,
          carS: physics.s,
          velocityX: car.velocityX,
          velocityS: car.velocityS,
          severity: fall.severity,
        })
    }
    const frame = this.view.frame
    for (const pane of this.damage.drainShattered()) {
      const burst = this.view.shatter(pane)
      if (burst && frame) this.cubes.burst(burst, frame, car)
    }
    const toppled = this.ride(physics, dt)
    const knock = this.debris.update(dt, ground, car)
    const tinkle = this.cubes.update(dt, ground, car)
    const drag = this.view.drag(this.damage, physics, seconds, dt, particles)
    this.sound.connect(bus)
    if (quiet) this.sound.silence()
    else {
      const tyres = this.view.tyreSound(this.damage, physics)
      this.sound.update(tyres.rim, tyres.pace, tyres.flat, tyres.revolutions, tyres.leak, dt)
      this.sound.drag(drag, tyres.pace)
      if (toppled) this.sound.clatter(1)
      else if (knock > crashLayout.knock) this.sound.clatter(knock / crashLayout.knockFull)
      else if (tinkle > crashLayout.knock)
        this.sound.clatter((tinkle / crashLayout.knockFull) * crashLayout.tinkle)
    }
    return levels
  }

  private ride(physics: CarPhysics, dt: number) {
    const model = this.model
    if (!model) return false
    const body = model.exterior?.getObjectByName('Body') ?? null
    if (body && this.bends.attached !== body && !this.spill.active) {
      this.bends.attach(body, model.group)
      this.spill.fit(body, model.group, model.exterior?.getObjectByName('Rider') ?? null)
    }
    this.bends.apply(this.damage.bends)
    const spill = this.damage.takeSpill()
    if (spill && !this.spill.active) {
      const bank = model.group.rotation.z
      const side =
        Math.abs(bank) > crashLayout.lean
          ? -Math.sign(bank)
          : Math.abs(spill.normalX) >= 0.5
            ? -Math.sign(spill.normalX)
            : Math.sign(spill.x) || 1
      this.spill.begin(
        side,
        Math.abs(bank),
        physics,
        model.group,
        spill.severity < bikeLayout.throw && spill.pace < bikeLayout.loss.pace,
      )
    }
    const toppled = this.spill.update(dt, physics)
    if (toppled) this.damage.topple(this.spill.side)
    this.spill.pose(model.group)
    return toppled
  }

  drain(): DamageNotice[] {
    return this.damage.drain()
  }
}
