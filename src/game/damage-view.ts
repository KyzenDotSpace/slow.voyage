import * as THREE from 'three'
import {
  type CarDamage,
  type Corner,
  cornerOf,
  corners,
  type Dent,
  lampNames,
  lampState,
  onRim,
  type PartName,
  tyreFlat,
} from './damage'
import {
  type BodyShape,
  bumperSag,
  capRegion,
  LooseParts,
  type LoosePiece,
  lampRegion,
  mirrorGlass,
  mirrorRegion,
  partSide,
  type Region,
} from './loose-parts'
import type { VehicleModel } from './model'
import { worldZ } from './origin'
import { type Particles, particleKind } from './particles'
import type { CarPhysics } from './physics'
import { clamp } from './world'

export const wreckLook = {
  scuffs: 16,
  crush: 0.36,
  wrinkle: 0.35,
  sagFlat: 0.12,
  sagRim: 0.3,
  squash: 0.08,
  wobble: 0.8,
  toe: 0.45,
  flicker: 14,
  smokeRate: [10, 46],
  sparkRate: 120,
  dragRate: 70,
} as const

export type DamageMaterial = 'paint' | 'head' | 'tail' | 'glass'

interface Part {
  mesh: THREE.Mesh
  position: THREE.BufferAttribute
  normal: THREE.BufferAttribute | null
  rest: Float32Array
  restNormal: Float32Array | null
  toCar: THREE.Matrix4
  fromCar: THREE.Matrix4
  normalTo: THREE.Matrix3
  normalFrom: THREE.Matrix3
  box: THREE.Box3
  moved: boolean
}

interface WheelView {
  spin: THREE.Object3D
  pivot: THREE.Object3D
  corner: Corner
  tyres: { mesh: THREE.Object3D; shown: boolean }[]
}

export interface LampLevels {
  heads: [number, number]
  tails: [number, number]
}

const damageVaryings = `
varying vec3 damageSpot;
varying vec3 damageFace;`

const damageVertexCommon = `
uniform mat4 damageFrame;${damageVaryings}`

const damageCommon = `${damageVaryings}
uniform int scuffCount;
uniform vec4 scuffSpots[${wreckLook.scuffs}];
uniform vec4 scuffWays[${wreckLook.scuffs}];
uniform vec4 lampLevels;
uniform vec4 lampCracks;
uniform vec4 screenCrack;
float damageHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float damageNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(damageHash(i), damageHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(damageHash(i + vec3(0.0, 1.0, 0.0)), damageHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(damageHash(i + vec3(0.0, 0.0, 1.0)), damageHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(damageHash(i + vec3(0.0, 1.0, 1.0)), damageHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
vec2 damageScratch(vec3 spot) {
  float scuff = 0.0;
  float bare = 0.0;
  for (int i = 0; i < ${wreckLook.scuffs}; i++) {
    if (i >= scuffCount) break;
    vec4 at = scuffSpots[i];
    vec4 way = scuffWays[i];
    vec3 d = spot - at.xyz;
    vec3 along = vec3(way.x, 0.0, way.y);
    float run = dot(d, along);
    float off = length(d - along * run);
    float seed = float(i) * 7.31;
    float reach = length(vec2(run / at.w, off / (at.w * 0.42)));
    float edge = damageNoise(spot * 11.0 + seed) * 0.5;
    float mask = (1.0 - smoothstep(0.45, 1.0, reach + edge - 0.25)) * way.w;
    if (mask <= 0.0) continue;
    float lines = damageNoise(vec3(d.y * 190.0, run * 2.2, seed));
    float fine = smoothstep(0.6, 0.78, lines);
    float gouge = smoothstep(0.8, 0.9, damageNoise(vec3(d.y * 85.0, run * 1.3, seed + 3.0)));
    scuff = max(scuff, mask * (0.3 + 0.7 * fine));
    bare = max(bare, mask * gouge * smoothstep(0.35, 0.7, way.w));
  }
  return vec2(scuff, bare);
}
float damageCrack(vec3 spot, vec3 face) {
  float amount = screenCrack.w;
  if (amount <= 0.0 || face.z > -0.2) return 0.0;
  vec3 d = spot - screenCrack.xyz;
  vec2 q = vec2(d.x, d.y * 0.6 - d.z * 0.8);
  float r = length(q);
  float reach = mix(0.22, 1.6, amount);
  if (r > reach) return 0.0;
  float turn = atan(q.y, q.x) / 6.2831853 + 0.5;
  float spokes = 11.0 + floor(amount * 12.0);
  float wobble = (damageNoise(vec3(r * 9.0, turn * 4.0, 1.0)) - 0.5) * 0.55;
  float lane = turn * spokes + wobble;
  float id = floor(lane);
  float span = reach * mix(0.3, 1.0, damageHash(vec3(id, 1.0, 2.0)));
  float gap = abs(fract(lane) - 0.5) * r * 6.2831853 / spokes;
  float width = max(0.0016, fwidth(gap) * 1.3);
  float spoke = (1.0 - smoothstep(width * 0.5, width, gap)) * (1.0 - smoothstep(span * 0.75, span, r));
  float ringStep = 0.05 + 0.09 * amount;
  float ringCoord = r / ringStep + damageNoise(vec3(turn * 24.0, r * 4.0, 4.0)) * 0.7;
  float ringGap = abs(fract(ringCoord) - 0.5) * ringStep;
  float ringWidth = max(0.0014, fwidth(ringGap) * 1.2);
  float ring = (1.0 - smoothstep(ringWidth * 0.5, ringWidth, ringGap)) * step(0.45, damageHash(vec3(id, floor(ringCoord), 9.0))) * (1.0 - smoothstep(reach * 0.25, reach * 0.55, r));
  float crush = 1.0 - smoothstep(0.012, 0.04 + 0.1 * amount, r);
  return clamp(max(max(spoke, ring * 0.85), crush * 0.9), 0.0, 1.0);
}
float damageCrackle(vec3 spot, float amount) {
  if (amount <= 0.0) return 0.0;
  float vein = 1.0 - abs(damageNoise(spot * 38.0) * 2.0 - 1.0);
  float fine = 1.0 - abs(damageNoise(spot * 90.0 + 5.0) * 2.0 - 1.0);
  return max(smoothstep(0.9, 0.97, vein), smoothstep(0.93, 0.98, fine) * 0.7) * clamp(amount * 1.5, 0.0, 1.0);
}`

