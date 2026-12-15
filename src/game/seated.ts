import * as THREE from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { loadPerson, solveLimb } from './garage-crew'
import type { Settings } from './world'

export class SeatedDriver {
  private body: THREE.Object3D | null = null
  private pending = false
  private disposed = false
  private materials = new Set<THREE.Material>()
  private head: THREE.Object3D | null = null
  private rest = new THREE.Quaternion()
  private glance = 0

  private async prepare() {
    this.pending = true
    const template = await loadPerson()
    if (this.disposed) return
    const body = clone(template.scene)
    body.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.castShadow = part.receiveShadow = true
      part.frustumCulled = false
      const dress = (original: THREE.Material) => {
        const material = original.clone()
        if (material instanceof THREE.MeshStandardMaterial) {
          if (material.name === 'Shirt') material.color.set('#2e3942')
          if (material.name === 'Pants') material.color.set('#282a2b')
          material.metalness = 0
          material.roughness = 0.84
        }
        this.materials.add(material)
        return material
      }
      part.material = Array.isArray(part.material) ? part.material.map(dress) : dress(part.material)
    })
    body.updateMatrixWorld(true)
    for (const [side, sign] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      const reach = (limb: string, end: string, target: THREE.Vector3, bend: THREE.Vector3) => {
        const upper = body.getObjectByName(`Upper${limb}${side}`)
        const lower = body.getObjectByName(`Lower${limb}${side}`)
        const tip = body.getObjectByName(`${end}${side}`)
        if (upper && lower && tip) solveLimb(upper, lower, tip, target, bend, 1)
      }
      reach(
        'Leg',
        'Foot',
        new THREE.Vector3(sign * 0.115, 0.63, 0.65),
        new THREE.Vector3(sign * 0.1, 1, 0),
      )
      reach(
        'Arm',
        'Hand',
        new THREE.Vector3(sign * 0.174, 1.26, 0.435),
        new THREE.Vector3(sign * 0.28, -1, 0),
      )
    }
    this.head = body.getObjectByName('Head') ?? null
    if (this.head) this.rest.copy(this.head.quaternion)
    body.rotation.y = Math.PI
    body.scale.setScalar(0.9)
    this.body = body
  }
  update(
    group: THREE.Group,
    settings: Settings,
    visible: boolean,
    steering: number,
    braking: boolean,
    dt: number,
  ) {
    const open = settings.vehicle === 'roadster' || settings.engineCar === 'Ferrari 458 Spider'
    if (!open || !visible) {
      this.detach()
      return
    }
    if (!this.pending) void this.prepare().catch(() => {})
    const body = this.body
    if (!body) return
    if (body.parent !== group) group.add(body)
    body.position.set(
      settings.rightHandDrive ? 0.3 : -0.3,
      settings.engineCar ? -0.365 : -0.316,
      settings.engineCar ? 0.19 : 0.28,
    )
    this.glance = THREE.MathUtils.damp(
      this.glance,
      THREE.MathUtils.clamp(steering * 2, -0.46, 0.46),
      5,
      dt,
    )
    if (this.head) {
      this.head.quaternion.copy(this.rest)
      this.head.rotateY(this.glance)
      this.head.rotateX(braking ? 0.045 : 0)
    }
  }
  detach() {
    this.body?.removeFromParent()
  }
  dispose() {
    this.disposed = true
    this.detach()
    this.body?.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh) part.skeleton.dispose()
    })
    for (const material of this.materials) material.dispose()
  }
}
