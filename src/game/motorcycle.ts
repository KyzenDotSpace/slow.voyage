import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bikeGeometry } from './bike-geometry'
import { createBonnet } from './bonnet'
import { applyGrime, type GrimeUniforms } from './grime'
import type { BikeId } from './motorcycles'
import { reflectSkyline } from './skyline'
import type { Specimen } from './specimens'
import type { WheelState } from './suspension'
import { tireDimensions } from './tire-dimensions'
import { createTire } from './tire-shape'
import { rubber } from './vehicle-finish'
import { vehicleMetrics } from './vehicles'
import type { Settings } from './world'

let bikeFiles: Map<string, string> | null = null

export function bikeUrl(id: BikeId) {
  if (!bikeFiles) {
    let found: Record<string, string> = {}
    try {
      found = import.meta.glob<string>('../assets/models/bikes/*.glb', {
        query: '?url',
        import: 'default',
        eager: true,
      })
    } catch {}
    bikeFiles = new Map(
      Object.entries(found).map(([path, url]) => [
        path.slice(path.lastIndexOf('/') + 1).replace(/\.glb$/, ''),
        url,
      ]),
    )
  }
  return bikeFiles.get(id)
}

let loader: GLTFLoader | null = null

export function bikeLooks(grime: GrimeUniforms) {
  const shaded = (options: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ vertexColors: true, ...options })
  const plain = shaded()
  const clear = shaded({ transparent: true })
  const bare = shaded({ metalness: 1 })
  const plated = shaded({ metalness: 1 })
  for (const metal of [bare, plated]) reflectSkyline(metal)
  const paint = shaded()
  const lamp = new THREE.MeshStandardMaterial()
  for (const grimy of [plated, paint, lamp]) applyGrime(grimy, grime, grimy === paint)
  const trim = new THREE.MeshStandardMaterial()
  const lens = new THREE.MeshStandardMaterial({ transparent: true })
  const screen = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide })
  const materials = [plain, clear, bare, plated, paint, lamp, trim, lens, screen]
  return {
    specimens: (): Specimen[] => [
      ...[plain, clear, bare, plated, paint].map((material) => ({ material, rgba: true })),
      { material: paint },
      { material: lamp },
      { material: trim },
      { material: lens },
      { material: screen },
    ],
    dispose: () => {
      for (const material of materials) material.dispose()
    },
  }
}

export const bikeLamps = { head: 0.35, night: 2.6, tail: 0.3, tailNight: 0.9, brake: 3.2 }

export const riderHelmet = { scale: 0.82 } as const
export const riderPose = { hang: 0.26, look: 1, lookLimit: 0.5, lookRate: 4 } as const

function helmetShell(part: THREE.Mesh) {
  return !Array.isArray(part.material) && /helmet|trim_black/.test(part.material.name)
}

