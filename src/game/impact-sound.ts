import { Biquad, limit, Noise, Ringer } from './dsp'
import type {
  ImpactCreak,
  ImpactGrains,
  ImpactMode,
  ImpactNoise,
  ImpactThump,
  ImpactVoice,
} from './sound-design'

const turn = Math.PI * 2

function thump(out: Float32Array, rate: number, layer: ImpactThump) {
  const start = Math.round(layer.at * rate)
  const end = Math.min(out.length, start + Math.ceil(layer.decay * 7 * rate))
  const attack = 0.002 * rate
  const fade = Math.exp(-1 / (layer.decay * rate))
  const settle = Math.exp(-1 / (layer.glide * rate))
  let frequency = layer.from
  let phase = 0
  let envelope = 1
  for (let i = start, n = 0; i < end; i++, n++) {
    phase += frequency / rate
    if (phase >= 1) phase -= 1
    frequency = layer.to + (frequency - layer.to) * settle
    const rise = n < attack ? n / attack : 1
    out[i] = (out[i] as number) + Math.sin(phase * turn) * envelope * rise * layer.gain
    envelope *= fade
  }
}

function mode(out: Float32Array, rate: number, layer: ImpactMode) {
  const start = Math.round(layer.at * rate)
  const end = Math.min(out.length, start + Math.ceil(layer.decay * 7 * rate))
  const attack = 0.001 * rate
  const fade = Math.exp(-1 / (layer.decay * rate))
  const step = (limit(layer.frequency, 20, rate * 0.45) / rate) * turn
  let envelope = 1
  for (let i = start, n = 0; i < end; i++, n++) {
    const rise = n < attack ? n / attack : 1
    out[i] = (out[i] as number) + Math.sin(n * step) * envelope * rise * layer.gain
    envelope *= fade
  }
}

function spread(rate: number, kind: ImpactNoise['filter'], band: number, q: number) {
  const nyquist = rate / 2
  const width =
    kind === 'lowpass'
      ? band * 1.1
      : kind === 'highpass'
        ? nyquist - band
        : (band / Math.max(0.2, q)) * 1.57
  return 1 / Math.sqrt(limit(width, 20, nyquist) / nyquist / 3)
}

function filtered(rate: number, kind: ImpactNoise['filter'], band: number, q: number) {
  const filter = new Biquad(rate)
  if (kind === 'lowpass') return filter.lowpass(band, q)
  if (kind === 'highpass') return filter.highpass(band, q)
  return filter.bandpass(band, q)
}

function noise(out: Float32Array, rate: number, layer: ImpactNoise, source: Noise) {
  const start = Math.round(layer.at * rate)
  const attack = Math.max(1, layer.attack * rate)
  const hold = layer.hold * rate
  const end = Math.min(out.length, Math.ceil(start + attack + hold + layer.decay * 7 * rate))
  const fade = Math.exp(-1 / (layer.decay * rate))
  const filter = filtered(rate, layer.filter, layer.band, layer.q)
  const lilt = 1 - Math.exp(-1 / (0.012 * rate))
  const scale = spread(rate, layer.filter, layer.band, layer.q)
  let envelope = 1
  let drift = 0
  for (let i = start, n = 0; i < end; i++, n++) {
    const white = source.next()
    let shape = n < attack ? n / attack : 1
    if (n >= attack + hold) {
      shape = envelope
      envelope *= fade
    }
    if (layer.flutter > 0) {
      drift += (source.next() - drift) * lilt
      shape *= 1 - layer.flutter + layer.flutter * Math.min(1.6, Math.abs(drift) * 7)
    }
    out[i] = (out[i] as number) + filter.run(white) * shape * layer.gain * scale
  }
}

function grains(out: Float32Array, rate: number, layer: ImpactGrains, source: Noise) {
  const length = Math.ceil(layer.decay * 7 * rate)
  for (let grain = 0; grain < layer.count; grain++) {
    const when = layer.at + layer.span * source.unit() ** 1.6
    const start = Math.round(when * rate)
    const end = Math.min(out.length, start + length)
    if (start >= end) continue
    const band = layer.band * (1 + layer.spread * (source.unit() * 2 - 1))
    const force = layer.gain * (0.35 + 0.65 * source.unit())
    if (layer.ring) {
      const ringer = new Ringer(rate)
      ringer.strike(band, layer.decay, force)
      for (let i = start; i < end; i++) out[i] = (out[i] as number) + ringer.run()
      continue
    }
    const filter = new Biquad(rate).bandpass(band, layer.q)
    const scale = spread(rate, 'bandpass', band, layer.q)
    const fade = Math.exp(-1 / (layer.decay * rate))
    let envelope = 1
    for (let i = start; i < end; i++) {
      out[i] = (out[i] as number) + filter.run(source.next()) * envelope * force * scale
      envelope *= fade
    }
  }
}

function creak(out: Float32Array, rate: number, layer: ImpactCreak, source: Noise) {
  const start = Math.round(layer.at * rate)
  const span = (layer.hold + layer.decay * 6) * rate
  const end = Math.min(out.length, Math.ceil(start + span))
  const hold = layer.hold * rate
  const fade = Math.exp(-1 / (layer.decay * rate))
  const filter = new Biquad(rate).bandpass(layer.band, 3)
  const body = new Biquad(rate).bandpass(layer.band * 2.3, 4)
  let phase = 0
  let envelope = 1
  for (let i = start, n = 0; i < end; i++, n++) {
    const share = Math.min(1, n / span)
    const pace = (layer.from + (layer.to - layer.from) * share) * (1 + 0.15 * source.next())
    phase += pace / rate
    let pulse = 0
    if (phase >= 1) {
      phase -= 1
      pulse = 1
    }
    if (n >= hold) envelope *= fade
    const rise = Math.min(1, n / (0.004 * rate))
    out[i] =
      (out[i] as number) +
      (filter.run(pulse) * 6 + body.run(pulse) * 3) * envelope * rise * layer.gain
  }
}

export function renderImpact(voice: ImpactVoice, rate: number, seed: number) {
  const out = new Float32Array(Math.ceil(voice.length * rate))
  const source = new Noise(Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995)
  for (const layer of voice.layers) {
    if (layer.kind === 'thump') thump(out, rate, layer)
    else if (layer.kind === 'mode') mode(out, rate, layer)
    else if (layer.kind === 'noise') noise(out, rate, layer, source)
    else if (layer.kind === 'grains') grains(out, rate, layer, source)
    else creak(out, rate, layer, source)
  }
  const tail = Math.min(out.length, Math.round(0.03 * rate))
  for (let i = 0; i < out.length; i++) {
    const left = out.length - i
    const close = left < tail ? left / tail : 1
    out[i] = Math.tanh(out[i] as number) * close
  }
  return out
}
