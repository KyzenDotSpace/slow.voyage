import { type Crossing, crossingAt, rainHeard } from './crossings'
import { engineVoiceIndex } from './engine-sound'
import { fitCar } from './engines'
import { landscapeProfiles } from './landscapes'
import type { CarPhysics, Input } from './physics'
import { asphaltLook } from './road-surface'
import { snowLies } from './snow'
import {
  brakeSquealLevel,
  freshTyreSignals,
  grassLevel,
  gravelLevel,
  gravelRate,
  greasySqueal,
  looseGround,
  mixLevels,
  rainLevel,
  roadJoints,
  roadLevel,
  scrapeGrind,
  scrapeLevel,
  scrubLevel,
  skidLevel,
  squealLevel,
  squealPitch,
  squealRoughness,
  suspensionThump,
  thumpStrength,
  tyreSignals,
  vehicleWeight,
  wadeLevel,
  wetLevel,
  windLayers,
} from './sound-design'
import { freshParams, paramIndex } from './sound-synth'
import type { Ambience } from './soundscape'
import { antilock } from './tires'
import { overheat } from './tyre-heat'
import { engineIds, type Settings } from './world'

export const shiftClunk = { automatic: 0.6 }
export const shelterSound = { calm: 0.45, dull: 0.35 }
export const gustSound = { buffet: 0.6, breeze: 1.4 }