export class MotorcycleModel {
  group = new THREE.Group()
  exterior = new THREE.Group()
  firstPerson: THREE.Group
  bonnet: ReturnType<typeof createBonnet>
  body: THREE.MeshStandardMaterial
  rubber = new THREE.MeshStandardMaterial({ color: '#1c211f', roughness: 0.95 })
  trim = new THREE.MeshStandardMaterial({ color: '#313937', metalness: 0.5, roughness: 0.4 })
  brake = new THREE.MeshStandardMaterial({
    color: '#411410',
    emissive: '#ff3424',
    emissiveIntensity: 0.02,
  })
  lamp = new THREE.MeshStandardMaterial({
    color: '#fff7de',
    emissive: '#fff2cc',
    emissiveIntensity: 0.5,
  })
  headlightPositions: [number, number, number][] = [[0, 0.95, -0.95]]
  tailLightPositions: [number, number, number][] = [[0, 0.7, 1.095]]
  wheels: THREE.Group[] = []
  wheelPivots: THREE.Group[] = []
  radii: number[] = []
  exteriorVisible = true
  private rider: THREE.Object3D | null = null
  private riderVisible = true
  private riderLoad = new THREE.Vector2()
  private helmet = new THREE.Group()
  private riderLook = 0
  private neck = new THREE.Vector3()
  loaded: Promise<boolean>
  private owned = new Set<THREE.Material>()
  private placeholder = new THREE.Group()
  private disposed = false
  constructor(settings: Settings, software = false) {
    this.body = new THREE.MeshStandardMaterial({
      color: settings.color,
      metalness: 0,
      roughness: 0.35,
    })
    const metrics = vehicleMetrics.motorcycle
    const metal = new THREE.MeshStandardMaterial({
      color: '#aeb9b6',
      metalness: 0.8,
      roughness: 0.3,
    })
    this.owned.add(metal)
    const frame = bikeGeometry(settings.bike)
    for (const z of [frame.wheelbase * 0.5, -frame.wheelbase * 0.5]) {
      const fitted = z > 0 ? frame.rear : frame.front
      const pivot = new THREE.Group()
      pivot.position.set(0, fitted.radius, z)
      const spin = new THREE.Group()
      const tire = createTire('motorcycle', this.rubber)
      tire.scale.x = tire.scale.y = fitted.radius / metrics.wheelRadius
      tire.scale.z *= fitted.width / tireDimensions.motorcycle.width
      spin.add(tire)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 24), metal)
      rim.rotation.z = Math.PI * 0.5
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), this.trim)
      hub.rotation.z = Math.PI * 0.5
      spin.add(rim, hub)
      pivot.add(spin)
      this.wheels.push(spin)
      this.wheelPivots.push(pivot)
      this.radii.push(fitted.radius)
      this.placeholder.add(pivot)
    }
    const part = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      position: [number, number, number],
    ) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(...position)
      this.placeholder.add(mesh)
      return mesh
    }
    part(new THREE.BoxGeometry(0.3, 0.2, 0.55), this.body, [0, 0.86, -0.35])
    part(new THREE.BoxGeometry(0.28, 0.08, 0.7), this.trim, [0, 0.8, 0.35])
    part(new THREE.BoxGeometry(0.3, 0.36, 0.5), metal, [0, 0.45, -0.1])
    part(new THREE.BoxGeometry(0.2, 0.06, 0.55), this.body, [0, 0.68, 0.82])
    part(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 8), metal, [0, 0.72, -0.6]).rotation.x = 0.24
    part(
      new THREE.CylinderGeometry(0.014, 0.014, 0.76, 8),
      this.trim,
      [0, 1.12, -0.62],
    ).rotation.z = Math.PI * 0.5
    for (const side of [-1, 1])
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6), metal, [side * 0.3, 1.24, -0.6])
    part(new THREE.CylinderGeometry(0.09, 0.08, 0.1, 18), this.lamp, [0, 0.95, -0.98]).rotation.x =
      Math.PI * 0.5
    part(new THREE.BoxGeometry(0.1, 0.05, 0.05), this.brake, [0, 0.7, 1.095])
    this.exterior.add(this.placeholder)
    this.bonnet = createBonnet(settings, this.body, this.trim, software)
    this.firstPerson = this.bonnet.group
    this.group.add(this.exterior, this.firstPerson)
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = Array.isArray(object.material) || !object.material.transparent
        object.receiveShadow = true
      }
    })
    this.loaded = this.load(settings.bike)
  }
  private load(bike: BikeId) {
    const url = bikeUrl(bike)
    if (!url) return Promise.resolve(false)
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    return loader
      .loadAsync(url)
      .then((file) => {
        if (this.disposed) return false
        this.dress(file.scene, bike)
        return true
      })
      .catch(() => false)
  }
  private dress(shell: THREE.Group, bike: BikeId) {
    const physics = bikeGeometry(bike)
    shell.updateMatrixWorld(true)
    const order = ['Wheel_R', 'Wheel_F']
    const found = order.map((name) => shell.getObjectByName(name))
    if (found.some((node) => !node)) return
    this.wheels = []
    this.wheelPivots = []
    this.radii = []
    for (const node of found as THREE.Object3D[]) {
      const box = new THREE.Box3().setFromObject(node)
      const centre = box.getCenter(new THREE.Vector3())
      const radius = (box.max.y - box.min.y) / 2
      const pivot = new THREE.Group()
      pivot.position.set(0, radius, centre.z)
      pivot.userData.spinScale =
        (node.name === 'Wheel_F' ? physics.front.radius : physics.rear.radius) / radius
      const spin = new THREE.Group()
      pivot.add(spin)
      node.removeFromParent()
      node.position.set(0, 0, 0)
      spin.add(node)
      this.wheels.push(spin)
      this.wheelPivots.push(pivot)
      this.radii.push(radius)
      this.exterior.add(pivot)
    }
    const heads: THREE.Vector3[] = []
    const tails: THREE.Vector3[] = []
    const dress = (part: THREE.Mesh, material: THREE.Material) => {
      if (material.name === 'body') return this.body
      if (/^Headlights/.test(part.name)) {
        heads.push(new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()))
        return this.lamp
      }
      if (/^Taillights/.test(part.name)) {
        tails.push(new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()))
        return this.brake
      }
      if (
        !this.owned.has(material) &&
        material instanceof THREE.MeshStandardMaterial &&
        material.name === 'tyre'
      )
        rubber(material)
      this.owned.add(material)
      if (
        material instanceof THREE.MeshStandardMaterial &&
        material.metalness >= 0.5 &&
        !material.transparent
      ) {
        const shine = material.color.getHSL({ h: 0, s: 0, l: 0 }).l
        material.roughness = Math.max(material.roughness, 0.14)
        reflectSkyline(material, 0.5 + 1.3 * shine, 0.25 + 0.5 * material.metalness)
      }
      return material
    }
    const parts: THREE.Mesh[] = []
    shell.traverse((part) => {
      if (part instanceof THREE.Mesh) parts.push(part)
    })
    for (const part of parts) {
      part.castShadow = true
      part.receiveShadow = true
      part.material = Array.isArray(part.material)
        ? part.material.map((material) => dress(part, material))
        : dress(part, part.material)
      if (part.geometry.hasAttribute('color')) this.body.vertexColors = true
    }
    this.fillPaintColours(parts)
    this.body.needsUpdate = true
    if (heads.length) this.headlightPositions = [averaged(heads)]
    if (tails.length) this.tailLightPositions = [averaged(tails)]
    this.placeholder.removeFromParent()
    this.disposeGroup(this.placeholder)
    this.exterior.add(shell)
    this.rider = shell.getObjectByName('Rider') ?? null
    if (this.rider) {
      this.rider.visible = this.riderVisible
      const head = this.rider.children.filter(
        (part): part is THREE.Mesh =>
          part instanceof THREE.Mesh && /helmet|visor|lining|trim_black/.test(part.material.name),
      )
      const bounds = new THREE.Box3()
      for (const part of head) {
        part.updateMatrix()
        part.geometry.computeBoundingBox()
        if (part.geometry.boundingBox)
          bounds.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix))
      }
      const shell = new THREE.Box3()
      for (const part of head)
        if (helmetShell(part) && part.geometry.boundingBox)
          shell.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix))
      const crown = shell.isEmpty() ? null : shell.getCenter(new THREE.Vector3())
      if (crown)
        for (const part of head)
          if (helmetShell(part)) {
            part.position.sub(crown).multiplyScalar(riderHelmet.scale).add(crown)
            part.scale.multiplyScalar(riderHelmet.scale)
          }
      if (!bounds.isEmpty()) {
        bounds.getCenter(this.neck)
        this.neck.y -= 0.11 / this.rider.scale.y
        this.helmet.position.copy(this.neck)
        this.rider.add(this.helmet)
        for (const part of head) {
          part.position.sub(this.neck)
          this.helmet.add(part)
        }
      }
      const leathers = new Map<THREE.Material, THREE.Material>()
      this.rider.traverse((part) => {
        if (!(part instanceof THREE.Mesh) || part.parent === this.helmet) return
        const flex = (original: THREE.Material) => {
          const known = leathers.get(original)
          if (known) return known
          const jacket = original.clone()
          const load = this.riderLoad
          jacket.onBeforeCompile = (shader) => {
            shader.uniforms.riderLoad = { value: load }
            shader.vertexShader = `uniform vec2 riderLoad;\n${shader.vertexShader}`.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
float torso=smoothstep(-0.17,0.52,position.y);
float grip=1.0-smoothstep(0.27,0.58,-position.z)*(1.0-smoothstep(0.35,0.58,position.y));
transformed.xz+=riderLoad*torso*grip;
transformed.y-=abs(riderLoad.y)*torso*grip*0.52;`,
            )
          }
          leathers.set(original, jacket)
          this.owned.add(jacket)
          return jacket
        }
        part.material = Array.isArray(part.material) ? part.material.map(flex) : flex(part.material)
      })
    }
  }
  fillPaintColours(parts: readonly THREE.Mesh[] = []) {
    const painted = [...parts]
    this.firstPerson.traverse((part) => {
      if (part instanceof THREE.Mesh && !(part instanceof THREE.InstancedMesh)) painted.push(part)
    })
    if (!this.body.vertexColors) return
    for (const part of painted) {
      const paints = Array.isArray(part.material) ? part.material : [part.material]
      if (paints.includes(this.body) && !part.geometry.hasAttribute('color'))
        part.geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(
            new Float32Array(part.geometry.getAttribute('position').count * 3).fill(1),
            3,
          ),
        )
    }
  }
  setRiderVisible(visible: boolean) {
    this.riderVisible = visible
    if (this.rider) this.rider.visible = visible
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
    dt = 1 / 60,
  ) {
    const steering = wheels.find((wheel) => wheel.front)?.steering ?? 0
    const bank = this.group.rotation.z
    const tuck = THREE.MathUtils.smoothstep(Math.abs(speed), 9, 46)
    this.riderLoad.x = THREE.MathUtils.damp(this.riderLoad.x, -bank * riderPose.hang, 6, dt)
    this.riderLook = THREE.MathUtils.damp(
      this.riderLook,
      THREE.MathUtils.clamp(bank * riderPose.look, -riderPose.lookLimit, riderPose.lookLimit),
      riderPose.lookRate,
      dt,
    )
    this.riderLoad.y = THREE.MathUtils.damp(
      this.riderLoad.y,
      -tuck * 0.15 + (braking ? 0.065 : 0),
      7,
      dt,
    )
    this.helmet.position.copy(this.neck)
    this.helmet.position.x += this.riderLoad.x
    this.helmet.position.y -= Math.abs(this.riderLoad.y) * 0.52
    this.helmet.position.z += this.riderLoad.y
    this.helmet.rotation.set(this.riderLoad.y * 0.38, this.riderLook, -bank * 0.64, 'ZXY')
    this.bonnet.update({ speed, rpm, gear, steering, night })
    for (let i = 0; i < wheels.length; i++) {
      const state = wheels[i],
        pivot = this.wheelPivots[i],
        wheel = this.wheels[i]
      if (!state || !pivot || !wheel) continue
      pivot.position.y = (this.radii[i] ?? 0) + state.offset
      pivot.rotation.y = state.steering
      wheel.rotation.x = state.rotation * ((pivot.userData.spinScale as number | undefined) ?? 1)
    }
    this.brake.emissiveIntensity = braking
      ? bikeLamps.brake
      : night
        ? bikeLamps.tailNight
        : bikeLamps.tail
    this.lamp.emissiveIntensity = night ? bikeLamps.night : bikeLamps.head
  }
  private disposeGroup(group: THREE.Object3D) {
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose()
    })
  }
  dispose() {
    this.disposed = true
    this.disposeGroup(this.group)
    if (!this.placeholder.parent) this.disposeGroup(this.placeholder)
    for (const material of [
      this.body,
      this.rubber,
      this.trim,
      this.brake,
      this.lamp,
      ...this.owned,
      ...this.bonnet.materials,
    ])
      material.dispose()
  }
}

function averaged(points: THREE.Vector3[]): [number, number, number] {
  const sum = points.reduce((total, point) => total.add(point), new THREE.Vector3())
  return sum.divideScalar(points.length).toArray()
}
