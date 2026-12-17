import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { trafficModels } from '../../../src/game/traffic-fleet'

const root = resolve(import.meta.dir, '..', '..', '..')
const bodies = join(root, 'src', 'assets', 'models', 'cars', 'bodies')
const target = join(root, 'src', 'assets', 'models', 'cars', 'traffic')
const transform = ['bunx', '--bun', '@gltf-transform/cli']

const levels = [
  { name: 'Near', shell: [0.3, 0.003], wheel: [0.25, 0.012] },
  { name: 'Mid', shell: [0.1, 0.012], wheel: [0.08, 0.05] },
  { name: 'Far', shell: [0.03, 0.05], wheel: null },
] as const
const wheelOrder = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'] as const

const dropped = new Set(['interior', 'seat', 'cover'])
const glassTone = 0.014

interface Surface {
  color: THREE.Color
  paint: number
  lamp: number
  roughness: number
  metalness: number
}

function surfaceOf(material: THREE.MeshStandardMaterial, holder: string): Surface {
  const lamp = holder === 'Headlights' ? 0.5 : holder === 'Taillights' ? 1 : 0
  if (material.name === 'body')
    return { color: new THREE.Color(1, 1, 1), paint: 1, lamp, roughness: 0.3, metalness: 0 }
  if (/glass/i.test(material.name))
    return {
      color: new THREE.Color(glassTone, glassTone * 1.1, glassTone * 1.2),
      paint: 0,
      lamp,
      roughness: 0.05,
      metalness: 0,
    }
  return {
    color: material.color.clone(),
    paint: 0,
    lamp,
    roughness: material.roughness,
    metalness: material.metalness,
  }
}

function holderOf(part: THREE.Object3D) {
  let node: THREE.Object3D | null = part
  while (node) {
    if (/^(Headlights|Taillights|Wheel_[FR][LR])$/.test(node.name)) return node.name
    node = node.parent
  }
  return ''
}

function baked(mesh: THREE.Mesh, matrix: THREE.Matrix4, surface: Surface) {
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
  const geometry = new THREE.BufferGeometry()
  const position = source.getAttribute('position')
  const normal = source.getAttribute('normal')
  const shade = source.getAttribute('color')
  const count = position.count
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const surfaces = new Float32Array(count * 4)
  const point = new THREE.Vector3()
  const facing = new THREE.Vector3()
  const turn = new THREE.Matrix3().getNormalMatrix(matrix)
  for (let index = 0; index < count; index++) {
    point.fromBufferAttribute(position, index).applyMatrix4(matrix)
    positions.set([point.x, point.y, point.z], index * 3)
    facing.fromBufferAttribute(normal, index).applyMatrix3(turn).normalize()
    normals.set([facing.x, facing.y, facing.z], index * 3)
    const ambient = shade ? shade.getX(index) : 1
    colors.set(
      [surface.color.r * ambient, surface.color.g * ambient, surface.color.b * ambient],
      index * 3,
    )
    surfaces.set([surface.paint, surface.lamp, surface.roughness, surface.metalness], index * 4)
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('_surface', new THREE.BufferAttribute(surfaces, 4))
  return geometry
}

async function load(path: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const file = await loader.parseAsync(await Bun.file(path).arrayBuffer(), '')
  file.scene.updateMatrixWorld(true)
  return file.scene
}

function hubOf(scene: THREE.Object3D, name: string) {
  const wheel = scene.getObjectByName(name)
  if (!wheel) throw new Error(`Missing ${name}`)
  return new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3())
}

function frameOf(scene: THREE.Object3D) {
  const hubs = wheelOrder.map((name) => hubOf(scene, name))
  const middle = hubs
    .reduce((sum, hub) => sum.add(hub), new THREE.Vector3())
    .divideScalar(hubs.length)
  const lowest = new THREE.Box3().setFromObject(scene).min.y
  return new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .multiply(new THREE.Matrix4().makeTranslation(-middle.x, -lowest, -middle.z))
}

