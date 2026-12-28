import type * as THREE from 'three'

export const drawRank = {
  subject: 0,
  road: 10,
  marking: 20,
  solid: 30,
  beside: 40,
  near: 50,
  tufts: 60,
  verge: 70,
  ground: 80,
  strewn: 90,
  plants: 100,
  wood: 110,
  open: 117,
  blades: 120,
  herbs: 130,
  distant: 140,
  water: 150,
  sky: 160,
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

export function ascending(a: number, b: number) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function nearFirst(a: Drawable, b: Drawable) {
  return (
    ascending(a.groupOrder, b.groupOrder) ||
    ascending(a.renderOrder, b.renderOrder) ||
    ascending(rankOf(a), rankOf(b)) ||
    ascending(a.material.id, b.material.id) ||
    ascending(a.materialVariant, b.materialVariant) ||
    ascending(a.z, b.z) ||
    ascending(a.id, b.id)
  )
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
