import type { WebGLRenderer } from 'three'

const planned = Symbol('planned')
const sentIn = Symbol('sent')
const writtenAs = Symbol('written')
const fieldsOf = Symbol('fields')

type Value = { value: unknown; needsUpdate?: boolean }
type Values = Record<string, Value>
type Slot = {
  id: string
  size?: number
  seq?: Slot[]
  setValue(gl: unknown, value: unknown, textures: unknown): void
  [sentIn]?: Sent
  [writtenAs]?: number
  [fieldsOf]?: Field[]
}
type Lamps = Record<string, unknown>[]
interface Field {
  slot: Slot
  reading: Reading
}
interface Reading {
  lamp: number
  name: string
  numbers: Float64Array
  value: unknown
  edition: number
}
interface Readings {
  pass: number
  from: unknown
  known: Map<string, Reading>
}
type Slots = Slot[] & { [planned]?: Plan }
type Lists = { slots: Slot[]; list: Slot[] }[]
type Uploader = {
  upload(gl: unknown, slots: Slot[], values: Values, textures: unknown): void
  seqWithValue(slots: Slot[], values: Values): Slot[]
}
type Sent = { pass: number }
type Block = { toArray(into: Float32Array | Float64Array, at: number): unknown }
type Flat = { pass: number; from: unknown; numbers: Float32Array; edition: number }
type Plan = { rest: Slot[]; lights: Slot[]; sent: Sent | null }

export const lightUniforms: ReadonlySet<string> = new Set([
  'ambientLightColor',
  'lightProbe',
  'sunLights',
  'sunLightShadows',
  'sunShadowMatrix',
  'sunShadowCascade',
  'directionalLights',
  'directionalLightShadows',
  'directionalShadowMatrix',
  'spotLights',
  'spotLightShadows',
  'spotLightMatrix',
  'pointLights',
  'pointLightShadows',
  'pointShadowMatrix',
  'rectAreaLights',
  'hemisphereLights',
])

const blockSizes: Record<string, number | undefined> = {
  lightProbe: 3,
  sunShadowMatrix: 16,
  directionalShadowMatrix: 16,
  spotLightMatrix: 16,
  pointShadowMatrix: 16,
}

const fresh = new Float32Array(16)
const parts = new Float64Array(4)

export class LightUploads {
  private pass = 0
  private lists = new WeakMap<Values, Lists>()
  private flats = new Map<string, Flat>()
  private readings = new Map<string, Readings>()
  private edition = 0

  begin() {
    this.pass++
  }

  private plan(slots: Slots) {
    const rest: Slot[] = []
    const lights: Slot[] = []
    for (const slot of slots) (lightUniforms.has(slot.id) ? lights : rest).push(slot)
    let sent: Sent | null = null
    const first = lights[0]
    if (first) {
      sent = first[sentIn] ?? { pass: -1 }
      first[sentIn] = sent
    }
    const plan = { rest, lights, sent }
    slots[planned] = plan
    return plan
  }

  listed(slots: Slot[], values: Values) {
    let known = this.lists.get(values)
    if (!known) {
      known = []
      this.lists.set(values, known)
    }
    for (const entry of known) if (entry.slots === slots) return entry.list
    const list = slots.filter((slot) => slot.id in values)
    known.push({ slots, list })
    return list
  }

  private flat(id: string, blocks: Block[], size: number) {
    let flat = this.flats.get(id)
    if (!flat || flat.numbers.length !== blocks.length * size) {
      flat = { pass: -1, from: null, numbers: new Float32Array(blocks.length * size), edition: 0 }
      this.flats.set(id, flat)
    }
    if (flat.pass === this.pass && flat.from === blocks) return flat
    flat.pass = this.pass
    flat.from = blocks
    let changed = flat.edition === 0
    for (let index = 0; index < blocks.length; index++) {
      ;(blocks[index] as Block).toArray(fresh, 0)
      for (let part = 0; part < size; part++) {
        const at = index * size + part
        const value = fresh[part] as number
        if (flat.numbers[at] === value) continue
        flat.numbers[at] = value
        changed = true
      }
    }
    if (changed) flat.edition = ++this.edition
    return flat
  }

  private readingsOf(id: string) {
    let readings = this.readings.get(id)
    if (!readings) {
      readings = { pass: -1, from: null, known: new Map() }
      this.readings.set(id, readings)
    }
    return readings
  }

