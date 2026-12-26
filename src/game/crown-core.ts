import * as THREE from 'three'
import type { Foliage } from './foliage'

export const coreRank = { beside: 3.5, near: 3.6, view: 3.7 } as const

export type CoredBand = keyof typeof coreRank

export const coredBands = Object.keys(coreRank) as CoredBand[]

const lastCut = 'foliageDither)) discard;'

export function cutOnly(fragment: string) {
  const at = fragment.lastIndexOf(lastCut)
  if (at < 0) throw new Error('The leaf shader has no last cut')
  return `${fragment.slice(0, at + lastCut.length)}
gl_FragColor = vec4(0.0, 0.0, 0.0, diffuseColor.a);
}`
}

export function samePlace(vertex: string) {
  return `invariant gl_Position;\n${vertex}`
}

function shadeOnce(this: THREE.Object3D) {
  const material = (this as THREE.Mesh).material as THREE.Material
  material.depthFunc = THREE.EqualDepth
  material.depthWrite = false
}

function shadeFreely(this: THREE.Object3D) {
  const material = (this as THREE.Mesh).material as THREE.Material
  material.depthFunc = THREE.LessEqualDepth
  material.depthWrite = true
}

export class CrownCores {
  readonly group = new THREE.Group()
  readonly material: THREE.MeshStandardMaterial
  private cores = new Map<THREE.InstancedMesh, THREE.InstancedMesh>()
  private worn: number
  constructor(private leaves: Pick<Foliage, 'treeMaterial' | 'treeGeometries'>) {
    this.group.name = 'crown-cores'
    this.group.matrixAutoUpdate = false
    const { treeMaterial, treeGeometries } = leaves
    this.worn = treeMaterial.version
    this.material = new THREE.MeshStandardMaterial().copy(treeMaterial)
    this.material.name = 'crown-core'
    this.material.colorWrite = false
    this.material.onBeforeCompile = (shader, renderer) => {
      treeMaterial.onBeforeCompile(shader, renderer)
      shader.fragmentShader = cutOnly(shader.fragmentShader)
    }
    this.material.customProgramCacheKey = () => `crown-core-${treeMaterial.customProgramCacheKey()}`
    const first = new THREE.InstancedMesh(treeGeometries[0], this.material, 1)
    first.setColorAt(0, new THREE.Color(1, 1, 1))
    first.receiveShadow = true
    first.visible = false
    this.group.add(first)
  }
  refresh() {
    const { alphaToCoverage, alphaTest, version } = this.leaves.treeMaterial
    if (
      this.worn === version &&
      this.material.alphaToCoverage === alphaToCoverage &&
      this.material.alphaTest === alphaTest
    )
      return
    this.worn = version
    this.material.alphaToCoverage = alphaToCoverage
    this.material.alphaTest = alphaTest
    this.material.needsUpdate = true
  }
  follow(crowns: THREE.InstancedMesh, band: CoredBand) {
    let core = this.cores.get(crowns)
    if (!core) {
      core = new THREE.InstancedMesh(crowns.geometry, this.material, 0)
      core.name = `crown-core-${band}`
      core.userData.drawRank = coreRank[band]
      core.frustumCulled = false
      core.matrixAutoUpdate = false
      core.receiveShadow = crowns.receiveShadow
      core.layers.mask = crowns.layers.mask
      crowns.onBeforeRender = shadeOnce
      crowns.onAfterRender = shadeFreely
      this.cores.set(crowns, core)
      this.group.add(core)
    }
    core.instanceMatrix = crowns.instanceMatrix
    core.instanceColor = crowns.instanceColor
    core.count = crowns.count
    if (core.position.equals(crowns.position)) return
    core.position.copy(crowns.position)
    core.updateMatrix()
    core.matrixWorldNeedsUpdate = true
  }
  dispose() {
    this.cores.clear()
    this.group.clear()
    this.material.dispose()
  }
}
