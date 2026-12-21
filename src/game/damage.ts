import type { Footprint, ObstacleMaterial } from './collision'
import type { Wheel, WheelPlan } from './hud-cards'
import { clamp } from './world'

export const corners = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'] as const
export type Corner = (typeof corners)[number]
export const lampNames = ['headLeft', 'headRight', 'tailLeft', 'tailRight'] as const
export type LampName = (typeof lampNames)[number]
export const partNames = [
  'mirrorLeft',
  'mirrorRight',
  'lampHeadLeft',
  'lampHeadRight',
  'lampTailLeft',
  'lampTailRight',
  'capFrontLeft',
  'capFrontRight',
  'capRearLeft',
  'capRearRight',
] as const
export type PartName = (typeof partNames)[number]

export const bendNames = ['mirrorLeft', 'mirrorRight', 'leverLeft', 'leverRight'] as const
export type BendName = (typeof bendNames)[number]

export const bikeLayout = {
  bend: 0.22,
  growth: 1.1,
  spill: 0.05,
  sideSpill: 0.3,
  throw: 0.45,
  loss: { pace: 30 / 3.6, into: 1.5, hard: 0.3 },
  topple: { mirror: 0.9, lever: 0.75, scuff: 0.85, marks: [0.6, 0, -0.6] },
} as const

export interface BikeSpill {
  x: number
  normalX: number
  severity: number
  pace: number
}

function freshBends(): Record<BendName, number> {
  return { mirrorLeft: 0, mirrorRight: 0, leverLeft: 0, leverRight: 0 }
}

export const partLayout = {
  mirrorBack: 0.72,
  mirrorReach: 0.62,
  mirrorBreak: 0.3,
  mirrorScrape: 7,
  lampBreak: 0.55,
  capBreak: 0.4,
  bumperDepth: 0.65,
  bumperHinge: 0.3,
  bumperHang: 0.42,
  bumperSpan: 0.7,
  bumperAgain: 0.3,
  bumperTouch: 0.8,
} as const

export const paneNames = [
  'sideFrontLeft',
  'sideFrontRight',
  'sideRearLeft',
  'sideRearRight',
  'rear',
] as const

export type PaneName = (typeof paneNames)[number]

export const paneLayout = {
  side: 0.5,
  rear: 0.7,
  reach: 0.35,
  door: 1.05,
  quarter: 1.9,
}

export interface Fall {
  part: PartName
  normalX: number
  normalS: number
  severity: number
}

export const damageLayout = {
  sag: -0.12,
  crush: { roof: -1, side: -0.35 },
  roofStar: 0.85,
  threshold: 3.5,
  full: 12,
  most: 2.6,
  dentDepth: [0.04, 0.13, 0.32],
  dentRadius: [0.22, 0.22, 0.6],
  dentMerge: 0.3,
  dents: 14,
  scuffs: 16,
  scuffMerge: 0.35,
  scrapeSpeed: 3,
  scrapeGrowth: 0.5,
  lampReach: 0.65,
  lampCrack: 0.85,
  lampBroken: 0.25,
  screen: 0.45,
  screenShatter: 0.85,
  stars: 3,
  starMerge: 0.32,
  starRise: { base: 0.16, ground: 0.42, height: 1.4, force: 0.18, low: 0.07, high: 0.6 },
  starSide: { front: 0.72, side: 0.9 },
  wheelReach: 0.95,
  wheelReachGrowth: 0.25,
  bend: 0.034,
  bendMost: 0.1,
  bendFelt: 0.01,
  puncture: 0.35,
  burst: 0.75,
  leak: [0.025, 0.07],
  flat: 0.12,
  shredFlat: 90,
  shredBurst: 35,
  engineHit: 0.28,
  engineLoss: 0.32,
  engineFloor: 0.05,
  hazard: 0.75,
  quiet: 5,
} as const

export const faultLayout = {
  gripFlat: 0.42,
  gripRim: 0.24,
  bendGrip: 2.2,
  pullBend: 0.55,
  pullRearBend: 0.22,
  pullFlat: 0.014,
  pullRim: 0.022,
  dragFlat: 0.45,
  dragRim: 0.9,
  dragBend: 6,
  powerFloor: 0.32,
} as const

