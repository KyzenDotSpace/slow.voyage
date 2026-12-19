import { Biquad, Blocker, Drift, glide, limit, Noise, Ringer } from './dsp'

const turn = 6.2831853

export const grindKinds = { body: 0, metal: 1, wood: 2, stone: 3, soft: 4 } as const

export type GrindKind = (typeof grindKinds)[keyof typeof grindKinds]

export const grinding = {
  metal: { band: 1700, pace: 40, q: 2.2 },
  wood: { band: 420, pace: 8, q: 1.3, rumble: 220, stick: 16 },
  stone: { band: 1100, pace: 18, q: 0.9, grit: 3800, gritRate: 260, gritFade: 0.0006 },
  soft: { band: 300, pace: 4, q: 0.7 },
  body: { band: 600, pace: 10, q: 2.2 },
} as const

export const rolling = {
  cavity: 225,
  cavityQ: 4,
  cavityLevel: 1.6,
  tread: 0.028,
  stretch: 0.32,
  treadQ: 1.4,
  treadLevel: 2.4,
  texture: 6.5,
  even: 28,
  flat: [0.8, 2.2] as const,
  coarse: 0.9,
} as const

export const lashClunk = {
  thud: 58,
  thudRing: 0.05,
  thudLevel: 0.12,
  clonk: 240,
  clonkRing: 0.03,
  clonkLevel: 0.05,
  most: 1.7,
}

export const pumpChatter = {
  motor: 46,
  motorBand: 420,
  motorLevel: 0.05,
  clack: 980,
  clackLevel: 0.05,
  knock: 74,
  knockLevel: 0.07,
  chirp: 1500,
  chirpLevel: 2,
}

export const deckTone = { body: 118, bodyQ: 5, hollow: 265, hollowQ: 7, level: 2.2, ring: 640 }

export const screech = {
  partials: [
    [1, 1],
    [2.03, 0.42],
    [2.97, 0.2],
  ],
  wander: 0.018,
  scrub: 0.5,
  scrubBand: 2600,
} as const

class Screech {
  level = 0
  pitch = 1000
  rough = 0
  noisy = 0.35
  private phases = new Float64Array(screech.partials.length)
  private walks = new Float32Array(screech.partials.length)
  private fed = 0
  private gain = 0
  private jitter = 0
  private shake = 0
  private tuned = 1000
  private band: Biquad
  private scrub: Biquad
  private blocker: Blocker
  private slow: Drift
  private slower: Drift
  private ease: number
  constructor(
    private rate: number,
    private noise: Noise,
    private skew: number,
  ) {
    this.band = new Biquad(rate)
    this.scrub = new Biquad(rate).bandpass(screech.scrubBand * skew, 0.6)
    this.blocker = new Blocker(rate, 180)
    this.slow = new Drift(noise, 3.1, rate / 128)
    this.slower = new Drift(noise, 0.45, rate / 128)
    this.ease = glide(0.025, rate)
  }
  prepare() {
    if (this.level < 0.0005 && this.gain < 0.0005) return
    this.tuned = this.pitch * this.skew * (1 + 0.022 * this.slow.next() + 0.03 * this.slower.next())
    this.band.bandpass(this.tuned * 1.52, 14)
  }
  run(white: number) {
    this.gain += (this.level - this.gain) * this.ease
    if (this.gain < 0.0005) return 0
    this.jitter += (white - this.jitter) * 0.02
    this.shake += (white - this.shake) * 0.006
    const bend = 1 + this.jitter * (0.12 + 0.5 * this.rough)
    const step = this.tuned / this.rate
    const phases = this.phases
    const walks = this.walks
    let tone = 0
    for (let k = 0; k < screech.partials.length; k++) {
      const [ratio, share] = screech.partials[k] as readonly [number, number]
      walks[k] = (walks[k] as number) + (this.noise.next() - (walks[k] as number)) * 0.004
      let phase =
        (phases[k] as number) + step * ratio * (bend + screech.wander * (walks[k] as number) * 6)
      if (phase >= 1) phase -= 1
      phases[k] = phase
      if (k === 0) {
        this.fed = Math.sin(phase * turn + 0.9 * this.fed)
        tone += this.fed
      } else tone += Math.sin(phase * turn) * share
    }
    const grip = 1 - this.rough * limit(0.5 + this.shake * 11, 0, 1)
    const body =
      tone * (1 - this.noisy) +
      this.band.run(white) * 9 * this.noisy +
      this.scrub.run(white) * screech.scrub * (0.4 + this.rough)
    return this.blocker.run(body * grip * this.gain)
  }
}

