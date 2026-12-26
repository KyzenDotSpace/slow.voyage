import * as THREE from 'three'
import { type CoarseShape, coarseFrom } from './coarse-ground'
import { MeadowRows } from './meadow-rows'
import type { Steps } from './steps'
import { type Load, uploadPace, uploads } from './upload-desk'

export const sectionBatching = {
  sections: 32,
  least: 16384,
  anchorStep: 120,
  headroom: 1.25,
  snug: 1.6,
  overflow: 8,
  late: 4,
  varied: { from: 900, vertices: 163840, indices: 320000, furnished: 1.6 },
}

const batchingStep = '#include <batching_vertex>'
const placedModel = [
  '#ifdef USE_BATCHING',
  '#define batchedModel (modelMatrix * batchingMatrix)',
  '#define batchedModelView (modelViewMatrix * batchingMatrix)',
  '#else',
  '#define batchedModel modelMatrix',
  '#define batchedModelView modelViewMatrix',
  '#endif',
].join('\n')
const shaderKinds = new Set([
  'MeshStandardMaterial',
  'MeshPhysicalMaterial',
  'MeshBasicMaterial',
  'MeshLambertMaterial',
  'MeshPhongMaterial',
])

export function batchedVertex(vertexShader: string) {
  const at = vertexShader.indexOf(batchingStep)
  if (at < 0) return null
  const head = vertexShader.slice(0, at)
  const tail = vertexShader.slice(at + batchingStep.length)
  if (/\bmodel(View)?Matrix\b/.test(head) || tail.includes('batchingMatrix')) return null
  return `${head}${batchingStep}\n${placedModel}${tail.replace(/\bmodelMatrix\b/g, 'batchedModel').replace(/\bmodelViewMatrix\b/g, 'batchedModelView')}`
}

const prepared = new WeakSet<THREE.Material>()

export function prepareBatching(material: THREE.Material) {
  if (prepared.has(material)) return
  prepared.add(material)
  const hook = material.onBeforeCompile
  if (material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey) {
    const key = hook.toString()
    material.customProgramCacheKey = () => key
  }
  material.onBeforeCompile = function (shader, renderer) {
    hook.call(this, shader, renderer)
    if (!(shader as unknown as { batching?: boolean }).batching) return
    const placed = batchedVertex(shader.vertexShader)
    if (!placed)
      throw new Error(`Section material ${material.name || material.type} cannot be batched`)
    shader.vertexShader = placed
  }
}

function shape(geometry: THREE.BufferGeometry) {
  const parts = Object.entries(geometry.attributes)
    .map(([name, attribute]) =>
      attribute instanceof THREE.BufferAttribute
        ? `${name}:${attribute.itemSize}:${attribute.normalized}:${attribute.array.constructor.name}`
        : `${name}:interleaved`,
    )
    .sort()
  return `${parts.join(',')}|${geometry.index ? 'indexed' : 'plain'}`
}

export function batchableMesh(mesh: THREE.Object3D): mesh is THREE.Mesh {
  if (
    !(mesh instanceof THREE.Mesh) ||
    mesh instanceof THREE.InstancedMesh ||
    mesh instanceof THREE.BatchedMesh
  )
    return false
  const material = mesh.material
  if (Array.isArray(material) || !shaderKinds.has(material.type)) return false
  return !mesh.geometry.groups.length && !Object.keys(mesh.geometry.morphAttributes).length
}

type Room = { geometryId: number; instanceId: number; vertices: number; indices: number }

type Slot = Room & {
  batch: THREE.BatchedMesh
  geometry: THREE.BufferGeometry
  stamp: number
  shown: boolean
  matrix: THREE.Matrix4
  load: Load | null
}

function stampOf(geometry: THREE.BufferGeometry) {
  let stamp = geometry.index?.version ?? 0
  const { attributes } = geometry
  for (const name in attributes) stamp += (attributes[name] as THREE.BufferAttribute).version ?? 0
  return stamp
}

function hasShape(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  return !!position && position.count > 0
}

interface Span {
  vertexStart: number
  vertexCount: number
  reservedVertexCount: number
  indexStart: number
  indexCount: number
  reservedIndexCount: number
  start: number
  count: number
  boundingBox: THREE.Box3 | null
  boundingSphere: THREE.Sphere | null
}

