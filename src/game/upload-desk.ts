import * as THREE from 'three'
import { originSteps } from './origin'

export const uploadPace = {
  driving: 240_000,
  hurried: 400_000,
  share: 1 / 3,
  waiting: 4_000_000,
  piece: 16_384,
  crowded: 100_000,
}

interface Piece {
  attribute: THREE.BufferAttribute
  from: number
  to: number
}

export interface Load {
  pieces: Piece[]
  owner: THREE.Object3D | null
  late: boolean
  attributes: THREE.BufferAttribute[]
}

type BufferCalls = Pick<WebGL2RenderingContext, 'bufferData' | 'bufferSubData'>

function standing(object: THREE.Object3D) {
  let at: THREE.Object3D | null = object
  while (at) {
    if (!at.visible) return false
    if (at instanceof THREE.Scene) return true
    at = at.parent
  }
  return false
}

function unhurried(attribute: THREE.BufferAttribute) {
  if (attribute.onUploadCallback === THREE.BufferAttribute.prototype.onUploadCallback)
    attribute.onUpload(() => attribute.clearUpdateRanges())
}

class CourierGeometry extends THREE.BufferGeometry {
  heard = false

  addEventListener<Name extends 'dispose'>(
    name: Name,
    listener: THREE.EventListener<THREE.BufferGeometryEventMap[Name], Name, this>,
  ) {
    super.addEventListener(name, listener)
    this.heard = true
  }

  dispose() {
    this.heard = false
    super.dispose()
  }
}

export class UploadDesk {
  era = 0
  readonly courier = new THREE.Mesh(new CourierGeometry(), [] as THREE.Material[])
  private leaving = new Set<THREE.BufferAttribute>()
  private rooms = new WeakMap<object, THREE.BufferAttribute>()
  private made = new WeakSet<object>()
  private loads = new Set<Load>()
  private owned = new WeakMap<THREE.EventDispatcher, Load>()
  private brought = new WeakMap<THREE.BufferAttribute, Load>()
  private hidden = new THREE.Object3D()
  private carried = new Set<THREE.BufferAttribute>()
  private watching = false
  private spent = 0
  private steps = 0

  constructor() {
    this.courier.name = 'courier'
    this.courier.frustumCulled = false
    this.courier.matrixAutoUpdate = false
    this.courier.geometry.boundingSphere = new THREE.Sphere()
  }

  watch(context: BufferCalls, canvas?: EventTarget) {
    this.watching = true
    this.rooms = new WeakMap()
    this.made = new WeakSet()
    const native = context.bufferData as (...values: unknown[]) => void
    const calls = context as { bufferData: (...values: unknown[]) => void } & BufferCalls
    calls.bufferData = (...values: unknown[]) => {
      const [target, data, usage] = values as [number, THREE.TypedArray, number]
      if (typeof data !== 'object' || !data) return native.apply(context, values)
      this.made.add(data)
      const attribute = this.rooms.get(data)
      if (!attribute) return native.apply(context, values)
      this.rooms.delete(data)
      native.call(context, target, data.byteLength, usage)
      for (const { start, count } of attribute.updateRanges)
        context.bufferSubData(target, start * data.BYTES_PER_ELEMENT, data, start, count)
    }
    canvas?.addEventListener('webglcontextlost', () => {
      this.era++
      this.rooms = new WeakMap()
      this.made = new WeakSet()
    })
  }

  get waiting() {
    let bytes = 0
    for (const { pieces } of this.loads)
      for (const { attribute, from, to } of pieces)
        bytes += (to - from) * attribute.array.BYTES_PER_ELEMENT
    return bytes
  }

  get pace() {
    const { driving, hurried, share } = uploadPace
    return Math.max(driving, Math.min(hurried, this.waiting * share))
  }

  get active() {
    return this.watching
  }

  get crowded() {
    return this.watching && this.spent > uploadPace.crowded
  }

  get carrying() {
    let bytes = 0
    for (const { updateRanges, array } of this.carried)
      for (const { count } of updateRanges) bytes += count * array.BYTES_PER_ELEMENT
    return bytes > uploadPace.crowded
  }

  reserve(attribute: THREE.BufferAttribute) {
    unhurried(attribute)
    if (this.watching && !this.made.has(attribute.array)) this.rooms.set(attribute.array, attribute)
  }

  hold(pieces: Piece[], owner: THREE.Object3D | null = null, late = false) {
    const load: Load = { pieces, owner, late, attributes: pieces.map((piece) => piece.attribute) }
    this.loads.add(load)
    return load
  }

