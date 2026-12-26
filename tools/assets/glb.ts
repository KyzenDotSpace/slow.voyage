import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { type Recipe, toAvif } from './avif'

interface Meshopt {
  buffer: number
  byteOffset?: number
  byteLength: number
  byteStride: number
  count: number
  mode: string
  filter?: string
}

export interface View {
  buffer: number
  byteOffset?: number
  byteLength: number
  byteStride?: number
  target?: number
  extensions?: { EXT_meshopt_compression?: Meshopt; KHR_meshopt_compression?: Meshopt }
}

export interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  normalized?: boolean
  min?: number[]
  max?: number[]
}

interface Slot {
  index: number
}

export interface Gltf {
  asset: { version: string; generator?: string; extras?: { packed?: boolean } }
  accessors: Accessor[]
  bufferViews: View[]
  buffers: { byteLength: number; extensions?: object }[]
  extensionsUsed?: string[]
  extensionsRequired?: string[]
  images?: { bufferView: number; mimeType: string }[]
  textures?: { source?: number; extensions?: Record<string, { source: number }> }[]
  materials?: {
    alphaMode?: string
    normalTexture?: Slot
    pbrMetallicRoughness?: { baseColorTexture?: Slot; metallicRoughnessTexture?: Slot }
  }[]
  meshes: {
    primitives: { attributes: Record<string, number>; indices: number }[]
    extras?: { uncut?: number[] }
  }[]
  nodes: { mesh?: number; scale?: number[]; children?: number[] }[]
  animations?: {
    channels: { sampler: number; target: { path: string } }[]
    samplers: { input: number; output: number }[]
  }[]
}

export interface Model {
  gltf: Gltf
  views: Uint8Array[]
}

const older = 'EXT_meshopt_compression'
const packing = 'KHR_meshopt_compression'

function renewed(gltf: Gltf) {
  for (const holder of [...gltf.bufferViews, ...gltf.buffers]) {
    const extensions = holder.extensions as Record<string, unknown> | undefined
    if (!extensions?.[older]) continue
    extensions[packing] = extensions[older]
    delete extensions[older]
  }
  for (const list of [gltf.extensionsUsed, gltf.extensionsRequired]) {
    const at = list?.indexOf(older) ?? -1
    if (at >= 0) list?.splice(at, 1, packing)
  }
  return gltf
}
const aligned = (length: number) => (length + 3) & ~3
const float = 5126
const short = 5122

export async function openModel(bytes: Uint8Array): Promise<Model> {
  await MeshoptDecoder.ready
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = header.getUint32(12, true)
  const gltf = renewed(JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))))
  const start = 28 + length
  const views = gltf.bufferViews.map((view) => {
    const packed = view.extensions?.[packing]
    const from = start + ((packed ?? view).byteOffset ?? 0)
    const held = bytes.slice(from, from + (packed ?? view).byteLength)
    if (!packed) return held
    const plain = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(
      plain,
      packed.count,
      packed.byteStride,
      held,
      packed.mode,
      undefined,
    )
    return plain
  })
  return { gltf, views }
}

export async function closeModel({ gltf, views }: Model) {
  await MeshoptEncoder.ready
  const parts: Uint8Array[] = []
  let offset = 0
  let whole = 0
  for (const [index, view] of gltf.bufferViews.entries()) {
    const plain = views[index] ?? new Uint8Array()
    const packed = view.extensions?.[packing]
    const held = packed
      ? MeshoptEncoder.encodeGltfBuffer(plain, packed.count, packed.byteStride, packed.mode, 1)
      : plain
    if (packed) {
      packed.byteOffset = offset
      packed.byteLength = held.length
      view.byteOffset = whole
      view.byteLength = plain.length
      whole += aligned(plain.length)
    } else {
      view.byteOffset = offset
      view.byteLength = held.length
    }
    const padded = new Uint8Array(aligned(held.length))
    padded.set(held)
    parts.push(padded)
    offset += padded.length
  }
  const main = gltf.buffers[0]
  if (main) main.byteLength = offset
  const fallback = gltf.buffers[1]
  if (fallback) fallback.byteLength = whole
  const text = new TextEncoder().encode(JSON.stringify(gltf))
  const json = new Uint8Array(aligned(text.length)).fill(0x20)
  json.set(text)
  const file = new Uint8Array(28 + json.length + offset)
  const header = new DataView(file.buffer)
  header.setUint32(0, 0x46546c67, true)
  header.setUint32(4, 2, true)
  header.setUint32(8, file.length, true)
  header.setUint32(12, json.length, true)
  header.setUint32(16, 0x4e4f534a, true)
  file.set(json, 20)
  header.setUint32(20 + json.length, offset, true)
  header.setUint32(24 + json.length, 0x004e4942, true)
  let at = 28 + json.length
  for (const part of parts) {
    file.set(part, at)
    at += part.length
  }
  return file
}