function copyable(into: THREE.BufferGeometry, span: Span, geometry: THREE.BufferGeometry) {
  if (!into.index !== !geometry.index) return false
  if ((geometry.index?.count ?? 0) > Math.max(0, span.reservedIndexCount)) return false
  return Object.entries(into.attributes).every(([name, target]) => {
    const source = geometry.getAttribute(name)
    return (
      source instanceof THREE.BufferAttribute &&
      target instanceof THREE.BufferAttribute &&
      source.array.constructor === target.array.constructor &&
      source.itemSize === target.itemSize &&
      source.normalized === target.normalized &&
      source.count <= span.reservedVertexCount
    )
  })
}

function measure(span: Span, points: ArrayLike<number>, corners?: ArrayLike<number>) {
  const to = span.start + span.count
  let [left, low, back] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ]
  let [right, high, front] = [
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]
  for (let at = span.start; at < to; at++) {
    const point = (corners ? (corners[at] as number) : at) * 3
    const x = points[point] as number
    const y = points[point + 1] as number
    const z = points[point + 2] as number
    left = Math.min(left, x)
    low = Math.min(low, y)
    back = Math.min(back, z)
    right = Math.max(right, x)
    high = Math.max(high, y)
    front = Math.max(front, z)
  }
  const box = new THREE.Box3(
    new THREE.Vector3(left, low, back),
    new THREE.Vector3(right, high, front),
  )
  const sphere = new THREE.Sphere()
  const { x, y, z } = box.getCenter(sphere.center)
  let reach = 0
  for (let at = span.start; at < to; at++) {
    const point = (corners ? (corners[at] as number) : at) * 3
    const across = x - (points[point] as number)
    const up = y - (points[point + 1] as number)
    const along = z - (points[point + 2] as number)
    reach = Math.max(reach, across * across + up * up + along * along)
  }
  sphere.radius = Math.sqrt(reach)
  span.boundingBox = box
  span.boundingSphere = sphere
}

interface Coarse {
  start: number
  count: number
  error: number
}

const lens = new THREE.Vector3()
const place = new THREE.Matrix4()
const box = new THREE.Box3()

export class RoomBatch extends THREE.BatchedMesh {
  override getBoundingSphereAt(geometryId: number, target: THREE.Sphere) {
    this.bound(geometryId)
    return super.getBoundingSphereAt(geometryId, target)
  }
  override getBoundingBoxAt(geometryId: number, target: THREE.Box3) {
    this.bound(geometryId)
    return super.getBoundingBoxAt(geometryId, target)
  }
  private bound(geometryId: number) {
    const span = (this as unknown as { _geometryInfo: Span[] })._geometryInfo[geometryId]
    if (!span || (span.boundingSphere && span.boundingBox)) return
    const { index } = this.geometry
    measure(span, this.geometry.getAttribute('position').array, index?.array)
  }
  cornersAt(geometryId: number) {
    const span = (this as unknown as { _geometryInfo: Span[] })._geometryInfo[geometryId]
    return (span?.indexCount ?? 0) + (this.coarse.get(geometryId)?.count ?? 0)
  }

