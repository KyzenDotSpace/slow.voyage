import * as THREE from 'three'
import { roadPoint } from './road'
import type { World } from './world'

export const finishLook = {
  length: 10,
  rows: 8,
  square: 1.1,
  stretch: 2.5,
  lift: 0.035,
  columns: 12,
  day: 0.04,
  night: 0.32,
} as const

export function finishStrip(world: World, line: number) {
  const { length, rows, square, stretch, lift, columns } = finishLook
  const { halfWidth } = world.roadway
  const positions: number[] = []
  const normals: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= rows; row++) {
    const s = line + (row / rows) * length
    const road = world.road(s)
    for (let column = 0; column <= columns; column++) {
      const across = (column / columns) * 2 * halfWidth - halfWidth
      const point = roadPoint(road, s, across)
      const { height } = world.surface(point.x, point.s, road.y)
      positions.push(point.x, height + lift, line - point.s)
      normals.push(0, 1, 0)
      uv.push((across + halfWidth) / square / 2, ((row / rows) * length) / stretch / 2)
      if (row === rows || column === columns) continue
      const at = row * (columns + 1) + column
      indices.push(at, at + 1, at + columns + 1, at + 1, at + columns + 2, at + columns + 1)
    }
  }
  const strip = new THREE.BufferGeometry()
  strip.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  strip.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  strip.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  strip.setIndex(indices)
  return strip
}

function chequers() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#f1efe6'
    context.fillRect(0, 0, 128, 128)
    context.fillStyle = '#17191a'
    context.fillRect(0, 0, 64, 64)
    context.fillRect(64, 64, 64, 64)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 16
  return texture
}

export class FinishLine {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly map = chequers()

  constructor(world: World, line: number) {
    const material = new THREE.MeshStandardMaterial({
      map: this.map,
      emissiveMap: this.map,
      emissive: '#ffffff',
      emissiveIntensity: finishLook.day,
      roughness: 0.6,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
    material.defines = { ...material.defines, CLOSURE_MARK: '' }
    this.mesh = new THREE.InstancedMesh(finishStrip(world, line), material, 1)
    this.mesh.setMatrixAt(0, new THREE.Matrix4())
    this.mesh.position.z = -line
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.userData.label = 'finish-line'
  }

  light(dark: boolean) {
    this.mesh.material.emissiveIntensity = dark ? finishLook.night : finishLook.day
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
    this.map.dispose()
  }
}
