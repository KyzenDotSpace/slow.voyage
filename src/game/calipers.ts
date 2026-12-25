import * as THREE from 'three'
import type { BrakeType } from './brakes'
import { finishRanges } from './car-finish'
import { measureTyre } from './rims'

export const caliperLook = {
  arc: 0.92,
  inner: 0.6,
  outer: 1.03,
  rise: 0.6,
  inboard: 0.012,
  outboard: 0.015,
  bevel: 0.12,
}

export const caliperPaint: Record<BrakeType, string> = {
  drum: '#3a3d3f',
  disc: '#3a3d3f',
  vented: '#2d3032',
  sport: '#b3211a',
  ceramic: '#d6a316',
  carbon: '#c21f1c',
}

export interface CaliperSeat {
  low: number
  high: number
  reach: number
}

const caliperName = 'caliper-body'

function fittedRim(spin: THREE.Object3D) {
  for (const child of spin.children) if (child.name === 'fitted-rim') return child
  return null
}

function named(part: THREE.Mesh, pattern: RegExp) {
  const materials = Array.isArray(part.material) ? part.material : [part.material]
  return materials.some((material) => pattern.test(material?.name ?? ''))
}

export function caliperSeat(spin: THREE.Object3D, outward: number): CaliperSeat | null {
  const fitted = fittedRim(spin)
  if (fitted) {
    const inside = fitted.position.x - 0.38 * fitted.scale.x
    const outside = fitted.position.x - 0.32 * fitted.scale.x
    return {
      low: Math.min(inside, outside),
      high: Math.max(inside, outside),
      reach: 0.74 * Math.abs(fitted.scale.y),
    }
  }
  const tyre = measureTyre(spin, (mesh) => named(mesh, /tyre|tire/i))
  const middle = tyre?.centre ?? 0
  spin.updateMatrixWorld(true)
  const inverse = spin.matrixWorld.clone().invert()
  const placement = new THREE.Matrix4()
  const point = new THREE.Vector3()
  const found: number[] = []
  let widest = 0
  spin.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh) || part.name === caliperName) return
    placement.multiplyMatrices(inverse, part.matrixWorld)
    const position = part.geometry.getAttribute('position')
    for (const { from, count } of finishRanges(part, /steel/i))
      for (let index = from; index < from + count; index++) {
        point.fromBufferAttribute(position, index).applyMatrix4(placement)
        if ((point.x - middle) * outward > 0) continue
        const radius = Math.hypot(point.y, point.z)
        widest = Math.max(widest, radius)
        found.push(point.x, radius)
      }
  })
  if (widest > 0) {
    let low = Number.POSITIVE_INFINITY
    let high = Number.NEGATIVE_INFINITY
    for (let index = 0; index < found.length; index += 2) {
      if ((found[index + 1] ?? 0) < widest * 0.9) continue
      low = Math.min(low, found[index] ?? 0)
      high = Math.max(high, found[index] ?? 0)
    }
    return { low, high, reach: widest }
  }
  if (!tyre) return null
  return { low: middle - 0.014, high: middle + 0.014, reach: tyre.inner * 0.74 }
}

let shape: THREE.BufferGeometry | null = null

export function caliperGeometry() {
  if (shape) return shape
  const { arc, inner, outer, bevel } = caliperLook
  const outline = new THREE.Shape()
  outline.absarc(0, 0, outer, -arc / 2, arc / 2, false)
  outline.absarc(0, 0, inner, arc / 2, -arc / 2, true)
  outline.closePath()
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: 1,
    steps: 1,
    curveSegments: 6,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: bevel,
    bevelSegments: 2,
  })
  geometry.translate(0, 0, -0.5)
  geometry.rotateY(Math.PI / 2)
  shape = geometry
  return geometry
}

export function placeCaliper(
  caliper: THREE.Object3D,
  spin: THREE.Object3D,
  seat: CaliperSeat,
  outward: number,
) {
  const { inboard, outboard, rise, bevel } = caliperLook
  const low = seat.low - (outward > 0 ? inboard : outboard)
  const high = seat.high + (outward > 0 ? outboard : inboard)
  caliper.position.set(spin.position.x + (low + high) / 2, spin.position.y, spin.position.z)
  caliper.scale.set((high - low) / (1 + bevel * 2), seat.reach, seat.reach)
  caliper.rotation.set(Math.PI - rise, 0, 0)
}

interface Fitting {
  mesh: THREE.Mesh
  fitted: THREE.Object3D | null
}

export class Calipers {
  material = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25 })
  private fittings = new WeakMap<THREE.Object3D, Fitting>()
  private choice: object | null = null
  private type: BrakeType | null = null

  constructor() {
    this.material.name = 'caliper'
  }

  update(
    spins: readonly THREE.Object3D[],
    fronts: readonly { front: boolean }[],
    shown: boolean,
    brakes: () => BrakeType,
    choice: object,
  ) {
    if (choice !== this.choice) {
      this.choice = choice
      const type = brakes()
      if (type !== this.type) {
        this.type = type
        this.material.color.set(caliperPaint[type])
      }
    }
    for (let index = 0; index < spins.length; index++) {
      const spin = spins[index]
      if (!spin) continue
      const front = fronts[index]?.front ?? index < 2
      const wanted = shown && (front || this.type !== 'drum')
      let fitting = this.fittings.get(spin)
      if (!wanted) {
        if (fitting) fitting.mesh.visible = false
        continue
      }
      const fitted = fittedRim(spin)
      if (!fitting || fitting.fitted !== fitted || fitting.mesh.parent !== spin.parent)
        fitting = this.fit(spin, fitting, fitted)
      if (fitting) fitting.mesh.visible = true
    }
  }

  private fit(spin: THREE.Object3D, previous: Fitting | undefined, fitted: THREE.Object3D | null) {
    const holder = spin.parent
    previous?.mesh.removeFromParent()
    this.fittings.delete(spin)
    if (!holder) return undefined
    const outward = Math.sign(holder.position.x) || 1
    const seat = caliperSeat(spin, outward)
    if (!seat || !(seat.reach > 0) || !Number.isFinite(seat.low)) return undefined
    const mesh = previous?.mesh ?? new THREE.Mesh(caliperGeometry(), this.material)
    mesh.name = caliperName
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.userData.factoryVisible = false
    placeCaliper(mesh, spin, seat, outward)
    holder.add(mesh)
    const fitting = { mesh, fitted }
    this.fittings.set(spin, fitting)
    return fitting
  }

  dispose() {
    this.material.dispose()
  }
}
