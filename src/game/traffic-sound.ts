import { doppler } from './sound-design'
import { clamp } from './world'

export interface TrafficVoice {
  id: number
  distance: number
  closing: number
  pan: number
  speed: number
  pitch: number
  load: number
}

export const trafficMix = {
  engine: 0.045,
  tyres: 0.11,
  wind: 0.035,
  reach: 14,
  air: 120,
  echo: 0.35,
  cruise: 25,
  idle: 26,
  rise: 1.7,
  settle: 0.06,
}

export function trafficLoudness(distance: number, speed: number) {
  const reach = Math.max(0, distance) / trafficMix.reach
  const near = 1 / (1 + reach * reach)
  const pace = clamp(speed / trafficMix.cruise, 0, 1.6)
  return {
    engine: trafficMix.engine * near * (0.45 + 0.55 * pace),
    tyres: trafficMix.tyres * near * pace ** 1.5,
    wind: trafficMix.wind * near * pace ** 3,
  }
}

export function trafficTone(voice: TrafficVoice) {
  const shift = doppler(voice.closing)
  const firing = (trafficMix.idle + voice.speed * trafficMix.rise) * voice.pitch
  return {
    firing: firing * shift,
    tyreBand: (520 + voice.speed * 22) * shift,
    windBand: (1800 + voice.speed * 40) * shift,
    air: clamp(20000 * Math.exp(-voice.distance / trafficMix.air), 700, 20000),
    shift,
  }
}

interface Channel {
  id: number
  firing: OscillatorNode
  overtone: OscillatorNode
  engine: GainNode
  tyreBand: BiquadFilterNode
  tyres: GainNode
  windBand: BiquadFilterNode
  wind: GainNode
  air: BiquadFilterNode
  place: StereoPannerNode
}

export class TrafficVoices {
  private channels: Channel[]

  constructor(
    private context: BaseAudioContext,
    noise: AudioBuffer,
    output: AudioNode,
    echo: AudioNode,
    count: number,
  ) {
    this.channels = Array.from({ length: count }, () => {
      const air = context.createBiquadFilter()
      air.type = 'lowpass'
      air.frequency.value = 20000
      const place = context.createStereoPanner()
      const send = context.createGain()
      send.gain.value = trafficMix.echo
      air.connect(place)
      place.connect(output)
      place.connect(send).connect(echo)
      const engine = context.createGain()
      engine.gain.value = 0
      const body = context.createBiquadFilter()
      body.type = 'lowpass'
      body.frequency.value = 900
      body.Q.value = 0.7
      engine.connect(body).connect(air)
      const firing = context.createOscillator()
      firing.type = 'sawtooth'
      const overtone = context.createOscillator()
      overtone.type = 'square'
      const half = context.createGain()
      half.gain.value = 0.35
      firing.connect(engine)
      overtone.connect(half).connect(engine)
      const noisy = (type: BiquadFilterType, q: number) => {
        const source = context.createBufferSource()
        source.buffer = noise
        source.loop = true
        const band = context.createBiquadFilter()
        band.type = type
        band.Q.value = q
        const gain = context.createGain()
        gain.gain.value = 0
        source.connect(band).connect(gain).connect(air)
        source.start(0, Math.random() * 1.5)
        return { band, gain }
      }
      const tyres = noisy('bandpass', 0.7)
      const wind = noisy('bandpass', 0.5)
      firing.start()
      overtone.start()
      return {
        id: -1,
        firing,
        overtone,
        engine,
        tyreBand: tyres.band,
        tyres: tyres.gain,
        windBand: wind.band,
        wind: wind.gain,
        air,
        place,
      }
    })
  }

  update(voices: readonly TrafficVoice[]) {
    const t = this.context.currentTime
    const settle = trafficMix.settle
    const claimed = new Set<Channel>()
    const pending: TrafficVoice[] = []
    for (const voice of voices) {
      const channel = this.channels.find((item) => item.id === voice.id && !claimed.has(item))
      if (channel) {
        claimed.add(channel)
        this.drive(channel, voice, t, settle)
      } else pending.push(voice)
    }
    for (const voice of pending) {
      const channel = this.channels.find((item) => !claimed.has(item))
      if (!channel) break
      claimed.add(channel)
      channel.id = voice.id
      this.drive(channel, voice, t, settle * 3)
    }
    for (const channel of this.channels) {
      if (claimed.has(channel)) continue
      channel.id = -1
      channel.engine.gain.setTargetAtTime(0, t, settle * 2)
      channel.tyres.gain.setTargetAtTime(0, t, settle * 2)
      channel.wind.gain.setTargetAtTime(0, t, settle * 2)
    }
  }

  private drive(channel: Channel, voice: TrafficVoice, t: number, settle: number) {
    const tone = trafficTone(voice)
    const level = trafficLoudness(voice.distance, voice.speed)
    const strain = 0.75 + 0.25 * clamp(voice.load, 0, 1)
    channel.firing.frequency.setTargetAtTime(tone.firing, t, settle)
    channel.overtone.frequency.setTargetAtTime(tone.firing * 2.01, t, settle)
    channel.engine.gain.setTargetAtTime(level.engine * strain, t, settle)
    channel.tyreBand.frequency.setTargetAtTime(tone.tyreBand, t, settle)
    channel.tyres.gain.setTargetAtTime(level.tyres, t, settle)
    channel.windBand.frequency.setTargetAtTime(tone.windBand, t, settle)
    channel.wind.gain.setTargetAtTime(level.wind, t, settle)
    channel.air.frequency.setTargetAtTime(tone.air, t, settle)
    channel.place.pan.setTargetAtTime(voice.pan, t, settle)
  }
}