  deliver(object: THREE.Object3D) {
    if (!this.watching) return
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.layers.mask) return
      const pieces: Piece[] = []
      const bring = (attribute: THREE.BufferAttribute, count: number) =>
        pieces.push({ attribute, from: 0, to: count * attribute.itemSize })
      let ends: THREE.EventDispatcher<{ dispose: object }> = part.geometry
      if (part instanceof THREE.InstancedMesh) {
        ends = part
        bring(part.instanceMatrix, part.count)
        if (part.instanceColor) bring(part.instanceColor, part.count)
        for (const attribute of Object.values(part.geometry.attributes))
          if (attribute instanceof THREE.InstancedBufferAttribute) bring(attribute, part.count)
      } else
        for (const attribute of Object.values(part.geometry.attributes))
          if (attribute instanceof THREE.BufferAttribute) bring(attribute, attribute.count)
      const earlier = this.owned.get(ends)
      if (earlier) this.cancel(earlier)
      else ends.addEventListener('dispose', this.forget)
      this.owned.set(ends, this.hold(pieces, part))
    })
  }

  bring(attribute: THREE.BufferAttribute, from = 0, to = attribute.array.length) {
    const load = this.brought.get(attribute)
    if (load && this.loads.has(load)) load.pieces.push({ attribute, from, to })
    else this.brought.set(attribute, this.hold([{ attribute, from, to }], this.hidden, true))
  }

  settle(attribute: THREE.BufferAttribute) {
    const load = this.brought.get(attribute)
    if (load) this.release(load)
    this.brought.delete(attribute)
  }

  free(attributes: readonly THREE.BufferAttribute[]) {
    for (const attribute of attributes) {
      const load = this.brought.get(attribute)
      if (load) this.cancel(load)
      this.brought.delete(attribute)
      this.carried.delete(attribute)
      this.leaving.add(attribute)
    }
    this.part()
    this.carry()
  }

  private part() {
    const { geometry } = this.courier
    if (!this.leaving.size || !geometry.heard) return
    const { attributes: held } = geometry
    geometry.attributes = Object.fromEntries([...this.leaving].entries())
    this.leaving.clear()
    geometry.dispose()
    geometry.attributes = held
  }

  release(load: Load, carried = false) {
    if (!this.loads.delete(load)) return
    for (const piece of load.pieces) {
      this.spend((piece.to - piece.from) * piece.attribute.array.BYTES_PER_ELEMENT)
      this.send(piece, piece.to, carried)
    }
    load.pieces.length = 0
  }

  cancel(load: Load) {
    this.loads.delete(load)
    load.pieces.length = 0
  }

  spend(bytes: number) {
    this.spent += bytes
  }

  flush(budget: number) {
    this.part()
    for (const load of this.loads) if (load.owner && standing(load.owner)) this.release(load, true)
    let left = originSteps.value === this.steps ? budget - this.spent : 0
    this.steps = originSteps.value
    this.spent = 0
    for (const late of [false, true]) left = this.serve(left, late)
    this.carry()
  }

  private serve(budget: number, late: boolean) {
    let left = budget
    for (const load of this.loads) {
      if (load.late !== late) continue
      while (load.pieces.length && left > 0) {
        const piece = load.pieces[0] as Piece
        const { attribute, from, to } = piece
        const { BYTES_PER_ELEMENT: unit } = attribute.array
        const most = Math.max(uploadPace.piece, left) / unit
        const until = Math.min(to, from + Math.ceil(most / attribute.itemSize) * attribute.itemSize)
        this.send(piece, until, load.owner !== null)
        left -= (until - from) * unit
        if (until >= to) load.pieces.shift()
      }
      if (load.pieces.length) break
      this.loads.delete(load)
    }
    return left
  }

  clear() {
    this.watching = false
    this.spent = 0
    this.steps = originSteps.value
    for (const load of this.loads) load.pieces.length = 0
    this.loads.clear()
    this.carried.clear()
    this.carry()
  }

  private send(piece: Piece, until: number, carried = false) {
    const { attribute, from } = piece
    if (until <= from) return
    if (carried) {
      if (!from) this.reserve(attribute)
      this.leaving.delete(attribute)
      this.carried.add(attribute)
    }
    unhurried(attribute)
    attribute.addUpdateRange(from, until - from)
    attribute.needsUpdate = true
    piece.from = until
  }

  private carry() {
    const attributes: Record<string, THREE.BufferAttribute> = {}
    let index = 0
    for (const attribute of this.carried)
      if (attribute.updateRanges.length) attributes[`load${index++}`] = attribute
      else this.carried.delete(attribute)
    this.courier.geometry.attributes = attributes
    this.courier.visible = index > 0 || this.leaving.size > 0
  }

  private forget = ({ target }: { target: THREE.EventDispatcher }) => {
    const load = this.owned.get(target)
    target.removeEventListener('dispose' as never, this.forget as never)
    this.owned.delete(target)
    if (!load) return
    this.cancel(load)
    this.free(load.attributes)
  }
}

export const uploads = new UploadDesk()