  private fields(slot: Slot, lamps: Slot[], readings: Readings) {
    const fields: Field[] = []
    for (const lamp of lamps)
      for (const part of lamp.seq ?? []) {
        const key = `${lamp.id}.${part.id}`
        let reading = readings.known.get(key)
        if (!reading) {
          reading = {
            lamp: Number(lamp.id),
            name: part.id,
            numbers: new Float64Array(4).fill(Number.NaN),
            value: undefined,
            edition: 0,
          }
          readings.known.set(key, reading)
          readings.pass = -1
        }
        fields.push({ slot: part, reading })
      }
    slot[fieldsOf] = fields
    return fields
  }

  private read(readings: Readings, lamps: Lamps) {
    readings.pass = this.pass
    readings.from = lamps
    for (const reading of readings.known.values()) {
      const value = lamps[reading.lamp]?.[reading.name]
      reading.value = value
      const { numbers } = reading
      parts.fill(0)
      if (typeof value === 'number') parts[0] = value
      else if (value) (value as Block).toArray(parts, 0)
      let same = true
      for (let part = 0; part < 4; part++) {
        if (numbers[part] === parts[part]) continue
        numbers[part] = parts[part] as number
        same = false
      }
      if (!same) reading.edition = ++this.edition
    }
  }

  private write(gl: unknown, slot: Slot, seq: Slot[], lamps: Lamps, textures: unknown) {
    const readings = this.readingsOf(slot.id)
    const fields = slot[fieldsOf] ?? this.fields(slot, seq, readings)
    if (readings.pass !== this.pass || readings.from !== lamps) this.read(readings, lamps)
    for (const { slot: part, reading } of fields) {
      if (part[writtenAs] === reading.edition || reading.value === undefined) continue
      part[writtenAs] = reading.edition
      part.setValue(gl, reading.value, textures)
    }
  }

  private forget(slot: Slot) {
    slot[writtenAs] = undefined
    for (const { slot: part } of slot[fieldsOf] ?? []) part[writtenAs] = undefined
  }

  upload(gl: unknown, slots: Slots, values: Values, textures: unknown) {
    const { rest, lights, sent } = slots[planned] ?? this.plan(slots)
    for (const slot of rest) {
      const entry = values[slot.id] as Value
      if (entry.needsUpdate !== false) slot.setValue(gl, entry.value, textures)
    }
    if (!sent) return
    const due = values.ambientLightColor?.needsUpdate
    if (due !== undefined) {
      if (sent.pass === this.pass) return
      if (due) sent.pass = this.pass
    } else {
      sent.pass = -1
      for (const slot of lights) {
        const entry = values[slot.id] as Value
        this.forget(slot)
        if (entry.needsUpdate !== false) slot.setValue(gl, entry.value, textures)
      }
      return
    }
    for (const slot of lights) {
      const entry = values[slot.id] as Value
      if (entry.needsUpdate === false) continue
      if (slot.seq) {
        this.write(gl, slot, slot.seq, entry.value as Lamps, textures)
        continue
      }
      const size = blockSizes[slot.id]
      const blocks = entry.value as Block[]
      if (!size || slot.size !== blocks.length || typeof blocks[0]?.toArray !== 'function') {
        slot[writtenAs] = undefined
        slot.setValue(gl, entry.value, textures)
        continue
      }
      const { numbers, edition } = this.flat(slot.id, blocks, size)
      if (Number.isNaN(numbers[0])) continue
      if (slot[writtenAs] === edition) continue
      slot[writtenAs] = edition
      slot.setValue(gl, numbers, textures)
    }
  }
}

const uploads = new LightUploads()

export function shareLightUniforms(renderer: WebGLRenderer) {
  const draw = renderer.render.bind(renderer)
  let watching = true
  const adopt = () => {
    for (const program of renderer.info.programs ?? []) {
      if (!(program as unknown as { isReady(): boolean }).isReady()) continue
      const uploader = program.getUniforms().constructor as unknown as Uploader
      uploader.upload = (gl, slots, values, textures) => uploads.upload(gl, slots, values, textures)
      uploader.seqWithValue = (slots, values) => uploads.listed(slots, values)
      watching = false
      return
    }
  }
  renderer.render = (scene, camera) => {
    if (watching) adopt()
    uploads.begin()
    draw(scene, camera)
    uploads.begin()
  }
}