  private coarse = new Map<number, Coarse>()
  private lay(geometryId: number, span: Span, geometry: THREE.BufferGeometry) {
    const shape = geometry.userData.coarse as CoarseShape | undefined
    const corners = this.geometry.index
    this.coarse.delete(geometryId)
    if (!shape || !corners) return
    const { index, error } = shape
    if (span.indexCount + index.length > span.reservedIndexCount) return
    const start = span.indexStart + span.indexCount
    for (let at = 0; at < index.length; at++)
      corners.array[start + at] = span.vertexStart + (index[at] as number)
    this.coarse.set(geometryId, { start, count: index.length, error })
  }
  override onBeforeRender(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    group: THREE.Group,
  ) {
    if (this.coarse.size) this.choose(renderer, camera)
    super.onBeforeRender(renderer, scene, camera, geometry, material, group)
  }
  private choose(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const spans = (this as unknown as { _geometryInfo: Span[] })._geometryInfo
    const height = renderer.getRenderTarget()?.height ?? renderer.domElement.height
    const focal = ((camera.projectionMatrix.elements[5] as number) * height) / 2
    const flat = (camera as THREE.OrthographicCamera).isOrthographicCamera === true
    lens
      .setFromMatrixPosition(camera.matrixWorld)
      .applyMatrix4(place.copy(this.matrixWorld).invert())
    for (let id = 0; id < this.instanceCount; id++) {
      const geometryId = this.getGeometryIdAt(id)
      const coarse = this.coarse.get(geometryId)
      const span = spans[geometryId]
      if (!coarse || !span) continue
      let far = false
      if (!flat && this.getBoundingBoxAt(geometryId, box)) {
        this.getMatrixAt(id, place)
        far = box.applyMatrix4(place).distanceToPoint(lens) > coarseFrom(coarse.error, focal)
      }
      span.start = far ? coarse.start : span.indexStart
      span.count = far ? coarse.count : span.indexCount
    }
  }
  override setGeometryAt(geometryId: number, geometry: THREE.BufferGeometry) {
    const inner = this as unknown as { _geometryInfo: Span[]; _visibilityChanged: boolean }
    const span = inner._geometryInfo[geometryId]
    if (!span || !copyable(this.geometry, span, geometry))
      return super.setGeometryAt(geometryId, geometry)
    const { vertexStart, reservedVertexCount } = span
    span.vertexCount = geometry.getAttribute('position').count
    for (const [name, attribute] of Object.entries(this.geometry.attributes)) {
      const target = attribute as THREE.BufferAttribute
      const source = geometry.getAttribute(name)
      const { itemSize } = target
      target.array.set(source.array, vertexStart * itemSize)
      target.array.fill(
        0,
        (vertexStart + source.count) * itemSize,
        (vertexStart + Math.max(source.count, reservedVertexCount)) * itemSize,
      )
      target.needsUpdate = true
      target.addUpdateRange(vertexStart * itemSize, reservedVertexCount * itemSize)
    }
    const corners = this.geometry.index
    if (corners && geometry.index) {
      const { indexStart, reservedIndexCount } = span
      const { count, array } = geometry.index
      const into = corners.array
      for (let index = 0; index < count; index++)
        into[indexStart + index] = vertexStart + (array[index] as number)
      into.fill(vertexStart, indexStart + count, indexStart + Math.max(count, reservedIndexCount))
      span.indexCount = count
      this.lay(geometryId, span, geometry)
      corners.needsUpdate = true
      corners.addUpdateRange(indexStart, reservedIndexCount)
      uploads.spend(reservedIndexCount * into.BYTES_PER_ELEMENT)
    }
    span.start = corners ? span.indexStart : vertexStart
    span.count = corners ? span.indexCount : span.vertexCount
    span.boundingBox = geometry.boundingBox?.clone() ?? null
    span.boundingSphere = geometry.boundingSphere?.clone() ?? null
    inner._visibilityChanged = true
    return geometryId
  }
}

function buffersOf(batch: THREE.BatchedMesh) {
  const { attributes, index } = batch.geometry
  const buffers = Object.values(attributes) as THREE.BufferAttribute[]
  return index ? [...buffers, index] : buffers
}

