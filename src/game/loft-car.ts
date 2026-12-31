import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { type BodyLean, wheelDrop } from './body-lean'
import { bonnetGeometry, createBonnet, noCabin } from './bonnet'
import { type CarBody, wheelGeometry } from './car-bodies'
import { createCarWheel } from './car-wheel'
import { createLoftBody, type LoftMaterial, projectOntoHull } from './loft-body'
import {
  type DetailMaterial,
  isLoftVehicle,
  type LoftVehicleId,
  loftVehicles,
} from './loft-vehicles'
import { matte } from './matte'
import { batchMeshes } from './mesh-batch'
import { createPaint } from './paint'
import type { WheelState } from './suspension'
import { textured } from './trim'
import { vehicleMetrics } from './vehicles'
import type { Settings } from './world'

interface LoftShell {
  surfaces: { geometry: THREE.BufferGeometry; material: LoftMaterial }[]
  decals: { geometry: THREE.BufferGeometry; material: DetailMaterial }[]
  cowl: THREE.BufferGeometry
}

const shells = new Map<LoftVehicleId, LoftShell>()

export function loftShell(id: LoftVehicleId) {
  const kept = shells.get(id)
  if (kept) return kept
  const spec = loftVehicles[id]
  const loft = createLoftBody(spec.body)
  const paint = loft.surfaces.find((surface) => surface.material === 'paint')
  if (!paint) throw new Error('Lofted body has no paint')
  const shell: LoftShell = {
    surfaces: loft.surfaces.map(({ geometry, material }) => ({ geometry, material })),
    decals: spec.decals.flatMap((decal) =>
      (decal.mirror ? [1, -1] : [1]).map((side) => ({
        geometry: projectOntoHull(
          loft.hull,
          decal.axis === 'z' ? decal.outline.map(([x, y]) => [x * side, y]) : decal.outline,
          decal.axis,
          decal.axis === 'x' ? decal.direction * side : decal.direction,
          decal.lift,
        ),
        material: decal.material,
      })),
    ),
    cowl: bonnetGeometry(paint.geometry, spec.cowl),
  }
  loft.hull.dispose()
  shells.set(id, shell)
  return shell
}

