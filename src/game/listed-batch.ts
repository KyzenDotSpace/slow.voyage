import * as THREE from 'three'

interface Held {
  visible: boolean
  active: boolean
  geometryIndex: number
}

interface Span {
  start: number
  count: number
  boundingSphere: THREE.Sphere | null
}

interface Inner {
  _instanceInfo: Held[]
  _geometryInfo: Span[]
  _multiDrawStarts: Int32Array
  _multiDrawCounts: Int32Array
  _multiDrawCount: number
  _multiDrawBytesPerElement: number
  _visibilityChanged: boolean
  _indirectTexture: THREE.DataTexture
  _matricesTexture: THREE.DataTexture
  _colorsTexture: THREE.DataTexture | null
}

interface Entry {
  id: number
  depth: number
}

const local = new THREE.Matrix4()
const pose = new THREE.Matrix4()
const clip = new THREE.Matrix4()
const frustum = new THREE.Frustum()
const sphere = new THREE.Sphere()
const eye = new THREE.Vector3()
const forward = new THREE.Vector3()
const values = new Float32Array(16)

const nearest = (a: Entry, b: Entry) => a.depth - b.depth
const farthest = (a: Entry, b: Entry) => b.depth - a.depth

function kept(array: ArrayLike<number>, start: number, count: number) {
  for (let index = 0; index < count; index++)
    if (array[start + index] !== values[index]) return false
  return true
}

export class ListedBatch extends THREE.BatchedMesh {
  declare customSort: null
  private listed = 0
  private seen = 0
  private moved = true
  private aimed = new THREE.Matrix4()
  private pool: Entry[] = []
  private shown: Entry[] = []
  private balls: number[] = []
  private known: (THREE.Sphere | null)[] = []
  private turn = 0
  private turns: number[] = []

  private get inner() {
    return this as unknown as Inner
  }

  override addInstance(geometryId: number) {
    const id = super.addInstance(geometryId)
    this.known[id] = null
    return id
  }

  override setMatrixAt(instanceId: number, matrix: THREE.Matrix4) {
    matrix.toArray(values)
    if (kept(this.inner._matricesTexture.image.data as Float32Array, instanceId * 16, 16))
      return this
    this.moved = true
    this.known[instanceId] = null
    return super.setMatrixAt(instanceId, matrix)
  }

  override setColorAt(instanceId: number, color: THREE.Color | THREE.Vector4) {
    const colors = this.inner._colorsTexture
    if (colors && color instanceof THREE.Vector4) {
      color.toArray(values)
      if (kept(colors.image.data as Float32Array, instanceId * 4, 4)) return this
    }
    return super.setColorAt(instanceId, color)
  }

  override setGeometryIdAt(instanceId: number, geometryId: number) {
    if (this.getGeometryIdAt(instanceId) === geometryId) return this
    return super.setGeometryIdAt(instanceId, geometryId)
  }

  private aim(camera: THREE.Camera) {
    clip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.matrixWorld)
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth)
  }

  private touches(id: number, geometryId: number) {
    if (!this.perObjectFrustumCulled) return true
    const { balls, known, inner } = this
    const at = id * 4
    const span = inner._geometryInfo[geometryId] as Span
    if (!known[id] || known[id] !== span.boundingSphere) {
      this.getMatrixAt(id, pose)
      this.getBoundingSphereAt(geometryId, sphere)
      sphere.applyMatrix4(pose)
      balls[at] = sphere.center.x
      balls[at + 1] = sphere.center.y
      balls[at + 2] = sphere.center.z
      balls[at + 3] = sphere.radius
      known[id] = span.boundingSphere
    }
    const x = balls[at] as number
    const y = balls[at + 1] as number
    const z = balls[at + 2] as number
    const least = -(balls[at + 3] as number)
    for (const { normal, constant } of frustum.planes)
      if (normal.x * x + normal.y * y + normal.z * z + constant < least) return false
    return true
  }

  arrange(camera: THREE.Camera, transparent = false) {
    this.aim(camera)
    this.aimed.copy(clip)
    this.moved = false
    const { inner, pool, shown } = this
    const held = inner._instanceInfo
    local.copy(this.matrixWorld).invert()
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(local)
    forward.set(0, 0, -1).transformDirection(camera.matrixWorld).transformDirection(local)
    shown.length = 0
    const { balls, turns } = this
    const turn = ++this.turn
    let apart = 0
    for (let id = 0; id < held.length; id++) {
      const { visible, active, geometryIndex } = held[id] as Held
      if (!visible || !active) continue
      if (!this.touches(id, geometryIndex)) {
        apart++
        continue
      }
      let entry = pool[shown.length]
      if (!entry) {
        entry = { id, depth: 0 }
        pool.push(entry)
      }
      entry.id = id
      entry.depth =
        ((balls[id * 4] as number) - eye.x) * forward.x +
        ((balls[id * 4 + 1] as number) - eye.y) * forward.y +
        ((balls[id * 4 + 2] as number) - eye.z) * forward.z
      turns[id] = turn
      shown.push(entry)
    }
    shown.sort(transparent ? farthest : nearest)
    const texture = inner._indirectTexture
    const list = texture.image.data as Uint32Array
    let changed = false
    const put = (at: number, id: number) => {
      if (list[at] === id) return
      list[at] = id
      changed = true
    }
    for (let at = 0; at < shown.length; at++) put(at, (shown[at] as Entry).id)
    this.seen = shown.length
    this.listed = shown.length + apart
    if (apart) {
      let at = shown.length
      for (let id = 0; id < held.length; id++) {
        const { visible, active } = held[id] as Held
        if (visible && active && turns[id] !== turn) put(at++, id)
      }
    }
    if (changed) texture.needsUpdate = true
    for (const list of this.lists) if (list?.version === 0) list.needsUpdate = true
    inner._visibilityChanged = false
  }

  get lists() {
    const { _indirectTexture, _matricesTexture, _colorsTexture } = this.inner
    return [_indirectTexture, _matricesTexture, _colorsTexture]
  }

  _updateDrawParameters(
    camera: THREE.Camera,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ) {
    const { inner } = this
    if (inner._visibilityChanged) this.arrange(camera, material.transparent)
    else this.aim(camera)
    const settled = this.perObjectFrustumCulled && !this.moved && clip.equals(this.aimed)
    const { _instanceInfo, _geometryInfo, _multiDrawStarts, _multiDrawCounts } = inner
    const list = inner._indirectTexture.image.data as Uint32Array
    const bytes = geometry.index?.array.BYTES_PER_ELEMENT ?? 1
    const until = settled ? this.seen : this.listed
    let count = 0
    for (let at = 0; at < until; at++) {
      const id = list[at] as number
      const { geometryIndex } = _instanceInfo[id] as Held
      const range = _geometryInfo[geometryIndex] as { start: number; count: number }
      const drawn = settled || this.touches(id, geometryIndex)
      _multiDrawStarts[at] = drawn ? range.start * bytes : 0
      _multiDrawCounts[at] = drawn ? range.count : 0
      if (drawn) count = at + 1
    }
    inner._multiDrawCount = count
    inner._multiDrawBytesPerElement = bytes
  }
}
