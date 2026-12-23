import { afterAll, beforeAll, expect, mock, test } from 'bun:test'
import { aim, aimLayout, strayed } from './audio-aim'
import { neutralInput } from './controls'
import { CarPhysics } from './physics'
import { defaults, World } from './world'

mock.module('./sound-worklet.ts?worker&url', () => ({ default: 'worklet.js' }))

const counts = { aims: 0, values: 0, nodes: 0, strays: 0 }
class FakeParam {
  private held = 0
  get value() {
    return this.held
  }
  set value(next: number) {
    if (!Number.isFinite(next)) counts.strays++
    this.held = next
    counts.values++
  }
  setTargetAtTime(target: number) {
    if (!Number.isFinite(target)) counts.strays++
    this.held = target
    counts.aims++
  }
  setValueAtTime(next: number) {
    if (!Number.isFinite(next)) counts.strays++
  }
  linearRampToValueAtTime(next: number) {
    if (!Number.isFinite(next)) counts.strays++
  }
  exponentialRampToValueAtTime(next: number) {
    if (!Number.isFinite(next)) counts.strays++
  }
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new FakeParam()
  frequency = new FakeParam()
  Q = new FakeParam()
  detune = new FakeParam()
  pan = new FakeParam()
  delayTime = new FakeParam()
  threshold = new FakeParam()
  knee = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
  private kept = new Map<string, FakeParam>()
  parameters = {
    get: (name: string) => {
      const param = this.kept.get(name) ?? new FakeParam()
      this.kept.set(name, param)
      return param
    },
  }
  constructor() {
    counts.nodes++
  }
  connect(target: unknown) {
    return target
  }
  disconnect() {}
  start() {}
  stop() {}
}
class FakeContext {
  currentTime = 0
  sampleRate = 8000
  suspended = false
  destination = {}
  audioWorklet = { addModule: async () => {} }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
  suspend = async () => {
    this.suspended = true
  }
  resume = async () => {
    this.suspended = false
  }
}
for (const kind of [
  'Gain',
  'BiquadFilter',
  'WaveShaper',
  'DynamicsCompressor',
  'Convolver',
  'BufferSource',
  'Oscillator',
  'Delay',
  'StereoPanner',
  'ChannelSplitter',
  'ChannelMerger',
])
  Object.assign(FakeContext.prototype, { [`create${kind}`]: () => new FakeNode() })

const real = {
  AudioContext: globalThis.AudioContext,
  AudioWorkletNode: globalThis.AudioWorkletNode,
}
beforeAll(() => {
  Object.assign(globalThis, { AudioContext: FakeContext, AudioWorkletNode: FakeNode })
})
afterAll(() => {
  Object.assign(globalThis, real)
})

async function drive(volume: number) {
  const { DriveAudio } = await import('./audio')
  const settings = { ...defaults, volume }
  const car = new CarPhysics(new World(settings))
  const audio = new DriveAudio()
  const context = new FakeContext()
  audio.start(volume, context as unknown as AudioContext)
  await audio.ready
  const passing = [
    { id: 1, distance: 40, closing: 8, speed: 22, pitch: 1, load: 0.4, pan: -0.3 },
  ] as unknown as Parameters<typeof audio.traffic>[0]
  const step = 1 / 60
  const run = (seconds: number, paused = false) => {
    Object.assign(counts, { aims: 0, values: 0, nodes: 0, strays: 0 })
    for (let frame = 0; frame < seconds * 60; frame++) {
      context.currentTime += step
      const input = { ...neutralInput, throttle: 0.6 }
      car.update(step, input, settings)
      audio.update(car, input, settings, paused, step)
      audio.traffic(passing)
    }
    return { ...counts }
  }
  return { audio, car, context, settings, run }
}

test('a value is sent only once it has moved far enough to hear, and zero always arrives', () => {
  const param = new FakeParam()
  const send = (target: number) => {
    counts.aims = 0
    aim(param as unknown as AudioParam, target, 0, 0.1)
    return counts.aims
  }
  expect([0.5, 0.5, 0.5005, 0.502, 0, 0, 0.00005].map(send)).toEqual([1, 0, 0, 1, 1, 0, 0])
  expect(strayed(1000, 1001)).toBe(false)
  expect(strayed(1000, 1003)).toBe(true)
  expect(strayed(0.00005, 0)).toBe(true)
})

test('a value that is not a number never reaches the sound, and the next real one does', () => {
  const param = new FakeParam()
  const send = (target: number) => {
    counts.aims = 0
    aim(param as unknown as AudioParam, target, 0, 0.1)
    return counts.aims
  }
  expect(
    [0.4, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.6].map(send),
  ).toEqual([1, 0, 0, 0, 1])
  expect(param.value).toBe(0.6)
})

test('driving sends sound levels at most 20 times a second', async () => {
  const { run } = await drive(0.6)
  run(2)
  const seconds = 10
  const { aims } = run(seconds)
  const params = 45
  console.log('AIMS PER SECOND', aims / seconds, 'VALUES PER SECOND', counts.values / seconds)
  expect(aims).toBeGreaterThan(0)
  expect(aims).toBeLessThan((seconds / aimLayout.every) * params * 0.5)
})

test('nothing is sent and nothing is played while muted, and the sound comes back', async () => {
  const { audio, context, settings, run } = await drive(0)
  run(2)
  expect(context.suspended).toBe(true)
  expect(run(5)).toEqual({ aims: 0, values: 0, nodes: 0, strays: 0 })
  audio.relay(true)
  audio.thud(3, 1)
  expect(audio.bus).toBeNull()
  expect(counts.nodes).toBe(0)
  settings.volume = 0.6
  const back = run(1)
  expect(context.suspended).toBe(false)
  expect(back.aims).toBeGreaterThan(0)
  expect(back.values).toBeGreaterThan(0)
})

test('a car whose numbers have gone bad sends nothing to the sound', async () => {
  const { audio, car, context, settings } = await drive(0.6)
  const input = { ...neutralInput, throttle: 0.6 }
  for (let frame = 0; frame < 120; frame++) {
    context.currentTime += 1 / 60
    car.update(1 / 60, input, settings)
    audio.update(car, input, settings, false, 1 / 60)
  }
  for (const key of ['x', 'y', 's', 'speed', 'lateralSpeed', 'yaw'] as const) car[key] = Number.NaN
  counts.strays = 0
  for (let frame = 0; frame < 120; frame++) {
    context.currentTime += 1 / 60
    audio.update(car, input, settings, false, 1 / 60)
  }
  expect(counts.strays).toBe(0)
})

test('a reverb whose space is silent is unplugged, and the open-air one keeps playing', async () => {
  const { audio, run } = await drive(0.6)
  run(3)
  const linked = Reflect.get(Reflect.get(audio, 'rig'), 'linked') as Record<string, boolean>
  expect(linked.bore).toBe(false)
  expect(linked.open).toBe(true)
})