const damageVertex = `
damageSpot = (damageFrame * modelMatrix * vec4(transformed, 1.0)).xyz;
damageFace = normalize(mat3(damageFrame * modelMatrix) * objectNormal);`

const paintSurface = `
vec2 damageMarks = damageScratch(damageSpot);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.5, 0.48), damageMarks.x * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.67, 0.68), damageMarks.y);`

const lampSurface = (head: boolean) => `
float damageLeft = damageSpot.x < 0.0 ? 1.0 : 0.0;
float damageLevel = mix(${head ? 'lampLevels.y' : 'lampLevels.w'}, ${head ? 'lampLevels.x' : 'lampLevels.z'}, damageLeft);
float damageBroken = mix(${head ? 'lampCracks.y' : 'lampCracks.w'}, ${head ? 'lampCracks.x' : 'lampCracks.z'}, damageLeft);
float damageLines = damageCrackle(damageSpot, damageBroken);
totalEmissiveRadiance *= damageLevel;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3, smoothstep(0.7, 1.0, damageBroken));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.86, 0.84), damageLines * 0.75);`

const glassSurface = `
float damageCracks = damageCrack(damageSpot, damageFace);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.84), damageCracks * 0.7);
diffuseColor.a = mix(diffuseColor.a, 0.9, damageCracks * 0.85);`

const patched = new WeakSet<THREE.Material>()

