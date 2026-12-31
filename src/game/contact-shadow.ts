import * as THREE from 'three'
import type { Footprint } from './collision'

export const contactShade = {
  opacity: 0.88,
  margin: 1.12,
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

export const tyreShade = { size: 32, width: 1.08, length: 0.7, opacity: 0.97, core: 0.52 }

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
  return smooth(1, tyreShade.core, reach) * (0.6 + 0.4 * smooth(0.8, 0, reach))
}

function fillShade(
  pixels: Uint8Array,
  width: number,
  height: number,
  shade: (across: number, along: number) => number,
) {
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const index = (row * width + column) * 4
      pixels.fill(255, index, index + 3)
      pixels[index + 3] = Math.round(
        255 * shade(((column + 0.5) / width) * 2 - 1, ((row + 0.5) / height) * 2 - 1),
      )
    }
  return pixels
}

function shadeTexture(
  width: number,
  height: number,
  shade: (across: number, along: number) => number,
) {
  const pixels = fillShade(new Uint8Array(width * height * 4), width, height, shade)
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

export const undersideLook = { floor: 0.05, reach: 0.55, near: 2, far: 9, depth: 0.42, edge: 2 }

export interface UndersideGrid {
  width: number
  height: number
  across: number
  along: number
  centre: number
}

export function undersideGrid(footprint: Footprint): UndersideGrid {
  const [width, height] = contactShade.size
  return {
    width,
    height,
    across: footprint.halfWidth * 2 * contactShade.margin,
    along: (footprint.front + footprint.rear) * contactShade.margin,
    centre: (footprint.front - footprint.rear) / 2,
  }
}

function lower(lowest: Float32Array, grid: UndersideGrid, column: number, row: number, y: number) {
  if (column < 0 || row < 0 || column >= grid.width || row >= grid.height) return
  const index = row * grid.width + column
  if (y < (lowest[index] ?? Number.POSITIVE_INFINITY)) lowest[index] = y
}

export function rasteriseTriangle(
  lowest: Float32Array,
  grid: UndersideGrid,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
) {
  const ax = (a.x / grid.across + 0.5) * grid.width - 0.5
  const ay = ((-a.z - grid.centre) / grid.along + 0.5) * grid.height - 0.5
  const bx = (b.x / grid.across + 0.5) * grid.width - 0.5
  const by = ((-b.z - grid.centre) / grid.along + 0.5) * grid.height - 0.5
  const cx = (c.x / grid.across + 0.5) * grid.width - 0.5
  const cy = ((-c.z - grid.centre) / grid.along + 0.5) * grid.height - 0.5
  lower(lowest, grid, Math.round(ax), Math.round(ay), a.y)
  lower(lowest, grid, Math.round(bx), Math.round(by), b.y)
  lower(lowest, grid, Math.round(cx), Math.round(cy), c.y)
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  if (Math.abs(area) < 1e-9) return
  const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)))
  const right = Math.min(grid.width - 1, Math.floor(Math.max(ax, bx, cx)))
  const bottom = Math.max(0, Math.ceil(Math.min(ay, by, cy)))
  const top = Math.min(grid.height - 1, Math.floor(Math.max(ay, by, cy)))
  for (let row = bottom; row <= top; row++)
    for (let column = left; column <= right; column++) {
      const first = ((bx - column) * (cy - row) - (by - row) * (cx - column)) / area
      const second = ((cx - column) * (ay - row) - (cy - row) * (ax - column)) / area
      const third = 1 - first - second
      if (first < -1e-6 || second < -1e-6 || third < -1e-6) continue
      lower(lowest, grid, column, row, first * a.y + second * b.y + third * c.y)
    }
}

function boxBlur(
  source: Float32Array,
  target: Float32Array,
  width: number,
  height: number,
  radius: number,
  stride: number,
  span: number,
) {
  const lines = stride === 1 ? height : width
  const step = stride === 1 ? width : 1
  for (let line = 0; line < lines; line++) {
    const start = line * step
    for (let at = 0; at < span; at++) {
      let total = 0
      for (let index = Math.max(0, at - radius); index <= Math.min(span - 1, at + radius); index++)
        total += source[start + index * stride] ?? 0
      target[start + at * stride] = total / (radius * 2 + 1)
    }
  }
}

