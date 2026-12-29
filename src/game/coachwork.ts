import * as THREE from 'three'
import hatchbackUrl from '../assets/models/cars/hatchback.glb?url'
import pickupUrl from '../assets/models/cars/pickup.glb?url'
import roadsterUrl from '../assets/models/cars/roadster.glb?url'
import supercarUrl from '../assets/models/cars/supercar.glb?url'
import supercarGrandUrl from '../assets/models/cars/supercar-grand.glb?url'
import supercarLongtailUrl from '../assets/models/cars/supercar-longtail.glb?url'
import supercarTrackUrl from '../assets/models/cars/supercar-track.glb?url'
import touringUrl from '../assets/models/cars/touring.glb?url'
import { type BodyChoice, bodyFootprint, bodyFor, type CarBody } from './car-bodies'
import { mergeFinishes } from './car-finish'
import { mendCreases } from './creases'
import { aimDoorGlass, polishGlass } from './door-glass'
import { doorEye } from './driver-eye'
import { fitCar } from './engines'
import { lampGlow, lampKind, rampLamp, tailGlow } from './lamp-glow'
import { lampGlows } from './lamp-glows'
import type { VehicleModel } from './model'
import { MotorcycleModel } from './motorcycle'
import { glassFace, reflectSkyline } from './skyline'
import { modelLoader } from './steady-load'
import type { SupercarModel } from './supercars'
import { lampLens, rubber } from './vehicle-finish'
import { vehicleMetrics } from './vehicles'
import type { Settings, Vehicle } from './world'

interface Coachwork {
  url: string
  wheel: RegExp
  front: RegExp
  paint: string[]
  body?: CarBody
}

export const lensGlow = { tail: lampGlow.tail, head: lampGlow.head }

export const tourerTrim = {
  tuck: 0.045,
  seam: 0.32,
  seamRise: 0.0085,
  seamFrom: 0.55,
} as const

export function shallowSeams(part: THREE.Mesh, frame: THREE.Object3D) {
  const place = frame.matrixWorld.clone().invert().multiply(part.matrixWorld)
  const back = place.clone().invert()
  const turn = new THREE.Matrix3().getNormalMatrix(place)
  const position = part.geometry.getAttribute('position')
  const normal = part.geometry.getAttribute('normal')
  const raised = new Float32Array(position.count * 3)
  const point = new THREE.Vector3()
  const out = new THREE.Vector3()
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index).applyMatrix4(place)
    if (point.y > tourerTrim.seamFrom)
      point.addScaledVector(
        out.fromBufferAttribute(normal, index).applyMatrix3(turn).normalize(),
        tourerTrim.seamRise,
      )
    point.applyMatrix4(back).toArray(raised, index * 3)
  }
  part.geometry.setAttribute('position', new THREE.BufferAttribute(raised, 3))
  part.geometry.computeBoundingBox()
  part.geometry.computeBoundingSphere()
}

const insets = /^(seam|grille|cover|mirror|plate|lens.*)$/

