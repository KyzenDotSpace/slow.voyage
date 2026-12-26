import * as THREE from 'three'

export const filterPace = {
  frames: 4,
  samples: 256,
  rough: 768,
  roughest: 3,
}

type Render = (target: THREE.WebGLCubeRenderTarget, level: number, material: THREE.Material) => void

interface Workings {
  _boxMesh: THREE.Mesh
  _setSize: (size: number) => void
  _allocateTarget: () => THREE.WebGLCubeRenderTarget
  _getSourceTarget: () => THREE.WebGLCubeRenderTarget
  _textureToCubemap: (texture: THREE.Texture) => void
  _applyPMREM: (target: THREE.WebGLCubeRenderTarget) => void
  _renderCube: Render
}

export function filterReads(size: number, level: number, levels: number) {
  const side = size >> level
  const samples =
    level === 0 ? 1 : level >= levels - filterPace.roughest ? filterPace.rough : filterPace.samples
  return side * side * samples
}

export function filterPlan(size: number, levels: number, frames = filterPace.frames) {
  const steps = Array.from({ length: frames }, () => ({ reads: 0, faces: new Set<number>() }))
  const first = steps[0]
  if (!first) return []
  for (let face = 0; face < 6; face++) {
    first.faces.add(face)
    first.reads += (2 + 1 / 3) * size * size
  }
  for (let level = 1; level < levels; level++)
    for (let face = 0; face < 6; face++) {
      const step = steps.reduce((least, other) => (other.reads < least.reads ? other : least))
      step.faces.add(level * 6 + face)
      step.reads += filterReads(size, level, levels)
    }
  return steps
}

function exchange(renderer: THREE.WebGLRenderer, one: object, other: object, key: string) {
  const left = renderer.properties.get(one) as Record<string, unknown>
  const right = renderer.properties.get(other) as Record<string, unknown>
  const held = left[key]
  left[key] = right[key]
  right[key] = held
}

export class MirrorFilter {
  readonly target: THREE.WebGLCubeRenderTarget
  readonly plan: ReturnType<typeof filterPlan>
  private readonly spare: THREE.WebGLCubeRenderTarget
  private readonly generator: THREE.PMREMGenerator
  private readonly workings: Workings
  private readonly rig: THREE.CubeCamera
  private stage = -1

  constructor(renderer: THREE.WebGLRenderer, size: number) {
    this.generator = new THREE.PMREMGenerator(renderer)
    const workings = this.generator as unknown as Workings
    this.workings = workings
    workings._setSize(size)
    this.target = workings._allocateTarget()
    this.spare = workings._allocateTarget()
    this.rig = new THREE.CubeCamera(1, 10, this.target)
    this.plan = filterPlan(size, this.target.texture.mipmaps.length)
    workings._renderCube = (target, level, material) => {
      const faces = target === this.spare ? this.plan[this.stage]?.faces : null
      const side = target.width >> level
      workings._boxMesh.material = material
      target.viewport.set(0, 0, side, side)
      for (let face = 0; face < 6; face++) {
        if (faces && !faces.has(level * 6 + face)) continue
        const camera = this.rig.children[face]
        if (!(camera instanceof THREE.PerspectiveCamera)) continue
        target.texture.mipmapsAutoUpdate = face === 5
        renderer.setRenderTarget(target, face, level)
        renderer.render(workings._boxMesh as unknown as THREE.Scene, camera)
      }
      target.viewport.set(0, 0, target.width, target.height)
    }
  }

  get texture() {
    return this.target.texture
  }

  get busy() {
    return this.stage >= 0
  }

  start(renderer: THREE.WebGLRenderer) {
    if (this.busy) return
    renderer.initRenderTarget(this.target)
    renderer.initRenderTarget(this.spare)
    if (this.rig.coordinateSystem !== renderer.coordinateSystem) {
      this.rig.coordinateSystem = renderer.coordinateSystem
      this.rig.updateCoordinateSystem()
    }
    this.rig.updateMatrixWorld(true)
    this.stage = 0
  }

  step(renderer: THREE.WebGLRenderer, image: THREE.Texture) {
    if (!this.busy) return false
    const held = renderer.getRenderTarget()
    const xr = renderer.xr.enabled
    renderer.xr.enabled = false
    if (this.stage === 0) this.workings._textureToCubemap(image)
    this.workings._applyPMREM(this.spare)
    renderer.setRenderTarget(held)
    renderer.xr.enabled = xr
    if (++this.stage < this.plan.length) return false
    this.stage = -1
    exchange(renderer, this.target, this.spare, '__webglFramebuffer')
    exchange(renderer, this.target.texture, this.spare.texture, '__webglTexture')
    return true
  }

  dispose() {
    this.generator.dispose()
    this.target.dispose()
    this.spare.dispose()
  }
}
