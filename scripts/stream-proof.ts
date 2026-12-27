import * as THREE from 'three'
import { crossingOn } from '../src/game/crossings'
import { farmsteadsBetween } from '../src/game/farmsteads'
import { buildGarage, garageMaterials } from '../src/game/garage-building'
import { garagesNear } from '../src/game/garages'
import { groundLayout } from '../src/game/ground-grid'
import { landmarksBetween } from '../src/game/landmarks'
import type { Landscape } from '../src/game/landscapes'
import type { OpenNode } from '../src/game/open-grid'
import { StaticGroup } from '../src/game/static-group'
import { finished, type Steps } from '../src/game/steps'
import { Terrain } from '../src/game/terrain'
import { stretchWaterfalls } from '../src/game/waterfalls'
import { defaults, World } from '../src/game/world'

const scale = 1000
const prime = 0x01000193

export function mix(hash: number, value: number) {
  return Math.imul(hash ^ value, prime) >>> 0
}

export function hashNumbers(values: ArrayLike<number>, seed: number) {
  let hash = mix(seed, values.length)
  for (let index = 0; index < values.length; index++)
    hash = mix(hash, Math.round((values[index] as number) * scale) | 0)
  return hash
}

export function hashText(text: string, seed: number) {
  let hash = mix(seed, text.length)
  for (let index = 0; index < text.length; index++) hash = mix(hash, text.charCodeAt(index))
  return hash
}

export function hashPlain(value: unknown, seed: number): number {
  if (typeof value === 'number') return mix(seed, Math.round(value * scale) | 0)
  if (typeof value === 'string') return hashText(value, seed)
  if (ArrayBuffer.isView(value)) return hashNumbers(value as unknown as ArrayLike<number>, seed)
  if (value instanceof Map) return hashPlain([...value.values()], seed)
  if (Array.isArray(value)) return value.reduce((hash, item) => hashPlain(item, hash), mix(seed, 3))
  if (value instanceof THREE.Object3D || typeof value === 'function') return seed
  if (value && typeof value === 'object')
    return Object.entries(value).reduce(
      (hash, [key, item]) => hashPlain(item, hashText(key, hash)),
      seed,
    )
  return mix(seed, value ? 1 : 0)
}

export function hashObject(object: THREE.Object3D, seed = 7): number {
  let hash = hashText(object.name, seed)
  hash = hashNumbers([...object.position.toArray(), object.castShadow ? 1 : 0], hash)
  if (object instanceof THREE.Mesh) {
    const { attributes, index } = object.geometry as THREE.BufferGeometry
    for (const name of Object.keys(attributes).sort())
      hash = hashNumbers((attributes[name] as THREE.BufferAttribute).array, hashText(name, hash))
    if (index) hash = hashNumbers(index.array, hash)
  }
  if (object instanceof THREE.InstancedMesh) {
    hash = hashNumbers(object.instanceMatrix.array.subarray(0, object.count * 16), hash)
    const tones = object.instanceColor?.array
    if (tones) hash = hashNumbers(tones.subarray(0, object.count * 3), hash)
  }
  for (const child of object.children) hash = hashObject(child, hash)
  return hash
}

function paper() {
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : blank),
    set: () => true,
    apply: () => blank,
  })
  const idle = () => {}
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => blank,
    addEventListener: idle,
    removeEventListener: idle,
  }
}

export function notableTiles(world: World) {
  const length = groundLayout.tileLength
  const far = 40000
  const ids = new Map<string, number>([['open', 3]])
  for (let stretch = 1; stretch * 5200 < far; stretch++) {
    const site = crossingOn(world, stretch)
    if (site && !ids.has(site.kind)) ids.set(site.kind, Math.floor(site.s / length))
  }
  const [landmark] = landmarksBetween(world, 400, far)
  if (landmark) ids.set('landmark', Math.floor(landmark.s / length))
  const [farm] = farmsteadsBetween(world, 400, far)
  if (farm) ids.set('farm', Math.floor(farm.s / length))
  const [fall] = stretchWaterfalls(world, 0)
  if (fall) ids.set('waterfall', Math.floor(fall.s / length))
  return ids
}

export async function streamProof(landscape: Landscape) {
  const page = globalThis as { document?: unknown }
  const held = page.document
  page.document = { createElement: paper, createElementNS: paper }
  try {
    const proof: Record<string, string> = {}
    const note = (name: string, hash: number) => {
      proof[name] = hash.toString(16).padStart(8, '0')
    }
    const world = new World({ ...defaults, landscape })
    note('waterfalls', hashPlain(stretchWaterfalls(world, 0), 7))
    const terrain = new Terrain(new THREE.Scene(), world, 'high', false)
    for (const [name, id] of notableTiles(world)) {
      if (terrain.boulders) terrain.boulders.failed = false
      const group = new StaticGroup()
      finished(terrain.buildTile(id, groundLayout.fullRows, group))
      let hash = hashObject(group)
      hash = hashPlain([terrain.trunks.get(id), terrain.fences.get(id)], hash)
      hash = hashPlain(group.userData.stones?.list ?? [], hash)
      note(`${name} tile ${id}`, hash)
    }
    const node: OpenNode = { level: 0, column: 0, row: 4 }
    const make = (field: unknown) =>
      finished((field as { make: (node: OpenNode) => Steps<unknown> }).make(node))
    note('ground node', hashObject(make(terrain.open.field) as THREE.Object3D))
    const grove = make(terrain.scenery.field) as { group: THREE.Object3D } & Record<string, unknown>
    const { trunks, pools, far, casters } = grove
    note('scenery node', hashPlain([trunks, pools, far, casters], hashObject(grove.group)))
    const [garage] = garagesNear(world, 1500)
    if (garage) {
      const built = buildGarage(world, garage, garageMaterials())
      note('garage', hashPlain(built.trunks, hashObject(built.group)))
    }
    return proof
  } finally {
    await new Promise((settle) => setTimeout(settle, 50))
    page.document = held
  }
}

if (import.meta.main) {
  const landscapes = process.argv.slice(2) as Landscape[]
  const proofs: Record<string, Record<string, string>> = {}
  for (const landscape of landscapes) proofs[landscape] = await streamProof(landscape)
  console.log(JSON.stringify(proofs, null, 2))
}
