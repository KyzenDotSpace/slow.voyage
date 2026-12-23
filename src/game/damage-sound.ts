import { aim } from './audio-aim'
import { mixLevels } from './sound-design'
import { clamp } from './world'

export interface SoundBus {
  context: BaseAudioContext
  output: AudioNode
  echo: AudioNode
  noise: AudioBuffer
}

export const damageVoice = {
  burst: 1.25,
  glass: 0.7,
  grind: 0.5,
  flap: 0.75,
  hiss: 0.18,
  clatter: 0.55,
  drag: 0.6,
}

interface Loop {
  gain: GainNode
  filter: BiquadFilterNode
}

export class DamageSound {
  private bus: SoundBus | null = null
  private grind: Loop | null = null
  private hiss: Loop | null = null
  private scrape: Loop | null = null
  private flapPhase = 0
  private muted = false

  private get playing() {
    return this.muted ? null : this.bus
  }

  connect(bus: SoundBus | null) {
    this.muted = !bus
    if (!bus || bus === this.bus || bus.context === this.bus?.context) return
    this.bus = bus
    this.grind = this.loop(bus, 'bandpass', 2400, 1.1)
    this.hiss = this.loop(bus, 'highpass', 3800, 0.7)
    this.scrape = this.loop(bus, 'bandpass', 900, 0.8)
  }

  clatter(strength: number) {
    const bus = this.playing
    if (!bus) return
    const t = bus.context.currentTime
    const level = mixLevels.impact * damageVoice.clatter * clamp(strength, 0.15, 1)
    this.tone(bus, t, 520 + Math.random() * 380, 260, level * 0.35, 0.025)
    this.noise(bus, t, 1800 + Math.random() * 1600, 3, level, 0.02)
    this.noise(
      bus,
      t + 0.04 + Math.random() * 0.03,
      2600 + Math.random() * 1800,
      4,
      level * 0.45,
      0.015,
    )
  }

  drag(level: number, pace: number) {
    const bus = this.playing
    if (!bus || !this.scrape) return
    const t = bus.context.currentTime
    aim(this.scrape.gain.gain, level * mixLevels.scrape * damageVoice.drag, t, 0.05)
    aim(this.scrape.filter.frequency, 700 + pace * 45, t, 0.1)
  }

  burst() {
    const bus = this.playing
    if (!bus) return
    const t = bus.context.currentTime
    const level = mixLevels.impact * damageVoice.burst
    this.tone(bus, t, 110, 34, level, 0.11)
    this.noise(bus, t, 900, 0.6, level, 0.07, 'lowpass')
    this.noise(bus, t + 0.005, 2600, 0.8, level * 0.55, 0.05)
    this.noise(bus, t + 0.03, 4800, 0.5, level * 0.35, 0.45, 'highpass')
  }

  glass(strength: number) {
    const bus = this.playing
    if (!bus) return
    const t = bus.context.currentTime
    const level = mixLevels.impact * damageVoice.glass * (0.5 + 0.5 * clamp(strength, 0, 1))
    this.noise(bus, t, 5200, 2.5, level, 0.03, 'bandpass')
    for (let shard = 0; shard < 7; shard++)
      this.noise(
        bus,
        t + 0.02 + shard * 0.025 + Math.random() * 0.03,
        3800 + Math.random() * 4400,
        8,
        level * (0.6 - shard * 0.06),
        0.015 + Math.random() * 0.02,
      )
  }

  update(rim: number, pace: number, flat: number, revolutions: number, leak: number, dt: number) {
    const bus = this.playing
    if (!bus) return
    const t = bus.context.currentTime
    const moving = clamp(pace / 25, 0, 1)
    if (this.grind) {
      aim(this.grind.gain.gain, rim * moving * mixLevels.scrape * damageVoice.grind, t, 0.06)
      aim(this.grind.filter.frequency, 1600 + pace * 70, t, 0.1)
    }
    if (this.hiss) aim(this.hiss.gain.gain, leak * mixLevels.scrape * damageVoice.hiss, t, 0.1)
    if (flat <= 0 || revolutions <= 0) {
      this.flapPhase = 0
      return
    }
    this.flapPhase += revolutions * dt
    if (this.flapPhase >= 1) {
      this.flapPhase -= Math.floor(this.flapPhase)
      const level = mixLevels.impact * damageVoice.flap * flat * (0.35 + 0.65 * moving)
      this.tone(bus, t, 70, 45, level * 0.8, 0.05)
      this.noise(bus, t, 380, 0.9, level * 0.6, 0.035, 'lowpass')
    }
  }

  silence() {
    const bus = this.playing
    if (!bus) return
    const t = bus.context.currentTime
    for (const loop of [this.grind, this.hiss, this.scrape])
      if (loop) aim(loop.gain.gain, 0, t, 0.05)
    this.flapPhase = 0
  }

  private loop(bus: SoundBus, type: BiquadFilterType, band: number, q: number): Loop {
    const source = bus.context.createBufferSource()
    source.buffer = bus.noise
    source.loop = true
    const filter = bus.context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = band
    filter.Q.value = q
    const gain = bus.context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(bus.output)
    source.start()
    return { gain, filter }
  }

  private noise(
    bus: SoundBus,
    t: number,
    band: number,
    q: number,
    peak: number,
    decay: number,
    type: BiquadFilterType = 'bandpass',
  ) {
    const { context } = bus
    const source = context.createBufferSource()
    source.buffer = bus.noise
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = band
    filter.Q.value = q
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak, t + 0.003)
    gain.gain.setTargetAtTime(0, t + 0.003, decay)
    source.connect(filter).connect(gain).connect(bus.output)
    gain.connect(bus.echo)
    source.start(t, Math.random() * 1.5)
    source.stop(t + decay * 7 + 0.05)
  }

  private tone(bus: SoundBus, t: number, from: number, to: number, peak: number, decay: number) {
    const { context } = bus
    const oscillator = context.createOscillator()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(from, t)
    oscillator.frequency.exponentialRampToValueAtTime(to, t + Math.min(0.15, decay))
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak, t + 0.003)
    gain.gain.setTargetAtTime(0, t + 0.003, decay)
    oscillator.connect(gain).connect(bus.output)
    gain.connect(bus.echo)
    oscillator.start(t)
    oscillator.stop(t + decay * 7 + 0.05)
  }
}
