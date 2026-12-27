import {
  BackSide,
  type BatchedMesh,
  type BufferGeometry,
  type Camera,
  DoubleSide,
  FrontSide,
  type InstancedMesh,
  type Material,
  type MeshDepthMaterial,
  type Object3D,
  type Scene,
  type Side,
  type SkinnedMesh,
  type WebGLRenderer,
} from 'three'

let lastId = 0

interface Own {
  side?: Side
  version?: number
  alphaTest?: number
  map?: null
  alphaMap?: null
}

const outline: Own = { alphaTest: 0, map: null, alphaMap: null }
const cutKind = 32

function variantOf(material: Material, own: Own) {
  const variant = Object.create(material) as Material
  Object.defineProperty(variant, 'id', { value: --lastId })
  Object.defineProperty(variant, '_listeners', { value: undefined, writable: true })
  for (const [name, value] of Object.entries(own))
    Object.defineProperty(variant, name, { value, writable: true })
  material.addEventListener('dispose', () => variant.dispose())
  return variant
}

export function drawKind(object: Object3D) {
  const instanced = object as InstancedMesh
  if (instanced.isInstancedMesh)
    return 1 + (instanced.instanceColor ? 2 : 0) + (instanced.morphTexture ? 4 : 0)
  if ((object as SkinnedMesh).isSkinnedMesh) return 8
  const batched = object as BatchedMesh & { _colorsTexture?: object | null }
  if (batched.isBatchedMesh) return batched._colorsTexture ? 17 : 16
  return 0
}

export function drawsNothing(object: Object3D) {
  const instanced = object as InstancedMesh
  if (instanced.isInstancedMesh) return instanced.count === 0
  const batched = object as BatchedMesh & { _multiDrawCount?: number }
  return batched.isBatchedMesh === true && batched._multiDrawCount === 0
}

interface Coloured {
  instanceColor?: object | null
  _colorsTexture?: object | null
}

export const emptyDraws = { every: 64 }

interface Faces {
  back: Material
  front: Material
  version: number
}

export class DrawVariants {
  private kinds = new WeakMap<Material, (Material | undefined)[]>()
  private faces = new WeakMap<Material, Faces>()
  private empty = new WeakMap<Object3D, number>()

  idle(object: Object3D) {
    if (!drawsNothing(object)) return false
    const times = this.empty.get(object) ?? 0
    this.empty.set(object, times + 1)
    return times >= emptyDraws.every && times % emptyDraws.every >= 8
  }

  cast(material: Material, object: Object3D) {
    const { map, alphaMap } = material as MeshDepthMaterial
    const cut = material.alphaTest > 0 && !!(map || alphaMap)
    const kind = drawKind(object) + (cut ? cutKind : 0)
    let known = this.kinds.get(material)
    if (!known) {
      known = []
      this.kinds.set(material, known)
    }
    let variant = known[kind]
    if (!variant) {
      variant = variantOf(material, cut ? {} : outline)
      known[kind] = variant
    }
    return variant
  }

  face(material: Material) {
    if (!material.transparent || material.forceSinglePass) return material
    const { side, version } = material
    if (side === DoubleSide) return material
    let faces = this.faces.get(material)
    if (side === BackSide) {
      if (!faces) {
        faces = {
          back: variantOf(material, { side: BackSide, version }),
          front: variantOf(material, { side: FrontSide, version }),
          version,
        }
        this.faces.set(material, faces)
      } else if (version === faces.version) return material
      else if (version !== faces.version + 2) {
        faces.back.needsUpdate = true
        faces.front.needsUpdate = true
      }
      faces.version = version
      return faces.back
    }
    return faces && version === faces.version + 1 ? faces.front : material
  }
}

export function keepDrawVariants(renderer: WebGLRenderer) {
  const variants = new DrawVariants()
  const draw = renderer.renderBufferDirect.bind(renderer)
  renderer.renderBufferDirect = (
    camera: Camera,
    scene: Scene,
    geometry: BufferGeometry,
    material: Material,
    object: Object3D,
    group: Parameters<WebGLRenderer['renderBufferDirect']>[5],
  ) => {
    if (variants.idle(object)) return
    if (scene !== null) return draw(camera, scene, geometry, variants.face(material), object, group)
    const coloured = object as Object3D & Coloured
    const { instanceColor, _colorsTexture } = coloured
    if (instanceColor) coloured.instanceColor = null
    if (_colorsTexture) coloured._colorsTexture = null
    try {
      draw(camera, scene, geometry, variants.cast(material, object), object, group)
    } finally {
      if (instanceColor) coloured.instanceColor = instanceColor
      if (_colorsTexture) coloured._colorsTexture = _colorsTexture
    }
  }
}