function lampSpots(scene: THREE.Object3D, frame: THREE.Matrix4, holder: string) {
  const sides = [new THREE.Vector3(), new THREE.Vector3()]
  const counts = [0, 0]
  const point = new THREE.Vector3()
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || holderOf(part) !== holder) return
    const placement = frame.clone().multiply(part.matrixWorld)
    const position = part.geometry.getAttribute('position')
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(placement)
      const side = point.x < 0 ? 0 : 1
      sides[side]?.add(point)
      counts[side] = (counts[side] ?? 0) + 1
    }
  })
  return sides.map((sum, side) => rounded(sum.divideScalar(Math.max(1, counts[side] ?? 1))))
}

function rounded(point: THREE.Vector3) {
  return point.toArray().map((value) => Math.round(value * 1000) / 1000)
}

function split(scene: THREE.Object3D) {
  const frame = frameOf(scene)
  const shell: THREE.BufferGeometry[] = []
  const wheels: Record<string, THREE.BufferGeometry[]> = {}
  const hubs: Record<string, THREE.Vector3> = {}
  for (const name of wheelOrder) hubs[name] = hubOf(scene, name).applyMatrix4(frame)
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const material = part.material as THREE.MeshStandardMaterial
    if (dropped.has(material.name)) return
    const holder = holderOf(part)
    const surface = surfaceOf(material, holder)
    const placement = frame.clone().multiply(part.matrixWorld)
    const hub = hubs[holder]
    if (hub) {
      const local = new THREE.Matrix4().makeTranslation(-hub.x, -hub.y, -hub.z)
      const list = wheels[holder] ?? []
      list.push(baked(part, local.multiply(placement), surface))
      wheels[holder] = list
      return
    }
    shell.push(baked(part, placement, surface))
  })
  const extras = {
    hubs: wheelOrder.map((name) => rounded(hubs[name] ?? new THREE.Vector3())),
    heads: lampSpots(scene, frame, 'Headlights'),
    tails: lampSpots(scene, frame, 'Taillights'),
  }
  return { shell, wheels, hubs, extras }
}

function merged(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  if (!geometry) throw new Error('Could not merge traffic parts')
  return geometry
}

function placed(geometry: THREE.BufferGeometry, hub: THREE.Vector3) {
  return geometry.clone().translate(hub.x, hub.y, hub.z)
}

function writeGlb(
  path: string,
  nodes: { name: string; geometry: THREE.BufferGeometry }[],
  packedBytes = false,
  extras?: Record<string, unknown>,
) {
  const chunks: Uint8Array[] = []
  let offset = 0
  const views: { buffer: number; byteOffset: number; byteLength: number; target?: number }[] = []
  const accessors: Record<string, unknown>[] = []
  const add = (data: ArrayBufferView, target: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const padded = Math.ceil(bytes.byteLength / 4) * 4
    const copy = new Uint8Array(padded)
    copy.set(bytes)
    chunks.push(copy)
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target })
    offset += padded
    return views.length - 1
  }
  const meshes = nodes.map(({ geometry }) => {
    const indexed = geometry.index ? geometry : geometry.clone()
    if (!indexed.index) {
      const count = indexed.getAttribute('position').count
      indexed.setIndex(Array.from({ length: count }, (_, index) => index))
    }
    const attributes: Record<string, number> = {}
    for (const [name, key, type] of [
      ['position', 'POSITION', 'VEC3'],
      ['normal', 'NORMAL', 'VEC3'],
      ['color', 'COLOR_0', 'VEC3'],
      ['_surface', '_SURFACE', 'VEC4'],
    ] as const) {
      const attribute = indexed.getAttribute(name)
      const packed = packedBytes && (name === 'color' || name === '_surface')
      const values = Float32Array.from({ length: attribute.count * attribute.itemSize }, (_, at) =>
        attribute.getComponent(Math.floor(at / attribute.itemSize), at % attribute.itemSize),
      )
      const array = packed
        ? Uint8Array.from(values, (value) => Math.round(Math.min(1, Math.max(0, value)) * 255))
        : values
      const accessor: Record<string, unknown> = {
        bufferView: add(array, 34962),
        componentType: packed ? 5121 : 5126,
        count: attribute.count,
        type,
      }
      if (packed) accessor.normalized = true
      if (name === 'position') {
        indexed.computeBoundingBox()
        const box = indexed.boundingBox as THREE.Box3
        accessor.min = box.min.toArray()
        accessor.max = box.max.toArray()
      }
      accessors.push(accessor)
      attributes[key] = accessors.length - 1
    }
    const index = indexed.index as THREE.BufferAttribute
    accessors.push({
      bufferView: add(new Uint32Array(index.array), 34963),
      componentType: 5125,
      count: index.count,
      type: 'SCALAR',
    })
    return { primitives: [{ attributes, indices: accessors.length - 1, material: 0 }] }
  })
  const json = {
    asset: { version: '2.0', generator: 'slow.voyage traffic' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, index) => index), ...(extras ? { extras } : {}) }],
    nodes: nodes.map(({ name }, index) => ({ name, mesh: index })),
    meshes,
    materials: [{ name: 'traffic', pbrMetallicRoughness: { metallicFactor: 0 } }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset }],
  }
  const text = new TextEncoder().encode(JSON.stringify(json))
  const jsonLength = Math.ceil(text.byteLength / 4) * 4
  const header = new ArrayBuffer(12 + 8 + jsonLength + 8)
  const view = new DataView(header)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, 12 + 8 + jsonLength + 8 + offset, true)
  view.setUint32(12, jsonLength, true)
  view.setUint32(16, 0x4e4f534a, true)
  const bytes = new Uint8Array(header)
  bytes.fill(0x20, 20, 20 + jsonLength)
  bytes.set(text, 20)
  view.setUint32(20 + jsonLength, offset, true)
  view.setUint32(24 + jsonLength, 0x004e4942, true)
  return Bun.write(path, new Blob([header, ...chunks]))
}