export const coachworks: Partial<Record<Vehicle, Coachwork>> = {
  touring: { url: touringUrl, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'] },
  roadster: { url: roadsterUrl, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'] },
  hatchback: { url: hatchbackUrl, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'] },
  supercar: { url: supercarUrl, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'] },
  pickup: { url: pickupUrl, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'] },
}

export const supercarCoachworks: Record<SupercarModel, string> = {
  classic: supercarUrl,
  grand: supercarGrandUrl,
  longtail: supercarLongtailUrl,
  track: supercarTrackUrl,
}

let bodyFiles: Map<string, string> | null = null

export function bodyUrl(id: string) {
  if (!bodyFiles) {
    let found: Record<string, string> = {}
    try {
      found = import.meta.glob<string>('../assets/models/cars/bodies/*.glb', {
        query: '?url',
        import: 'default',
        eager: true,
      })
    } catch {}
    bodyFiles = new Map(
      Object.entries(found).map(([path, url]) => [
        path.slice(path.lastIndexOf('/') + 1).replace(/\.glb$/, ''),
        url,
      ]),
    )
  }
  return bodyFiles.get(id)
}

type CoachworkChoice = BodyChoice & Pick<Settings, 'supercarModel'>

export function grandTourer(settings: BodyChoice) {
  return settings.vehicle === 'touring' && !bodyFor(settings)
}

export function coachworkFor(settings: CoachworkChoice): Coachwork | undefined {
  const body = bodyFor(settings)
  const url = body && bodyUrl(body.id)
  if (body && url)
    return { url, wheel: /^Wheel_[FR][LR]$/, front: /_F[LR]$/, paint: ['body'], body }
  const spec = coachworks[settings.vehicle]
  if (!spec || settings.vehicle !== 'supercar') return spec
  return { ...spec, url: supercarCoachworks[settings.supercarModel] }
}

function lampSpots(shell: THREE.Object3D, frame: THREE.Object3D, name: RegExp) {
  const toFrame = frame.matrixWorld.clone().invert()
  const point = new THREE.Vector3()
  const sides = [new THREE.Vector3(), new THREE.Vector3()]
  const counts = [0, 0]
  shell.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !name.test(part.name)) return
    const placement = toFrame.clone().multiply(part.matrixWorld)
    const position = part.geometry.getAttribute('position')
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(placement)
      const side = point.x < 0 ? 0 : 1
      sides[side]?.add(point)
      counts[side] = (counts[side] ?? 0) + 1
    }
  })
  if (!counts[0] || !counts[1]) return null
  return sides.map((sum, side) => sum.divideScalar(counts[side] ?? 1).toArray()) as [
    number,
    number,
    number,
  ][]
}

export function plateText(id: string) {
  let seed = 2166136261
  for (const letter of id) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619) >>> 0
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ'
  const pick = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed
  }
  const letter = () => letters[pick() % letters.length] ?? 'S'
  return `${letter()}${letter()} ${String(10 + (pick() % 90))} ${letter()}${letter()}${letter()}`
}

export function layPlates(part: THREE.Mesh, frame: THREE.Object3D) {
  const place = frame.matrixWorld.clone().invert().multiply(part.matrixWorld)
  const position = part.geometry.getAttribute('position')
  const points = Array.from({ length: position.count }, (_, vertex) =>
    new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(place),
  )
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  const size = new THREE.Vector3()
  for (const front of [true, false]) {
    const own = (point: THREE.Vector3) => point.z < 0 === front
    const box = new THREE.Box3().setFromPoints(points.filter(own))
    box.getSize(size)
    for (const [vertex, point] of points.entries()) {
      if (!own(point)) continue
      const across = (point.x - box.min.x) / Math.max(0.001, size.x)
      const up = (point.y - box.min.y) / Math.max(0.001, size.y)
      uv.setXY(vertex, front ? 1 - across : across, 1 - up)
    }
  }
  part.geometry.setAttribute('uv', uv)
}

function plateFace(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#f3f2ea'
  context.fillRect(0, 0, 512, 128)
  context.strokeStyle = '#1b1d1e'
  context.lineWidth = 6
  context.strokeRect(7, 7, 498, 114)
  context.fillStyle = '#1f4f9a'
  context.fillRect(10, 10, 44, 108)
  context.fillStyle = '#16181a'
  context.font = '700 86px "DM Sans", "Manrope", Arial, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 282, 68, 420)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.flipY = false
  return texture
}

function shadePaint(model: VehicleModel, shell: THREE.Object3D) {
  let shaded = 0
  const read = (part: THREE.Mesh) => {
    shaded = Math.max(shaded, part.geometry.getAttribute('color')?.itemSize ?? 0)
  }
  shell.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material === model.body) read(part)
  })
  for (const spin of model.wheels)
    spin.traverse((part) => {
      if (part instanceof THREE.Mesh && part.material === model.body) read(part)
    })
  if (!shaded) return
  model.group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const paints = Array.isArray(part.material) ? part.material : [part.material]
    if (!paints.includes(model.body) || part.geometry.hasAttribute('color')) return
    const count = part.geometry.getAttribute('position').count
    part.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(count * shaded).fill(1), shaded),
    )
  })
  model.body.vertexColors = true
  model.body.needsUpdate = true
}