export class RoadVoice {
  speed = 0
  roll = 0
  wet = 0
  gravel = 0
  grass = 0
  grains = 0
  squealLeft = 0
  squealRight = 0
  pitch = 1000
  rough = 0
  skid = 0
  scrub = 0
  joints = 0
  jointForce = 0
  jointClunk = 0
  deck = 0
  jointLevel = 0
  wheelbase = 2.6
  bumps = 0
  bumpStrength = 0
  heft = 1
  scrape = 0
  grind: GrindKind = grindKinds.body
  wade = 0
  brake = 0
  antilock = 0
  antilockPhase = 0
  antilockPulse = 14
  shunts = 0
  shuntForce = 0
  private noise: Noise
  private side: Noise
  private low: Biquad
  private mid: Biquad
  private hum: Biquad
  private texture: Biquad
  private spray: Biquad
  private bed: Biquad
  private bedRumble: Biquad
  private swish: Biquad
  private blades: Biquad
  private scrubBand: Biquad
  private width: Biquad
  private cavity: Biquad
  private treadBand: Biquad
  private treadPhase = 0
  private treadStretch = 1
  private treadKick = 1
  private grainBands: [Biquad, Biquad, Biquad]
  private grainLevels = new Float32Array(3)
  private grainFades = new Float32Array(3)
  private pings: [Ringer, Ringer, Ringer]
  private tok: Ringer
  private thunk: Ringer
  private click: Ringer
  private clank: Ringer
  private clack: Ringer
  private knock: Ringer
  private lashThud: Ringer
  private lashClonk: Ringer
  private pumpBand: Biquad
  private chirpBand: Biquad
  private deckBody: Biquad
  private deckHollow: Biquad
  private thump: Ringer
  private thudBand: Biquad
  private scrapeBand: Biquad
  private ringLow: Biquad
  private ringHigh: Biquad
  private scrapeLow: Biquad
  private gritBand: Biquad
  private grit = 0
  private wadeBand: Biquad
  private splash: Biquad
  private left: Screech
  private right: Screech
  private lock: Screech
  private rumbleDrift: Drift
  private sprayDrift: Drift
  private grassDrift: Drift
  private crunchDrift: Drift
  private wadeDrift: Drift
  private brakeDrift: Drift
  private leftBlocker: Blocker
  private rightBlocker: Blocker
  private debrisBlocker: Blocker
  private levels = new Float32Array(12)
  private nextPing = 0
  private seenJoints = -1
  private seenShunts = -1
  private seenPulse = -1
  private pulsePhase = 0
  private pumpPhase = 0
  private pumpLevel = 0
  private deckLevel = 0
  private rearClunk = 0
  private rearDue = -1
  private rearForce = 0
  private seenBumps = -1
  private thud = 0
  private chatter = 0
  private brakePhase = 0
  private brakePitch = 3150
  constructor(
    private rate: number,
    seed = 1,
  ) {
    this.noise = new Noise(seed * 3571 + 5)
    this.side = new Noise(seed * 1289 + 77)
    const filter = () => new Biquad(rate)
    this.low = filter()
    this.mid = filter()
    this.hum = filter()
    this.texture = filter().lowpass(85, 0.8)
    this.spray = filter().highpass(2200, 0.6)
    this.bed = filter().bandpass(1300, 0.6)
    this.bedRumble = filter().lowpass(140, 1)
    this.swish = filter().bandpass(650, 0.5)
    this.blades = filter().highpass(3000, 0.7)
    this.scrubBand = filter()
    this.width = filter().bandpass(1200, 0.5)
    this.cavity = filter()
    this.treadBand = filter()
    this.grainBands = [
      filter().bandpass(900, 1.5),
      filter().bandpass(1900, 2),
      filter().bandpass(3400, 2.5),
    ]
    this.grainFades.set([
      Math.exp(-1 / (0.006 * rate)),
      Math.exp(-1 / (0.0035 * rate)),
      Math.exp(-1 / (0.002 * rate)),
    ])
    this.pings = [new Ringer(rate), new Ringer(rate), new Ringer(rate)]
    this.tok = new Ringer(rate)
    this.thunk = new Ringer(rate)
    this.click = new Ringer(rate)
    this.clank = new Ringer(rate)
    this.clack = new Ringer(rate)
    this.knock = new Ringer(rate)
    this.lashThud = new Ringer(rate)
    this.lashClonk = new Ringer(rate)
    this.pumpBand = filter().bandpass(pumpChatter.motorBand, 0.9)
    this.chirpBand = filter().bandpass(pumpChatter.chirp, 3)
    this.deckBody = filter().bandpass(deckTone.body, deckTone.bodyQ)
    this.deckHollow = filter().bandpass(deckTone.hollow, deckTone.hollowQ)
    this.thump = new Ringer(rate)
    this.thudBand = filter().lowpass(300, 0.8)
    this.scrapeBand = filter()
    this.ringLow = filter()
    this.ringHigh = filter()
    this.scrapeLow = filter().lowpass(grinding.wood.rumble, 0.8)
    this.gritBand = filter().bandpass(grinding.stone.grit, 0.8)
    this.wadeBand = filter()
    this.splash = filter().highpass(2500, 0.6)
    this.left = new Screech(rate, this.noise, 1)
    this.right = new Screech(rate, this.noise, 1.047)
    this.lock = new Screech(rate, this.noise, 0.58)
    this.lock.noisy = 0.6
    const blocks = rate / 128
    this.rumbleDrift = new Drift(this.noise, 2, blocks)
    this.sprayDrift = new Drift(this.noise, 5, blocks)
    this.grassDrift = new Drift(this.noise, 3, blocks)
    this.crunchDrift = new Drift(this.noise, 9, blocks)
    this.wadeDrift = new Drift(this.noise, 4, blocks)
    this.brakeDrift = new Drift(this.noise, 6, blocks)
    this.leftBlocker = new Blocker(rate)
    this.rightBlocker = new Blocker(rate)
    this.debrisBlocker = new Blocker(rate)
  }
  render(left: Float32Array, right: Float32Array, debris: Float32Array, count: number) {
    const rate = this.rate
    const noise = this.noise
    const speed = Math.abs(this.speed)
    this.low.lowpass(300 + speed * 22, 0.7)
    this.mid.bandpass(950 + speed * 5, 0.9)
    this.hum.bandpass(limit(speed * 27, 180, 1500), 5)
    this.scrubBand.bandpass(380 + speed * 9, 0.8)
    this.cavity.bandpass(rolling.cavity / Math.sqrt(Math.max(0.3, this.heft)), rolling.cavityQ)
    this.treadBand.bandpass(limit(speed / rolling.tread, 120, 2400), rolling.treadQ)
    const kind = this.grind
    const tone =
      kind === grindKinds.metal
        ? grinding.metal
        : kind === grindKinds.wood
          ? grinding.wood
          : kind === grindKinds.stone
            ? grinding.stone
            : kind === grindKinds.soft
              ? grinding.soft
              : grinding.body
    this.scrapeBand.bandpass(tone.band + speed * tone.pace, tone.q)
    this.ringLow.bandpass(1730 + speed * 6, 18)
    this.ringHigh.bandpass(2890 + speed * 9, 22)
    this.wadeBand.lowpass(700 + speed * 25, 1.2)
    this.left.pitch = this.right.pitch = this.lock.pitch = this.pitch
    this.left.level = this.squealLeft
    this.right.level = this.squealRight
    this.left.rough = this.right.rough = this.rough
    this.lock.level = this.skid
    this.lock.rough = 0.75
    this.left.prepare()
    this.right.prepare()
    this.lock.prepare()

    const target = this.levels
    const roll = this.roll
    const w0 = roll
    const w1 =
      roll *
      1.1 *
      (1 + 0.35 * this.rumbleDrift.next()) *
      limit(Math.sqrt(rolling.even / Math.max(speed, 1)), rolling.flat[0], rolling.flat[1])
    const w2 = this.wet * (0.6 + 0.2 * this.sprayDrift.next())
    const w3 = this.gravel * (0.75 + 0.2 * this.crunchDrift.next())
    const w4 = this.grass * (0.7 + 0.25 * this.grassDrift.next())
    const w5 = this.scrub
    const w6 = this.scrape
    const w7 = this.wade * (0.75 + 0.25 * this.wadeDrift.next())
    const w8 = this.brake
    this.brakePitch = 3150 * (1 + 0.004 * this.brakeDrift.next())
    const ease = glide(0.03, rate)
    const metal = kind === grindKinds.metal ? 1 : 0
    const wood = kind === grindKinds.wood ? 1 : 0
    const stone = kind === grindKinds.stone ? 1 : 0
    const gritChance = (grinding.stone.gritRate * (0.4 + speed / 15)) / rate
    const gritFade = Math.exp(-1 / (grinding.stone.gritFade * rate))
    let grit = this.grit
    const splash = limit(speed / 28, 0, 1) ** 1.5

    if (this.seenJoints < 0) this.seenJoints = this.joints
    if (this.joints !== this.seenJoints) {
      this.seenJoints = this.joints
      if (speed > 1.5) {
        const force = this.jointForce * limit(speed / 18, 0.3, 1)
        this.strikeJoint(force, this.jointClunk)
        this.rearDue = Math.round((this.wheelbase / speed) * rate)
        this.rearForce = force * 0.8
        this.rearClunk = this.jointClunk
      }
    }
    if (this.seenShunts < 0) this.seenShunts = this.shunts
    if (this.shunts !== this.seenShunts) {
      this.seenShunts = this.shunts
      const force = Math.min(lashClunk.most, this.shuntForce)
      this.lashThud.strike(
        lashClunk.thud * (0.92 + 0.16 * this.noise.unit()),
        lashClunk.thudRing,
        force * lashClunk.thudLevel,
      )
      this.lashClonk.strike(
        lashClunk.clonk * (0.9 + 0.2 * this.noise.unit()),
        lashClunk.clonkRing,
        force * lashClunk.clonkLevel,
      )
    }
    const deckTarget = this.deck
    if (this.antilockPhase !== this.seenPulse) {
      this.seenPulse = this.antilockPhase
      this.pulsePhase = this.antilockPhase
    }
    const pulseStep = this.antilockPulse / rate
    const pumpStep = pumpChatter.motor / rate
    const pumpTarget = this.antilock
    let pumpLevel = this.pumpLevel
    let pulsePhase = this.pulsePhase
    let pumpPhase = this.pumpPhase
    let deckLevel = this.deckLevel
    if (this.seenBumps < 0) this.seenBumps = this.bumps
    if (this.bumps !== this.seenBumps) {
      this.seenBumps = this.bumps
      const force = limit(this.bumpStrength, 0, 1)
      this.thump.strike((62 + 14 * noise.unit()) / Math.sqrt(this.heft), 0.05, force * 0.11)
      this.thud = Math.max(this.thud, force)
    }
    const grainChance = this.grains / rate
    const thudFade = Math.exp(-1 / (0.02 * rate))
    const fadeLow = this.grainFades[0] as number
    const fadeMid = this.grainFades[1] as number
    const fadeHigh = this.grainFades[2] as number
    const grainLevels = this.grainLevels
    const bandLow = this.grainBands[0]
    const bandMid = this.grainBands[1]
    const bandHigh = this.grainBands[2]
    const pingOne = this.pings[0]
    const pingTwo = this.pings[1]
    const pingThree = this.pings[2]
    let thud = this.thud
    let chatter = this.chatter
    let brakePhase = this.brakePhase
    let l0 = target[0] as number
    let l1 = target[1] as number
    let l2 = target[2] as number
    let l3 = target[3] as number
    let l4 = target[4] as number
    let l5 = target[5] as number
    let l6 = target[6] as number
    let l7 = target[7] as number
    let l8 = target[8] as number
    const active =
      roll + this.wet + this.gravel + this.grass + this.scrub > 0.0002 || l0 + l3 + l4 > 0.0002
    const treadStep = speed / (rolling.tread * rate)
    const coarse = 1 + rolling.coarse * this.jointLevel
    const load = Math.sqrt(Math.max(0.3, this.heft))
    let treadPhase = this.treadPhase

    for (let i = 0; i < count; i++) {
      const white = noise.next()
      l0 += (w0 - l0) * ease
      l1 += (w1 - l1) * ease
      l2 += (w2 - l2) * ease
      l3 += (w3 - l3) * ease
      l4 += (w4 - l4) * ease
      l5 += (w5 - l5) * ease
      l6 += (w6 - l6) * ease
      l7 += (w7 - l7) * ease
      l8 += (w8 - l8) * ease
      deckLevel += (deckTarget - deckLevel) * ease
      pumpLevel += (pumpTarget - pumpLevel) * ease
      let pump = 0
      let chirp = 0
      if (pumpLevel > 0.0005) {
        pulsePhase += pulseStep
        if (pulsePhase >= 1) {
          pulsePhase -= 1
          this.clack.strike(
            pumpChatter.clack * (0.9 + 0.2 * noise.unit()),
            0.008,
            pumpLevel * pumpChatter.clackLevel,
          )
          this.knock.strike(
            pumpChatter.knock * (0.9 + 0.2 * noise.unit()),
            0.02,
            pumpLevel * pumpChatter.knockLevel,
          )
        }
        pumpPhase += pumpStep
        if (pumpPhase >= 1) pumpPhase -= 1
        const dump = (1 - pulsePhase) * (1 - pulsePhase)
        pump =
          this.pumpBand.run(pumpPhase < 0.2 ? 1 : -0.25) *
          pumpChatter.motorLevel *
          pumpLevel *
          (0.55 + 0.45 * dump)
        chirp = this.chirpBand.run(white) * dump * dump * pumpLevel * pumpChatter.chirpLevel
      }
      let centre = 0
      let spread = 0
      if (active) {
        treadPhase += treadStep * this.treadStretch
        let kick = 0
        if (treadPhase >= 1) {
          treadPhase -= 1
          this.treadStretch = 1 + rolling.stretch * (noise.unit() - 0.5)
          kick = this.treadKick
          this.treadKick = 0.5 + noise.unit()
        }
        centre =
          (this.low.run(white) * 2.1 + this.mid.run(white) * 0.8 + this.hum.run(white) * 0.6) * l0 +
          this.cavity.run(white) * rolling.cavityLevel * load * (l0 + 0.5 * l3) +
          this.treadBand.run(kick) * rolling.treadLevel * l0 * (1 - 0.6 * Math.min(1, l2 * 8)) +
          this.texture.run(white) * rolling.texture * coarse * l1 +
          this.spray.run(white) * l2 * splash +
          (this.bed.run(white) * 1.4 + this.bedRumble.run(white) * 3.4) * l3 +
          (this.swish.run(white) * 0.8 + this.blades.run(white) * 0.2) * l4 +
          this.scrubBand.run(white) * 1.6 * l5 +
          (this.deckBody.run(white) * 4 + this.deckHollow.run(white) * 1.2) *
            deckTone.level *
            deckLevel *
            l0
        spread = this.width.run(this.side.next()) * 0.55 * (l0 + l2 * 0.5 + l3 + l4 + l5)
      }
      const skid = this.lock.run(white)
      left[i] = this.leftBlocker.run(centre + spread + this.left.run(white) + skid * 0.7 + chirp)
      right[i] = this.rightBlocker.run(centre - spread + this.right.run(white) + skid * 0.7 + chirp)

      let loose = 0
      if (grainChance > 0 && noise.unit() < grainChance) {
        const force = 0.3 + 0.7 * noise.unit()
        const pick = (noise.unit() * 3) | 0
        grainLevels[pick] = Math.max(grainLevels[pick] as number, force)
        const kind = noise.unit()
        if (kind < 0.07) {
          const ringer = this.nextPing === 0 ? pingOne : this.nextPing === 1 ? pingTwo : pingThree
          this.nextPing = (this.nextPing + 1) % 3
          ringer.strike(1700 + 2200 * noise.unit(), 0.008 + 0.02 * noise.unit(), force * 0.12)
        } else if (kind < 0.25) this.tok.strike(240 + 280 * noise.unit(), 0.01, force * 0.1)
      }
      const g0 = grainLevels[0] as number
      const g1 = grainLevels[1] as number
      const g2 = grainLevels[2] as number
      if (g0 + g1 + g2 > 0.0001) {
        loose =
          bandLow.run(white * g0) * 1.1 + bandMid.run(white * g1) + bandHigh.run(white * g2) * 0.9
        grainLevels[0] = g0 * fadeLow
        grainLevels[1] = g1 * fadeMid
        grainLevels[2] = g2 * fadeHigh
      }
      loose += pingOne.run() + pingTwo.run() + pingThree.run() + this.tok.run()
      if (this.rearDue >= 0 && this.rearDue-- === 0)
        this.strikeJoint(this.rearForce, this.rearClunk)
      thud *= thudFade
      let knocks =
        this.thunk.run() +
        this.click.run() +
        this.clank.run() +
        this.thump.run() +
        this.clack.run() +
        this.knock.run() +
        this.lashThud.run() +
        this.lashClonk.run() +
        pump
      if (thud > 0.0005) knocks += this.thudBand.run(white * thud) * 0.5
      let grind = 0
      if (l6 > 0.0005) {
        chatter += (white - chatter) * 0.008
        const bite = wood
          ? limit(0.25 + chatter * grinding.wood.stick, 0, 1.6)
          : limit(0.55 + chatter * 9, 0.1, 1.2)
        let crackle = 0
        if (stone) {
          if (noise.unit() < gritChance) grit = 0.6 + 0.8 * noise.unit()
          crackle = this.gritBand.run(white * grit) * 3
          grit *= gritFade
        }
        grind =
          (this.scrapeBand.run(white) * 1.4 +
            (this.ringLow.run(white) + this.ringHigh.run(white) * 0.7) * 5 * metal +
            this.scrapeLow.run(white) * 2.2 * wood) *
            bite *
            l6 +
          crackle * l6
      }
      let water = 0
      if (l7 > 0.0005) water = (this.wadeBand.run(white) * 1.5 + this.splash.run(white) * 0.3) * l7
      let squeak = 0
      if (l8 > 0.0005) {
        brakePhase += this.brakePitch / rate
        if (brakePhase >= 1) brakePhase -= 1
        squeak = (Math.sin(brakePhase * turn) + 0.3 * Math.sin(brakePhase * turn * 2.07)) * l8
      }
      debris[i] = this.debrisBlocker.run(loose + knocks + grind + water + squeak)
    }
    target[0] = l0
    target[1] = l1
    target[2] = l2
    target[3] = l3
    target[4] = l4
    target[5] = l5
    target[6] = l6
    target[7] = l7
    target[8] = l8
    this.deckLevel = deckLevel
    this.pumpLevel = pumpLevel
    this.pulsePhase = pulsePhase
    this.pumpPhase = pumpPhase
    this.thud = thud
    this.chatter = chatter
    this.grit = grit
    this.treadPhase = treadPhase
    this.brakePhase = brakePhase
  }
  private strikeJoint(force: number, clunk: number) {
    const firm = Math.min(1, clunk)
    this.thunk.strike(88 - 30 * firm + 16 * this.noise.unit(), 0.022 + 0.03 * firm, force * 0.09)
    this.click.strike(410 - 140 * firm + 90 * this.noise.unit(), 0.006 + 0.006 * firm, force * 0.05)
    if (this.deck > 0.5 || clunk > 1)
      this.clank.strike(deckTone.ring * (0.9 + 0.2 * this.noise.unit()), 0.06, force * 0.025)
    this.thud = Math.max(this.thud, force * (0.25 + 0.35 * firm))
  }
}
