import * as THREE from 'three'
import { instances } from './instances'
import { fadedMaterial } from './lod-fade'

export interface Specimen {
  material: THREE.Material
  instanced?: boolean
  tinted?: boolean
  shadowed?: boolean
  rgba?: boolean
  depth?: THREE.Material
}

function specimenShape(channels: number) {
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3))
  shape.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(6).fill(0), 2))
  shape.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(new Array(channels * 3).fill(1), channels),
  )
  return shape
}

export function withFades(list: readonly Specimen[]): Specimen[] {
  return [
    ...list,
    ...list.map((specimen) => ({ ...specimen, material: fadedMaterial(specimen.material, 0.5) })),
  ]
}

export function specimens(list: readonly Specimen[]) {
  const shape = specimenShape(3)
  const rgbaShape = specimenShape(4)
  const group = new THREE.Group()
  for (const { material, instanced, tinted, shadowed, rgba, depth } of list) {
    const form = rgba ? rgbaShape : shape
    const mesh = instanced ? instances(form, material, 1) : new THREE.Mesh(form, material)
    if (mesh instanceof THREE.InstancedMesh) {
      mesh.setMatrixAt(0, new THREE.Matrix4())
      if (tinted) mesh.setColorAt(0, new THREE.Color())
    }
    mesh.frustumCulled = false
    mesh.castShadow = shadowed === true
    mesh.receiveShadow = true
    if (depth) mesh.customDepthMaterial = depth
    group.add(mesh)
  }
  return {
    group,
    dispose: () => {
      group.removeFromParent()
      shape.dispose()
      rgbaShape.dispose()
      for (const child of group.children) if (child instanceof THREE.InstancedMesh) child.dispose()
    },
  }
}