export function dressVehicle(
  model: VehicleModel,
  settings: CoachworkChoice & Pick<Settings, 'rightHandDrive'>,
  onReady?: () => void,
  onMissing?: (body: CarBody) => void,
) {
  const vehicle = settings.vehicle
  if (model instanceof MotorcycleModel) {
    model.loaded.then(() => onReady?.())
    return true
  }
  const chosen = bodyFor(settings)
  if (chosen && !bodyUrl(chosen.id)) {
    model.buildShell?.()
    queueMicrotask(() => onMissing?.(chosen))
    return false
  }
  const spec = coachworkFor(settings)
  const exterior = model.exterior
  if (!spec || !exterior) {
    model.buildShell?.()
    return false
  }
  const unloaded = () => {
    model.buildShell?.()
    if (spec.body) onMissing?.(spec.body)
    else onReady?.()
  }
  const lean = grandTourer(settings)
  let cancelled = false
  const owned = new Set<THREE.Material>()
  const seams: THREE.MeshStandardMaterial[] = []
  const retire = model.dispose.bind(model)
  model.dispose = () => {
    cancelled = true
    for (const material of owned) {
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture) value.dispose()
      material.dispose()
    }
    retire()
  }
  modelLoader().load(
    spec.url,
    (file) => {
      if (cancelled) return
      const metrics = vehicleMetrics[vehicle]
      const shell = file.scene
      const generated: THREE.Mesh[] = []
      exterior.traverse((part) => {
        if (part instanceof THREE.Mesh) generated.push(part)
      })
      exterior.add(shell)
      shell.updateMatrixWorld(true)
      const wheels: { node: THREE.Object3D; centre: THREE.Vector3; hub: number }[] = []
      shell.traverse((part) => {
        if (!spec.wheel.test(part.name) || !spec.front.test(part.name)) return
        const partner = shell.getObjectByName(part.name.replace(/F(?=[LR]$)/, 'R'))
        if (!partner || !part.parent) return
        const facing = partner.getWorldQuaternion(new THREE.Quaternion())
        const frame = part.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
        part.quaternion.copy(frame.multiply(facing))
      })
      shell.updateMatrixWorld(true)
      shell.traverse((part) => {
        if (!spec.wheel.test(part.name)) return
        const box = new THREE.Box3().setFromObject(part)
        const hub = box.getCenter(new THREE.Vector3())
        wheels.push({ node: part, centre: exterior.worldToLocal(hub.clone()), hub: hub.y })
      })
      const fronts = wheels.filter((wheel) => spec.front.test(wheel.node.name))
      const rears = wheels.filter((wheel) => !spec.front.test(wheel.node.name))
      if (wheels.length !== model.wheels.length || !fronts.length || !rears.length) {
        exterior.remove(shell)
        unloaded()
        return
      }
      const mean = (list: typeof wheels) =>
        list
          .reduce((sum, wheel) => sum.add(wheel.centre), new THREE.Vector3())
          .divideScalar(list.length)
      const front = mean(fronts)
      const rear = mean(rears)
      const span = Math.hypot(front.x - rear.x, front.z - rear.z)
      const scale = (spec.body?.wheelbase ?? metrics.wheelbase) / Math.max(0.01, span)
      const nose = Math.sign(model.headlightPositions[0]?.[2] ?? -1) || -1
      const turn = (nose > 0 ? 0 : Math.PI) - Math.atan2(front.x - rear.x, front.z - rear.z)
      const lowest = new THREE.Box3().setFromObject(shell).min.y
      const hubs = wheels.reduce((sum, wheel) => sum + wheel.hub, 0) / wheels.length
      const radius = (hubs - lowest) / (exterior.getWorldScale(new THREE.Vector3()).y || 1)
      const middle = front.clone().add(rear).multiplyScalar(0.5)
      shell.scale.multiplyScalar(scale)
      shell.rotation.y += turn
      shell.position.set(0, 0, 0)
      shell.updateMatrixWorld(true)
      const placed = middle
        .clone()
        .multiplyScalar(scale)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), turn)
      shell.position.set(-placed.x, radius * scale - placed.y, -placed.z)
      const column = shell.getObjectByName('SteeringColumn')
      if (column && settings.rightHandDrive) column.position.x *= -1
      shell.updateMatrixWorld(true)
      for (const wheel of wheels) {
        const box = new THREE.Box3().setFromObject(wheel.node)
        const centre = box.getCenter(new THREE.Vector3())
        let nearest = 0
        let gap = Number.POSITIVE_INFINITY
        for (const [index, spin] of model.wheels.entries()) {
          const distance = spin.getWorldPosition(new THREE.Vector3()).distanceTo(centre)
          if (distance < gap) {
            gap = distance
            nearest = index
          }
        }
        const spin = model.wheels[nearest]
        if (!spin) continue
        const holder = new THREE.Group()
        spin.add(holder)
        holder.updateMatrixWorld(true)
        holder.attach(wheel.node)
        wheel.node.position.sub(holder.worldToLocal(centre.clone()))
        if (!spec.body) holder.scale.setScalar(metrics.wheelRadius / Math.max(0.01, radius * scale))
        const caliper = shell.getObjectByName(wheel.node.name.replace('Wheel', 'Caliper'))
        if (caliper) spin.parent?.attach(caliper)
        if (lean && spin.parent && spec.front.test(wheel.node.name))
          spin.parent.position.x -= Math.sign(spin.parent.position.x) * tourerTrim.tuck
      }
      const plates = new Set<THREE.Material>()
      const tyres = new Set<THREE.Material>()
      const viewer = doorEye(vehicle, bodyFootprint(settings).halfWidth)
      shell.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return
        part.castShadow = !lean || Array.isArray(part.material) || !insets.test(part.material.name)
        part.receiveShadow = true
        if (lean && part.material.name === 'seam') shallowSeams(part, model.group)
        else if (spec.paint.includes(part.material.name)) mendCreases(part.geometry)
        if (part.material.name === 'mirror') aimDoorGlass(part, model.group, viewer)
        const dress = (material: THREE.Material) => {
          if (spec.paint.includes(material.name)) return model.body
          if (owned.has(material)) return material
          owned.add(material)
          if (material instanceof THREE.MeshStandardMaterial) {
            if (/^Plate/.test(part.name) || material.name === 'plate') {
              if (!part.geometry.hasAttribute('uv')) layPlates(part, model.group)
              plates.add(material)
              material.map = plateFace(plateText(spec.body?.id ?? vehicle))
              material.color.set('#ffffff')
              material.roughness = 0.42
            } else if (lean && material.name === 'seam') {
              seams.push(material)
            } else if (material.name === 'mirror') {
              polishGlass(material)
            } else if (material.metalness >= 0.5 && !material.transparent) {
              const shine = material.color.getHSL({ h: 0, s: 0, l: 0 }).l
              material.roughness = Math.max(material.roughness, 0.23)
              reflectSkyline(material, 0.35 + 0.87 * shine, 0.18 + 0.38 * material.metalness)
            } else if (material.name === 'cover') {
              material.opacity = 0.22
              material.roughness = 0.07
              material.depthWrite = false
              reflectSkyline(material, 3, 0.16)
            } else if (/^lens/.test(material.name)) {
              material.roughness = Math.min(material.roughness, 0.12)
              reflectSkyline(material, 1.2, 0.08)
            }
          }
          if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
            material.transmission = 0
            material.transparent = true
            material.opacity = 0.42
            material.color.set('#20262b')
            material.roughness = 0.08
            material.userData.glass = true
            reflectSkyline(material, 1 / material.opacity, glassFace.floor)
          } else if (
            material instanceof THREE.MeshStandardMaterial &&
            material.transparent &&
            /glass/i.test(material.name)
          ) {
            material.userData.glass = true
            if (spec.body) {
              material.opacity = 0.56
              material.roughness = 0.07
              reflectSkyline(material, 1.1, 0.07)
            } else {
              material.opacity = Math.max(material.opacity, glassFace.opacity)
              reflectSkyline(material, 1 / material.opacity, glassFace.floor)
            }
          }
          return material
        }
        part.material = Array.isArray(part.material)
          ? part.material.map(dress)
          : dress(part.material)
      })
      for (const spin of model.wheels)
        spin.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return
          part.castShadow = true
          if (!Array.isArray(part.material)) {
            const material = part.material
            if (material.name === 'tyre') tyres.add(material)
            if (
              !owned.has(material) &&
              material instanceof THREE.MeshStandardMaterial &&
              material.name === 'tyre'
            )
              rubber(material, true)
            owned.add(material)
          }
        })
      const tails: THREE.MeshStandardMaterial[] = []
      const heads: THREE.MeshStandardMaterial[] = []
      shell.traverse((part) => {
        if (!(part instanceof THREE.Mesh) || Array.isArray(part.material)) return
        const rear = /tail|stop|brake/i.test(part.name)
        const lamp = /headlight/i.test(part.name)
        if ((!rear && !lamp) || !(part.material instanceof THREE.MeshStandardMaterial)) return
        const glow = part.material.clone()
        owned.add(glow)
        glow.emissive.set(rear ? '#ff2a1a' : '#fff1d6')
        glow.emissiveMap = glow.map
        glow.emissiveIntensity = 0
        lampLens(glow, rear, glow.name === 'lens_blade')
        reflectSkyline(glow, 0.8, 0.06)
        part.material = glow
        ;(rear ? tails : heads).push(glow)
      })
      model.group.updateMatrixWorld(true)
      const headSpots = lampSpots(shell, model.group, /^Headlights/)
      const tailSpots = lampSpots(shell, model.group, /^Taillights/)
      if (headSpots) model.headlightPositions = headSpots
      else if (spec.body) {
        const reach = nose * (spec.body.wheelbase / 2 + spec.body.frontOverhang - 0.45)
        model.headlightPositions = [-1, 1].map((side) => [side * 0.12, 0.38, reach])
      }
      if (tailSpots) model.tailLightPositions = tailSpots
      model.lampGlows = lampGlows(shell, model.group)
      const drive = model.update.bind(model)
      const kind = lampKind(fitCar(settings).brakes)
      let brakeLevel = 0
      model.update = (wheelStates, braking, night, speed, rpm, gear, dt = 1 / 60) => {
        drive(wheelStates, braking, night, speed, rpm, gear, dt)
        brakeLevel = rampLamp(brakeLevel, braking, kind, dt)
        model.brakeGlow = brakeLevel
        const tail = tailGlow(brakeLevel, night, kind)
        for (const glow of tails) glow.emissiveIntensity = tail
        for (const seam of seams) seam.color.copy(model.body.color).multiplyScalar(tourerTrim.seam)
        for (const glow of heads)
          glow.emissiveIntensity = night ? lampGlow.headNight : lensGlow.head
      }
      for (const mesh of generated) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      shadePaint(model, shell)
      const turning = vehicle === 'roadster' ? shell.getObjectByName('SteeringColumn') : null
      for (const material of mergeFinishes(exterior, {
        frames: [
          ...model.wheels.flatMap((spin) => (spin.parent ? [spin, spin.parent] : [spin])),
          ...(turning ? [turning] : []),
        ],
        separate: lean ? /^(seam|lens.*)$/ : /^lens/,
        skip: new Set<THREE.Material>([...tails, ...heads, ...plates, ...tyres]),
      }))
        owned.add(material)
      onReady?.()
    },
    undefined,
    () => {
      if (!cancelled) unloaded()
    },
  )
  return true
}