function placed({ gltf, views }: Model, index: number) {
  const accessor = gltf.accessors[index]
  const view = accessor && gltf.bufferViews[accessor.bufferView]
  const bytes = accessor && views[accessor.bufferView]
  if (!accessor || !view || !bytes) throw new Error(`Accessor ${index} is missing`)
  const stride = view.extensions?.[packing]?.byteStride ?? view.byteStride ?? 0
  const data = new DataView(bytes.buffer, bytes.byteOffset + (accessor.byteOffset ?? 0))
  return { accessor, data, stride }
}

function accessorsOf(gltf: Gltf, name: string) {
  const found = new Map<number, number>()
  for (const [mesh, { primitives }] of gltf.meshes.entries())
    for (const { attributes } of primitives) {
      const index = attributes[name]
      if (index !== undefined) found.set(index, mesh)
    }
  return found
}

export function meshScale(gltf: Gltf, mesh: number) {
  const sizes = gltf.nodes.flatMap((node) => (node.mesh === mesh ? (node.scale ?? [1]) : []))
  return Math.max(...sizes, 0) || 1
}

export function snapPositions(model: Model, reach: number) {
  for (const [index, mesh] of accessorsOf(model.gltf, 'POSITION')) {
    const { accessor, data, stride } = placed(model, index)
    if (accessor.componentType !== short || !accessor.normalized) continue
    const unit = meshScale(model.gltf, mesh) / 32767
    const allowed = (reach * 2) / Math.sqrt(3) / unit
    if (allowed < 2) continue
    const step = 2 ** Math.floor(Math.log2(allowed))
    for (let axis = 0; axis < 3; axis++) {
      const places = Array.from(
        { length: accessor.count },
        (_, vertex) => vertex * stride + axis * 2,
      )
      const held = places.map((at) => data.getInt16(at, true))
      const least = held.reduce((low, value) => Math.min(low, value), 32767)
      const most = held.reduce((high, value) => Math.max(high, value), -32767)
      for (const [vertex, at] of places.entries()) {
        const value = held[vertex] ?? 0
        const outer = value === least || value === most
        const snapped = outer ? value : Math.round(value / step) * step
        data.setInt16(at, Math.max(least, Math.min(most, snapped)), true)
      }
    }
  }
}

export function levelNormals(model: Model) {
  for (const index of accessorsOf(model.gltf, 'NORMAL').keys()) {
    const { accessor, data, stride } = placed(model, index)
    if (accessor.componentType !== short) throw new Error('Only short normals can be levelled')
    for (let vertex = 0; vertex < accessor.count; vertex++)
      for (let axis = 0; axis < 3; axis++)
        data.setInt16(vertex * stride + axis * 2, axis === 1 ? 32767 : 0, true)
  }
}

export function snapNormals(model: Model, step: number) {
  for (const index of accessorsOf(model.gltf, 'NORMAL').keys()) {
    const { accessor, data, stride } = placed(model, index)
    if (accessor.componentType !== short) throw new Error('Only short normals can be snapped')
    const most = Math.floor(32767 / step) * step
    for (let vertex = 0; vertex < accessor.count; vertex++)
      for (let axis = 0; axis < 3; axis++) {
        const at = vertex * stride + axis * 2
        const snapped = Math.round(data.getInt16(at, true) / step) * step
        data.setInt16(at, Math.max(-most, Math.min(most, snapped)), true)
      }
  }
}