export const hardness: Record<ObstacleMaterial, number> = {
  car: 0.85,
  tree: 1,
  fence: 0.32,
  wire: 0.18,
  gate: 0.42,
  rail: 0.75,
  metal: 0.85,
  pole: 0.95,
  rock: 1,
  masonry: 1,
  bale: 0.14,
  animal: 0.5,
  water: 0,
}

export const contactHeight: Record<ObstacleMaterial, number> = {
  car: 0.55,
  tree: 0.55,
  fence: 0.62,
  wire: 0.7,
  gate: 0.6,
  rail: 0.58,
  metal: 0.5,
  pole: 0.55,
  rock: 0.42,
  masonry: 0.48,
  bale: 0.6,
  animal: 0.68,
  water: 0.3,
}

export interface Impact {
  x: number
  s: number
  normalX: number
  normalS: number
  speed: number
  material: ObstacleMaterial
  under?: boolean
  over?: number
  pace?: number
}

export interface Dent {
  x: number
  y: number
  z: number
  pushX: number
  pushY: number
  pushZ: number
  depth: number
  radius: number
  seed: number
}

export interface Scuff {
  x: number
  y: number
  z: number
  radius: number
  alongX: number
  alongZ: number
  strength: number
  material: ObstacleMaterial
}

export interface Tyre {
  pressure: number
  leak: number
  burst: boolean
  shred: number
  bend: number
}

export interface Star {
  x: number
  up: number
  amount: number
}

export interface Crack {
  amount: number
  stars: Star[]
}

export type DamageCard = 'wheels' | 'lamp' | 'glass' | 'engine' | 'body'

export interface DamageNotice {
  key: string
  card: DamageCard
  title: string
  tone: 'warning' | 'danger'
  wheels: Wheel[]
  plan: WheelPlan
}

const wheelCodes: Record<Corner, Wheel> = {
  frontLeft: 'fl',
  frontRight: 'fr',
  rearLeft: 'rl',
  rearRight: 'rr',
}

export interface Chassis {
  footprint: Footprint
  wheelbase: number
  track: number
  engineRear: boolean
  wheels: 2 | 4
}

export interface Fault {
  pull: number
  power: number
  drag: number
  grip: Record<Corner, number>
}

const lampParts: Record<LampName, PartName> = {
  headLeft: 'lampHeadLeft',
  headRight: 'lampHeadRight',
  tailLeft: 'lampTailLeft',
  tailRight: 'lampTailRight',
}

const capParts: Record<Corner, PartName> = {
  frontLeft: 'capFrontLeft',
  frontRight: 'capFrontRight',
  rearLeft: 'capRearLeft',
  rearRight: 'capRearRight',
}

const cornerNames: Record<Corner, string> = {
  frontLeft: 'Front left',
  frontRight: 'Front right',
  rearLeft: 'Rear left',
  rearRight: 'Rear right',
}

const lampTitles: Record<LampName, string> = {
  headLeft: 'Left headlamp',
  headRight: 'Right headlamp',
  tailLeft: 'Left tail lamp',
  tailRight: 'Right tail lamp',
}

const bikeLampTitles = { head: 'Headlamp', tail: 'Tail lamp' }

export function cornerOf(front: boolean, localX: number): Corner {
  return front ? (localX > 0 ? 'frontRight' : 'frontLeft') : localX > 0 ? 'rearRight' : 'rearLeft'
}

export function severityOf(speed: number, material: ObstacleMaterial) {
  const over = Math.max(0, speed - damageLayout.threshold)
  return Math.min(damageLayout.most, (hardness[material] * over) / damageLayout.full)
}

export function edgePoint(impact: Impact, footprint: Footprint) {
  const length = Math.hypot(impact.normalX, impact.normalS)
  if (length < 1e-6) return { x: impact.x, s: impact.s }
  const nx = impact.normalX / length
  const ns = impact.normalS / length
  const reachX =
    nx > 1e-6
      ? (footprint.halfWidth - impact.x) / nx
      : nx < -1e-6
        ? (-footprint.halfWidth - impact.x) / nx
        : Number.POSITIVE_INFINITY
  const reachS =
    ns > 1e-6
      ? (footprint.front - impact.s) / ns
      : ns < -1e-6
        ? (-footprint.rear - impact.s) / ns
        : Number.POSITIVE_INFINITY
  const reach = Math.max(0, Math.min(reachX, reachS))
  return {
    x: clamp(impact.x + nx * reach, -footprint.halfWidth, footprint.halfWidth),
    s: clamp(impact.s + ns * reach, -footprint.rear, footprint.front),
  }
}

