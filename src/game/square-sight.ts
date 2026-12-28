import * as THREE from 'three'
import { farGround } from './far-ground'

const view = new THREE.Matrix4()
const sight = new THREE.Frustum()
const placed = new THREE.Box3()

function shapeBox(mesh: THREE.Mesh) {
  if (mesh instanceof THREE.InstancedMesh) {
    if (!mesh.boundingBox && mesh.boundingSphere)
      mesh.boundingBox = mesh.boundingSphere.getBoundingBox(new THREE.Box3())
    return mesh.boundingBox
  }
  const { geometry } = mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  return geometry.boundingBox
}

export class SquareSight {
  private hidden: THREE.Object3D[] = []

  constructor(private groups: readonly THREE.Object3D[]) {}

  aim(camera: THREE.Camera) {
    this.restore()
    if (!camera.layers.isEnabled(0)) return
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    sight.setFromProjectionMatrix(view, camera.coordinateSystem, camera.reversedDepth)
    for (const group of this.groups) if (group.visible) this.sift(group)
  }

  restore() {
    for (const part of this.hidden) part.visible = true
    this.hidden.length = 0
  }

  private sift(parent: THREE.Object3D) {
    for (const part of parent.children) {
      if (!part.visible) continue
      if (part instanceof THREE.Mesh) {
        if (part.castShadow || !part.frustumCulled) continue
        const box = shapeBox(part)
        if (!box) continue
        placed.copy(box).applyMatrix4(part.matrixWorld)
        if (!(part instanceof THREE.InstancedMesh))
          placed.min.y = Math.min(placed.min.y, farGround.value.z)
        if (sight.intersectsBox(placed)) continue
        part.visible = false
        this.hidden.push(part)
      } else this.sift(part)
    }
  }
}

export function watchSquares(scene: THREE.Scene, groups: readonly THREE.Object3D[]) {
  const squares = new SquareSight(groups)
  scene.onBeforeRender = (_renderer, _scene, camera) => squares.aim(camera)
  scene.onAfterRender = () => squares.restore()
  return squares
}