function blurred(cover: Float32Array, width: number, height: number, radius: number) {
  const across = new Float32Array(cover.length)
  const both = new Float32Array(cover.length)
  boxBlur(cover, across, width, height, radius, 1, width)
  boxBlur(across, both, width, height, radius, width, height)
  boxBlur(both, across, width, height, radius, 1, width)
  boxBlur(across, both, width, height, radius, width, height)
  return both
}

export function undersideShade(lowest: Float32Array, grid: UndersideGrid, pixels: Uint8Array) {
  const { floor, reach, near, far, depth, edge } = undersideLook
  const { width, height } = grid
  const cover = new Float32Array(width * height)
  let covered = 0
  for (let index = 0; index < cover.length; index++) {
    const y = lowest[index] ?? Number.POSITIVE_INFINITY
    if (!Number.isFinite(y)) continue
    const shade = Math.min(1, Math.max(0, 1 - (Math.max(0, y) - floor) / reach))
    cover[index] = shade
    if (shade > 0) covered++
  }
  if (!covered) return false
  const soft = blurred(cover, width, height, near)
  const deep = blurred(cover, width, height, far)
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const index = row * width + column
      const rim = Math.min(column + 0.5, width - column - 0.5, row + 0.5, height - row - 0.5)
      const shade = (soft[index] ?? 0) * (1 - depth + depth * Math.min(1, (deep[index] ?? 0) * 1.6))
      pixels.fill(255, index * 4, index * 4 + 3)
      pixels[index * 4 + 3] = Math.round(255 * Math.min(1, shade) * smooth(0, edge, rim))
    }
  return true
}

const toFrame = new THREE.Matrix4()
const placement = new THREE.Matrix4()
const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const

function rasteriseMesh(mesh: THREE.Mesh, lowest: Float32Array, grid: UndersideGrid) {
  const position = mesh.geometry.getAttribute('position')
  if (!position) return
  placement.multiplyMatrices(toFrame, mesh.matrixWorld)
  const placed = new Float32Array(position.count * 3)
  const point = corners[0]
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index).applyMatrix4(placement)
    placed[index * 3] = point.x
    placed[index * 3 + 1] = point.y
    placed[index * 3 + 2] = point.z
  }
  const order = mesh.geometry.index
  const count = order ? order.count : position.count
  const [a, b, c] = corners
  for (let index = 0; index + 2 < count; index += 3) {
    const first = order ? order.getX(index) : index
    const second = order ? order.getX(index + 1) : index + 1
    const third = order ? order.getX(index + 2) : index + 2
    a.fromArray(placed, first * 3)
    b.fromArray(placed, second * 3)
    c.fromArray(placed, third * 3)
    rasteriseTriangle(lowest, grid, a, b, c)
  }
}

export function shapeUnderside(
  texture: THREE.DataTexture,
  frame: THREE.Object3D,
  root: THREE.Object3D,
  skip: ReadonlySet<THREE.Object3D>,
  footprint: Footprint,
) {
  const grid = undersideGrid(footprint)
  const pixels = texture.image.data
  if (!(pixels instanceof Uint8Array) || pixels.length !== grid.width * grid.height * 4)
    return false
  frame.updateMatrixWorld(true)
  toFrame.copy(frame.matrixWorld).invert()
  const lowest = new Float32Array(grid.width * grid.height).fill(Number.POSITIVE_INFINITY)
  const visit = (node: THREE.Object3D) => {
    if (skip.has(node) || (node !== root && !node.visible)) return
    if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh))
      rasteriseMesh(node, lowest, grid)
    for (const child of node.children) visit(child)
  }
  visit(root)
  const shaped = undersideShade(lowest, grid, pixels)
  if (!shaped) fillShade(pixels, grid.width, grid.height, underbodyShade)
  texture.needsUpdate = true
  return shaped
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
  footing(x: number, s: number, y: number): { height: number }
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
  level = pose.y,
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
      const height = world.footing(x, s, level).height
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
