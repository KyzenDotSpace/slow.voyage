import type * as THREE from 'three'

export const drawRank = {
  subject: 0,
  road: 1,
  marking: 2,
  solid: 3,
  beside: 4,
  near: 5,
  tufts: 6,
  verge: 7,
  ground: 8,
  strewn: 9,
  plants: 10,
  wood: 11,
  open: 11.7,
  blades: 12,
  herbs: 13,
  distant: 14,
  water: 15,
  sky: 16,
} as const

export type DrawRank = (typeof drawRank)[keyof typeof drawRank]

export const subjectReach = 12

export interface Drawable {
  id: number
  object: THREE.Object3D
  material: THREE.Material
  materialVariant: number
  groupOrder: number
  renderOrder: number
  z: number
}

export function rankMaterial(material: THREE.Material, rank: DrawRank) {
  material.userData.drawRank = rank
  return material
}

export function rankObject(object: THREE.Object3D, rank: DrawRank) {
  object.userData.drawRank = rank
  return object
}

export function subjectDepth(near: number, far: number, reach: number = subjectReach) {
  return (far + near - (2 * far * near) / reach) / (far - near)
}

const subjectWithin = subjectDepth(0.1, 3600)

export function rankOf(drawn: Pick<Drawable, 'object' | 'material' | 'z'>) {
  const { object, material } = drawn
  const rank = object.userData.drawRank ?? material.userData.drawRank
  if (rank !== undefined) return rank as DrawRank
  const { isInstancedMesh, isBatchedMesh } = object as Partial<THREE.InstancedMesh> &
    Partial<THREE.BatchedMesh>
  if (isInstancedMesh) return drawRank.strewn
  if (isBatchedMesh) return drawRank.solid
  return drawn.z < subjectWithin || drawn.z > 1 ? drawRank.subject : drawRank.solid
}

export function nearFirst(a: Drawable, b: Drawable) {
  const settled =
    a.groupOrder - b.groupOrder ||
    a.renderOrder - b.renderOrder ||
    rankOf(a) - rankOf(b) ||
    a.material.id - b.material.id ||
    a.materialVariant - b.materialVariant
  if (settled) return settled
  if (a.z < b.z) return -1
  if (a.z > b.z) return 1
  return a.id - b.id
}

export interface Landed {
  roadMaterial: THREE.Material
  edgeMaterial: THREE.Material
  grassMaterial: THREE.Material
  openMaterial: THREE.Material
  bladeMaterial: THREE.Material
  roamingMaterial: THREE.Material
  foliage: { treeMaterial: THREE.Material; dustMaterial: THREE.Material }
}

export function rankScene(land: Landed, water: THREE.Material, sky: THREE.Material) {
  rankMaterial(land.roadMaterial, drawRank.road)
  rankMaterial(land.edgeMaterial, drawRank.marking)
  rankMaterial(land.grassMaterial, drawRank.verge)
  rankMaterial(land.openMaterial, drawRank.open)
  rankMaterial(land.bladeMaterial, drawRank.blades)
  rankMaterial(land.roamingMaterial, drawRank.blades)
  rankMaterial(land.foliage.treeMaterial, drawRank.plants)
  rankMaterial(land.foliage.dustMaterial, drawRank.plants)
  rankMaterial(water, drawRank.water)
  rankMaterial(sky, drawRank.sky)
}