export class SoundFrame {
  values = freshParams()
  private tyres = freshTyreSignals()
  private pressed = new Float32Array(8)
  private touching = new Uint8Array(8)
  private settled = false
  private bumps = 0
  private jointAt = Number.NaN
  private deckKey = -1
  private joints = 0
  private jointForce = 0
  private jointClunk = 0
  private rest = 0
  pops = 0
  popLevel = 0
  private leftDeck: Crossing | null = null
  private strikeJoint(force: number, clunk: number) {
    this.joints = (this.joints + 1) % 65536
    this.jointForce = force
    this.jointClunk = clunk
  }
  pop(strength: number) {
    if (strength <= 0) return
    this.pops = (this.pops + 1) % 65536
    this.popLevel = strength
  }
  reset() {
    this.settled = false
    this.jointAt = Number.NaN
  }
  update(car: CarPhysics, input: Input, settings: Settings, ambience: Ambience, dt: number) {
    const v = this.values
    const at = paramIndex
    const vehicle = settings.vehicle
    const fitted = fitCar(settings)
    const profile = fitted.profile
    const box = car.gearbox
    const speed = Math.abs(car.speed)
    v[at.vehicle] = engineVoiceIndex(settings)
    v[at.engine] = fitted.engine ? engineIds.indexOf(fitted.engine) : 0
    v[at.rpm] = box.rpm
    v[at.idle] = profile.idle
    v[at.redline] = profile.redline
    v[at.load] = box.load
    v[at.throttle] =
      !box.neutral && (car.speed < -0.1 || box.gear < 0) ? input.brake : input.throttle
    v[at.cutting] = box.cutting ? 1 : 0
    v[at.shiftCut] = box.shiftCut
    v[at.shifts] = box.shifts
    v[at.starts] = box.starts
    v[at.clunk] = box.manual ? 1 : shiftClunk.automatic
    v[at.pops] = this.pops
    v[at.popLevel] = this.popLevel * mixLevels.pops
    v[at.speed] = car.speed

    const wheels = car.suspension.wheels
    const tyres = this.tyres
    let jolt = 0
    let landing = false
    for (let index = 0; index < wheels.length && index < 8; index++) {
      const wheel = wheels[index]
      if (!wheel) continue
      if (this.settled && dt > 0) {
        jolt = Math.max(jolt, (wheel.compression - (this.pressed[index] as number)) / dt)
        if (wheel.contact && !this.touching[index]) landing = true
      }
      this.pressed[index] = wheel.compression
      this.touching[index] = wheel.contact ? 1 : 0
    }
    this.settled = true
    this.rest -= dt
    const thump = thumpStrength(jolt, landing) * Math.min(1, 0.25 + speed / 12)
    if (thump > 0.02 && this.rest <= 0) {
      this.rest = suspensionThump.rest
      this.bumps = (this.bumps + 1) % 65536
      v[at.bumpStrength] = thump * mixLevels.thump
    }
    v[at.bumps] = this.bumps
    v[at.heft] = vehicleWeight[vehicle]

    tyreSignals(wheels, tyres)
    const snowy = snowLies(settings)
    const open = 1 - car.shelter
    const film = snowy
      ? 0
      : wetLevel(car.world.film.waterHere, tyres.puddle, settings.weather) * open
    const dry = 1 - 0.8 * film
    const tarmac = tyres.tarmac
    v[at.roll] = roadLevel(speed, false) * tarmac * mixLevels.road
    v[at.wet] = film * tarmac * mixLevels.road * 1.3
    const ground = looseGround(
      settings.landscape,
      snowy,
      landscapeProfiles[settings.landscape].grass >= 5000,
    )
    const sandy = tyres.sand > tyres.loose * 0.5
    const loose = Math.min(1, tyres.loose * 2)
    const crunch = gravelLevel(speed, loose > 0, sandy, car.slip) * loose
    const stony = sandy ? 1 : ground.gravel
    v[at.gravel] = crunch * stony * mixLevels.gravel
    v[at.grass] = (sandy ? 0 : grassLevel(speed, car.slip)) * loose * ground.grass * mixLevels.grass
    v[at.grains] = gravelRate(speed, loose > 0, sandy) * loose * ground.gravel
    const left = squealLevel(tyres.left, speed, false) * dry
    const right = squealLevel(tyres.right, speed, false) * dry
    const loudest = Math.max(left, right)
    v[at.squealLeft] = left * mixLevels.squeal
    v[at.squealRight] = right * mixLevels.squeal
    let scorched = 0
    for (const wheel of wheels) scorched = Math.max(scorched, overheat(wheel.heat))
    v[at.squealPitch] =
      squealPitch(vehicle, loudest, speed) *
      (1 + 0.22 * Math.min(1, tyres.spin)) *
      (1 - greasySqueal.drop * scorched)
    v[at.rough] = squealRoughness(Math.max(tyres.left, tyres.right), tyres.spin, scorched)
    v[at.skid] = skidLevel(tyres.locked, speed) * dry * mixLevels.skid
    v[at.scrub] = scrubLevel(car.slip, speed, tarmac < 0.5) * mixLevels.scrub
    const wear = roadJoints.level[settings.roadWear] * mixLevels.joints
    const along = car.s + Math.cos(car.yaw) * fitted.metrics.wheelbase * 0.5
    const site = crossingAt(car.world, along, 0)
    const deck = site?.kind === 'bridge' ? site : null
    const key = deck ? deck.key : -1
    if (
      Number.isFinite(this.jointAt) &&
      Math.abs(along - this.jointAt) < roadJoints.reach &&
      speed > 1.5
    ) {
      const section = asphaltLook.sectionLength
      if (key !== this.deckKey)
        this.strikeJoint(
          wear * roadJoints.clunk,
          (deck ?? this.leftDeck)?.style === 'steel' ? 2 : 1,
        )
      else if (tarmac > 0.5 && Math.floor(along / section) !== Math.floor(this.jointAt / section))
        this.strikeJoint(wear, 0)
    }
    if (deck) this.leftDeck = deck
    this.jointAt = along
    this.deckKey = key
    v[at.antilock] = car.antilockPhase === undefined ? 0 : Math.min(1, speed / 8)
    v[at.antilockPhase] = car.antilockPhase ?? 0
    v[at.antilockPulse] = antilock.pulse
    v[at.shunts] = car.driveline.shunts
    v[at.shuntForce] = car.driveline.force
    v[at.joints] = this.joints
    v[at.jointForce] = this.jointForce
    v[at.jointClunk] = this.jointClunk
    v[at.deck] = deck?.style === 'steel' ? 1 : 0
    v[at.jointLevel] = wear
    v[at.wheelbase] = fitted.metrics.wheelbase
    v[at.scrape] = scrapeLevel(car.scrapeMaterial, car.scrape) * mixLevels.scrape
    v[at.grind] = scrapeGrind[car.scrapeMaterial]
    v[at.wade] = wadeLevel(car.wading, speed) * mixLevels.wade
    v[at.brake] =
      brakeSquealLevel(speed, input.brake) * mixLevels.brakeSqueal * (vehicle === 'bus' ? 1.8 : 1)

    const surge = car.boosting ? 1 : 0
    const gust = car.crosswind.gust
    const wind = windLayers(speed, gust, vehicle)
    const still = 1 - shelterSound.calm * car.shelter
    v[at.rush] = wind.rush * mixLevels.wind * still
    v[at.band] = wind.band * (1 - shelterSound.dull * car.shelter) + surge * 900
    v[at.whistle] = wind.whistle * mixLevels.whistle * still
    v[at.whistlePitch] = wind.whistlePitch
    v[at.buffet] = (wind.buffet + gustSound.buffet * gust) * mixLevels.buffet * open
    const level = mixLevels.ambience
    v[at.breeze] = ambience.breeze * (1 + gustSound.breeze * gust) * mixLevels.breeze
    v[at.leaves] = ambience.leaves * level * 0.12
    const rain = snowy ? 0 : rainLevel(settings.weather) * mixLevels.rain
    v[at.rain] = rain * rainHeard(car.world, car.s, 0, car.y - car.world.road(car.s).y)
    v[at.drops] = rain * open
    v[at.birds] = ambience.birds * level
    v[at.insects] = ambience.insects * level
    v[at.cicadas] = ambience.cicadas * level * 0.12
    v[at.water] = ambience.water * level * 0.12
    v[at.surf] = ambience.surf * level * 0.22
    v[at.falls] = Math.min(1.2, ambience.falls) * level * 0.3
    return v
  }
}
