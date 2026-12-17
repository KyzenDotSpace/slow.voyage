import * as THREE from 'three'
import type { Footprint } from './collision'

export const contactShade = {
  opacity: 0.86,
  margin: 1.06,
  lift: 0.045,
  columns: 4,
  rows: 8,
  fadeHeight: 1.4,
  faintest: 0.2,
  size: [48, 96] as const,
  corner: 0.32,
  inside: 0.16,
  outside: 0.05,
  rim: 0.5,
  core: 0.93,
}

export const tyreShade = { size: 32, width: 1.25, length: 0.9, opacity: 0.92, core: 0.42 }

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function underbodyShade(across: number, along: number) {
  const { margin, corner, inside, outside, rim, core } = contactShade
  const edge = 1 / margin
  const qx = Math.abs(across) - (edge - corner)
  const qy = Math.abs(along) - (edge - corner)
  const outer = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const distance = outer + Math.min(Math.max(qx, qy), 0) - corner
  const covered = smooth(outside, -inside, distance)
  const middle = (1 - across * across) * (1 - along ** 4)
  return covered * (rim + (core - rim) * smooth(0, 0.8, middle))
}

export function tyrePatch(across: number, along: number) {
  const reach = Math.hypot(across, along * 0.8)
  return smooth(1, tyreShade.core, reach) * (0.55 + 0.45 * smooth(0.75, 0, reach))
}

function shadeTexture(
  width: number,
  height: number,
  shade: (across: number, along: number) => number,
) {
  const pixels = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const index = (row * width + column) * 4
      pixels.fill(255, index, index + 3)
      pixels[index + 3] = Math.round(
        255 * shade(((column + 0.5) / width) * 2 - 1, ((row + 0.5) / height) * 2 - 1),
      )
    }
  const texture = new THREE.DataTexture(pixels, width, height)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function shadeMaterial(map: THREE.Texture, opacity: number) {
  return new THREE.MeshBasicMaterial({
    map,
    color: '#000000',
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: false,
  })
}

export function contactShadow() {
  const geometry = new THREE.PlaneGeometry(1, 1, contactShade.columns, contactShade.rows)
  geometry.rotateX(-Math.PI / 2)
  const [width, height] = contactShade.size
  const mesh = new THREE.Mesh(
    geometry,
    shadeMaterial(shadeTexture(width, height, underbodyShade), contactShade.opacity),
  )
  mesh.renderOrder = 1
  mesh.frustumCulled = false
  return mesh
}

export function underbodyShadows(count: number) {
  const [width, height] = contactShade.size
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    shadeMaterial(shadeTexture(width, height, underbodyShade), contactShade.opacity),
    count,
  )
  mesh.renderOrder = 1
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  return mesh
}

export function tyreShadow(count: number) {
  const { size, opacity } = tyreShade
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    shadeMaterial(shadeTexture(size, size, tyrePatch), opacity),
    count,
  )
  mesh.renderOrder = 1
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}

interface Ground {
  surface(x: number, s: number): { height: number }
}

interface Pose {
  x: number
  s: number
  y: number
  yaw: number
}

export function contactPatch(
  world: Ground,
  pose: Pose,
  footprint: Footprint,
  positions: Float32Array | number[],
) {
  const { columns, rows, margin, lift } = contactShade
  const width = footprint.halfWidth * 2 * margin
  const length = (footprint.front + footprint.rear) * margin
  const centre = (footprint.front - footprint.rear) / 2
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  let index = 0
  let total = 0
  for (let row = 0; row <= rows; row++) {
    const along = centre + (0.5 - row / rows) * length
    for (let column = 0; column <= columns; column++) {
      const across = (column / columns - 0.5) * width
      const x = pose.x + across * cos - along * sin
      const s = pose.s + across * sin + along * cos
      const height = world.surface(x, s).height
      total += height
      positions[index++] = x
      positions[index++] = height + lift
      positions[index++] = pose.s - s
    }
  }
  const ground = total / ((rows + 1) * (columns + 1))
  const gap = Math.max(0, pose.y - ground)
  return {
    ground,
    strength: Math.max(contactShade.faintest, 1 - gap / contactShade.fadeHeight),
  }
}

interface Resting {
  x: number
  y: number
  s: number
  yaw: number
  slopeX: number
  slopeS: number
}

export const restingShade = { lift: 0.06 }

export function layShade(
  matrix: THREE.Matrix4,
  spot: Resting,
  width: number,
  length: number,
  anchor: number,
) {
  const scale = 1 / Math.hypot(spot.slopeX, 1, spot.slopeS)
  const upX = -spot.slopeX * scale
  const upY = scale
  const upZ = spot.slopeS * scale
  const cos = Math.cos(spot.yaw)
  const sin = Math.sin(spot.yaw)
  const lean = cos * upX - sin * upZ
  let sideX = cos - upX * lean
  let sideY = -upY * lean
  let sideZ = -sin - upZ * lean
  const side = 1 / Math.hypot(sideX, sideY, sideZ)
  sideX *= side
  sideY *= side
  sideZ *= side
  const aheadX = sideY * upZ - sideZ * upY
  const aheadY = sideZ * upX - sideX * upZ
  const aheadZ = sideX * upY - sideY * upX
  return matrix.set(
    sideX * width,
    upX,
    aheadX * length,
    spot.x,
    sideY * width,
    upY,
    aheadY * length,
    spot.y + restingShade.lift,
    sideZ * width,
    upZ,
    aheadZ * length,
    anchor - spot.s,
    0,
    0,
    0,
    1,
  )
}
