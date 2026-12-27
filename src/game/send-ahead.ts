import * as THREE from 'three'
import type { ListedBatch } from './listed-batch'
import { shadowLayer } from './shadow-layer'

export interface Ahead {
  batches: Iterable<ListedBatch>
  textures: Iterable<THREE.Texture | null | undefined>
  shaded: Iterable<THREE.Object3D | null | undefined>
}

function standing(object: THREE.Object3D) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (!at.visible) return false
  return true
}

export class SendAhead {
  readonly courier = new THREE.Mesh(new THREE.BufferGeometry(), [] as THREE.Material[])
  private sent = new WeakMap<object, number>()

  constructor(private renderer: Pick<THREE.WebGLRenderer, 'initTexture'>) {
    this.courier.name = 'shadow-courier'
    this.courier.frustumCulled = false
    this.courier.matrixAutoUpdate = false
    this.courier.visible = false
    this.courier.geometry.boundingSphere = new THREE.Sphere()
  }

  update(camera: THREE.Camera, { batches, textures, shaded }: Ahead) {
    camera.updateMatrixWorld()
    for (const batch of batches) {
      if (!standing(batch)) continue
      batch.arrange(camera, (batch.material as THREE.Material).transparent)
      this.bring(batch.lists)
    }
    this.bring(textures)
    this.carry(shaded)
  }

  private fresh(held: { version: number }) {
    if (this.sent.get(held) === held.version) return false
    this.sent.set(held, held.version)
    return true
  }

  private bring(textures: Iterable<THREE.Texture | null | undefined>) {
    for (const texture of textures)
      if (texture?.version && this.fresh(texture)) this.renderer.initTexture(texture)
  }

  private carry(groups: Ahead['shaded']) {
    const attributes: Record<string, THREE.BufferAttribute> = {}
    let count = 0
    const add = (attribute: THREE.BufferAttribute | null) => {
      if (attribute && this.fresh(attribute)) attributes[`shade${count++}`] = attribute
    }
    for (const group of groups) {
      if (!group || !standing(group)) continue
      for (const mesh of group.children) {
        if (mesh.layers.mask !== 1 << shadowLayer || !mesh.visible) continue
        if (!(mesh instanceof THREE.Mesh)) continue
        if (mesh instanceof THREE.InstancedMesh) {
          if (!mesh.count) continue
          add(mesh.instanceMatrix)
          add(mesh.instanceColor)
        }
        for (const attribute of Object.values(mesh.geometry.attributes))
          if (attribute instanceof THREE.InstancedBufferAttribute) add(attribute)
      }
    }
    this.courier.geometry.attributes = attributes
    this.courier.visible = count > 0
  }
}
