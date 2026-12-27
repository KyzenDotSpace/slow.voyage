import * as THREE from 'three'
import { instances } from './instances'
import { fadedMaterial } from './lod-fade'

export interface Specimen {
  material: THREE.Material
  geometry?: THREE.BufferGeometry
  instanced?: boolean
  batched?: boolean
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

function batchedSpecimen(form: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.BatchedMesh(1, form.getAttribute('position').count, 0, material)
  mesh.addInstance(mesh.addGeometry(form))
  return mesh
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
  for (const { material, geometry, instanced, batched, tinted, shadowed, rgba, depth } of list) {
    const form = geometry ?? (rgba ? rgbaShape : shape)
    const mesh = batched
      ? batchedSpecimen(form, material)
      : instanced
        ? instances(form, material, 1)
        : new THREE.Mesh(form, material)
    if (tinted && mesh instanceof THREE.BatchedMesh) mesh.setColorAt(0, new THREE.Color())
    if (mesh instanceof THREE.InstancedMesh) {
      const at = geometry ? new THREE.Matrix4().makeScale(0, 0, 0) : new THREE.Matrix4()
      mesh.setMatrixAt(0, at)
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
      for (const child of group.children)
        if (child instanceof THREE.InstancedMesh || child instanceof THREE.BatchedMesh)
          child.dispose()
    },
  }
}
