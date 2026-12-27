import { aim } from './audio-aim'
import { boostVoice, doppler, hornVoices, mixLevels } from './sound-design'
import { clamp, type Vehicle } from './world'

export interface FriendCall {
  id: number
  vehicle: Vehicle
  distance: number
  closing: number
  pan: number
  horn: boolean
  boosting: number
  skid: number
}

export const friendMix = {
  voices: 2,
  horn: { level: 1.6, reach: 38 },
  boost: { level: 1.5, reach: 16 },
  skid: { level: 0.42, reach: 18, bands: [930, 1480], sharp: 14 },
  air: 260,
  echo: 0.4,
  heard: 420,
} as const

export function carries(distance: number, reach: number) {
  const share = Math.max(0, distance) / reach
  return distance > friendMix.heard ? 0 : 1 / (1 + share * share)
}

export const sounding = (call: FriendCall) =>
  call.distance <= friendMix.heard && (call.horn || call.boosting > 0 || call.skid > 0.05)

interface Channel {
  id: number
  horn: GainNode
  notes: OscillatorNode[]
  hiss: GainNode
  hissBand: BiquadFilterNode
  whine: GainNode
  tone: OscillatorNode
  skid: GainNode
  skidBands: BiquadFilterNode[]
  air: BiquadFilterNode
  place: StereoPannerNode
}

export class FriendVoices {
  private readonly channels: Channel[]

  constructor(
    private readonly context: BaseAudioContext,
    noise: AudioBuffer,
    output: AudioNode,
    echo: AudioNode,
  ) {
    this.channels = Array.from({ length: friendMix.voices }, () =>
      this.channel(noise, output, echo),
    )
  }

  update(calls: readonly FriendCall[]) {
    const t = this.context.currentTime
    const free = new Set(this.channels)
    const take = (channel: Channel | undefined, call: FriendCall) => {
      if (!channel) return false
      free.delete(channel)
      channel.id = call.id
      this.drive(channel, call, t)
      return true
    }
    const pending = calls.filter(
      (call) =>
        !take(
          [...free].find((channel) => channel.id === call.id),
          call,
        ),
    )
    for (const call of pending) take([...free][0], call)
    for (const channel of free) {
      channel.id = -1
      for (const gain of [channel.horn, channel.hiss, channel.whine, channel.skid])
        aim(gain.gain, 0, t, 0.05)
    }
  }

  private drive(channel: Channel, call: FriendCall, t: number) {
    const shift = doppler(call.closing)
    const { horn, boost, skid } = friendMix
    const jet = boostVoice(call.boosting, 1)
    const push = call.boosting > 0 ? boost.level * carries(call.distance, boost.reach) : 0
    aim(
      channel.horn.gain,
      call.horn ? mixLevels.horn * horn.level * carries(call.distance, horn.reach) : 0,
      t,
      0.02,
    )
    for (const [index, note] of channel.notes.entries())
      aim(note.frequency, (hornVoices[call.vehicle][index >> 1] ?? 440) * shift, t, 0.03)
    aim(channel.hiss.gain, push * jet.hiss * mixLevels.boost, t, 0.08)
    aim(channel.hissBand.frequency, jet.band * shift, t, 0.1)
    aim(channel.whine.gain, push * jet.whine * mixLevels.boostWhine, t, 0.08)
    aim(channel.tone.frequency, jet.pitch * shift, t, 0.1)
    aim(channel.skid.gain, call.skid * skid.level * carries(call.distance, skid.reach), t, 0.05)
    for (const [index, band] of channel.skidBands.entries())
      aim(band.frequency, (skid.bands[index] ?? 1000) * shift, t, 0.05)
    aim(
      channel.air.frequency,
      clamp(20000 * Math.exp(-call.distance / friendMix.air), 900, 20000),
      t,
      0.05,
    )
    aim(channel.place.pan, call.pan, t, 0.05)
  }

  private channel(noise: AudioBuffer, output: AudioNode, echo: AudioNode): Channel {
    const { context } = this
    const air = context.createBiquadFilter()
    air.type = 'lowpass'
    const place = context.createStereoPanner()
    const send = context.createGain()
    send.gain.value = friendMix.echo
    air.connect(place).connect(output)
    place.connect(send).connect(echo)
    const silent = () => {
      const gain = context.createGain()
      gain.gain.value = 0
      gain.connect(air)
      return gain
    }
    const softened = (frequency: number, target: AudioNode) => {
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = frequency
      filter.connect(target)
      return filter
    }
    const saw = (target: AudioNode, detune = 0) => {
      const voice = context.createOscillator()
      voice.type = 'sawtooth'
      voice.detune.value = detune
      voice.connect(target)
      voice.start()
      return voice
    }
    const rush = context.createBufferSource()
    rush.buffer = noise
    rush.loop = true
    rush.start(0, Math.random() * 1.5)
    const band = (q: number, target: AudioNode) => {
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = q
      rush.connect(filter).connect(target)
      return filter
    }
    const horn = silent()
    const bell = softened(3600, horn)
    const notes = [-4, 5, -1, 8].map((detune) => saw(bell, detune))
    const hiss = silent()
    const whine = silent()
    const skid = silent()
    return {
      id: -1,
      horn,
      notes,
      hiss,
      hissBand: band(0.9, hiss),
      whine,
      tone: saw(softened(3400, whine)),
      skid,
      skidBands: friendMix.skid.bands.map(() => band(friendMix.skid.sharp, skid)),
      air,
      place,
    }
  }
}