async function run(command: string[]) {
  const child = Bun.spawn(command, { cwd: root, stdout: 'ignore', stderr: 'inherit' })
  if ((await child.exited) !== 0) throw new Error(`${command.join(' ')} failed`)
}

async function simplified(
  scratch: string,
  name: string,
  geometry: THREE.BufferGeometry,
  [ratio, error]: readonly [number, number],
) {
  const raw = join(scratch, `${name}.glb`)
  const welded = join(scratch, `${name}-welded.glb`)
  const simple = join(scratch, `${name}-simple.glb`)
  await writeGlb(raw, [{ name, geometry }])
  await run([...transform, 'weld', raw, welded])
  await run([
    ...transform,
    'simplify',
    welded,
    simple,
    '--ratio',
    String(ratio),
    '--error',
    String(error),
  ])
  const reduced = await load(simple)
  const mesh = reduced.getObjectByName(name)
  if (!(mesh instanceof THREE.Mesh) || !mesh.geometry.getAttribute('_surface'))
    throw new Error(`${name} lost its surfaces`)
  return mesh.geometry.clone().applyMatrix4(mesh.matrixWorld) as THREE.BufferGeometry
}

async function build(id: string, scratch: string) {
  const scene = await load(join(bodies, `${id}.glb`))
  const { shell, wheels, hubs, extras } = split(scene)
  const wheel = merged(wheels.Wheel_FL ?? [])
  const body = merged(shell)
  const outlined: { name: string; geometry: THREE.BufferGeometry }[] = []
  for (const level of levels) {
    if (level.wheel) {
      outlined.push({
        name: level.name,
        geometry: await simplified(scratch, `${id}-${level.name}`, body, level.shell),
      })
      outlined.push({
        name: `${level.name}Wheel`,
        geometry: await simplified(scratch, `${id}-${level.name}Wheel`, wheel, level.wheel),
      })
      continue
    }
    const whole = merged([
      body,
      ...Object.entries(hubs).map(([name, hub]) => placed(merged(wheels[name] ?? []), hub)),
    ])
    outlined.push({
      name: level.name,
      geometry: await simplified(scratch, `${id}-${level.name}`, whole, level.shell),
    })
  }
  const raw = join(scratch, `${id}-levels.glb`)
  await writeGlb(raw, outlined, true, extras)
  await run([...transform, 'meshopt', raw, join(target, `${id}.glb`)])
  const triangles = outlined.map(
    (part) => `${part.name} ${((part.geometry.index?.count ?? 0) / 3).toFixed(0)}`,
  )
  console.log(`${id}: ${triangles.join(', ')}`)
}

const only = process.argv.slice(2).filter((argument) => !argument.startsWith('-'))
await mkdir(target, { recursive: true })
const scratch = await mkdtemp(join(tmpdir(), 'traffic-'))
try {
  for (const model of trafficModels)
    if (!only.length || only.includes(model.id)) await build(model.id, scratch)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