function freshTyre(): Tyre {
  return { pressure: 1, leak: 0, burst: false, shred: 0, bend: 0 }
}

export function tyreFlat(tyre: Tyre) {
  return tyre.pressure <= damageLayout.flat
}

export function onRim(tyre: Tyre) {
  return tyre.shred >= 1
}

export function lampState(health: number) {
  return health <= damageLayout.lampBroken
    ? 'broken'
    : health < damageLayout.lampCrack
      ? 'cracked'
      : 'intact'
}

export class CarDamage {
  dents: Dent[] = []
  scuffs: Scuff[] = []
  tyres: Record<Corner, Tyre> = {
    frontLeft: freshTyre(),
    frontRight: freshTyre(),
    rearLeft: freshTyre(),
    rearRight: freshTyre(),
  }
  lamps: Record<LampName, number> = { headLeft: 1, headRight: 1, tailLeft: 1, tailRight: 1 }
  screen: Crack = { amount: 0, stars: [] }
  lost = new Set<PartName>()
  bumpers: Record<Corner, number> = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 }
  falls: Fall[] = []
  panes = new Set<PaneName>()
  shattered: PaneName[] = []
  bends = freshBends()
  spill: BikeSpill | null = null
  mirrorAt: number | null = null
  engine = 1
  hazards = false
  version = 0
  bodyVersion = 0
  notices: DamageNotice[] = []
  private told = new Map<string, number>()
  private clock = 0
  private seed = 0
  private flats = 0
  chassis: Chassis = {
    footprint: { front: 2.1, rear: 2, halfWidth: 0.85 },
    wheelbase: 2.7,
    track: 1.55,
    engineRear: false,
    wheels: 4,
  }

  configure(chassis: Chassis) {
    this.chassis = chassis
    this.mirrorAt = null
    this.repair()
  }

  get damaged() {
    return (
      this.dents.length > 0 ||
      this.scuffs.length > 0 ||
      this.screen.amount > 0 ||
      this.engine < 1 ||
      this.hazards ||
      this.lost.size > 0 ||
      this.panes.size > 0 ||
      bendNames.some((name) => this.bends[name] > 0) ||
      corners.some((corner) => this.bumpers[corner] > 0) ||
      lampNames.some((lamp) => this.lamps[lamp] < 1) ||
      corners.some((corner) => {
        const tyre = this.tyres[corner]
        return tyre.pressure < 1 || tyre.bend !== 0 || tyre.leak > 0
      })
    )
  }

  repair() {
    const was = this.damaged
    this.dents = []
    this.scuffs = []
    for (const corner of corners) this.tyres[corner] = freshTyre()
    for (const lamp of lampNames) this.lamps[lamp] = 1
    this.screen = { amount: 0, stars: [] }
    this.lost.clear()
    for (const corner of corners) this.bumpers[corner] = 0
    this.falls = []
    this.panes.clear()
    this.shattered = []
    this.bends = freshBends()
    this.spill = null
    this.engine = 1
    this.hazards = false
    this.flats = 0
    this.told.clear()
    this.notices = []
    this.version++
    this.bodyVersion++
    return was
  }

  drain() {
    const notices = this.notices
    this.notices = []
    return notices
  }

  drainFalls() {
    const falls = this.falls
    this.falls = []
    return falls
  }

  drainShattered() {
    const shattered = this.shattered
    this.shattered = []
    return shattered
  }

  bumperTouching(corner: Corner) {
    return this.bumpers[corner] >= partLayout.bumperTouch
  }

  strike(impact: Impact) {
    const severity = severityOf(impact.speed, impact.material)
    this.unseat(impact, severity)
    if (severity <= 0) return 0
    const { footprint } = this.chassis
    const point =
      impact.under || impact.over ? { x: impact.x, s: impact.s } : edgePoint(impact, footprint)
    const length = Math.hypot(impact.normalX, impact.normalS) || 1
    const nx = impact.normalX / length
    const ns = impact.normalS / length
    const told = this.notices.length
    let critical = false
    if (impact.over) {
      const roofed = nx === 0 && ns === 0
      const sink = roofed ? damageLayout.crush.roof : damageLayout.crush.side
      this.dent(point.x, point.s, nx, ns, severity, impact.material, impact.over, sink)
      this.scuff(point.x, point.s, nx, ns, Math.min(1, 0.45 + severity), impact.material)
      if (roofed)
        critical =
          this.crackScreen(
            point.x,
            footprint.front,
            severity,
            impact.material,
            damageLayout.roofStar,
          ) || critical
      else {
        this.shatter(point.x, this.mirrorS() - paneLayout.door, nx, ns, severity)
        critical = this.crackScreen(point.x, point.s, severity, impact.material) || critical
      }
    } else if (!impact.under) {
      this.dent(point.x, point.s, nx, ns, severity, impact.material)
      this.scuff(point.x, point.s, nx, ns, Math.min(1, 0.45 + severity), impact.material)
      critical = this.breakLamps(point.x, point.s, severity) || critical
      this.loosen(point.x, point.s, nx, ns, severity)
      this.shatter(point.x, point.s, nx, ns, severity)
      this.bendBike(point.x, nx, severity)
      critical = this.crackScreen(point.x, point.s, severity, impact.material) || critical
      critical = this.hurtEngine(point.s, severity) || critical
    }
    critical =
      this.hurtWheels(point.x, point.s, nx, ns, severity, impact.under === true) || critical
    if (severity >= damageLayout.hazard && !this.hazards) {
      this.hazards = true
      critical = true
    }
    if (critical && this.notices.length === told)
      this.tell('crash', 'Heavy impact', 'body', 'danger')
    this.version++
    return severity
  }

  topple(side: number) {
    if (this.chassis.wheels !== 2) return
    const { topple } = bikeLayout
    const flank = side > 0 ? 'Right' : 'Left'
    this.bends[`mirror${flank}`] = Math.max(this.bends[`mirror${flank}`], topple.mirror)
    this.bends[`lever${flank}`] = Math.max(this.bends[`lever${flank}`], topple.lever)
    const { footprint } = this.chassis
    for (const share of topple.marks)
      this.scuff(
        side * footprint.halfWidth,
        share * (share > 0 ? footprint.front : footprint.rear),
        side,
        0,
        topple.scuff,
        'rail',
      )
    this.version++
    this.bodyVersion++
  }

  private unseat(impact: Impact, severity: number) {
    if (this.chassis.wheels !== 2 || this.spill || impact.under || impact.over) return
    const length = Math.hypot(impact.normalX, impact.normalS) || 1
    const nx = impact.normalX / length
    const lateral = Math.abs(nx) >= 0.5
    const pace = impact.pace ?? 0
    const { loss } = bikeLayout
    const struck = severity >= (lateral ? bikeLayout.sideSpill : bikeLayout.spill)
    const glanced =
      pace >= loss.pace && impact.speed >= loss.into && hardness[impact.material] >= loss.hard
    if (struck || glanced) this.spill = { x: impact.x, normalX: nx, severity, pace }
  }

  private bendBike(x: number, nx: number, severity: number) {
    if (this.chassis.wheels !== 2) return
    const lateral = Math.abs(nx) >= 0.5
    if (severity < bikeLayout.bend) return
    const side = lateral ? Math.sign(nx) : Math.sign(x) || 1
    const flank = side > 0 ? 'Right' : 'Left'
    const grow = severity * bikeLayout.growth
    this.bends[`mirror${flank}`] = Math.min(1, this.bends[`mirror${flank}`] + grow)
    this.bends[`lever${flank}`] = Math.min(1, this.bends[`lever${flank}`] + grow * 0.8)
    this.bodyVersion++
  }

  takeSpill() {
    const spill = this.spill
    this.spill = null
    return spill
  }

  scrape(x: number, s: number, normalX: number, normalS: number, speed: number, dt: number) {
    if (speed < damageLayout.scrapeSpeed) return
    const length = Math.hypot(normalX, normalS)
    if (length < 1e-6) return
    const point = edgePoint(
      { x, s, normalX, normalS, speed, material: 'rail' },
      this.chassis.footprint,
    )
    this.scuff(
      point.x,
      point.s,
      normalX / length,
      normalS / length,
      Math.min(1, speed * dt * damageLayout.scrapeGrowth),
      'rail',
    )
    if (speed >= partLayout.mirrorScrape && this.chassis.wheels === 4) {
      const side = point.x > 0 ? 1 : -1
      const mirror = side > 0 ? 'mirrorRight' : 'mirrorLeft'
      const along = Math.abs(point.s - this.mirrorS())
      if (Math.abs(normalX) / length > 0.6 && along < partLayout.mirrorReach)
        this.lose(mirror, normalX / length, normalS / length, speed / 20)
    }
    this.version++
  }

  step(dt: number, speed: number) {
    this.clock += dt
    const moving = Math.abs(speed)
    let flats = 0
    for (const corner of corners) {
      const tyre = this.tyres[corner]
      if (tyre.leak > 0 && tyre.pressure > 0) {
        const before = tyre.pressure
        tyre.pressure = Math.max(0, tyre.pressure - tyre.leak * dt * (0.6 + moving / 40))
        if (before > damageLayout.flat && tyreFlat(tyre)) {
          this.tell(`${corner}-flat`, `${this.cornerName(corner)} tyre flat`, 'wheels')
          this.version++
        }
      }
      if (tyreFlat(tyre)) {
        flats++
        if (tyre.shred < 1) {
          tyre.shred +=
            (moving * dt) / (tyre.burst ? damageLayout.shredBurst : damageLayout.shredFlat)
          if (tyre.shred >= 1) {
            tyre.shred = 1
            this.tell(
              `${corner}-rim`,
              `${this.cornerName(corner)} tyre down to the rim`,
              'wheels',
              'danger',
            )
            this.version++
          }
        }
      }
    }
    if (flats >= 2 && flats > this.flats)
      this.tell(`flats-${flats}`, `${flats} tyres burst`, 'wheels', 'danger')
    this.flats = flats
  }

  fault(): Fault {
    const grip = {} as Record<Corner, number>
    let pull = 0
    let drag = 0
    for (const corner of corners) {
      const tyre = this.tyres[corner]
      const side = corner.endsWith('Right') ? 1 : -1
      const front = corner.startsWith('front')
      const air = clamp((tyre.pressure - damageLayout.flat) / (1 - damageLayout.flat), 0, 1)
      const rim = onRim(tyre)
      const base = rim
        ? faultLayout.gripRim
        : faultLayout.gripFlat + (1 - faultLayout.gripFlat) * Math.sqrt(air)
      grip[corner] = Math.max(0.1, base * (1 - Math.abs(tyre.bend) * faultLayout.bendGrip))
      const soft = 1 - air
      const sag = rim ? faultLayout.pullRim : faultLayout.pullFlat * soft
      pull -= side * sag * (front ? 1 : 0.5)
      pull += front
        ? -side * Math.abs(tyre.bend) * faultLayout.pullBend
        : side * Math.abs(tyre.bend) * faultLayout.pullRearBend
      drag +=
        soft * faultLayout.dragFlat +
        (rim ? faultLayout.dragRim : 0) +
        Math.abs(tyre.bend) * faultLayout.dragBend
    }
    return {
      pull,
      drag,
      grip,
      power: faultLayout.powerFloor + (1 - faultLayout.powerFloor) * this.engine,
    }
  }

  smoke() {
    return clamp((0.75 - this.engine) / 0.6, 0, 1)
  }

  private tell(
    key: string,
    title: string,
    card: DamageCard,
    tone: DamageNotice['tone'] = 'warning',
  ) {
    const last = this.told.get(key)
    if (last !== undefined && this.clock - last < damageLayout.quiet) return
    this.told.set(key, this.clock)
    const wheels = card === 'wheels' ? this.hurtCorners() : []
    this.notices.push({
      key,
      card,
      title,
      tone,
      wheels,
      plan: this.chassis.wheels === 2 ? 'bike' : 'car',
    })
  }

  private cornerName(corner: Corner) {
    if (this.chassis.wheels === 4) return cornerNames[corner]
    return corner.startsWith('front') ? 'Front' : 'Rear'
  }

  private hurtCorners() {
    return corners
      .filter((corner) => {
        const tyre = this.tyres[corner]
        return (
          tyre.burst ||
          tyre.leak > 0 ||
          tyre.pressure < 1 ||
          Math.abs(tyre.bend) >= damageLayout.bendFelt
        )
      })
      .map((corner) => wheelCodes[corner])
  }

  private mirrorS() {
    return this.mirrorAt ?? this.chassis.wheelbase / 2 - partLayout.mirrorBack
  }

  private shatter(x: number, s: number, nx: number, ns: number, severity: number) {
    if (this.chassis.wheels !== 4) return
    const { footprint } = this.chassis
    if (ns < -0.6 && s < -footprint.rear + 0.7 && severity >= paneLayout.rear) {
      this.break('rear')
      return
    }
    if (Math.abs(nx) < 0.6) return
    const left = x < 0
    const behind = this.mirrorS() - s
    const door = behind > -paneLayout.reach && behind < paneLayout.door + paneLayout.reach
    const quarter = behind >= paneLayout.door - paneLayout.reach && behind < paneLayout.quarter
    const reachFront = Math.max(
      0,
      Math.min(behind + paneLayout.reach, paneLayout.door + paneLayout.reach - behind),
    )
    const reachRear = Math.max(
      0,
      Math.min(behind - paneLayout.door + paneLayout.reach, paneLayout.quarter - behind),
    )
    if (door && severity * Math.min(1, 0.5 + reachFront) >= paneLayout.side)
      this.break(left ? 'sideFrontLeft' : 'sideFrontRight')
    if (quarter && severity * Math.min(1, 0.5 + reachRear) >= paneLayout.side)
      this.break(left ? 'sideRearLeft' : 'sideRearRight')
  }

  private break(pane: PaneName) {
    if (this.panes.has(pane)) return
    this.panes.add(pane)
    this.shattered.push(pane)
    this.bodyVersion++
  }

  private lose(part: PartName, normalX: number, normalS: number, severity: number) {
    if (this.lost.has(part)) return
    this.lost.add(part)
    this.falls.push({ part, normalX, normalS, severity })
    this.bodyVersion++
  }

  private loosen(x: number, s: number, nx: number, ns: number, severity: number) {
    const { footprint, wheels } = this.chassis
    if (wheels !== 4) return
    const lose = (part: PartName) => this.lose(part, nx, ns, severity)
    for (const side of [-1, 1]) {
      const distance = Math.hypot(side * footprint.halfWidth - x, this.mirrorS() - s)
      if (distance > partLayout.mirrorReach) continue
      const force = severity * Math.sqrt(1 - distance / partLayout.mirrorReach)
      if (force >= partLayout.mirrorBreak) lose(side > 0 ? 'mirrorRight' : 'mirrorLeft')
    }
    if (severity >= partLayout.lampBreak)
      for (const lamp of lampNames) {
        if (lampState(this.lamps[lamp]) !== 'broken') continue
        const spot = this.lampSpot(lamp)
        if (Math.hypot(spot.x - x, spot.s - s) > damageLayout.lampReach + severity * 0.35) continue
        lose(lampParts[lamp])
      }
    const front = s > footprint.front - partLayout.bumperDepth
    const rear = s < -footprint.rear + partLayout.bumperDepth
    if ((front || rear) && severity >= partLayout.bumperHang) {
      const corner = cornerOf(front, x)
      const reach = Math.abs(x) / footprint.halfWidth
      if (reach >= partLayout.bumperHinge) {
        const before = this.bumpers[corner]
        const hang = Math.min(1, (severity - partLayout.bumperHang * 0.5) / partLayout.bumperSpan)
        this.bumpers[corner] = Math.min(
          1,
          Math.max(before, hang, before > 0 ? before + partLayout.bumperAgain * severity : 0),
        )
        if (this.bumpers[corner] !== before) this.bodyVersion++
      }
    }
  }

  private dent(
    x: number,
    s: number,
    nx: number,
    ns: number,
    severity: number,
    material: ObstacleMaterial,
    y = contactHeight[material],
    pushY: number = damageLayout.sag,
  ) {
    const [shallow, perUnit, deepest] = damageLayout.dentDepth
    const [smallest, growth, widest] = damageLayout.dentRadius
    const depth = Math.min(deepest, shallow + perUnit * severity)
    const radius = Math.min(widest, smallest + growth * severity)
    const z = -s
    const pushX = -nx
    const pushZ = ns
    const near = this.dents.find(
      (dent) => Math.hypot(dent.x - x, dent.y - y, dent.z - z) < damageLayout.dentMerge,
    )
    if (near) {
      near.depth = Math.min(deepest, near.depth + depth * 0.6)
      near.radius = Math.min(widest, Math.max(near.radius, radius) + 0.04)
      const pushLength = Math.hypot(near.pushX + pushX, near.pushZ + pushZ) || 1
      near.pushX = (near.pushX + pushX) / pushLength
      near.pushZ = (near.pushZ + pushZ) / pushLength
      near.pushY = Math.min(near.pushY, pushY)
    } else {
      this.dents.push({ x, y, z, pushX, pushY, pushZ, depth, radius, seed: this.seed++ })
      if (this.dents.length > damageLayout.dents) {
        const smallest = this.dents.reduce((a, b) => (b.depth < a.depth ? b : a))
        this.dents.splice(this.dents.indexOf(smallest), 1)
      }
    }
    this.bodyVersion++
  }

  private scuff(
    x: number,
    s: number,
    nx: number,
    ns: number,
    strength: number,
    material: ObstacleMaterial,
  ) {
    const y = contactHeight[material]
    const z = -s
    const near = this.scuffs.find(
      (scuff) => Math.hypot(scuff.x - x, scuff.y - y, scuff.z - z) < damageLayout.scuffMerge,
    )
    if (near) {
      near.strength = Math.min(1, near.strength + strength)
      near.x += (x - near.x) * 0.3
      near.z += (z - near.z) * 0.3
      near.radius = Math.min(0.9, near.radius + strength * 0.08)
      return
    }
    this.scuffs.push({
      x,
      y,
      z,
      radius: 0.3,
      alongX: ns,
      alongZ: nx,
      strength,
      material,
    })
    if (this.scuffs.length > damageLayout.scuffs) this.scuffs.shift()
  }

  private lampSpot(lamp: LampName) {
    const { footprint } = this.chassis
    const side = lamp.endsWith('Right') ? 1 : -1
    return lamp.startsWith('head')
      ? { x: side * footprint.halfWidth * 0.68, s: footprint.front }
      : { x: side * footprint.halfWidth * 0.72, s: -footprint.rear }
  }

  private breakLamps(x: number, s: number, severity: number) {
    let critical = false
    for (const lamp of lampNames) {
      const spot = this.lampSpot(lamp)
      const distance = Math.hypot(spot.x - x, spot.s - s)
      const reach = damageLayout.lampReach + severity * 0.35
      if (distance > reach) continue
      const before = lampState(this.lamps[lamp])
      this.lamps[lamp] = Math.max(
        0,
        this.lamps[lamp] - severity * 1.5 * (1 - (distance / reach) * 0.6),
      )
      const after = lampState(this.lamps[lamp])
      if (after === before) continue
      const bike = this.chassis.wheels === 2
      const key = bike ? (lamp.startsWith('head') ? 'head' : 'tail') : lamp
      const title = bike ? bikeLampTitles[key as 'head' | 'tail'] : lampTitles[lamp]
      if (after === 'broken') {
        this.tell(`${key}-broken`, `${title} smashed`, 'lamp', 'danger')
        critical = true
      } else if (after === 'cracked') this.tell(`${key}-cracked`, `${title} cracked`, 'lamp')
    }
    return critical
  }

  private crackScreen(
    x: number,
    s: number,
    severity: number,
    material: ObstacleMaterial,
    up?: number,
  ) {
    const { footprint, wheels } = this.chassis
    if (wheels === 2) return false
    const frontal = s > footprint.front - 0.7
    const share = frontal ? 1 : Math.abs(x) > footprint.halfWidth - 0.2 && s > 0 ? 0.45 : 0
    const force = severity * share
    if (force < damageLayout.screen) return false
    const growth = (force - damageLayout.screen * 0.7) * 0.75
    const before = this.screen.amount
    this.screen.amount = Math.min(1, before + growth)
    this.star(x, force, frontal, material, growth, up)
    if (before < damageLayout.screenShatter && this.screen.amount >= damageLayout.screenShatter) {
      this.tell('screen-shattered', 'Windscreen shattered', 'glass', 'danger')
      return true
    }
    if (before === 0) this.tell('screen-cracked', 'Windscreen cracked', 'glass')
    return false
  }

  private star(
    x: number,
    force: number,
    frontal: boolean,
    material: ObstacleMaterial,
    growth: number,
    rise?: number,
  ) {
    const { starRise, starSide, starMerge, stars } = damageLayout
    const across =
      clamp(x / this.chassis.footprint.halfWidth, -1, 1) *
      (frontal ? starSide.front : starSide.side)
    const up =
      rise ??
      clamp(
        starRise.base +
          (contactHeight[material] - starRise.ground) * starRise.height +
          (force - damageLayout.screen) * starRise.force,
        starRise.low,
        starRise.high,
      )
    let nearest: Star | null = null
    let gap = Number.POSITIVE_INFINITY
    for (const star of this.screen.stars) {
      const distance = Math.hypot(star.x - across, star.up - up)
      if (distance < gap) {
        gap = distance
        nearest = star
      }
    }
    if (nearest && (gap < starMerge || this.screen.stars.length >= stars))
      nearest.amount = Math.min(1, nearest.amount + growth)
    else this.screen.stars.push({ x: across, up, amount: Math.min(1, growth) })
  }

  private hurtEngine(s: number, severity: number) {
    const { footprint, engineRear } = this.chassis
    const struck = engineRear ? s < -footprint.rear + 0.7 : s > footprint.front - 0.7
    if (!struck || severity < damageLayout.engineHit) return false
    const before = this.engine
    this.engine = Math.max(
      damageLayout.engineFloor,
      this.engine - (severity - damageLayout.engineHit * 0.5) * damageLayout.engineLoss,
    )
    if (before >= 0.35 && this.engine < 0.35) {
      this.tell('engine-failing', 'Engine failing', 'engine', 'danger')
      return true
    }
    if (before >= 0.75 && this.engine < 0.75) this.tell('engine', 'Engine damaged', 'engine')
    return false
  }

  private hurtWheels(
    x: number,
    s: number,
    nx: number,
    ns: number,
    severity: number,
    under: boolean,
  ) {
    const { wheelbase, track, wheels } = this.chassis
    let critical = false
    for (const corner of corners) {
      const front = corner.startsWith('front')
      const side = corner.endsWith('Right') ? 1 : -1
      if (wheels === 2 && side > 0) continue
      const wheelX = wheels === 2 ? 0 : (side * track) / 2
      const wheelS = ((front ? 1 : -1) * wheelbase) / 2
      const distance = Math.hypot(wheelX - x, wheelS - s)
      const reach = under ? 0.6 : damageLayout.wheelReach + damageLayout.wheelReachGrowth * severity
      if (distance > reach) continue
      const inline = Math.max(0, 1 - Math.abs(x - wheelX) / 0.6)
      const facing = under
        ? 1
        : Math.max(
            0.25,
            Math.max(0, nx * side) * 0.9 + Math.max(0, front ? ns : -ns) * (0.45 + 0.4 * inline),
          )
      const force = severity * Math.sqrt(1 - distance / reach) * facing
      if (!under && wheels === 4 && force >= partLayout.capBreak)
        this.lose(capParts[corner], nx, ns, severity)
      const tyre = this.tyres[corner]
      const name = this.cornerName(corner)
      const bend = Math.min(
        damageLayout.bendMost,
        Math.abs(tyre.bend) + damageLayout.bend * force * (under ? 0.4 : 1),
      )
      const bent = Math.abs(tyre.bend) < damageLayout.bendFelt && bend >= damageLayout.bendFelt
      tyre.bend = bend
      if (bent) this.tell(`${corner}-bent`, `${name} wheel bent`, 'wheels')
      if (tyre.burst) continue
      if (force >= damageLayout.burst) {
        tyre.burst = true
        tyre.pressure = 0
        tyre.leak = 0
        this.tell(`${corner}-burst`, `${name} tyre burst`, 'wheels', 'danger')
        critical = true
      } else if (force >= damageLayout.puncture && tyre.pressure > damageLayout.flat) {
        const [slow, fast] = damageLayout.leak
        const rate =
          slow +
          (fast - slow) *
            clamp(
              (force - damageLayout.puncture) / (damageLayout.burst - damageLayout.puncture),
              0,
              1,
            )
        const fresh = tyre.leak === 0
        tyre.leak = Math.max(tyre.leak, rate)
        if (fresh) this.tell(`${corner}-leak`, `${name} tyre losing pressure`, 'wheels')
      }
    }
    return critical
  }
}