export function patchDamage(
  material: THREE.Material,
  kind: DamageMaterial,
  uniforms: Record<string, THREE.IUniform>,
) {
  if (patched.has(material) || !(material instanceof THREE.MeshStandardMaterial)) return false
  patched.add(material)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${damageVertexCommon}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${damageVertex}`)
    let fragment = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>${damageCommon}`,
    )
    if (kind === 'paint')
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>${paintSurface}`)
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.62, damageMarks.x * 0.8);
roughnessFactor = mix(roughnessFactor, 0.38, damageMarks.y);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.05, damageMarks.x * 0.7);
metalnessFactor = mix(metalnessFactor, 0.9, damageMarks.y);`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - max(damageMarks.x, damageMarks.y);
#endif`,
        )
    else if (kind === 'glass')
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>${glassSurface}`)
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.55, damageCracks);`,
        )
    else
      fragment = fragment.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>${lampSurface(kind === 'head')}`,
      )
    shader.fragmentShader = fragment
  }
  material.customProgramCacheKey = () => `${key}-damage-${kind}`
  material.needsUpdate = true
  return true
}

const dentPoint = new THREE.Vector3()

export function dentField(
  dents: readonly Dent[],
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
) {
  out.set(0, 0, 0)
  for (const dent of dents) {
    const dx = x - dent.x
    const dy = y - dent.y
    const dz = z - dent.z
    const reach = (dx * dx + dy * dy + dz * dz) / (dent.radius * dent.radius)
    if (reach >= 1) continue
    const fall = (1 - reach) * (1 - reach)
    const seed = dent.seed * 1.37
    const wrinkle =
      1 -
      wreckLook.wrinkle +
      wreckLook.wrinkle *
        Math.sin(x * 23 + seed) *
        Math.sin(y * 19 + seed * 1.7) *
        Math.sin(z * 21 + seed * 2.3) *
        2
    const push = dent.depth * fall * wrinkle
    out.x += dent.pushX * push
    out.y -= push * 0.12
    out.z += dent.pushZ * push
  }
  const length = out.length()
  if (length > wreckLook.crush) out.multiplyScalar(wreckLook.crush / length)
  return out
}

function float32(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const copy = new Float32Array(attribute.count * 3)
  for (let index = 0; index < attribute.count; index++) {
    copy[index * 3] = attribute.getX(index)
    copy[index * 3 + 1] = attribute.getY(index)
    copy[index * 3 + 2] = attribute.getZ(index)
  }
  return new THREE.BufferAttribute(copy, 3)
}

function shownWithin(object: THREE.Object3D, root: THREE.Object3D) {
  let node: THREE.Object3D | null = object
  while (node && node !== root) {
    if (!node.visible) return false
    node = node.parent
  }
  return true
}

function within(object: THREE.Object3D, roots: ReadonlySet<THREE.Object3D>) {
  let node: THREE.Object3D | null = object
  while (node) {
    if (roots.has(node)) return true
    node = node.parent
  }
  return false
}

function blinkNoise(value: number) {
  const x = Math.sin(value * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function lampLevel(health: number, seconds: number, index: number) {
  const state = lampState(health)
  if (state === 'broken') return 0
  if (state === 'intact') return 1
  const tick = Math.floor(seconds * wreckLook.flicker)
  const dropout = blinkNoise(tick + index * 17.3) < 0.28 + (1 - health) * 0.5
  return dropout ? 0.08 : 0.7 + 0.3 * blinkNoise(tick * 0.37 + index)
}

export class DamageView {
  uniforms = {
    damageFrame: { value: new THREE.Matrix4() },
    scuffCount: { value: 0 },
    scuffSpots: { value: Array.from({ length: wreckLook.scuffs }, () => new THREE.Vector4()) },
    scuffWays: { value: Array.from({ length: wreckLook.scuffs }, () => new THREE.Vector4()) },
    lampLevels: { value: new THREE.Vector4(1, 1, 1, 1) },
    lampCracks: { value: new THREE.Vector4() },
    screenCrack: { value: new THREE.Vector4() },
  }
  levels: LampLevels = { heads: [1, 1], tails: [1, 1] }
  private model: VehicleModel | null = null
  private parts: Part[] | null = null
  private bodyVersion = -1
  private wheels: WheelView[] = []
  private screenCentre: THREE.Vector3 | null = null
  private deformable = true
  private loose = new LooseParts()
  private shape: BodyShape | null = null
  private bumpers: Record<Corner, number> = {
    frontLeft: 0,
    frontRight: 0,
    rearLeft: 0,
    rearRight: 0,
  }
  private smokeCarry = 0
  private sparkCarry = new Float32Array(4)
  private dragCarry = new Float32Array(4)
  private steam = new THREE.Color('#e7e9ea')
  private soot = new THREE.Color('#3a3a39')
  private smokeTone = new THREE.Color()
  private ember = new THREE.Color(14, 6.5, 2)
  private emberTone = new THREE.Color()
  private wheelRadius = 0.33
  private track = 1.55
  private wheelbase = 2.7
  private engineSpot = new THREE.Vector3(0, 0.9, -1.6)

  attach(
    model: VehicleModel,
    shape: { wheelRadius: number; track: number; wheelbase: number; engineRear: boolean },
    deformable: boolean,
  ) {
    if (this.model && this.model !== model) this.restore()
    this.loose.forget()
    this.model = model
    this.parts = null
    this.shape = null
    this.screenCentre = null
    this.bodyVersion = -1
    this.deformable = deformable
    this.wheelRadius = shape.wheelRadius
    this.track = shape.track
    this.wheelbase = shape.wheelbase
    const lamp = model.headlightPositions[0] ?? [0, 0.7, -2]
    const tail = model.tailLightPositions?.[0]
    this.engineSpot.set(
      0,
      shape.engineRear ? (tail?.[1] ?? lamp[1]) + 0.22 : lamp[1] + 0.2,
      shape.engineRear ? (tail?.[2] ?? -lamp[2]) - 0.7 : lamp[2] + 0.55,
    )
    this.patch(model)
    this.findWheels(model)
  }

  private patch(model: VehicleModel) {
    const uniforms = this.uniforms as unknown as Record<string, THREE.IUniform>
    const named = model as unknown as { lights?: THREE.Material; brake?: THREE.Material }
    patchDamage(model.body, 'paint', uniforms)
    if (named.lights) patchDamage(named.lights, 'head', uniforms)
    if (named.brake) patchDamage(named.brake, 'tail', uniforms)
    model.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material === model.body) continue
        if (material.userData.glass) patchDamage(material, 'glass', uniforms)
        else if (/headlight/i.test(object.name)) patchDamage(material, 'head', uniforms)
        else if (/tail|stop|brake/i.test(object.name)) patchDamage(material, 'tail', uniforms)
      }
    })
  }

  private findWheels(model: VehicleModel) {
    this.wheels = []
    for (const spin of model.wheels) {
      const pivot = spin.parent
      if (!pivot) continue
      const tyres: WheelView['tyres'] = []
      spin.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
        if (object.material.name === 'tyre') tyres.push({ mesh: object, shown: object.visible })
      })
      const front = pivot.position.z < 0
      const right = pivot.position.x > 0
      this.wheels.push({
        spin,
        pivot,
        corner: front ? (right ? 'frontRight' : 'frontLeft') : right ? 'rearRight' : 'rearLeft',
        tyres,
      })
    }
  }

  private prepare(model: VehicleModel) {
    const root = model.exterior ?? model.group
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const skip = new Set<THREE.Object3D>()
    for (const spin of model.wheels) {
      skip.add(spin)
      if (spin.parent && spin.parent !== root) skip.add(spin.parent)
    }
    const named = model as unknown as { cabinSteering?: THREE.Object3D }
    if (named.cabinSteering) skip.add(named.cabinSteering)
    const parts: Part[] = []
    root.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object instanceof THREE.SkinnedMesh ||
        within(object, skip) ||
        !shownWithin(object, root)
      )
        return
      const source = object.geometry as THREE.BufferGeometry
      const sourcePosition = source.getAttribute('position')
      if (sourcePosition?.itemSize !== 3) return
      const geometry = source.clone()
      const position = float32(sourcePosition)
      geometry.setAttribute('position', position)
      const sourceNormal = source.getAttribute('normal')
      const normal = sourceNormal ? float32(sourceNormal) : null
      if (normal) geometry.setAttribute('normal', normal)
      object.geometry = geometry
      const toCar = inverse.clone().multiply(object.matrixWorld)
      const fromCar = toCar.clone().invert()
      geometry.computeBoundingBox()
      const box = (geometry.boundingBox ?? new THREE.Box3()).clone().applyMatrix4(toCar)
      parts.push({
        mesh: object,
        position,
        normal,
        rest: new Float32Array(position.array as Float32Array),
        restNormal: normal ? new Float32Array(normal.array as Float32Array) : null,
        toCar,
        fromCar,
        normalTo: new THREE.Matrix3().getNormalMatrix(toCar),
        normalFrom: new THREE.Matrix3().getNormalMatrix(fromCar),
        box,
        moved: false,
      })
    })
    return parts
  }

  private findScreen(model: VehicleModel) {
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const sum = new THREE.Vector3()
    const point = new THREE.Vector3()
    const facing = new THREE.Vector3()
    let count = 0
    model.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
      if (!object.material.userData.glass || !shownWithin(object, model.group)) return
      const geometry = object.geometry as THREE.BufferGeometry
      const position = geometry.getAttribute('position')
      const normal = geometry.getAttribute('normal')
      if (!position || !normal) return
      const toCar = inverse.clone().multiply(object.matrixWorld)
      const turn = new THREE.Matrix3().getNormalMatrix(toCar)
      for (let index = 0; index < position.count; index++) {
        facing.fromBufferAttribute(normal, index).applyMatrix3(turn).normalize()
        if (facing.z > -0.3 || facing.y < 0.15) continue
        sum.add(point.fromBufferAttribute(position, index).applyMatrix4(toCar))
        count++
      }
    })
    const lamp = model.headlightPositions[0] ?? [0, 0.7, -2]
    return count ? sum.divideScalar(count) : new THREE.Vector3(0, lamp[1] + 0.45, lamp[2] + 1.4)
  }

  private bodyShape(model: VehicleModel, parts: readonly Part[]): BodyShape {
    const box = new THREE.Box3()
    for (const part of parts) box.union(part.box)
    const front = -box.min.z
    const rear = box.max.z
    const halfWidth = Math.max(-box.min.x, box.max.x)
    const head = model.headlightPositions[0]?.[1] ?? 0.7
    const tail = model.tailLightPositions?.[0]?.[1] ?? head
    let floor = Number.POSITIVE_INFINITY
    const point = new THREE.Vector3()
    for (const part of parts)
      for (let at = 0; at < part.rest.length; at += 3) {
        point
          .set(part.rest[at] ?? 0, part.rest[at + 1] ?? 0, part.rest[at + 2] ?? 0)
          .applyMatrix4(part.toCar)
        const s = -point.z
        const end = s > 0 ? front : rear
        if (Math.abs(s) < end - 0.35 || Math.abs(point.x) < halfWidth * 0.6) continue
        floor = Math.min(floor, point.y)
      }
    return {
      front,
      rear,
      halfWidth,
      headTop: head - 0.06,
      tailTop: tail - 0.06,
      floor: Number.isFinite(floor) ? Math.max(0.05, floor) : 0.2,
    }
  }

  private field(dents: readonly Dent[], x: number, y: number, z: number, out: THREE.Vector3) {
    dentField(dents, x, y, z, out)
    if (this.shape) bumperSag(this.bumpers, this.shape, x, y, z, out)
    return out
  }

  private sagging(box: THREE.Box3) {
    const shape = this.shape
    if (!shape) return false
    return corners.some((corner) => {
      if (this.bumpers[corner] <= 0) return false
      const front = corner.startsWith('front')
      const side = corner.endsWith('Right') ? 1 : -1
      const z = front ? -shape.front : shape.rear
      const reach = 0.7
      return (
        box.max.y > 0 &&
        box.min.y < (front ? shape.headTop : shape.tailTop) + 0.05 &&
        (front ? box.min.z < z + reach : box.max.z > z - reach) &&
        (side > 0 ? box.max.x > 0 : box.min.x < 0)
      )
    })
  }

  private deform(model: VehicleModel, damage: CarDamage) {
    const dents = damage.dents
    const hanging = corners.some((corner) => damage.bumpers[corner] > 0)
    if (!dents.length && !hanging && !this.parts) return
    this.parts ??= this.prepare(model)
    this.shape ??= this.bodyShape(model, this.parts)
    for (const corner of corners) this.bumpers[corner] = damage.bumpers[corner]
    const local = new THREE.Vector3()
    const car = new THREE.Vector3()
    const shift = new THREE.Vector3()
    const ahead = new THREE.Vector3()
    const facing = new THREE.Vector3()
    const lean = new THREE.Vector3()
    const step = 0.01
    const sphere = new THREE.Sphere()
    for (const part of this.parts) {
      const touched =
        this.sagging(part.box) ||
        dents.some((dent) => {
          sphere.set(dentPoint.set(dent.x, dent.y, dent.z), dent.radius)
          return part.box.intersectsSphere(sphere)
        })
      const positions = part.position.array as Float32Array
      const normals = part.normal?.array as Float32Array | undefined
      if (!touched) {
        if (part.moved) {
          positions.set(part.rest)
          if (normals && part.restNormal) normals.set(part.restNormal)
          part.position.needsUpdate = true
          if (part.normal) part.normal.needsUpdate = true
          part.moved = false
        }
        continue
      }
      for (let index = 0; index < part.position.count; index++) {
        const at = index * 3
        local.set(part.rest[at] ?? 0, part.rest[at + 1] ?? 0, part.rest[at + 2] ?? 0)
        car.copy(local).applyMatrix4(part.toCar)
        this.field(dents, car.x, car.y, car.z, shift)
        if (shift.lengthSq() === 0) {
          positions[at] = local.x
          positions[at + 1] = local.y
          positions[at + 2] = local.z
          if (normals && part.restNormal) {
            normals[at] = part.restNormal[at] ?? 0
            normals[at + 1] = part.restNormal[at + 1] ?? 0
            normals[at + 2] = part.restNormal[at + 2] ?? 1
          }
          continue
        }
        if (normals && part.restNormal) {
          facing
            .set(
              part.restNormal[at] ?? 0,
              part.restNormal[at + 1] ?? 0,
              part.restNormal[at + 2] ?? 1,
            )
            .applyMatrix3(part.normalTo)
            .normalize()
          const base = shift.dot(facing)
          this.field(dents, car.x + step, car.y, car.z, ahead)
          lean.x = (ahead.dot(facing) - base) / step
          this.field(dents, car.x, car.y + step, car.z, ahead)
          lean.y = (ahead.dot(facing) - base) / step
          this.field(dents, car.x, car.y, car.z + step, ahead)
          lean.z = (ahead.dot(facing) - base) / step
          lean.addScaledVector(facing, -lean.dot(facing))
          if (lean.length() > 1.5) lean.setLength(1.5)
          facing.sub(lean).normalize().applyMatrix3(part.normalFrom).normalize()
          normals[at] = facing.x
          normals[at + 1] = facing.y
          normals[at + 2] = facing.z
        }
        car.add(shift).applyMatrix4(part.fromCar)
        positions[at] = car.x
        positions[at + 1] = car.y
        positions[at + 2] = car.z
      }
      part.position.needsUpdate = true
      if (part.normal) part.normal.needsUpdate = true
      part.moved = true
    }
  }

  private restore() {
    if (this.parts)
      for (const part of this.parts) {
        if (!part.moved) continue
        ;(part.position.array as Float32Array).set(part.rest)
        if (part.normal && part.restNormal) (part.normal.array as Float32Array).set(part.restNormal)
        part.position.needsUpdate = true
        if (part.normal) part.normal.needsUpdate = true
        part.moved = false
      }
    for (const wheel of this.wheels) {
      wheel.pivot.rotation.z = 0
      wheel.pivot.scale.y = 1
      for (const tyre of wheel.tyres) tyre.mesh.visible = tyre.shown
    }
  }

  update(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles | null,
  ) {
    const model = this.model
    if (!model) return this.levels
    if (damage.bodyVersion !== this.bodyVersion) {
      this.bodyVersion = damage.bodyVersion
      if (this.deformable) this.deform(model, damage)
      if (!damage.lost.size && this.loose.cut) this.loose.restore()
      for (const [part, name] of [
        ['mirrorLeft', 'wing-mirror-left'],
        ['mirrorRight', 'wing-mirror-right'],
      ] as const) {
        const housing = model.firstPerson.getObjectByName(name)
        if (housing) housing.visible = !damage.lost.has(part)
      }
    }
    const spots = this.uniforms.scuffSpots.value
    const ways = this.uniforms.scuffWays.value
    const count = Math.min(damage.scuffs.length, wreckLook.scuffs)
    for (let index = 0; index < count; index++) {
      const scuff = damage.scuffs[index]
      if (!scuff) continue
      spots[index]?.set(scuff.x, scuff.y, scuff.z, scuff.radius)
      ways[index]?.set(scuff.alongX, scuff.alongZ, 0, scuff.strength)
    }
    this.uniforms.scuffCount.value = count
    const levels = this.levels
    const lamps = lampNames.map((lamp, index) => lampLevel(damage.lamps[lamp], seconds, index))
    levels.heads[0] = lamps[0] ?? 1
    levels.heads[1] = lamps[1] ?? 1
    levels.tails[0] = lamps[2] ?? 1
    levels.tails[1] = lamps[3] ?? 1
    this.uniforms.lampLevels.value.set(
      levels.heads[0],
      levels.heads[1],
      levels.tails[0],
      levels.tails[1],
    )
    this.uniforms.lampCracks.value.set(
      1 - damage.lamps.headLeft,
      1 - damage.lamps.headRight,
      1 - damage.lamps.tailLeft,
      1 - damage.lamps.tailRight,
    )
    if (damage.screen.amount > 0) {
      this.screenCentre ??= this.findScreen(model)
      this.uniforms.screenCrack.value.set(
        this.screenCentre.x + damage.screen.x,
        this.screenCentre.y - 0.08,
        this.screenCentre.z,
        damage.screen.amount,
      )
    } else this.uniforms.screenCrack.value.w = 0
    const drops: Record<Corner, number> = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 }
    for (const wheel of this.wheels) {
      const tyre = damage.tyres[wheel.corner]
      const side = wheel.corner.endsWith('Right') ? 1 : -1
      const turn = wheel.spin.rotation.x
      const bend = tyre.bend
      wheel.pivot.rotation.y +=
        bend * (-side * wreckLook.toe + Math.cos(turn) * wreckLook.wobble * 0.5)
      wheel.pivot.rotation.z = bend * wreckLook.wobble * Math.sin(turn)
      const rim = onRim(tyre)
      const soft = 1 - tyre.pressure
      wheel.pivot.scale.y = rim ? 1 : 1 - soft * wreckLook.squash
      for (const part of wheel.tyres) part.mesh.visible = part.shown && !rim
      drops[wheel.corner] = Math.max(
        drops[wheel.corner],
        this.wheelRadius * (rim ? wreckLook.sagRim : soft * wreckLook.sagFlat),
      )
    }
    const left = (drops.frontLeft + drops.rearLeft) / 2
    const right = (drops.frontRight + drops.rearRight) / 2
    const front = (drops.frontLeft + drops.frontRight) / 2
    const rear = (drops.rearLeft + drops.rearRight) / 2
    if (left + right > 0) {
      model.group.position.y -= (left + right) / 2
      model.group.rotation.z -= (right - left) / Math.max(0.5, this.track)
      model.group.rotation.x -= (front - rear) / Math.max(1, this.wheelbase)
    }
    model.group.updateMatrixWorld()
    this.uniforms.damageFrame.value.copy(model.group.matrixWorld).invert()
    if (particles && dt > 0) {
      this.smoke(damage, physics, seconds, dt, particles)
      this.sparks(damage, physics, seconds, dt, particles)
    }
    return levels
  }

  detach(part: PartName): LoosePiece | null {
    const model = this.model
    if (!model) return null
    const root = model.exterior ?? model.group
    const side = partSide(part)
    const spins = new Set<THREE.Object3D>(model.wheels)
    if (part.startsWith('cap')) {
      const corner = (part.slice(3, 4).toLowerCase() + part.slice(4)) as Corner
      const wheel = this.wheels.find((entry) => entry.corner === corner)
      if (!wheel) return null
      model.group.updateMatrixWorld(true)
      const axle = wheel.spin
        .getWorldPosition(new THREE.Vector3())
        .applyMatrix4(model.group.matrixWorld.clone().invert())
      return this.cut(
        model,
        this.meshes(wheel.spin, new Set()),
        capRegion(axle, side, this.wheelRadius),
        true,
      )
    }
    const body = this.meshes(root, spins)
    if (part.startsWith('mirror')) {
      const region = mirrorRegion(body, model.group, side, this.track / 2)
      return region ? this.cut(model, body, region, false) : null
    }
    const head = part.startsWith('lampHead')
    const lamps = body.filter((mesh) =>
      head ? /headlight/i.test(mesh.name) : /tail|stop|brake/i.test(mesh.name),
    )
    const spots = (head ? model.headlightPositions : model.tailLightPositions) ?? []
    const spot = spots.find(([x]) => x * side > 0)
    if (!spot) return null
    const piece = this.cut(model, lamps, lampRegion(new THREE.Vector3(...spot), side), false)
    if (piece)
      piece.object.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
        const dark = object.material.clone()
        if (dark instanceof THREE.MeshStandardMaterial) {
          dark.emissive.set(0x000000)
          dark.emissiveIntensity = 0
        }
        object.material = dark
        object.userData.ownMaterial = true
      })
    return piece
  }

  mirrorSpot() {
    const model = this.model
    if (!model) return null
    const body = this.meshes(model.exterior ?? model.group, new Set<THREE.Object3D>(model.wheels))
    const glass = mirrorGlass(body, model.group, 1, this.track / 2)
    return glass ? -glass.getCenter(new THREE.Vector3()).z : null
  }

  private meshes(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>) {
    const found: THREE.Mesh[] = []
    root.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object instanceof THREE.SkinnedMesh ||
        within(object, skip) ||
        !shownWithin(object, root)
      )
        return
      found.push(object)
    })
    return found
  }

  private cut(model: VehicleModel, meshes: readonly THREE.Mesh[], region: Region, owned: boolean) {
    return this.loose.detach(model.group, meshes, region, owned)
  }

  drag(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles | null,
  ) {
    const pace = Math.hypot(physics.speed, physics.lateralSpeed)
    const { footprint } = damage.chassis
    const cos = Math.cos(physics.yaw)
    const sin = Math.sin(physics.yaw)
    const moveX = -sin * physics.speed + cos * physics.lateralSpeed
    const moveS = cos * physics.speed + sin * physics.lateralSpeed
    let level = 0
    for (const [index, corner] of corners.entries()) {
      if (!damage.bumperTouching(corner) || pace < 1.5) {
        this.dragCarry[index] = 0
        continue
      }
      const front = corner.startsWith('front')
      const side = corner.endsWith('Right') ? 1 : -1
      const wheel = physics.suspension.wheels.find(
        (entry) => entry.front === front && Math.sign(entry.localX) === side,
      )
      if (!wheel?.contact) continue
      const road = wheel.onRoad ? 1 : 0.3
      level = Math.max(level, road * Math.min(1, pace / 18))
      if (!particles || dt <= 0 || !wheel.onRoad) continue
      const localX = side * footprint.halfWidth * 0.86
      const localS = front ? footprint.front * 0.96 : -footprint.rear * 0.96
      const x = physics.x + localX * cos - localS * sin
      const s = physics.s + localX * sin + localS * cos
      let carry =
        (this.dragCarry[index] ?? 0) +
        (wreckLook.dragRate + pace * 4) * Math.max(0.6, particles.rate) * dt
      while (carry >= 1) {
        carry -= 1
        const r1 = Math.random() - 0.5
        const r2 = Math.random() - 0.5
        const r3 = Math.random()
        this.emberTone.copy(this.ember).multiplyScalar(0.7 + r3 * 0.9)
        particles.emit(
          particleKind.spark,
          x + r1 * 0.2,
          wheel.ground + 0.03,
          worldZ(s) + r2 * 0.2,
          moveX * (0.15 + r3 * 0.35) + r1 * 2.2,
          0.4 + Math.random() * 1.8,
          -(moveS * (0.15 + r3 * 0.35)) + r2 * 2.2,
          0.1 + Math.random() * 0.18,
          0.007 + r3 * 0.007,
          0,
          wheel.ground + 0.02,
          this.emberTone,
          1,
          seconds,
        )
      }
      this.dragCarry[index] = carry
    }
    return level
  }

  private smoke(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles,
  ) {
    const heavy = damage.smoke()
    if (heavy <= 0) {
      this.smokeCarry = 0
      return
    }
    const [lightest, thickest] = wreckLook.smokeRate
    this.smokeCarry +=
      (lightest + (thickest - lightest) * heavy) * Math.max(0.5, particles.rate) * dt
    const cos = Math.cos(physics.yaw)
    const sin = Math.sin(physics.yaw)
    const spot = this.engineSpot
    const x = physics.x + spot.x * cos + spot.z * sin
    const z = worldZ(physics.s) - spot.x * sin + spot.z * cos
    const moveX = -Math.sin(physics.yaw) * physics.speed
    const moveZ = -Math.cos(physics.yaw) * physics.speed
    this.smokeTone.copy(this.steam).lerp(this.soot, clamp(heavy * 1.2 - 0.2, 0, 1))
    while (this.smokeCarry >= 1) {
      this.smokeCarry -= 1
      const r1 = Math.random() - 0.5
      const r2 = Math.random() - 0.5
      const r3 = Math.random()
      particles.emit(
        particleKind.smoke,
        x + r1 * 0.5,
        physics.y + spot.y,
        z + r2 * 0.5,
        moveX * 0.55 + r1 * 0.6,
        0.7 + r3 * 0.9,
        moveZ * 0.55 + r2 * 0.6,
        1.8 + r3 * 1.6 + heavy,
        0.35 + heavy * 0.25,
        1.6 + heavy * 1.4,
        physics.y + spot.y - 0.1,
        this.smokeTone,
        0.22 + heavy * 0.38,
        seconds,
      )
    }
  }

  private sparks(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles,
  ) {
    const pace = Math.hypot(physics.speed, physics.lateralSpeed)
    const moveX =
      -Math.sin(physics.yaw) * physics.speed + Math.cos(physics.yaw) * physics.lateralSpeed
    const moveZ =
      -Math.cos(physics.yaw) * physics.speed - Math.sin(physics.yaw) * physics.lateralSpeed
    for (const wheel of physics.suspension.wheels) {
      const corner = cornerOf(wheel.front, wheel.localX)
      const index = corners.indexOf(corner)
      const tyre = damage.tyres[corner]
      if (!onRim(tyre) || !wheel.contact || pace < 2) {
        this.sparkCarry[index] = 0
        continue
      }
      let carry =
        (this.sparkCarry[index] ?? 0) +
        (wreckLook.sparkRate + pace * 6) *
          (wheel.onRoad ? 1 : 0.15) *
          Math.max(0.6, particles.rate) *
          dt
      const out = Math.sign(wheel.localX)
      while (carry >= 1) {
        carry -= 1
        const r1 = Math.random() - 0.5
        const r2 = Math.random() - 0.5
        const r3 = Math.random()
        this.emberTone.copy(this.ember).multiplyScalar(0.9 + r3 * 0.9)
        particles.emit(
          particleKind.spark,
          wheel.x + r1 * 0.15,
          wheel.ground + 0.04,
          worldZ(wheel.s) + r2 * 0.15,
          moveX * (0.2 + r3 * 0.4) + Math.cos(physics.yaw) * out * r3 * 1.5 + r1 * 2.5,
          0.6 + Math.random() * 2.4,
          moveZ * (0.2 + r3 * 0.4) - Math.sin(physics.yaw) * out * r3 * 1.5 + r2 * 2.5,
          0.12 + Math.random() * 0.2,
          0.008 + r3 * 0.008,
          0,
          wheel.ground + 0.02,
          this.emberTone,
          1,
          seconds,
        )
      }
      this.sparkCarry[index] = carry
    }
  }

  tyreSound(damage: CarDamage, physics: CarPhysics) {
    let rim = 0
    let flat = 0
    let leak = 0
    for (const corner of corners) {
      const tyre = damage.tyres[corner]
      if (onRim(tyre)) rim = 1
      else if (tyreFlat(tyre)) flat = Math.max(flat, 1)
      else if (tyre.leak > 0) {
        leak = 1
        flat = Math.max(flat, (1 - tyre.pressure) * 0.6)
      }
    }
    const pace = Math.abs(physics.speed)
    return {
      rim,
      flat,
      leak,
      pace,
      revolutions: pace / (2 * Math.PI * this.wheelRadius),
    }
  }
}
