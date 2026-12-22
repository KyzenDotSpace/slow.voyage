import { MeshoptSimplifier } from 'meshoptimizer'

interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  normalized?: boolean
}

interface Primitive {
  attributes: Record<string, number>
  indices: number
  material: number
}

const kept = new Set(['seam'])
const weights = { NORMAL: 0.006, COLOR_0: 0.006 }
const [source = '', target = '', tolerance = '0.0001'] = process.argv.slice(2)
const file = Buffer.from(await Bun.file(source).arrayBuffer())
const jsonLength = file.readUInt32LE(12)
const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength))
const binary = 28 + jsonLength
const widths: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

const readers = {
  5121: { size: 1, read: (at: number) => file.readUInt8(at), full: 255 },
  5123: { size: 2, read: (at: number) => file.readUInt16LE(at), full: 65535 },
  5125: { size: 4, read: (at: number) => file.readUInt32LE(at), full: 1 },
  5126: { size: 4, read: (at: number) => file.readFloatLE(at), full: 1 },
} as const

function place(accessor: Accessor) {
  const view = gltf.bufferViews[accessor.bufferView]
  const { size, read, full } = readers[accessor.componentType as keyof typeof readers]
  const width = widths[accessor.type] ?? 1
  const start = binary + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  return { start, size, width, read, full, stride: view.byteStride ?? size * width }
}

function values(index: number, width: number) {
  const accessor: Accessor = gltf.accessors[index]
  const { start, stride, size, read, full } = place(accessor)
  const scale = accessor.normalized ? 1 / full : 1
  return Float32Array.from(
    { length: accessor.count * width },
    (_, i) => read(start + Math.floor(i / width) * stride + (i % width) * size) * scale,
  )
}

await MeshoptSimplifier.ready
let before = 0
let after = 0
for (const mesh of gltf.meshes)
  for (const primitive of mesh.primitives as Primitive[]) {
    const accessor: Accessor = gltf.accessors[primitive.indices]
    const { start, size, read } = place(accessor)
    const indices = Uint32Array.from({ length: accessor.count }, (_, i) => read(start + i * size))
    before += indices.length / 3
    after += indices.length / 3
    if (kept.has(gltf.materials[primitive.material].name)) continue
    const positions = values(primitive.attributes.POSITION ?? 0, 3)
    const normals = values(primitive.attributes.NORMAL ?? 0, 3)
    const shades = values(primitive.attributes.COLOR_0 ?? 0, 1)
    const attributes = new Float32Array(shades.length * 4)
    for (let i = 0; i < shades.length; i++) {
      attributes.set(normals.subarray(i * 3, i * 3 + 3), i * 4)
      attributes[i * 4 + 3] = shades[i] ?? 1
    }
    const [lean] = MeshoptSimplifier.simplifyWithAttributes(
      indices,
      positions,
      3,
      attributes,
      4,
      [weights.NORMAL, weights.NORMAL, weights.NORMAL, weights.COLOR_0],
      null,
      0,
      Number(tolerance),
      ['LockBorder'],
    )
    for (const [i, value] of lean.entries())
      if (size === 4) file.writeUInt32LE(value, start + i * size)
      else file.writeUInt16LE(value, start + i * size)
    accessor.count = lean.length
    after += (lean.length - indices.length) / 3
  }
const text = Buffer.from(JSON.stringify(gltf))
const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
const head = Buffer.from(file.subarray(0, 20))
head.writeUInt32LE(json.length, 12)
const written = Buffer.concat([head, json, file.subarray(20 + jsonLength)])
written.writeUInt32LE(written.length, 8)
await Bun.write(target, written)
console.log(`simplified ${before} to ${after} triangles`)