export function snapShades(model: Model, step: number) {
  for (const index of accessorsOf(model.gltf, 'COLOR_0').keys()) {
    const { accessor, data, stride } = placed(model, index)
    if (accessor.componentType !== 5121) continue
    for (let vertex = 0; vertex < accessor.count; vertex++)
      for (let channel = 0; channel < 3; channel++) {
        const at = vertex * stride + channel
        data.setUint8(at, Math.min(255, Math.round(data.getUint8(at) / step) * step))
      }
  }
}

export function shortenTurns(model: Model) {
  const { gltf, views } = model
  const turning = new Set<number>()
  const other = new Set<number>()
  for (const { channels, samplers } of gltf.animations ?? [])
    for (const { sampler, target } of channels) {
      const { output } = samplers[sampler] ?? { output: -1 }
      ;(target.path === 'rotation' ? turning : other).add(output)
    }
  const byView = new Map<number, [number, Accessor][]>()
  for (const [index, accessor] of gltf.accessors.entries()) {
    const held = byView.get(accessor.bufferView) ?? []
    held.push([index, accessor])
    byView.set(accessor.bufferView, held)
  }
  for (const [view, held] of byView) {
    const packed = gltf.bufferViews[view]?.extensions?.[packing]
    const bytes = views[view]
    const turns = held.every(
      ([index, { componentType, type }]) =>
        turning.has(index) && !other.has(index) && componentType === float && type === 'VEC4',
    )
    if (!turns || !packed || !bytes || packed.byteStride !== 16 || packed.filter) continue
    const long = new DataView(bytes.buffer, bytes.byteOffset)
    const brief = new DataView(new ArrayBuffer(packed.count * 8))
    for (let value = 0; value < packed.count * 4; value++)
      brief.setInt16(value * 2, Math.round(long.getFloat32(value * 4, true) * 32767), true)
    views[view] = new Uint8Array(brief.buffer)
    packed.byteStride = 8
    const plain = gltf.bufferViews[view]
    if (plain?.byteStride) plain.byteStride = 8
    for (const [, accessor] of held) {
      accessor.byteOffset = (accessor.byteOffset ?? 0) / 2
      accessor.componentType = short
      accessor.normalized = true
      delete accessor.min
      delete accessor.max
    }
  }
}

export async function repaint(
  model: Model,
  recipes: { colour: Recipe; cutout: Recipe; normal: Recipe },
) {
  const { gltf, views } = model
  const [from, to] = ['EXT_texture_webp', 'EXT_texture_avif']
  if (!gltf.extensionsUsed?.includes(from)) return
  const pictureOf = (slot?: Slot) => slot && gltf.textures?.[slot.index]?.extensions?.[from]?.source
  const recipeFor = (picture: number) => {
    const materials = gltf.materials ?? []
    if (materials.some(({ normalTexture }) => pictureOf(normalTexture) === picture))
      return recipes.normal
    const shown = materials.filter(
      ({ pbrMetallicRoughness }) => pictureOf(pbrMetallicRoughness?.baseColorTexture) === picture,
    )
    if (!shown.some(({ alphaMode }) => alphaMode)) return recipes.colour
    return shown.every(({ alphaMode }) => alphaMode)
      ? recipes.cutout
      : { ...recipes.cutout, fill: false }
  }
  await Promise.all(
    (gltf.images ?? []).map(async (image, index) => {
      const bytes = views[image.bufferView]
      if (!bytes) return
      views[image.bufferView] = await toAvif(bytes, recipeFor(index))
      image.mimeType = 'image/avif'
    }),
  )
  for (const texture of gltf.textures ?? []) {
    const held = texture.extensions?.[from]
    if (held) texture.extensions = { [to]: held }
  }
  const renamed = (names?: string[]) => names?.map((name) => (name === from ? to : name))
  gltf.extensionsUsed = renamed(gltf.extensionsUsed)
  if (gltf.extensionsRequired) gltf.extensionsRequired = renamed(gltf.extensionsRequired)
}