export class SectionBatch {
  readonly group = new THREE.Group()
  private slots = new Map<THREE.Mesh, Slot | null>()
  private masks = new Map<THREE.Mesh, number>()
  private batches = new Map<string, THREE.BatchedMesh[]>()
  private spare = new Map<THREE.BatchedMesh, Room[]>()
  private gone = new WeakSet<THREE.BufferGeometry>()
  private started = false
  private placing = new THREE.Matrix4()
  private shift = new THREE.Matrix4()
  constructor(private parent: THREE.Object3D) {
    this.group.name = 'section-batch'
    this.group.matrixAutoUpdate = false
    this.group.add(uploads.courier)
    parent.add(this.group)
  }
  get adopted() {
    return this.slots.size
  }
  get drawn() {
    return [...this.batches.values()].flat()
  }
  adopt(mesh: THREE.Object3D) {
    if (!batchableMesh(mesh)) return
    this.masks.set(mesh, mesh.layers.mask)
    mesh.layers.disableAll()
    this.slots.set(mesh, null)
    this.heed(mesh.geometry)
  }
  *placeSteps(section: THREE.Object3D): Steps<void> {
    for (const mesh of [...section.children]) {
      if (!(mesh instanceof THREE.Mesh) || this.slots.get(mesh) !== null) continue
      if (!hasShape(mesh.geometry)) continue
      yield
      const slot = this.place(mesh)
      if (slot) this.slots.set(mesh, slot)
    }
    for (const child of section.children)
      if (child instanceof THREE.InstancedMesh || child instanceof MeadowRows)
        uploads.deliver(child)
  }
  update(moving = true) {
    const step = sectionBatching.anchorStep
    const anchor = Math.round(this.parent.position.z / step) * step
    if (this.group.position.z !== -anchor) {
      this.group.position.z = -anchor
      this.group.updateMatrix()
      this.shift.makeTranslation(0, 0, anchor)
    }
    for (const [mesh, held] of this.slots) {
      let slot = held
      const geometry = mesh.geometry
      if (
        slot &&
        (slot.geometry !== geometry ||
          this.gone.has(slot.geometry) ||
          !this.matches(slot.batch, mesh))
      ) {
        this.release(slot)
        slot = null
        this.slots.set(mesh, null)
      }
      if (this.gone.has(geometry)) {
        this.slots.delete(mesh)
        this.masks.delete(mesh)
        continue
      }
      const section = mesh.parent
      const live =
        !!section &&
        section.parent === this.parent &&
        section.visible &&
        mesh.visible &&
        hasShape(geometry)
      if (!slot) {
        if (!live) {
          this.heed(geometry)
          continue
        }
        slot = this.place(mesh)
        if (!slot) continue
        this.slots.set(mesh, slot)
      }
      if (live && slot.load) {
        uploads.release(slot.load)
        slot.load = null
      }
      if (slot.shown !== live) {
        slot.batch.setVisibleAt(slot.instanceId, live)
        slot.shown = live
      }
      if (!live) continue
      const stamp = stampOf(geometry)
      if (stamp !== slot.stamp) {
        if (this.fits(slot, geometry)) {
          slot.batch.setGeometryAt(slot.geometryId, geometry)
          slot.stamp = stamp
        } else {
          this.release(slot)
          this.slots.set(mesh, null)
          continue
        }
      }
      if (mesh.matrixAutoUpdate) mesh.updateMatrix()
      this.placing.multiplyMatrices(section.matrix, mesh.matrix).premultiply(this.shift)
      if (!this.placing.equals(slot.matrix)) {
        slot.matrix.copy(this.placing)
        slot.batch.setMatrixAt(slot.instanceId, slot.matrix)
      }
    }
    this.started ||= moving
    uploads.flush(moving ? uploads.pace : uploadPace.waiting)
  }
  clear() {
    for (const [mesh, slot] of this.slots) {
      if (slot) this.release(slot)
      mesh.layers.mask = this.masks.get(mesh) ?? 1
    }
    this.slots.clear()
    this.masks.clear()
  }
  dispose() {
    this.clear()
    for (const batch of this.drawn) batch.dispose()
    this.batches.clear()
    this.spare.clear()
    this.group.removeFromParent()
  }
  private matches(batch: THREE.BatchedMesh, mesh: THREE.Mesh) {
    return (
      batch.material === mesh.material &&
      batch.castShadow === mesh.castShadow &&
      batch.receiveShadow === mesh.receiveShadow &&
      batch.renderOrder === mesh.renderOrder
    )
  }
  private fits(room: Room, geometry: THREE.BufferGeometry) {
    return (
      geometry.getAttribute('position').count <= room.vertices &&
      (geometry.index?.count ?? 0) <= room.indices
    )
  }
  private reuse(batch: THREE.BatchedMesh, geometry: THREE.BufferGeometry) {
    const rooms = this.spare.get(batch)
    if (!rooms) return null
    let best = -1
    for (const [index, room] of rooms.entries())
      if (
        this.fits(room, geometry) &&
        room.vertices <= geometry.getAttribute('position').count * sectionBatching.snug &&
        (best < 0 || room.vertices < (rooms[best]?.vertices ?? 0))
      )
        best = index
    if (best < 0) return null
    const [room] = rooms.splice(best, 1)
    return room ?? null
  }
  private keyOf(mesh: THREE.Mesh) {
    return [
      (mesh.material as THREE.Material).uuid,
      mesh.castShadow,
      mesh.receiveShadow,
      mesh.renderOrder,
      shape(mesh.geometry),
    ].join('|')
  }
  private sectionNeed(mesh: THREE.Mesh, key: string) {
    const need = { meshes: 0, vertices: 0, indices: 0 }
    for (const sibling of mesh.parent?.children ?? [mesh]) {
      if (!batchableMesh(sibling) || !hasShape(sibling.geometry) || this.keyOf(sibling) !== key)
        continue
      need.meshes++
      need.vertices += Math.ceil(
        sibling.geometry.getAttribute('position').count * sectionBatching.headroom,
      )
      need.indices += Math.ceil((sibling.geometry.index?.count ?? 0) * sectionBatching.headroom)
    }
    return need
  }
  private place(mesh: THREE.Mesh): Slot | null {
    const geometry = mesh.geometry
    const material = mesh.material as THREE.Material
    const key = this.keyOf(mesh)
    const vertices = geometry.getAttribute('position').count
    const indices = geometry.index?.count ?? 0
    const reserve = {
      vertices: Math.ceil(vertices * sectionBatching.headroom),
      indices: geometry.index ? Math.ceil(indices * sectionBatching.headroom) : 0,
    }
    try {
      const kin = this.batches.get(key) ?? []
      this.batches.set(key, kin)
      let room: Room | null = null
      let fresh = false
      let batch: THREE.BatchedMesh | undefined
      for (const candidate of kin) {
        room = this.reuse(candidate, geometry)
        if (!room) continue
        batch = candidate
        break
      }
      batch ??= kin.find(
        (candidate) =>
          candidate.unusedVertexCount >= reserve.vertices &&
          candidate.unusedIndexCount >= reserve.indices,
      )
      if (!batch) {
        prepareBatching(material)
        const need = this.sectionNeed(mesh, key)
        const first = this.started ? sectionBatching.late : sectionBatching.sections
        const sections = kin.length ? sectionBatching.overflow : first
        const { varied } = sectionBatching
        const roomy = !this.started && !!geometry.index && need.vertices > varied.from
        const furnished = mesh.castShadow ? varied.furnished : 1
        batch = new RoomBatch(
          Math.max(1, need.meshes) * sections,
          Math.max(
            roomy ? varied.vertices * furnished : sectionBatching.least,
            need.vertices * sections,
            reserve.vertices,
          ),
          Math.max(
            roomy ? varied.indices * furnished : sectionBatching.least * 2,
            need.indices * sections,
            reserve.indices,
          ),
          material,
        ) as unknown as THREE.BatchedMesh
        batch.name = `sections-${mesh.name || material.name || material.type}`
        batch.frustumCulled = false
        batch.castShadow = mesh.castShadow
        batch.receiveShadow = mesh.receiveShadow
        batch.renderOrder = mesh.renderOrder
        batch.matrixAutoUpdate = false
        kin.push(batch)
        this.group.add(batch)
        fresh = true
      }
      const held = fresh
        ? []
        : buffersOf(batch).map(({ version, updateRanges }) => ({
            version,
            ranges: updateRanges.length,
          }))
      if (room) batch.setGeometryAt(room.geometryId, geometry)
      else {
        if (batch.instanceCount >= batch.maxInstanceCount)
          batch.setInstanceCount(batch.maxInstanceCount * 2)
        const geometryId = batch.addGeometry(
          geometry,
          reserve.vertices,
          geometry.index ? reserve.indices : -1,
        )
        room = { geometryId, instanceId: batch.addInstance(geometryId), ...reserve }
      }
      const load = this.defer(batch, room.geometryId, held)
      batch.setVisibleAt(room.instanceId, false)
      this.heed(geometry)
      return {
        batch,
        geometry,
        ...room,
        stamp: stampOf(geometry),
        shown: false,
        matrix: new THREE.Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
        load,
      }
    } catch (error) {
      console.error('Section stays unbatched', error)
      mesh.layers.mask = this.masks.get(mesh) ?? 1
      this.slots.delete(mesh)
      this.masks.delete(mesh)
      return null
    }
  }
  private defer(
    batch: THREE.BatchedMesh,
    geometryId: number,
    held: readonly { version: number; ranges: number }[],
  ) {
    const span = batch.getGeometryRangeAt(geometryId) as Span
    const { index } = batch.geometry
    const corners = batch instanceof RoomBatch ? batch.cornersAt(geometryId) : span.indexCount
    const pieces = buffersOf(batch).map((attribute, at) => {
      const { version = 0, ranges = 0 } = held[at] ?? {}
      attribute.version = version
      attribute.updateRanges.length = ranges
      if (!held.length) uploads.reserve(attribute)
      const [from, count] =
        attribute === index
          ? [span.indexStart, corners]
          : [span.vertexStart * attribute.itemSize, span.vertexCount * attribute.itemSize]
      return { attribute, from, to: from + count }
    })
    return uploads.hold(pieces)
  }
  private release(slot: Slot) {
    if (slot.load) uploads.cancel(slot.load)
    slot.load = null
    slot.batch.setVisibleAt(slot.instanceId, false)
    const { geometryId, instanceId, vertices, indices } = slot
    const rooms = this.spare.get(slot.batch) ?? []
    rooms.push({ geometryId, instanceId, vertices, indices })
    this.spare.set(slot.batch, rooms)
  }
  private heed(geometry: THREE.BufferGeometry) {
    if (!this.gone.has(geometry)) geometry.addEventListener('dispose', this.forget)
  }

  private forget = (event: { target: THREE.BufferGeometry }) => {
    this.gone.add(event.target)
    event.target.removeEventListener('dispose', this.forget)
  }
}
