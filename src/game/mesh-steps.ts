import * as THREE from 'three'
import { coarseFrom } from './coarse-ground'
import { leanFocal } from './lean-plants'

export interface ShapeStep {
  geometry: THREE.BufferGeometry
  error: number
}

interface Stepped {
  mesh: THREE.InstancedMesh
  steps: readonly ShapeStep[]
  box: THREE.Box3
}

const eye = new THREE.Vector3()

export class SteppedMeshes {
  private held = new Set<Stepped>()
  get size() {
    return this.held.size
  }
  add(mesh: THREE.InstancedMesh, steps: readonly ShapeStep[]) {
    mesh.computeBoundingBox()
    const stepped = { mesh, steps, box: (mesh.boundingBox as THREE.Box3).clone() }
    this.held.add(stepped)
    mesh.addEventListener('dispose', () => this.held.delete(stepped))
  }
  choose(camera: THREE.Camera) {
    const focal = (camera.projectionMatrix.elements[5] as number) * leanFocal
    for (const { mesh, steps, box } of this.held) {
      if (!mesh.parent) continue
      const away = box.distanceToPoint(eye.copy(camera.position).sub(mesh.parent.position))
      let chosen = steps[0] as ShapeStep
      for (const step of steps) if (away >= coarseFrom(step.error, focal)) chosen = step
      if (mesh.geometry !== chosen.geometry) mesh.geometry = chosen.geometry
    }
  }
}
