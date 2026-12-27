import * as THREE from 'three'

const castSide = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
} as const

const kept = new Map<string, THREE.MeshDepthMaterial>()

function depthFor(material: THREE.Material) {
  const side = material.shadowSide ?? castSide[material.side]
  const cutout = material.alphaTest > 0 || material.alphaToCoverage
  const source = material as THREE.Material & {
    map?: THREE.Texture | null
    alphaMap?: THREE.Texture | null
  }
  const map = cutout ? (source.map ?? null) : null
  const alphaMap = cutout ? (source.alphaMap ?? null) : null
  const key = `${side}|${cutout}|${map !== null}|${alphaMap !== null}`
  let depth = kept.get(key)
  if (!depth) {
    depth = new THREE.MeshDepthMaterial({ side })
    depth.alphaTest = material.alphaToCoverage ? 0.5 : material.alphaTest
    depth.map = map
    depth.alphaMap = alphaMap
    kept.set(key, depth)
  }
  return depth
}

export function shadowTwins(root: THREE.Object3D) {
  const group = new THREE.Group()
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    for (const material of [part.material].flat()) {
      const depth = part.customDepthMaterial ?? depthFor(material)
      let twin: THREE.Mesh
      if (part instanceof THREE.SkinnedMesh) {
        const skinned = new THREE.SkinnedMesh(part.geometry, depth)
        skinned.bind(part.skeleton, part.bindMatrix)
        skinned.boundingSphere = part.boundingSphere
        twin = skinned
      } else if (part instanceof THREE.InstancedMesh) {
        const many = new THREE.InstancedMesh(part.geometry, depth, 1)
        many.instanceColor = part.instanceColor
        twin = many
      } else if (part instanceof THREE.BatchedMesh) {
        twin = Object.create(part, {
          children: { value: [] },
          parent: { value: null, writable: true },
          material: { value: depth },
        }) as THREE.BatchedMesh
      } else twin = new THREE.Mesh(part.geometry, depth)
      twin.frustumCulled = false
      group.add(twin)
    }
  })
  return group
}
