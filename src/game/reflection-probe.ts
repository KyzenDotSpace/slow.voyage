import * as THREE from 'three'

export const probeDetail = { size: 256, ultra: 512, near: 0.4, far: 1400, lift: 1.05, bands: 2 }

const slots = 6 * probeDetail.bands

export function probeDue(frame: number, cadence: number) {
  const step = (frame: number) => Math.floor((frame * probeDetail.bands) / cadence)
  return frame === 0 || step(frame) !== step(frame - 1)
}

export function probeSlot(slot: number) {
  const turn = slot % slots
  return { face: Math.floor(turn / probeDetail.bands), band: turn % probeDetail.bands }
}

export class ReflectionProbe {
  target: THREE.WebGLCubeRenderTarget
  rig: THREE.CubeCamera
  ready = false
  private frame = 0
  private slot = 0
  private drawn = 0
  constructor(size = probeDetail.size) {
    this.target = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.rig = new THREE.CubeCamera(probeDetail.near, probeDetail.far, this.target)
  }
  get texture() {
    return this.target.texture
  }
  get centre() {
    return this.rig.position
  }
  update(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    centre: THREE.Vector3,
    hidden: readonly THREE.Object3D[],
    cadence = 1,
  ) {
    if (!probeDue(this.frame++, cadence)) return
    const { face, band } = probeSlot(this.slot++)
    const rig = this.rig
    if ((face === 0 && band === 0) || !this.drawn) {
      rig.position.copy(centre)
      rig.position.y += probeDetail.lift
      if (rig.coordinateSystem !== renderer.coordinateSystem) {
        rig.coordinateSystem = renderer.coordinateSystem
        rig.updateCoordinateSystem()
      }
      rig.updateMatrixWorld(true)
    }
    const camera = rig.children[face]
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const shown = hidden.map((object) => object.visible)
    for (const object of hidden) object.visible = false
    const held = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    const xr = renderer.xr.enabled
    const tone = renderer.toneMapping
    renderer.shadowMap.autoUpdate = false
    renderer.xr.enabled = false
    renderer.toneMapping = THREE.NoToneMapping
    const texture = this.target.texture
    const last = face === 5 && band === probeDetail.bands - 1
    texture.generateMipmaps = last
    const size = this.target.width
    const height = size / probeDetail.bands
    camera.setViewOffset(size, size, 0, band * height, size, height)
    this.target.viewport.set(0, size - (band + 1) * height, size, height)
    this.target.scissor.copy(this.target.viewport)
    this.target.scissorTest = true
    renderer.setRenderTarget(this.target, face)
    renderer.render(scene, camera)
    camera.clearViewOffset()
    this.target.viewport.set(0, 0, size, size)
    this.target.scissor.set(0, 0, size, size)
    this.target.scissorTest = false
    renderer.setRenderTarget(held)
    renderer.shadowMap.autoUpdate = shadows
    renderer.xr.enabled = xr
    renderer.toneMapping = tone
    for (const [index, object] of hidden.entries()) object.visible = shown[index] ?? true
    this.drawn++
    if (last && this.drawn >= slots) {
      texture.needsPMREMUpdate = true
      this.ready = true
    }
  }
  dispose() {
    this.target.dispose()
  }
}
