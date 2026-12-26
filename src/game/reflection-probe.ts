import * as THREE from 'three'
import { MirrorFilter } from './mirror-filter'

export const probeDetail = {
  size: 256,
  ultra: 512,
  near: 0.4,
  far: 1400,
  lift: 1.05,
  bands: 2,
  frames: 4,
}

const slots = 6 * probeDetail.bands

const untouched = () => {}

function probeStep(frame: number, cadence: number) {
  return Math.floor((frame * probeDetail.bands) / cadence)
}

export function probeDue(frame: number, cadence: number) {
  return frame === 0 || probeStep(frame, cadence) !== probeStep(frame - 1, cadence)
}

export function probeFace(slot: number) {
  return Math.floor((slot % slots) / probeDetail.bands)
}

export function probeBand(slot: number) {
  return (slot % slots) % probeDetail.bands
}

export function hideUnlit(hidden: THREE.Object3D[], group: THREE.Object3D) {
  for (const part of group.children) if (!(part instanceof THREE.Light)) hidden.push(part)
  return hidden
}

export class ReflectionProbe {
  target: THREE.WebGLCubeRenderTarget
  rig: THREE.CubeCamera
  filter: MirrorFilter
  ready = false
  private frame = 0
  private slot = 0
  private drawn = 0
  private shown: boolean[] = []
  constructor(renderer: THREE.WebGLRenderer, size = probeDetail.size) {
    this.target = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.rig = new THREE.CubeCamera(probeDetail.near, probeDetail.far, this.target)
    this.filter = new MirrorFilter(renderer, size)
  }
  get texture() {
    return this.target.texture
  }
  get glossy() {
    return this.filter.texture
  }
  get centre() {
    return this.rig.position
  }
  due(cadence = 1) {
    return probeDue(this.frame, cadence)
  }
  update(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    centre: THREE.Vector3,
    hidden: readonly THREE.Object3D[],
    cadence = 1,
    before: (camera: THREE.PerspectiveCamera) => void = untouched,
  ) {
    if (probeDue(this.frame++, cadence)) this.draw(renderer, scene, centre, hidden, before)
    if (this.filter.step(renderer, this.target.texture)) this.ready = true
  }
  private draw(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    centre: THREE.Vector3,
    hidden: readonly THREE.Object3D[],
    before: (camera: THREE.PerspectiveCamera) => void,
  ) {
    const face = probeFace(this.slot)
    const band = probeBand(this.slot++)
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
    const shown = this.shown
    shown.length = hidden.length
    for (let index = 0; index < hidden.length; index++) {
      const object = hidden[index] as THREE.Object3D
      shown[index] = object.visible
      object.visible = false
    }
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
    before(camera)
    renderer.render(scene, camera)
    camera.clearViewOffset()
    this.target.viewport.set(0, 0, size, size)
    this.target.scissor.set(0, 0, size, size)
    this.target.scissorTest = false
    renderer.setRenderTarget(held)
    renderer.shadowMap.autoUpdate = shadows
    renderer.xr.enabled = xr
    renderer.toneMapping = tone
    for (let index = 0; index < hidden.length; index++)
      (hidden[index] as THREE.Object3D).visible = shown[index] ?? true
    this.drawn++
    if (last && this.drawn >= slots) this.filter.start(renderer)
  }
  dispose() {
    this.target.dispose()
    this.filter.dispose()
  }
}