export class LoftCarModel {
  group = new THREE.Group()
  lean?: BodyLean
  exterior = new THREE.Group()
  firstPerson: THREE.Group
  cabin: ReturnType<typeof createBonnet>
  wheels: THREE.Group[] = []
  wheelPivots: THREE.Group[] = []
  materials: THREE.Material[] = []
  body: THREE.MeshStandardMaterial
  brake = new THREE.MeshStandardMaterial({
    color: '#8c1a14',
    emissive: '#ff3424',
    emissiveIntensity: 0.02,
  })
  lights = new THREE.MeshStandardMaterial({
    color: '#c9d0cb',
    emissive: '#fff2cc',
    emissiveIntensity: 0.12,
  })
  exteriorVisible = true
  wheelRadius: number
  wheelRadii: number[] = []
  headlightPositions: [number, number, number][]
  buildShell: (() => void) | null = null
  constructor(
    settings: Settings,
    software = false,
    body: CarBody | null = null,
    awaiting = false,
    outside = false,
  ) {
    const id = settings.vehicle
    if (!isLoftVehicle(id)) throw new Error(`${id} has no lofted body`)
    const spec = loftVehicles[id]
    const dimensions = vehicleMetrics[id]
    this.wheelRadius = dimensions.wheelRadius
    this.body = createPaint(settings.color)
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#33383d',
      metalness: 0.2,
      roughness: 0.06,
      envMapIntensity: 1.3,
    })
    glass.userData.glass = true
    matte(glass)
    const black = new THREE.MeshStandardMaterial({ color: '#222724', roughness: 0.7 })
    const chrome = matte(
      new THREE.MeshStandardMaterial({
        color: '#bec5c0',
        metalness: 0.8,
        roughness: 0.3,
      }),
    )
    const tire = new THREE.MeshStandardMaterial({ color: '#232422', roughness: 0.95 })
    tire.name = 'tyre'
    const wheelWell = new THREE.MeshStandardMaterial({ color: '#151a18', roughness: 1 })
    const plate = new THREE.MeshStandardMaterial({ color: '#edebdb', roughness: 0.5 })
    this.materials = [
      this.body,
      this.brake,
      this.lights,
      glass,
      black,
      chrome,
      tire,
      wheelWell,
      plate,
    ]
    const surfaces: Record<LoftMaterial, THREE.Material> = {
      paint: this.body,
      glass,
      trim: black,
      well: wheelWell,
    }
    const details: Record<DetailMaterial, THREE.Material> = {
      paint: this.body,
      glass,
      trim: black,
      metal: chrome,
      brake: this.brake,
      lights: this.lights,
      plate,
    }
    this.headlightPositions = [-1, 1].map((side) => [
      side * spec.headlights[0],
      spec.headlights[1],
      spec.headlights[2],
    ])
    this.cabin = outside
      ? noCabin()
      : createBonnet(settings, this.body, black, software, loftShell(id).cowl.clone())
    this.materials.push(...this.cabin.materials)
    this.firstPerson = this.cabin.group
    const geometry = wheelGeometry(id, body)
    for (const [axle, z] of [geometry.wheelbase / 2, -geometry.wheelbase / 2].entries())
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group(),
          spin = new THREE.Group()
        const radius = geometry.radius[1 - axle] ?? this.wheelRadius
        const track = geometry.track[1 - axle] ?? dimensions.trackWidth
        pivot.position.set(side * track * 0.5, radius, z)
        pivot.add(spin)
        this.wheels.push(spin)
        this.wheelPivots.push(pivot)
        this.wheelRadii.push(radius)
        this.exterior.add(pivot)
      }
    const shadows = (root: THREE.Object3D) =>
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = object.material !== glass && !textured(object.material)
          object.receiveShadow = true
        }
      })
    this.buildShell = () => {
      this.buildShell = null
      const shell = loftShell(id)
      for (const surface of shell.surfaces)
        this.exterior.add(new THREE.Mesh(surface.geometry.clone(), surfaces[surface.material]))
      for (const decal of shell.decals)
        this.exterior.add(new THREE.Mesh(decal.geometry.clone(), details[decal.material]))
      for (const part of spec.parts)
        for (const side of part.mirror ? [1, -1] : [1]) {
          const mesh = new THREE.Mesh(
            part.shape === 'box'
              ? new RoundedBoxGeometry(...part.size, 2, Math.min(...part.size) * 0.3)
              : new THREE.CylinderGeometry(...part.size, 16),
            details[part.material],
          )
          mesh.position.set(part.position[0] * side, part.position[1], part.position[2])
          if (part.rotation)
            mesh.rotation.set(part.rotation[0], part.rotation[1] * side, part.rotation[2] * side)
          this.exterior.add(mesh)
        }
      for (const spin of this.wheels) {
        spin.add(...createCarWheel(id, tire, chrome, black, spec.spokes).children)
        batchMeshes(spin)
      }
      batchMeshes(this.exterior, this.wheelPivots)
      shadows(this.exterior)
    }
    if (!(awaiting && outside)) this.buildShell()
    this.group.add(this.exterior, this.firstPerson)
    shadows(this.firstPerson)
  }
  setExteriorVisible(visible: boolean) {
    if (this.exteriorVisible === visible) return
    this.exteriorVisible = visible
    this.exterior.visible = visible
    this.firstPerson.visible = !visible
  }
  update(
    wheels: readonly WheelState[],
    braking: boolean,
    night: boolean,
    speed: number,
    rpm = 0,
    gear = 1,
  ) {
    const steering = wheels.find((wheel) => wheel.front)?.steering ?? 0
    this.cabin.update({ speed, rpm, gear, steering, night })
    for (let i = 0; i < wheels.length; i++) {
      const state = wheels[i],
        pivot = this.wheelPivots[i],
        wheel = this.wheels[i]
      if (!state || !pivot || !wheel) continue
      pivot.position.y =
        (this.wheelRadii[i] ?? this.wheelRadius) +
        state.offset +
        (this.lean ? wheelDrop(this.lean, pivot.position.z, pivot.position.x) : 0)
      pivot.rotation.y = state.steering
      wheel.rotation.x = state.rotation
    }
    this.brake.emissiveIntensity = braking ? 3 : night ? 0.8 : 0.02
    this.lights.emissiveIntensity = night ? 4 : 0.12
  }
  dispose() {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose()
    })
    for (const material of this.materials) material.dispose()
  }
}
