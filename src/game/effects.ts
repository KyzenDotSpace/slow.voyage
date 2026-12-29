import * as THREE from 'three'
import { bodyFootprint } from './car-bodies'
import type { ObstacleMaterial } from './collision'
import { dirtTone, groundCover } from './dirt'
import { chimneySmokes, type Farmstead, farmsteadsBetween } from './farmsteads'
import { fieldTone, landscapeProfiles } from './landscapes'
import { worldZ } from './origin'
import { type EffectsLevel, Particles, particleKind } from './particles'
import type { CarPhysics } from './physics'
import { rainFalling } from './road-film'
import { snowLies } from './snow'
import type { WheelState } from './suspension'
import { overheat, tyreHeat } from './tyre-heat'
import { wakeDensity } from './wake'
import type { Settings, World } from './world'

export const sparking: ReadonlySet<ObstacleMaterial> = new Set<ObstacleMaterial>([
  'rail',
  'rock',
  'car',
  'metal',
  'gate',
])

export const effectsLayout = {
  smokeSlip: 0.38,
  smokeSpan: 0.35,
  scorchSmoke: 0.8,
  dustStart: 2.5,
  dustFull: 24,
  frontDust: 0.5,
  roostSlip: 0.3,
  roostSpan: 0.6,
  roostPace: 0.45,
  scrubFrom: 1,
  scrubSpan: 6,
  scrubDust: 0.9,
  scrubMire: 0.7,
  scrubSpray: 0.35,
  scrubFling: 0.3,
  scrubMost: 3.5,
  mireSpray: 0.8,
  hazeFloor: 0.04,
  hazeShare: 0.45,
  hazeReach: 0.3,
  wispFloor: 0.12,
  wispOpacity: 0.75,
  wispCarry: 0.15,
  wispSunlit: 0.3,
  dustCarry: 0.5,
  dustOpacity: 0.92,
  dustLife: [1.1, 1.1],
  dustRise: [0.4, 1.5],
  dustGrowth: [1.4, 0.8],
  dustMost: 2.7,
  dustDry: 0.1,
  dustGale: [24, 40, 0.35],
  hangShare: 0.38,
  hangDamp: 3.2,
  riseDamp: 1.8,
  shadeDeep: 0.9,
  hangLife: [3.4, 2.6],
  hangCarry: 0.22,
  hangGrowth: [2, 1.3],
  hangRise: [0.7, 1.9],
  hangOpacity: 0.7,
  stoneRate: 30,
  stoneLoose: [0.3, 0.85],
  stoneStart: 4,
  stoneFull: 18,
  stoneSize: [0.007, 0.02],
  dustFling: [1.5, 3],
  dustSunlit: 0.36,
  dampSunlit: 0.18,
  dampThin: 0.35,
  shroud: 0.15,
  waist: 0.85,
  mist: 0.12,
  sprayStart: 5,
  sprayFull: 24,
  dropStart: 10,
  dropFull: 22,
  frontSpray: 0.4,
  wakeLife: 0.18,
  wakeSize: 0.07,
  wakeOpacity: 0.1,
  sparkScrape: 2,
  sparkHold: 0.35,
  sparkLife: [0.12, 0.3],
  sparkGlow: [0.9, 1.8],
} as const

export const chimneyLayout = {
  ahead: 1300,
  behind: 250,
  refresh: 60,
  rate: 1.3,
  life: 16,
  size: 0.45,
  growth: 6,
  rise: 0.45,
  opacity: 0.22,
  jitter: 0.12,
} as const

export const plumeRates = { smoke: 70, dust: 95, spray: 300, splash: 340 } as const
const dropRates = { spray: 420, splash: 640 } as const

const winds: Record<Settings['weather'], number> = {
  clear: 1.1,
  overcast: 1.8,
  rain: 2.6,
  storm: 6,
  fog: 0.3,
}

export function effectsLevel(software: boolean, quality: Settings['quality'], ultra: boolean) {
  if (software || quality === 'low') return 'off' as const
  return ultra ? ('ultra' as const) : ('high' as const)
}

