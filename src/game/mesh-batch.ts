import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function patterned(material: THREE.Material) {
  return material instanceof THREE.MeshStandardMaterial && !!(material.map || material.normalMap)
}

function moving(object: THREE.Object3D, root: THREE.Object3D, animated: readonly THREE.Object3D[]) {
  let ancestor: THREE.Object3D | null = object
  while (ancestor && ancestor !== root) {
    if (animated.includes(ancestor)) return true
    ancestor = ancestor.parent
  }
  return false
}

function hidden(object: THREE.Object3D, root: THREE.Object3D) {
  let ancestor: THREE.Object3D | null = object
  while (ancestor && ancestor !== root) {
    if (!ancestor.visible) return true
    ancestor = ancestor.parent
  }
  return false
}

export function batchInstances(root: THREE.Object3D, animated: readonly THREE.Object3D[] = []) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert()
  const lines = new Map<string, THREE.InstancedMesh[]>()
  root.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh) || object.instanceColor) return
    if (Array.isArray(object.material) || moving(object, root, animated) || hidden(object, root))
      return
    const { type, parameters } = object.geometry
    if (!parameters) return
    const key = [object.material.uuid, type, JSON.stringify(parameters)].join()
    lines.set(key, [...(lines.get(key) ?? []), object])
  })
  const matrix = new THREE.Matrix4()
  for (const meshes of lines.values()) {
    const [first] = meshes
    if (!first || meshes.length < 2) continue
    const joined = new THREE.InstancedMesh(
      first.geometry,
      first.material,
      meshes.reduce((sum, mesh) => sum + mesh.count, 0),
    )
    joined.name = first.name
    let slot = 0
    for (const mesh of meshes) {
      const place = inverse.clone().multiply(mesh.matrixWorld)
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix)
        joined.setMatrixAt(slot++, matrix.premultiply(place))
      }
      mesh.removeFromParent()
      if (mesh.geometry !== joined.geometry) mesh.geometry.dispose()
      mesh.dispose()
    }
    joined.computeBoundingSphere()
    root.add(joined)
  }
}

export function batchMeshes(root: THREE.Object3D, animated: readonly THREE.Object3D[] = []) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert()
  const materials = new Map<THREE.Material, THREE.Mesh[]>()
  root.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      object instanceof THREE.InstancedMesh ||
      Array.isArray(object.material) ||
      (patterned(object.material) && !object.geometry.hasAttribute('uv')) ||
      moving(object, root, animated) ||
      hidden(object, root)
    )
      return
    const meshes = materials.get(object.material) ?? []
    meshes.push(object)
    materials.set(object.material, meshes)
  })
  const replaced = new Set<THREE.BufferGeometry>()
  for (const [material, meshes] of materials) {
    if (meshes.length < 2) continue
    const kept = patterned(material) ? ['position', 'normal', 'uv'] : ['position', 'normal']
    const geometries = meshes.map((mesh) => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld))
      for (const attribute of Object.keys(geometry.attributes))
        if (!kept.includes(attribute)) geometry.deleteAttribute(attribute)
      return geometry
    })
    const merged = mergeGeometries(geometries)
    for (const geometry of geometries) geometry.dispose()
    if (!merged) throw new Error('Vehicle surfaces could not be batched')
    for (const mesh of meshes) {
      replaced.add(mesh.geometry)
      mesh.removeFromParent()
    }
    root.add(new THREE.Mesh(merged, material))
  }
  const retained = new Set<THREE.BufferGeometry>()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) retained.add(object.geometry)
  })
  for (const geometry of replaced) if (!retained.has(geometry)) geometry.dispose()
}
