import * as THREE from 'three'
import type { BrakeType } from './brakes'
import { finishRanges } from './car-finish'
import { measureTyre } from './rims'
import { restyles } from './wheel-styling'
import type { Vehicle } from './world'

export const discGlow = {
  from: 0.4,
  full: 0.95,
  rear: 0.55,
  band: 0.56,
  reach: 0.86,
  depth: 0.45,
  lift: 0.004,
}

const cherry = new THREE.Color(0.5, 0.025, 0.004)
const orange = new THREE.Color(1, 0.34, 0.05)

export function glowLevel(heat: number) {
  return THREE.MathUtils.smoothstep(heat, discGlow.from, discGlow.full)
}

export function glowColor(level: number, target: THREE.Color) {
  return target
    .copy(cherry)
    .lerp(orange, level)
    .multiplyScalar(level * (0.6 + level * 2.4))
}

export interface DiscPlate {
  x: number
  inner: number
  outer: number
}

const glowName = 'disc-glow'

function named(part: THREE.Mesh, pattern: RegExp) {
  const materials = Array.isArray(part.material) ? part.material : [part.material]
  return materials.some((material) => pattern.test(material?.name ?? ''))
}

export function discPlate(spin: THREE.Object3D, outward: number): DiscPlate | null {
  const fitted = spin.children.find((child) => child.name === 'fitted-rim')
  if (fitted) {
    const outer = 0.74 * Math.abs(fitted.scale.y)
    return {
      x: fitted.position.x - 0.32 * fitted.scale.x + outward * discGlow.lift,
      inner: outer * discGlow.band,
      outer,
    }
  }
  const tyre = measureTyre(spin, (mesh) => named(mesh, /tyre|tire/i))
  spin.updateMatrixWorld(true)
  const inverse = spin.matrixWorld.clone().invert()
  const placement = new THREE.Matrix4()
  const point = new THREE.Vector3()
  let face = outward > 0 ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY
  let outer = 0
  spin.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh) || part.name === glowName) return
    placement.multiplyMatrices(inverse, part.matrixWorld)
    const position = part.geometry.getAttribute('position')
    for (const { from, count } of finishRanges(part, /steel/i))
      for (let index = from; index < from + count; index++) {
        point.fromBufferAttribute(position, index).applyMatrix4(placement)
        face = outward > 0 ? Math.max(face, point.x) : Math.min(face, point.x)
        outer = Math.max(outer, Math.hypot(point.y, point.z))
      }
  })
  if (outer > 0) {
    const centre = tyre?.centre ?? 0
    return {
      x: face - (face - centre) * discGlow.depth,
      inner: outer * discGlow.reach * discGlow.band,
      outer: outer * discGlow.reach,
    }
  }
  if (!tyre) return null
  const rim = tyre.inner * 0.74
  return { x: tyre.centre + outward * 0.01, inner: rim * discGlow.band, outer: rim }
}

function discGeometry(plate: DiscPlate) {
  const geometry = new THREE.RingGeometry(plate.inner, plate.outer, 48, 4)
  const position = geometry.getAttribute('position')
  const shades: number[] = []
  for (let index = 0; index < position.count; index++) {
    const across =
      (Math.hypot(position.getX(index), position.getY(index)) - plate.inner) /
      (plate.outer - plate.inner)
    const shade = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, across)))) ** 0.6
    shades.push(shade, shade, shade)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  geometry.rotateY(Math.PI / 2)
  return geometry
}

function glowMaterial() {
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  })
  material.name = glowName
  return material
}

export class DiscGlow {
  front = glowMaterial()
  rear = glowMaterial()
  private rings = new WeakMap<THREE.Object3D, THREE.Mesh>()
  private lit = false

  update(
    spins: readonly THREE.Object3D[],
    fronts: readonly { front: boolean }[],
    heat: number,
    vehicle: Vehicle,
    brakes: () => BrakeType,
  ) {
    const level = restyles(vehicle) ? glowLevel(heat) : 0
    if (level <= 0 && !this.lit) return
    const drums = level > 0 && brakes() === 'drum'
    glowColor(level, this.front.color)
    glowColor(drums ? 0 : level * discGlow.rear, this.rear.color)
    for (const [index, spin] of spins.entries()) {
      const front = fronts[index]?.front ?? index < 2
      let ring = this.rings.get(spin)
      if (level <= 0 || (!front && drums)) {
        if (ring) ring.visible = false
        continue
      }
      const fitted = spin.children.find((child) => child.name === 'fitted-rim') ?? null
      if (!ring || !this.lit || ring.userData.fitted !== fitted || ring.parent !== spin)
        ring = this.fit(spin, ring, front ? this.front : this.rear, fitted)
      if (ring) ring.visible = true
    }
    this.lit = level > 0
  }

  warm(spins: readonly THREE.Object3D[], fronts: readonly { front: boolean }[]) {
    const lit: THREE.Mesh[] = []
    for (const [index, spin] of spins.entries()) {
      const front = fronts[index]?.front ?? index < 2
      const fitted = spin.children.find((child) => child.name === 'fitted-rim') ?? null
      const ring = this.fit(spin, this.rings.get(spin), front ? this.front : this.rear, fitted)
      if (!ring) continue
      ring.visible = true
      lit.push(ring)
    }
    return () => {
      for (const ring of lit) ring.visible = false
    }
  }

  private fit(
    spin: THREE.Object3D,
    previous: THREE.Mesh | undefined,
    material: THREE.MeshBasicMaterial,
    fitted: THREE.Object3D | null,
  ) {
    if (previous) {
      previous.removeFromParent()
      previous.geometry.dispose()
      this.rings.delete(spin)
    }
    const outward = Math.sign((spin.parent ?? spin).position.x) || 1
    const plate = discPlate(spin, outward)
    if (!plate) return undefined
    const ring = new THREE.Mesh(discGeometry(plate), material)
    ring.name = glowName
    ring.position.x = plate.x
    ring.castShadow = ring.receiveShadow = false
    ring.renderOrder = 2
    ring.userData.fitted = fitted
    ring.userData.factoryVisible = false
    spin.add(ring)
    this.rings.set(spin, ring)
    return ring
  }

  dispose() {
    this.front.dispose()
    this.rear.dispose()
  }
}