export interface Plume {
  kind: 'smoke' | 'dust' | 'spray' | 'splash' | null
  strength: number
  water: number
  roost: number
  reach: number
  soil: boolean
}

export function stillPlume(): Plume {
  return { kind: null, strength: 0, water: 0, roost: 0, reach: 1, soil: false }
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

export function wheelPlume(
  out: Plume,
  wheel: Pick<WheelState, 'onRoad' | 'sand' | 'slip' | 'locked' | 'puddle' | 'contact'> & {
    heat?: number
    lateralSpeed?: number
  },
  speed: number,
  ground: {
    wet: boolean
    snowy: boolean
    wading: boolean
    cover: number
    tyres: number
    damp?: number
    soil?: number
    raining?: boolean
  },
) {
  out.kind = null
  out.strength = 0
  out.water = 0
  out.roost = 0
  out.reach = 1
  out.soil = false
  if (!wheel.contact) return out
  if (ground.wading) {
    out.kind = 'splash'
    out.strength = Math.min(1, speed / 14)
    out.water = 1
    return out
  }
  const pace = clamp01(
    (speed - effectsLayout.dustStart) / (effectsLayout.dustFull - effectsLayout.dustStart),
  )
  const scrub = clamp01(
    (Math.abs(wheel.lateralSpeed ?? 0) - effectsLayout.scrubFrom) / effectsLayout.scrubSpan,
  )
  const dry = ground.snowy ? 1 : clamp01(1 - (ground.soil ?? 0) / effectsLayout.dustDry)
  if (!wheel.onRoad) {
    const roost = clamp01((wheel.slip - effectsLayout.roostSlip) / effectsLayout.roostSpan)
    const drive = Math.max(pace, roost * effectsLayout.roostPace)
    if (drive <= 0) return out
    if (ground.wet && !ground.snowy) {
      out.kind = 'spray'
      out.soil = true
      out.strength =
        drive ** 0.8 * effectsLayout.mireSpray * (1 + roost * 0.5 + scrub * effectsLayout.scrubMire)
      return out
    }
    if (dry <= 0) return out
    const [from, to, gale] = effectsLayout.dustGale
    out.kind = 'dust'
    out.roost = roost
    out.strength = Math.min(
      effectsLayout.dustMost,
      drive *
        ground.cover *
        dry *
        (1 + Math.min(1, wheel.slip) + scrub * effectsLayout.scrubDust) *
        (1 + gale * clamp01((speed - from) / (to - from))),
    )
    return out
  }
  const spin = Math.max(
    (wheel.slip - effectsLayout.smokeSlip) / effectsLayout.smokeSpan,
    wheel.locked && speed > 4 ? 0.7 : 0,
  )
  if (spin > 0 && !ground.wet) {
    out.kind = ground.snowy ? 'dust' : 'smoke'
    out.strength =
      Math.min(1, spin) *
      (ground.snowy ? 0.24 : 0.65) *
      (1 + overheat(wheel.heat ?? tyreHeat.warm) * effectsLayout.scorchSmoke)
    return out
  }
  if (ground.wet) {
    const spray =
      (speed - effectsLayout.sprayStart) / (effectsLayout.sprayFull - effectsLayout.sprayStart)
    if (spray <= 0) return out
    out.kind = 'spray'
    out.water = Math.min(1, wheel.puddle * 1.5)
    const sheen =
      Math.min(1, (ground.damp ?? 1) * 2) * (ground.raining === false ? effectsLayout.mist : 1)
    out.strength = Math.min(1, spray) ** 0.8 * (0.65 * sheen + out.water * 0.5)
    out.strength += Math.max(0, spin) * 0.4 + scrub * effectsLayout.scrubSpray
    return out
  }
  const haze = ground.tyres * pace * dry
  if (haze <= effectsLayout.hazeFloor) return out
  out.kind = 'dust'
  out.strength = haze * effectsLayout.hazeShare
  out.reach = effectsLayout.hazeReach
  return out
}

export function stoneShare(plume: Plume, cover: number, speed: number, snowy: boolean) {
  if (plume.kind !== 'dust' || plume.reach < 1 || snowy) return 0
  const { stoneLoose, stoneStart, stoneFull } = effectsLayout
  const loose = clamp01((cover - stoneLoose[0]) / (stoneLoose[1] - stoneLoose[0]))
  const pace = clamp01((speed - stoneStart) / (stoneFull - stoneStart))
  return Math.max(loose * pace, plume.roost * (0.4 + 0.6 * loose)) * Math.min(1.6, plume.strength)
}

export function scrubFling(lateral = 0) {
  const { scrubFling: share, scrubMost: most } = effectsLayout
  return Math.max(-most, Math.min(most, lateral * share))
}

export const dripLayout = { seconds: 3.2, rate: 70, sill: 0.32, keep: 0.92, enter: 0.5 } as const

export function dripLevel(left: number) {
  return Math.max(0, Math.min(1, left / dripLayout.seconds)) ** 1.5
}

export class RoadEffects {
  particles: Particles
  dripping = 0
  private covered = 0
  private dripCarry = 0
  private body = { front: 2, rear: 2, halfWidth: 0.9 }
  private carry = new Float32Array(16)
  private dropCarry = new Float32Array(16)
  private stoneCarry = new Float32Array(16)
  private loft = { hang: 1, rise: 1, body: 1 }
  shade = 0
  private plume = stillPlume()
  private ground = {
    wet: false,
    snowy: false,
    wading: false,
    cover: 0,
    tyres: 0,
    damp: 0,
    soil: 0,
    raining: true,
  }
  private dust = new THREE.Color()
  private verge = new THREE.Color()
  private smoke = new THREE.Color('#d7dbdd')
  private sunlit = new THREE.Color('#fff4e2')
  private wispTone = new THREE.Color()
  private mist = new THREE.Color('#c2ccd2')
  private mire = new THREE.Color()
  private stone = new THREE.Color()
  private drop = new THREE.Color('#c4d0d8')
  private spark = new THREE.Color()
  private emberRail = new THREE.Color(14, 6.5, 2)
  private emberRock = new THREE.Color(12, 4.5, 1.2)
  private tone = new THREE.Color()
  private snowy = false
  private grass = 0
  private hits = 0
  private sparkCarry = 0
  private grind = { left: 0, pace: 0, x: 0, s: 0, outX: 0, outZ: 0, rock: false }
  private stacks: Farmstead[] = []
  private stackFrom = Number.NaN
  private stackCourse = ''
  private stackCarry = 0
  private woodSmoke = new THREE.Color('#c3c6c6')

  constructor(noise: THREE.IUniform) {
    this.particles = new Particles(noise)
  }

  setLevel(level: EffectsLevel) {
    this.particles.setLevel(level)
  }

  setScene(settings: Settings) {
    const winter = snowLies(settings)
    const landscape = landscapeProfiles[settings.landscape]
    this.snowy = winter
    this.ground.raining = rainFalling(settings.weather)
    const tone = dirtTone(settings)
    this.grass = landscape.grass
    const soggy = winter ? 0 : landscape.damp
    this.loft.hang = clamp01(1 - soggy * effectsLayout.hangDamp)
    this.loft.rise = clamp01(1 - soggy * effectsLayout.riseDamp)
    this.loft.body = 1 - (1 - this.loft.hang) * effectsLayout.dampThin
    const { dampSunlit, dustSunlit } = effectsLayout
    this.dust
      .set(tone.plume)
      .lerp(this.sunlit, dampSunlit + (dustSunlit - dampSunlit) * this.loft.hang)
    this.wispTone.copy(this.dust).lerp(this.sunlit, effectsLayout.wispSunlit)
    this.mire.set(tone.mud).lerp(this.mist, 0.45)
    this.stone.set(tone.mud).lerp(this.dust, 0.35)
    this.verge.set(fieldTone(settings, 'gravel', '#b3ab9c', '#e8ecee'))
    this.verge.lerp(this.dust, 0.5)
    const footprint = bodyFootprint(settings)
    this.body = footprint
    this.particles.light.carSize.value.set(
      Math.max(footprint.front, footprint.rear),
      footprint.halfWidth + effectsLayout.shroud,
    )
    const wind = this.particles.light.wind.value
    wind.set(0.94, 0, 0.33).multiplyScalar(winds[settings.weather])
  }

  update(p: CarPhysics, world: World, active: boolean, seconds: number, dt: number, tyres = 0) {
    const particles = this.particles
    if (!particles.capacity) return
    const speed = Math.hypot(p.speed, p.lateralSpeed)
    const forwardX = -Math.sin(p.yaw)
    const forwardZ = -Math.cos(p.yaw)
    const rightX = Math.cos(p.yaw)
    const rightZ = -Math.sin(p.yaw)
    const moveX = forwardX * p.speed + rightX * p.lateralSpeed
    const moveZ = forwardZ * p.speed + rightZ * p.lateralSpeed
    const scale = particles.rate * dt
    const wheels = p.suspension.wheels
    particles.light.carOrigin.value.set(p.x, p.y + effectsLayout.waist, worldZ(p.s))
    particles.light.carAxis.value.set(forwardX, 0, forwardZ)
    const ground = this.ground
    const wet = world.film.wet
    ground.damp = world.film.waterHere
    ground.soil = world.film.here
    const shelter = p.shelter
    if (wet && shelter >= dripLayout.enter && this.covered < dripLayout.enter)
      this.dripping = dripLayout.seconds
    this.covered = shelter
    this.dripping = active ? Math.max(0, this.dripping - dt) : 0
    if (this.dripping > 0) this.drip(p, moveX, moveZ, seconds, dt)
    ground.snowy = this.snowy
    ground.wading = p.wading > 0
    ground.tyres = tyres
    for (let index = 0; index < wheels.length; index++) {
      const wheel = wheels[index]
      if (!wheel) continue
      if (!active) {
        this.carry[index] = this.dropCarry[index] = this.stoneCarry[index] = 0
        continue
      }
      ground.wet = wet && wheel.shelter < 0.5
      ground.cover = 0
      if (!wheel.onRoad && !p.wading) {
        const verge = wheel.verge === true
        ground.cover = groundCover(this.snowy, wheel.sand, verge, this.grass)
        this.tone.copy(verge ? this.verge : this.dust)
      } else this.tone.copy(this.dust)
      this.tone.multiplyScalar(1 - this.shade * effectsLayout.shadeDeep)
      const plume = wheelPlume(this.plume, wheel, speed, ground)
      const leading = wheel.front && wheels.length > 2
      if (plume.kind === 'spray' || plume.kind === 'splash') {
        this.spray(
          index,
          wheel,
          plume.kind,
          plume.strength,
          plume.water,
          leading ? effectsLayout.frontSpray : 1,
          plume.soil ? this.mire : this.mist,
          p,
          seconds,
          dt,
        )
        continue
      }
      this.dropCarry[index] = 0
      if (!plume.kind) {
        this.carry[index] = 0
        continue
      }
      const outward = Math.sign(wheel.localX)
      const push = scrubFling(wheel.lateralSpeed)
      const x = wheel.x + forwardX * -0.3
      const z = worldZ(wheel.s) + forwardZ * -0.3
      const y = wheel.ground
      let carry = this.carry[index] ?? 0
      const share = plume.kind === 'dust' && leading ? effectsLayout.frontDust : 1
      carry += plumeRates[plume.kind] * plume.strength * share * scale
      while (carry >= 1) {
        carry -= plume.kind === 'dust' && plume.reach < 1 ? 0.6 + Math.random() * 1.4 : 1
        const r1 = Math.random() - 0.5
        const r2 = Math.random() - 0.5
        const r3 = Math.random()
        if (plume.kind === 'smoke') {
          particles.emit(
            particleKind.smoke,
            x + r1 * 0.3,
            y + 0.22,
            z + r2 * 0.3,
            moveX * 0.28 + r1 * 1.6 + rightX * outward * 0.5,
            0.25 + r3 * 0.6,
            moveZ * 0.28 + r2 * 1.6 + rightZ * outward * 0.5,
            2.6 + r3 * 1.8,
            0.6,
            3.8,
            0.22,
            this.smoke,
            0.36 + plume.strength * 0.34,
            seconds,
          )
        } else if (plume.reach < 1) this.wisp(x, y, z, r1, r2, r3, moveX, moveZ, speed, seconds, dt)
        else this.billow(plume, x, y, z, r1, r2, r3, outward, push, p, moveX, moveZ, seconds, dt)
      }
      this.carry[index] = carry
      const thrown = stoneShare(plume, ground.cover, speed, this.snowy)
      if (thrown > 0)
        this.stones(index, thrown * share, x, y, z, outward, push, p, moveX, moveZ, seconds, dt)
      else this.stoneCarry[index] = 0
    }
    this.sparks(p, active, moveX, moveZ, seconds, dt)
    particles.update(seconds)
  }

  private wisp(
    x: number,
    y: number,
    z: number,
    r1: number,
    r2: number,
    r3: number,
    moveX: number,
    moveZ: number,
    speed: number,
    seconds: number,
    dt: number,
  ) {
    const { dustFull, dustRise, dustOpacity, wispCarry, wispFloor, wispOpacity, hazeReach } =
      effectsLayout
    const lift = Math.min(1, speed / dustFull)
    const lag = Math.random() * dt
    const girth = 0.35 + 0.65 * hazeReach
    this.particles.emit(
      particleKind.dust,
      x + r1 * 0.4 - moveX * lag,
      y + wispFloor,
      z + r2 * 0.4 - moveZ * lag,
      moveX * wispCarry + r1 * 0.3,
      (dustRise[0] + r3 * dustRise[1] * lift) * hazeReach,
      moveZ * wispCarry + r2 * 0.3,
      (2.4 + r3 * 2.4) * hazeReach,
      (0.5 + lift * 0.25) * girth * (0.45 + r3 * 1.1),
      (1.8 + lift * 0.8) * girth * 0.6,
      wispFloor,
      this.wispTone,
      Math.min(
        dustOpacity,
        (0.26 + this.plume.strength * 0.36) * wispOpacity * (0.4 + Math.random() * 1.2),
      ),
      seconds,
    )
  }

  private billow(
    plume: Plume,
    x: number,
    y: number,
    z: number,
    r1: number,
    r2: number,
    r3: number,
    outward: number,
    push: number,
    p: CarPhysics,
    moveX: number,
    moveZ: number,
    seconds: number,
    dt: number,
  ) {
    const layout = effectsLayout
    const lift = Math.min(1, Math.hypot(moveX, moveZ) / layout.dustFull)
    const hang = Math.random() < layout.hangShare * this.loft.hang
    const life = hang ? layout.hangLife : layout.dustLife
    const growth = hang ? layout.hangGrowth : layout.dustGrowth
    const rise = hang ? layout.hangRise : layout.dustRise
    const carry = (hang ? layout.hangCarry : layout.dustCarry) * (0.75 + r3 * 0.5)
    const fling =
      plume.roost * (layout.dustFling[0] + r3 * layout.dustFling[1]) * (p.speed < -0.5 ? -1 : 1)
    const fan = outward * (0.8 + Math.random() * 2.6 * lift) + push * (0.5 + r3)
    const sin = Math.sin(p.yaw)
    const cos = Math.cos(p.yaw)
    const lag = Math.random() * dt
    const churn = 1 + lift * 1.4
    const fill = this.particles.rate < 1 ? 1.2 : 1
    this.particles.emit(
      particleKind.dust,
      x + r1 * 0.4 - moveX * lag,
      y + 0.2,
      z + r2 * 0.4 - moveZ * lag,
      moveX * carry + r1 * churn + cos * fan + sin * fling,
      (rise[0] + Math.random() * rise[1] * lift) * this.loft.rise + plume.roost * (0.4 + r3 * 1.1),
      moveZ * carry + r2 * churn - sin * fan + cos * fling,
      (life[0] + Math.random() * life[1]) * (0.55 + 0.45 * Math.max(lift, plume.roost)),
      (0.5 + lift * 0.2) * (1 + r1 * 0.5),
      growth[0] + lift * growth[1],
      0.2,
      this.tone,
      Math.min(
        layout.dustOpacity,
        (0.46 + Math.min(1, plume.strength) * 0.38 + plume.roost * 0.1) *
          fill *
          this.loft.body *
          (hang ? layout.hangOpacity : 1),
      ),
      seconds - lag,
    )
  }

  private stones(
    index: number,
    share: number,
    x: number,
    y: number,
    z: number,
    outward: number,
    push: number,
    p: CarPhysics,
    moveX: number,
    moveZ: number,
    seconds: number,
    dt: number,
  ) {
    const { stoneRate, stoneSize } = effectsLayout
    let carry = (this.stoneCarry[index] ?? 0) + stoneRate * share * this.particles.rate * dt
    const sin = Math.sin(p.yaw)
    const cos = Math.cos(p.yaw)
    const back = p.speed < -0.5 ? -1 : 1
    while (carry >= 1) {
      carry -= 1
      const r1 = Math.random()
      const r2 = Math.random()
      const lag = Math.random() * dt
      const keep = 0.25 + Math.random() * 0.5
      const fling = this.plume.roost * (3 + r1 * 6) * back
      const fan = outward * (0.3 + r2 * 1.8) + (Math.random() - 0.5) * 1.4 + push * r2
      this.particles.emit(
        particleKind.stone,
        x - moveX * lag,
        y + 0.06,
        z - moveZ * lag,
        moveX * keep + cos * fan + sin * fling,
        1.2 + r1 * r1 * 3.6 + this.plume.roost * r2 * 1.6,
        moveZ * keep - sin * fan + cos * fling,
        0.9 + r1 * 0.7,
        stoneSize[0] + r2 * r2 * r2 * (stoneSize[1] - stoneSize[0]),
        0,
        0.05,
        this.stone,
        1,
        seconds - lag,
      )
    }
    this.stoneCarry[index] = carry
  }

  private spray(
    index: number,
    wheel: WheelState,
    kind: 'spray' | 'splash',
    strength: number,
    water: number,
    share: number,
    tone: THREE.Color,
    p: CarPhysics,
    seconds: number,
    dt: number,
  ) {
    const particles = this.particles
    const rightX = Math.cos(p.yaw)
    const rightZ = -Math.sin(p.yaw)
    const moveX = -Math.sin(p.yaw) * p.speed + rightX * p.lateralSpeed
    const moveZ = -Math.cos(p.yaw) * p.speed + rightZ * p.lateralSpeed
    const speed = Math.hypot(moveX, moveZ)
    const pace = Math.min(1, speed / effectsLayout.sprayFull)
    const throwing = 0.3 + pace * 0.7
    const heel = 0.16 / Math.max(speed, 1)
    const x = wheel.x - moveX * heel
    const z = worldZ(wheel.s) - moveZ * heel
    const y = wheel.ground
    const outward = Math.sign(wheel.localX)
    const push = scrubFling(wheel.lateralSpeed)
    const level = strength * share * particles.rate * dt * wakeDensity(speed)
    const fill = 1 / Math.sqrt(particles.rate)
    let carry = (this.carry[index] ?? 0) + plumeRates[kind] * level
    while (carry >= 1) {
      carry -= 1
      const lag = Math.random() * dt
      const r1 = Math.random() - 0.5
      const r2 = Math.random() - 0.5
      const r3 = Math.random()
      const keep = 0.3 + Math.random() * 0.3
      const fan = (outward || Math.sign(r1)) * (0.1 + r3 * (0.4 + water * 0.7)) + push * r3
      const lift = 0.05 + r3 * r3 * 0.3
      particles.emit(
        particleKind.mist,
        x - moveX * lag + r1 * 0.14,
        y + lift,
        z - moveZ * lag + r2 * 0.14,
        moveX * keep + rightX * fan + r1 * 1.6,
        (0.8 + Math.random() * 2.2) * throwing * (1 + water * 0.3),
        moveZ * keep + rightZ * fan + r2 * 1.6,
        0.26 + pace * effectsLayout.wakeLife + Math.random() * (0.4 + water * 0.32),
        (0.15 + pace * effectsLayout.wakeSize + water * 0.08) * Math.sqrt(fill),
        2.4 + water,
        lift,
        tone,
        Math.min(
          1,
          (0.14 + strength * 0.16 + pace * effectsLayout.wakeOpacity + water * 0.1) * fill,
        ),
        seconds - lag,
      )
    }
    this.carry[index] = carry
    const fast =
      kind === 'splash'
        ? 1
        : (speed - effectsLayout.dropStart) / (effectsLayout.dropFull - effectsLayout.dropStart)
    let drops =
      (this.dropCarry[index] ?? 0) + dropRates[kind] * level * Math.min(1, Math.max(0, fast))
    while (drops >= 1) {
      drops -= 1
      const lag = Math.random() * dt
      const d1 = Math.random() - 0.5
      const d2 = Math.random()
      const d3 = Math.random()
      const keep = 0.5 + d3 * 0.35
      const fan =
        (outward || Math.sign(d1)) * (0.2 + d2 * (1.1 + water * 3.2)) + d1 * 0.7 + push * d2
      particles.emit(
        particleKind.drop,
        x - moveX * lag + rightX * d1 * 0.2,
        y + 0.05,
        z - moveZ * lag + rightZ * d1 * 0.2,
        moveX * keep + rightX * fan,
        (0.7 + d3 * d3 * 4.4) * throwing * (1 + water * 0.7),
        moveZ * keep + rightZ * fan,
        0.12 + d3 * 0.22,
        0.005 + d2 * 0.004,
        0,
        0.05,
        this.drop,
        0.42,
        seconds - lag,
      )
    }
    this.dropCarry[index] = drops
  }

  private drip(p: CarPhysics, moveX: number, moveZ: number, seconds: number, dt: number) {
    const particles = this.particles
    const { front, rear, halfWidth } = this.body
    const forwardX = -Math.sin(p.yaw)
    const forwardZ = -Math.cos(p.yaw)
    const rightX = Math.cos(p.yaw)
    const rightZ = -Math.sin(p.yaw)
    let carry = this.dripCarry + dripLayout.rate * dripLevel(this.dripping) * particles.rate * dt
    while (carry >= 1) {
      carry -= 1
      const edge = Math.random()
      const along =
        edge < 0.5 ? -rear + Math.random() * (front + rear) : edge < 0.75 ? front : -rear
      const across =
        edge < 0.5
          ? (Math.random() < 0.5 ? -1 : 1) * halfWidth
          : (Math.random() - 0.5) * 2 * halfWidth
      const lag = Math.random() * dt
      particles.emit(
        particleKind.drop,
        p.x + forwardX * along + rightX * across - moveX * lag,
        p.y + dripLayout.sill,
        worldZ(p.s) + forwardZ * along + rightZ * across - moveZ * lag,
        moveX * dripLayout.keep,
        -0.4 - Math.random() * 0.6,
        moveZ * dripLayout.keep,
        0.3 + Math.random() * 0.25,
        0.004 + Math.random() * 0.003,
        0,
        0.02,
        this.drop,
        0.7,
        seconds - lag,
      )
    }
    this.dripCarry = carry
  }

  private sparks(
    p: CarPhysics,
    active: boolean,
    moveX: number,
    moveZ: number,
    seconds: number,
    dt: number,
  ) {
    const fresh = p.hits !== this.hits
    this.hits = p.hits
    const grind = this.grind
    if (!active) {
      grind.left = 0
      return
    }
    const hard = sparking.has(p.scrapeMaterial)
    if (p.scrape > effectsLayout.sparkScrape && hard) {
      grind.left = effectsLayout.sparkHold
      grind.pace = Math.min(p.scrape, 30)
      grind.x = p.scrapeX - p.x
      grind.s = p.scrapeS - p.s
      grind.outX = p.scrapeNormalX
      grind.outZ = -p.scrapeNormalS
      grind.rock = p.scrapeMaterial === 'rock'
    }
    const share = Math.max(0.6, this.particles.rate)
    let count = 0
    if (grind.left > 0) {
      this.sparkCarry += (50 + grind.pace * 9) * (grind.left / effectsLayout.sparkHold) * share * dt
      count = Math.floor(this.sparkCarry)
      this.sparkCarry -= count
      grind.left -= dt
    } else this.sparkCarry = 0
    if (fresh && sparking.has(p.hitMaterial)) count += Math.round((20 + p.hitStrength * 60) * share)
    if (!count) return
    const ember = grind.rock ? this.emberRock : this.emberRail
    const originX = p.x + grind.x + grind.outX * 0.12
    const originZ = worldZ(p.s + grind.s) + grind.outZ * 0.12
    for (let index = 0; index < count; index++) {
      const r1 = Math.random() - 0.5
      const r2 = Math.random() - 0.5
      const r3 = Math.random()
      const kick = r3 * 1.4
      const lift = 0.3 + Math.random() * 0.3
      const [dimmest, brightest] = effectsLayout.sparkGlow
      const [shortest, longest] = effectsLayout.sparkLife
      this.spark.copy(ember).multiplyScalar(dimmest + r3 * (brightest - dimmest))
      this.particles.emit(
        particleKind.spark,
        originX + r1 * 0.35,
        p.y + lift,
        originZ + r2 * 0.35,
        moveX * (0.35 + r3 * 0.55) + grind.outX * kick + r1 * 3,
        0.8 + Math.random() * 3.6,
        moveZ * (0.35 + r3 * 0.55) + grind.outZ * kick + r2 * 3,
        shortest + Math.random() * (longest - shortest),
        0.008 + r3 * 0.008,
        0,
        lift,
        this.spark,
        1,
        seconds,
      )
    }
  }

  chimneys(world: World, s: number, seconds: number, dt: number) {
    const particles = this.particles
    if (!particles.capacity || dt <= 0) return
    const season = world.settings.season
    const course = `${world.course}/${season}`
    if (course !== this.stackCourse || Math.abs(s - this.stackFrom) > chimneyLayout.refresh) {
      this.stackCourse = course
      this.stackFrom = s
      this.stacks = farmsteadsBetween(
        world,
        s - chimneyLayout.behind,
        s + chimneyLayout.ahead,
      ).filter((farm) => chimneySmokes(farm, season))
    }
    if (!this.stacks.length) return
    this.stackCarry += chimneyLayout.rate * Math.max(0.5, particles.rate) * Math.min(dt, 0.1)
    const count = Math.floor(this.stackCarry)
    this.stackCarry -= count
    const { jitter, life, size, growth, rise, opacity } = chimneyLayout
    for (let puff = 0; puff < count; puff++)
      for (const farm of this.stacks) {
        const { x, y, s: along } = farm.chimney
        particles.emit(
          particleKind.smoke,
          x + (Math.random() - 0.5) * jitter,
          y,
          worldZ(along) + (Math.random() - 0.5) * jitter,
          (Math.random() - 0.5) * 0.2,
          rise + Math.random() * 0.2,
          (Math.random() - 0.5) * 0.2,
          life * (0.8 + Math.random() * 0.4),
          size,
          growth,
          8,
          this.woodSmoke,
          opacity * (0.75 + Math.random() * 0.5),
          seconds,
        )
      }
  }

  dispose() {
    this.particles.dispose()
  }
}
