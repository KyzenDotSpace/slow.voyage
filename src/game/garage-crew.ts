import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import manUrl from '../assets/models/man.glb?url'
import { restClip, standing, stridePace } from './cast'
import { garageLayout } from './garages'

export type CrewTool = 'none' | 'lance' | 'spray' | 'wrench' | 'sponge' | 'cloth' | 'lamp'

export const crewLayout = {
  height: 1.78,
  holster: { side: -0.205, height: 0.95, ahead: 0.06 },
  floor: garageLayout.slab,
  chest: 1.38,
  shoulder: 0.2,
  hold: 0.3,
  knelt: 0.42,
  walk: 1.5,
  laden: 1.3,
  gain: 3.4,
  slow: 3,
  turn: 5.2,
  swivel: 4.2,
  shuffle: 0.55,
  pocket: 0.45,
  blend: 0.22,
  reach: 0.53,
  drop: 0.46,
  settle: 9,
  elbow: 2.6,
  arc: 0.34,
  drawing: 0.5,
  grasp: 0.3,
  seated: 0.86,
  clearance: 0.26,
  handed: 0.005,
  drawReach: 6,
  near: 0.025,
} as const

export const crewUniforms = [
  { shirt: '#24446a', pants: '#24446a' },
  { shirt: '#c45a23', pants: '#33383c' },
] as const

function workwear(material: THREE.MeshStandardMaterial) {
  const face = material.name === 'Skin'
  const shirt = material.name === 'Shirt'
  if (!face && !shirt && material.name !== 'Pants') return
  material.customProgramCacheKey = () => `workwear-${material.name}`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 restPoint;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
restPoint=position;`,
    )
    shader.fragmentShader = `varying vec3 restPoint;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec3 p=restPoint;
${
  face
    ? `
float cheek=smoothstep(0.005,0.049,p.z);
float stubble=smoothstep(0.69,0.74,p.y)*(1.0-smoothstep(0.766,0.795,p.y));
float brow=1.0-smoothstep(0.65,1.0,length(vec2((abs(p.x)-0.038)*32.0,(p.y-0.878)*92.0)));
float lip=1.0-smoothstep(0.4,1.0,length(vec2(p.x*33.0,(p.y-0.765)*135.0)));
diffuseColor.rgb*=1.0-cheek*(0.46*brow+0.17*stubble);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.73,0.41,0.39),lip*cheek);
float cuff = 1.0-smoothstep(-0.044,-0.034,p.y);
float knuckle = smoothstep(0.41,0.45,abs(p.x));
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.027,0.035,0.046),vec3(0.068,0.078,0.092),knuckle),cuff);
`
    : `float seam=1.0-smoothstep(0.002,0.006,abs(p.x));
float crease=sin(p.y*126.0+sin(p.x*22.0)*2.0+p.z*21.0);
diffuseColor.rgb*=0.91+0.09*crease-0.28*seam;
${
  shirt
    ? `float band=smoothstep(0.458,0.463,p.y)*(1.0-smoothstep(0.481,0.485,p.y));
float badge=(1.0-smoothstep(0.041,0.045,abs(p.x-0.083)))*(1.0-smoothstep(0.015,0.019,abs(p.y-0.532)))*step(0.01,p.z);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.58,0.61,0.57),max(band*0.66,badge));`
    : ''
}`
}
`,
    )
  }
}

export const toolReach: Record<CrewTool, number> = {
  none: 0.08,
  lance: 0.86,
  spray: 0.2,
  wrench: 0.27,
  sponge: 0.1,
  cloth: 0.1,
  lamp: 0.2,
}

export const toolHosed: Record<CrewTool, boolean> = {
  none: false,
  lance: true,
  spray: true,
  wrench: false,
  sponge: false,
  cloth: false,
  lamp: false,
}

interface Template {
  scene: THREE.Object3D
  clips: THREE.AnimationClip[]
  scale: number
  base: number
  stride: number
}

let template: Promise<Template> | null = null

export function loadPerson() {
  template ??= new Promise((resolve, reject) => {
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(
      manUrl,
      (file) => {
        const { height, base } = standing(file.scene)
        const clips = file.animations.some((clip) => clip.name === 'Idle')
          ? file.animations
          : [...file.animations, restClip(file.scene, 'Idle')]
        const scale = height > 0 ? crewLayout.height / height : 1
        const walk = clips.find((clip) => clip.name === 'Walk')
        const stride = walk ? stridePace(file.scene, walk) * scale : 1.4
        resolve({ scene: file.scene, clips, scale, base, stride: stride || 1.4 })
      },
      undefined,
      reject,
    )
  })
  return template
}

export function toolMesh(kind: CrewTool) {
  const group = new THREE.Group()
  if (kind === 'none') return group
  const dark = new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.55, metalness: 0.5 })
  const steel = new THREE.MeshStandardMaterial({
    color: '#d3d7da',
    roughness: 0.25,
    metalness: 0.9,
  })
  const tones: Record<Exclude<CrewTool, 'none'>, string> = {
    lance: '#c33a2c',
    spray: '#c9ccce',
    wrench: '#d9a21b',
    sponge: '#f0cf3d',
    cloth: '#e9eef2',
    lamp: '#f2b21d',
  }
  const bright = new THREE.MeshStandardMaterial({
    color: tones[kind],
    roughness: kind === 'sponge' || kind === 'cloth' ? 0.95 : 0.45,
    metalness: kind === 'spray' ? 0.75 : 0.15,
  })
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    group.add(mesh)
    return mesh
  }
  const tube = (radius: number, length: number, material: THREE.Material, y: number, z: number) => {
    const mesh = add(new THREE.CylinderGeometry(radius, radius, length, 12), material, 0, y, z)
    mesh.rotation.x = Math.PI / 2
    return mesh
  }
  if (kind === 'lance') {
    add(new THREE.BoxGeometry(0.04, 0.13, 0.05), dark, 0, -0.065, 0).rotation.x = 0.25
    add(new THREE.BoxGeometry(0.05, 0.06, 0.2), bright, 0, 0.015, 0.06)
    tube(0.011, 0.58, steel, 0.02, 0.45)
    tube(0.02, 0.09, dark, 0.02, 0.3)
    add(new THREE.CylinderGeometry(0.014, 0.026, 0.07, 12), dark, 0, 0.02, 0.775).rotation.x =
      -Math.PI / 2
    group.userData.inlet = new THREE.Vector3(0, -0.14, -0.02)
  }
  if (kind === 'spray') {
    add(new THREE.BoxGeometry(0.032, 0.14, 0.045), bright, 0, -0.07, -0.005).rotation.x = 0.3
    tube(0.021, 0.13, bright, 0.02, 0.06)
    tube(0.03, 0.022, steel, 0.02, 0.135)
    tube(0.034, 0.012, dark, 0.02, 0.152)
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), steel, 0, 0.06, 0.05)
    add(new THREE.CylinderGeometry(0.052, 0.036, 0.1, 16), steel, 0, 0.135, 0.05)
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 16), dark, 0, 0.192, 0.05)
    add(new THREE.BoxGeometry(0.012, 0.06, 0.012), dark, 0, -0.03, 0.045).rotation.x = -0.3
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), steel, 0, -0.155, -0.03)
    group.userData.inlet = new THREE.Vector3(0, -0.17, -0.03)
  }
  if (kind === 'wrench') {
    add(new THREE.BoxGeometry(0.042, 0.15, 0.05), dark, 0, -0.075, -0.005).rotation.x = 0.18
    tube(0.04, 0.15, bright, 0.025, 0.02)
    tube(0.043, 0.03, dark, 0.025, -0.065)
    tube(0.028, 0.05, steel, 0.025, 0.12)
    add(new THREE.BoxGeometry(0.012, 0.035, 0.012), steel, 0, -0.025, 0.04)
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 8), steel, 0, -0.165, -0.02)
    const socket = add(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 6), dark, 0, 0.025, 0.2)
    socket.geometry.rotateX(Math.PI / 2)
    const flat = add(new THREE.BoxGeometry(0.008, 0.042, 0.03), steel, 0, 0.025, 0.2)
    socket.attach(flat)
    group.userData.socket = socket
    group.userData.inlet = new THREE.Vector3(0, -0.18, -0.02)
  }
  if (kind === 'sponge') {
    const pad = add(new THREE.SphereGeometry(0.5, 14, 10), bright, 0, 0.02, 0.066)
    pad.scale.set(0.17, 0.22, 0.068)
  }
  if (kind === 'cloth') {
    const pad = add(new THREE.SphereGeometry(0.5, 14, 10), bright, 0, 0.02, 0.078)
    pad.scale.set(0.24, 0.26, 0.044)
    const fold = add(new THREE.SphereGeometry(0.5, 12, 8), bright, 0.03, -0.11, 0.05)
    fold.scale.set(0.2, 0.16, 0.05)
    fold.rotation.x = -0.5
    const tail = add(new THREE.SphereGeometry(0.5, 10, 8), bright, -0.05, -0.19, 0.02)
    tail.scale.set(0.12, 0.14, 0.04)
    tail.rotation.x = -0.9
  }
  if (kind === 'lamp') {
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 10), dark, 0, 0, -0.02).rotation.x =
      Math.PI / 2
    const glow = new THREE.MeshStandardMaterial({
      color: '#fff4d6',
      emissive: '#ffe9b0',
      emissiveIntensity: 3,
    })
    add(new THREE.BoxGeometry(0.035, 0.03, 0.22), glow, 0, 0.012, 0.19)
    add(new THREE.BoxGeometry(0.045, 0.02, 0.24), bright, 0, -0.012, 0.19)
  }
  return group
}

const up = new THREE.Vector3(0, 1, 0)
const origin = new THREE.Vector3()
const still = new THREE.Quaternion()
const a = new THREE.Vector3()
const b = new THREE.Vector3()
const c = new THREE.Vector3()
const along = new THREE.Vector3()
const across = new THREE.Vector3()
const joint = new THREE.Vector3()
const goal = new THREE.Vector3()
const turn = new THREE.Quaternion()
const world = new THREE.Quaternion()
const parent = new THREE.Quaternion()
const euler = new THREE.Euler()
const matrix = new THREE.Matrix4()
const pole = new THREE.Vector3()
const reach = new THREE.Vector3()
const facing = new THREE.Vector3()
const sideways = new THREE.Vector3()
const aimAt = new THREE.Vector3()
const shoulder = new THREE.Vector3()
const elbowAt = new THREE.Vector3()
const gripAt = new THREE.Vector3()
const heldAt = new THREE.Vector3()
const bendAt = new THREE.Vector3()
const footLeft = new THREE.Vector3()
const footRight = new THREE.Vector3()
const legs = [
  ['L', 1, footLeft],
  ['R', -1, footRight],
] as const

function rotateWorld(bone: THREE.Object3D, rotation: THREE.Quaternion, weight: number) {
  if (weight < 1) rotation.copy(turn.copy(still).slerp(rotation, weight))
  bone.getWorldQuaternion(world)
  ;(bone.parent as THREE.Object3D).getWorldQuaternion(parent)
  bone.quaternion.copy(parent.invert().multiply(rotation).multiply(world))
  bone.updateWorldMatrix(false, true)
}

const swing = new THREE.Quaternion()

export function solveLimb(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  end: THREE.Object3D,
  target: THREE.Vector3,
  bend: THREE.Vector3,
  weight: number,
) {
  upper.getWorldPosition(a)
  lower.getWorldPosition(b)
  end.getWorldPosition(c)
  const first = a.distanceTo(b)
  const second = b.distanceTo(c)
  if (first < 1e-5 || second < 1e-5) return
  along.copy(target).sub(a)
  const distance = Math.min(
    first + second - 0.002,
    Math.max(Math.abs(first - second) + 0.01, along.length()),
  )
  if (along.lengthSq() < 1e-8) return
  along.normalize()
  const near = (first * first - second * second + distance * distance) / (2 * distance)
  const rise = Math.sqrt(Math.max(0, first * first - near * near))
  across.copy(bend).addScaledVector(along, -bend.dot(along))
  if (across.lengthSq() < 1e-6) across.set(0, -1, 0).addScaledVector(along, along.y)
  across.normalize()
  joint.copy(a).addScaledVector(along, near).addScaledVector(across, rise)
  goal.copy(a).addScaledVector(along, distance)
  b.sub(a).normalize()
  joint.sub(a).normalize()
  rotateWorld(upper, swing.setFromUnitVectors(b, joint), weight)
  lower.getWorldPosition(b)
  end.getWorldPosition(c)
  c.sub(b).normalize()
  goal.sub(b).normalize()
  rotateWorld(lower, swing.setFromUnitVectors(c, goal), weight)
}

function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function approach(value: number, target: number, rate: number, dt: number) {
  return target + (value - target) * Math.exp(-rate * dt)
}

export class CrewMember {
  root = new THREE.Group()
  ready = false
  tool: CrewTool = 'none'
  speed = 0
  effort = 0
  crouch = 0
  kneel = 0
  lean = 0
  spin = 0
  pace = 0
  crab = 0
  brace = false
  reached = false
  hand = new THREE.Vector3()
  offHand = new THREE.Vector3()
  tip = new THREE.Vector3()
  private body: THREE.Object3D | null = null
  private base = 0
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private playing = ''
  private bones = new Map<string, THREE.Bone>()
  private holder = new THREE.Group()
  private belt = new THREE.Group()
  private wrenchAngle = new THREE.Quaternion()
  private wrenchGrip = new THREE.Vector3()
  private workBefore = 0
  private drawingOut = false
  private wrists = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private elbows = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private tracking = false
  private palm = new THREE.Vector3()
  private socketError = new THREE.Vector3()
  private nod = 0
  private equipment = new THREE.Group()
  private holderRest = new THREE.Quaternion()
  private tools = new Map<CrewTool, THREE.Group>()
  private owned: THREE.Material[] = []
  private path: number[] = []
  private cursor = 0
  private heading = 0
  private finalFace: number | null = null
  private stride = 1.4
  private clock = 0
  private bent = 0
  private knelt = 0
  private leant = 0
  private rightGoal = new THREE.Vector3()
  private leftGoal = new THREE.Vector3()
  private workGoal = new THREE.Vector3()
  private lookGoal = new THREE.Vector3()
  private rightWeight = 0
  private leftWeight = 0
  private workWeight = 0
  private lookWeight = 0
  private rightHeld = false
  private leftHeld = false
  private working = false
  private touching = false
  private standoff = 0
  private looking = false
  private glance = 0
  private turning = 0
  private stowed = false
  private leaving = false
  private shrink = 1
  private joint = new THREE.Vector3()
  private grasp = new THREE.Vector3()
  constructor(index: number) {
    this.root.add(this.belt)
    this.belt.rotation.x = Math.PI / 2
    this.root.visible = false
    this.root.position.y = crewLayout.floor
    this.clock = index * 1.7
    void loadPerson()
      .then((made) => this.dress(made, index))
      .catch(() => {})
  }
  private dress(made: Template, index: number) {
    const body = clone(made.scene)
    body.scale.setScalar(made.scale)
    this.base = -made.base * made.scale
    body.position.y = this.base
    const uniform = crewUniforms[index % crewUniforms.length] ?? crewUniforms[0]
    const copies = new Map<THREE.Material, THREE.Material>()
    body.traverse((part) => {
      if (part instanceof THREE.Bone) this.bones.set(part.name, part)
      if (!(part instanceof THREE.Mesh)) return
      part.castShadow = true
      part.receiveShadow = true
      part.frustumCulled = false
      const swap = (material: THREE.Material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return material
        let copy = copies.get(material) as THREE.MeshStandardMaterial | undefined
        if (!copy) {
          copy = material.clone()
          copy.metalness = 0
          copy.roughness = 0.9
          if (material.name === 'Shirt') copy.color.set(uniform.shirt)
          if (material.name === 'Pants') copy.color.set(uniform.pants)
          if (material.name === 'Skin') {
            copy.roughness = 0.64
            copy.color.set(index % 2 ? '#ad7757' : '#cd9774')
          }
          workwear(copy)
          copies.set(material, copy)
          this.owned.push(copy)
        }
        return copy
      }
      part.material = Array.isArray(part.material) ? part.material.map(swap) : swap(part.material)
    })
    this.mixer = new THREE.AnimationMixer(body)
    for (const clip of made.clips) this.actions.set(clip.name, this.mixer.clipAction(clip))
    this.stride = made.stride
    const hand = this.bones.get('HandR')
    hand?.add(this.holder)
    this.holder.scale.setScalar(1 / Math.max(0.01, made.scale))
    this.holder.rotation.set(-Math.PI / 2, 0, 0)
    this.holderRest.copy(this.holder.quaternion)
    this.holder.position.set(0, 0.06 / Math.max(0.01, made.scale), 0)
    this.palm.copy(this.holder.position)
    const head = this.bones.get('Head')
    if (head) {
      const cap = new THREE.MeshStandardMaterial({
        color: index % 2 ? '#242932' : '#2a3c4b',
        roughness: 0.86,
      })
      const frame = new THREE.MeshStandardMaterial({ color: '#232524', roughness: 0.5 })
      const lens = new THREE.MeshStandardMaterial({
        color: '#859da6',
        transparent: true,
        opacity: 0.36,
        roughness: 0.2,
        depthWrite: false,
      })
      this.owned.push(cap, frame, lens)
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.54),
        cap,
      )
      crown.scale.set(0.111, 0.107, 0.132)
      crown.position.set(0, 0.134, -0.015)
      const peak = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 6), cap)
      peak.scale.set(0.108, 0.009, 0.084)
      peak.position.set(0, 0.129, index % 2 ? -0.117 : 0.109)
      peak.rotation.x = index % 2 ? -0.12 : 0.08
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.009, 0.011), frame)
      brow.position.set(0, 0.112, 0.103)
      this.equipment.add(crown, peak, brow)
      for (const side of [-1, 1]) {
        const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), lens)
        shield.scale.set(0.046, 0.029, 0.009)
        shield.position.set(side * 0.044, 0.086, 0.105)
        shield.rotation.y = side * 0.24
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.011, 0.139), frame)
        arm.position.set(side * 0.095, 0.098, 0.037)
        arm.rotation.y = -side * 0.15
        arm.rotation.x = -0.18
        this.equipment.add(shield, arm)
      }
      head.add(this.equipment)
    }
    this.root.add(body)
    this.body = body
    this.ready = true
    this.play('Idle')
    this.hold(this.tool)
  }
  private play(name: string) {
    if (this.playing === name) return
    const next = this.actions.get(name) ?? this.actions.get('Idle')
    const previous = this.actions.get(this.playing)
    if (!next) return
    next.reset().play()
    if (previous) next.crossFadeFrom(previous, crewLayout.blend, false)
    this.playing = name
  }
  hold(tool: CrewTool) {
    this.stowed = tool === 'wrench'
    this.leaving = false
    this.shrink = 1
    for (const mesh of this.tools.values()) mesh.scale.setScalar(1)
    this.tool = tool
    this.tracking = false
    if (tool !== 'none' && !this.tools.has(tool)) {
      const mesh = toolMesh(tool)
      this.tools.set(tool, mesh)
      if (tool === 'wrench') this.belt.add(mesh)
      else this.holder.add(mesh)
    }
    for (const [kind, mesh] of this.tools) mesh.visible = kind === tool
  }
  get resting() {
    return this.stowed
  }
  get stowing() {
    return this.leaving
  }
  putAway() {
    this.leaving = this.tool !== 'none'
  }
  inlet(target: THREE.Vector3) {
    const mesh = this.tools.get(this.tool)
    const inlet = mesh?.userData.inlet as THREE.Vector3 | undefined
    if (!mesh || !inlet || !this.ready || !toolHosed[this.tool] || this.stowed) return null
    mesh.updateWorldMatrix(true, false)
    return target.copy(inlet).applyMatrix4(mesh.matrixWorld)
  }
  place(x: number, z: number, face: number) {
    this.root.position.set(x, crewLayout.floor, z)
    this.heading = face
    this.root.rotation.y = face
    this.path.length = 0
    this.cursor = 0
    this.finalFace = null
    this.speed = 0
    this.measure()
  }
  walk(points: readonly number[], face: number | null = null) {
    this.path.length = 0
    for (const value of points) this.path.push(value)
    this.cursor = 0
    this.finalFace = face
  }
  face(angle: number | null) {
    this.finalFace = angle
  }
  get facing() {
    return this.heading
  }
  get walking() {
    if (this.cursor < this.path.length) return true
    return this.finalFace !== null && Math.abs(wrap(this.finalFace - this.heading)) > 0.07
  }
  get laden() {
    return this.rightHeld && this.leftHeld
  }
  get stature() {
    return crewLayout.height - this.sunk - (1 - Math.cos(this.fold)) * 0.55
  }
  get lead() {
    return Math.sin(this.fold) * 0.22
  }
  get knee() {
    return this.knelt * 0.36 + this.bent * 0.26
  }
  private get sunk() {
    return this.bent * crewLayout.drop + this.knelt * crewLayout.knelt
  }
  private get fold() {
    return this.leant + this.bent * 0.55 + this.knelt * 0.2
  }
  rest() {
    this.rightHeld = this.leftHeld = this.working = this.looking = this.brace = false
    this.crouch = this.kneel = this.lean = this.effort = this.spin = this.crab = 0
  }
  settle() {
    this.rest()
    this.rightWeight = this.leftWeight = this.workWeight = this.lookWeight = 0
    this.bent = this.knelt = this.leant = this.glance = this.nod = 0
    this.measure()
  }
  grip(left: THREE.Vector3 | null, right: THREE.Vector3 | null) {
    this.leftHeld = left !== null
    this.rightHeld = right !== null
    if (left) this.leftGoal.copy(left)
    if (right) this.rightGoal.copy(right)
    if (right) this.working = false
  }
  reachLeft(point: THREE.Vector3 | null) {
    this.leftHeld = point !== null
    if (point) this.leftGoal.copy(point)
  }
  work(point: THREE.Vector3 | null, touching = false, standoff = 0) {
    this.working = point !== null
    this.touching = touching
    this.standoff = standoff
    if (point) {
      this.workGoal.copy(point)
      this.rightHeld = false
    } else this.reached = false
  }
  look(point: THREE.Vector3 | null) {
    this.looking = point !== null
    if (point) this.lookGoal.copy(point)
  }
  shoulder(side: 1 | -1, target: THREE.Vector3) {
    const bone = this.bones.get(side > 0 ? 'UpperArmL' : 'UpperArmR')
    const site = this.root.parent
    if (bone && this.ready) {
      bone.getWorldPosition(target)
      return site ? site.worldToLocal(target) : target
    }
    const fold = this.fold
    const ahead = Math.sin(fold) * 0.5
    const sin = Math.sin(this.heading)
    const cos = Math.cos(this.heading)
    return target.set(
      this.root.position.x + sin * ahead + cos * side * crewLayout.shoulder,
      this.root.position.y + crewLayout.chest - this.sunk - (1 - Math.cos(fold)) * 0.5,
      this.root.position.z + cos * ahead - sin * side * crewLayout.shoulder,
    )
  }
  limb(side: 1 | -1, shoulder: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3) {
    const name = side > 0 ? 'L' : 'R'
    const upper = this.bones.get(`UpperArm${name}`)
    const lower = this.bones.get(`LowerArm${name}`)
    const wrist = this.bones.get(`Hand${name}`)
    const site = this.root.parent
    if (upper && lower && wrist && this.ready && site) {
      this.root.updateWorldMatrix(true, true)
      site.worldToLocal(upper.getWorldPosition(shoulder))
      site.worldToLocal(lower.getWorldPosition(elbow))
      site.worldToLocal(wrist.getWorldPosition(hand))
      return
    }
    this.shoulder(side, shoulder)
    hand.copy(side > 0 ? this.offHand : this.hand)
    elbow.copy(shoulder).lerp(hand, 0.5)
    elbow.y -= 0.08
  }
  head(target: THREE.Vector3) {
    const bone = this.bones.get('Head')
    const site = this.root.parent
    if (bone && this.ready && site) {
      this.root.updateWorldMatrix(true, true)
      site.worldToLocal(bone.getWorldPosition(target))
      target.y += 0.1
      return target
    }
    const sin = Math.sin(this.heading)
    const cos = Math.cos(this.heading)
    const ahead = Math.sin(this.fold) * 0.62
    return target.set(
      this.root.position.x + sin * ahead,
      this.root.position.y + this.stature - 0.14,
      this.root.position.z + cos * ahead,
    )
  }
  private hang(side: 1 | -1, target: THREE.Vector3) {
    const sin = Math.sin(this.heading)
    const cos = Math.cos(this.heading)
    return target.set(
      this.root.position.x + cos * side * 0.3 + sin * this.lead,
      this.root.position.y + 0.84 - this.sunk,
      this.root.position.z - sin * side * 0.3 + cos * this.lead,
    )
  }
  private within(side: 1 | -1, goal: THREE.Vector3, target: THREE.Vector3) {
    this.shoulder(side, this.joint)
    target.copy(goal).sub(this.joint)
    const far = target.length()
    if (far > crewLayout.reach) target.multiplyScalar(crewLayout.reach / far)
    return target.add(this.joint)
  }
  private measure() {
    if (this.working) {
      this.shoulder(-1, this.joint)
      this.joint.y -= 0.1
      this.grasp.copy(this.workGoal).sub(this.joint)
      const far = this.grasp.length()
      const length = toolReach[this.tool]
      if (far > 1e-4) {
        const wanted = far - length - this.standoff
        const out = this.touching
          ? Math.min(crewLayout.reach, Math.max(0.06, wanted))
          : Math.min(crewLayout.hold, Math.max(0.08, wanted))
        this.reached = this.touching && Math.abs(out - wanted) < 0.02
        this.grasp.multiplyScalar(1 / far)
        this.hand.copy(this.joint).addScaledVector(this.grasp, out)
        this.tip.copy(this.hand).addScaledVector(this.grasp, length)
      }
    } else {
      this.reached = false
      if (this.rightHeld) this.within(-1, this.rightGoal, this.hand)
      else this.hang(-1, this.hand)
      this.tip.copy(this.hand)
    }
    if (this.leftHeld) this.within(1, this.leftGoal, this.offHand)
    else if (this.working && this.brace)
      this.offHand.copy(this.hand).lerp(this.tip, this.tool === 'lance' ? 0.38 : 0.2)
    else this.hang(1, this.offHand)
  }
  update(dt: number) {
    this.advance(dt)
    this.animate(dt)
  }
  advance(dt: number) {
    this.clock += dt
    this.turning = 0
    const root = this.root
    if (this.cursor < this.path.length) {
      const tx = this.path[this.cursor] as number
      const tz = this.path[this.cursor + 1] as number
      const dx = tx - root.position.x
      const dz = tz - root.position.z
      const distance = Math.hypot(dx, dz)
      if (distance < crewLayout.near) {
        root.position.x = tx
        root.position.z = tz
        this.cursor += 2
      } else {
        const wanted = Math.atan2(dx, dz) + this.crab
        const off = Math.abs(wrap(wanted - this.heading))
        const aligned = Math.min(1, Math.max(0, 1 - (off - 0.3) / 0.75))
        const last = this.cursor + 2 >= this.path.length
        const brake = Math.sqrt(2 * crewLayout.slow * distance) + (last ? 0.06 : 0.55)
        const top = this.pace > 0 ? this.pace : this.laden ? crewLayout.laden : crewLayout.walk
        const target = Math.min(top, brake) * aligned
        const change = target - this.speed
        this.speed +=
          change > 0
            ? Math.min(change, crewLayout.gain * dt)
            : Math.max(change, -crewLayout.gain * 2 * dt)
        const step = Math.min(distance, this.speed * dt)
        root.position.x += (dx / distance) * step
        root.position.z += (dz / distance) * step
        this.turnTo(wanted, dt)
      }
    } else {
      this.speed = Math.max(0, this.speed - crewLayout.gain * 2 * dt)
      if (this.finalFace !== null) this.turnTo(this.finalFace, dt)
    }
    root.rotation.y = this.heading
    if (this.leaving && !this.walking) {
      this.shrink = Math.max(0, this.shrink - dt / crewLayout.pocket)
      this.tools.get(this.tool)?.scale.setScalar(Math.max(0.001, this.shrink))
      if (this.shrink <= 0) this.hold('none')
    }
  }
  animate(dt: number) {
    const rate = crewLayout.settle
    const stepping = this.turning > 0.5 && this.bent < 0.1 && this.knelt < 0.1
    const moving = this.speed > 0.14 || stepping
    this.bent = approach(
      this.bent,
      moving ? Math.min(this.crouch, 0.2) : this.crouch,
      rate * 0.7,
      dt,
    )
    this.knelt = approach(this.knelt, moving ? 0 : this.kneel, rate * 0.6, dt)
    this.leant = approach(this.leant, this.lean, rate * 0.7, dt)
    this.rightWeight = approach(this.rightWeight, this.rightHeld ? 1 : 0, rate, dt)
    this.leftWeight = approach(this.leftWeight, this.leftHeld ? 1 : 0, rate, dt)
    if (this.tool === 'wrench') {
      this.workWeight = THREE.MathUtils.clamp(
        this.workWeight + (this.working ? dt : -dt) / crewLayout.drawing,
        0,
        1,
      )
      this.stowed = this.workWeight === 0
      this.belt.position.set(
        crewLayout.holster.side,
        crewLayout.holster.height - this.sunk,
        crewLayout.holster.ahead,
      )
    } else this.workWeight = approach(this.workWeight, this.working ? 1 : 0, rate, dt)
    this.lookWeight = approach(this.lookWeight, this.looking ? 1 : 0, rate * 0.5, dt)
    if (this.mixer) {
      this.play(moving ? 'Walk' : 'Idle')
      const walking = this.actions.get('Walk')
      if (walking)
        walking.timeScale = moving
          ? Math.max(this.speed, stepping ? crewLayout.shuffle : 0) / this.stride
          : 1
      this.mixer.update(dt)
      this.pose(dt)
      if (this.tool === 'wrench' || this.tool === 'lamp') {
        this.drawingOut =
          this.tool === 'wrench' && this.workWeight > this.workBefore && this.workWeight < 1
        this.workBefore = this.workWeight
        this.followWrist('L', dt)
        this.followWrist('R', dt)
        if (this.tool === 'wrench') this.seatWrench()
        this.tracking = true
      }
    }
    this.measure()
  }
  private turnTo(angle: number, dt: number) {
    const difference = wrap(angle - this.heading)
    const rate = Math.min(crewLayout.swivel, 1.1 + Math.abs(difference) * crewLayout.turn)
    const step = Math.min(Math.abs(difference), rate * dt)
    this.heading += Math.sign(difference) * step
    if (dt > 0) this.turning = Math.max(this.turning, step / dt)
  }
  private bend(name: string, x: number, y = 0, z = 0) {
    const bone = this.bones.get(name)
    if (!bone) return
    bone.quaternion.multiply(turn.setFromEuler(euler.set(x, y, z)))
  }
  private pose(dt: number) {
    const body = this.body
    if (!body) return
    const drop = this.sunk
    body.position.y = this.base
    const shake = Math.sin(this.clock * 41) * 0.012 * this.effort
    const breathe = Math.sin(this.clock * 1.3) * 0.012
    const fold = this.fold
    if (fold > 0.002 || this.effort > 0) {
      this.bend('Spine', fold * 0.6 + shake, 0, 0)
      this.bend('Chest', fold * 0.4 + breathe, 0, 0)
      this.bend('Head', -fold * 0.45, 0, 0)
    }
    const root = this.root
    const site = root.parent
    facing.set(Math.sin(this.heading), 0, Math.cos(this.heading))
    if (site) facing.transformDirection(site.matrixWorld)
    sideways.crossVectors(up, facing).normalize()
    let nod = 0
    if (this.lookWeight > 0.01) {
      goal.copy(this.lookGoal)
      if (site) site.localToWorld(goal)
      root.getWorldPosition(a)
      goal.sub(a)
      const offset = Math.atan2(goal.dot(sideways), goal.dot(facing))
      const wanted = Math.max(-1.1, Math.min(1.1, offset)) * this.lookWeight
      this.glance = approach(this.glance, wanted, 5, dt)
      const elevation = Math.atan2(
        goal.y - this.stature + 0.14,
        Math.max(0.16, Math.hypot(goal.x, goal.z)),
      )
      nod = THREE.MathUtils.clamp(-elevation - fold * 0.55, -0.74, 0.5) * this.lookWeight
    } else this.glance = approach(this.glance, 0, 5, dt)
    this.nod = approach(this.nod, nod, 6, dt)
    this.bend('Neck', this.nod * 0.42)
    this.bend('Head', this.nod * 0.58)
    if (Math.abs(this.glance) > 0.004) {
      this.bend('Neck', 0, this.glance * 0.45, 0)
      this.bend('Head', 0, this.glance * 0.45, 0)
      this.bend('Chest', 0, this.glance * 0.1, 0)
    }
    if (this.workWeight > 0.01) {
      goal.copy(this.workGoal)
      if (site) site.localToWorld(goal)
      root.getWorldPosition(a)
      goal.sub(a)
      const offset = Math.atan2(goal.dot(sideways), goal.dot(facing))
      const twist = Math.max(-1.3, Math.min(1.3, offset)) * this.workWeight
      this.bend('Spine', 0, twist * 0.32, 0)
      this.bend('Chest', 0, twist * 0.32, 0)
    }
    const fine = this.rightWeight > 0.01 || this.leftWeight > 0.01 || this.workWeight > 0.01
    this.holder.position.copy(this.palm)
    if (this.workWeight <= 0.01) this.holder.quaternion.copy(this.holderRest)
    if (drop < 0.004 && !fine) return
    root.updateWorldMatrix(true, true)
    if (drop >= 0.004) this.sink(drop)
    if (this.tool === 'wrench') this.driveSocket(dt)
    else if (this.workWeight > 0.01) this.aim(shake)
    if (this.rightWeight > 0.01) this.arm('R', this.rightGoal, this.rightWeight)
    if (this.leftWeight > 0.01) this.arm('L', this.leftGoal, this.leftWeight)
  }
  foot(side: 'L' | 'R', target: THREE.Vector3) {
    return this.bones.get(`Foot${side}`)?.getWorldPosition(target)
  }
  private sink(drop: number) {
    const body = this.body
    if (!body) return
    for (const [side, , spot] of legs) this.bones.get(`Foot${side}`)?.getWorldPosition(spot)
    body.position.y = this.base - drop
    body.updateWorldMatrix(false, true)
    const knelt = this.knelt
    for (const [side, sign, spot] of legs) {
      const upper = this.bones.get(`UpperLeg${side}`)
      const lower = this.bones.get(`LowerLeg${side}`)
      const foot = this.bones.get(`Foot${side}`)
      if (!upper || !lower || !foot) continue
      if (side === 'R') {
        spot.addScaledVector(facing, -0.42 * knelt)
        spot.y += 0.05 * knelt
        pole
          .copy(facing)
          .addScaledVector(up, -1.4 * knelt)
          .addScaledVector(sideways, sign * 0.1)
      } else {
        spot.addScaledVector(facing, 0.14 * knelt)
        pole
          .copy(facing)
          .addScaledVector(up, 0.5 * knelt)
          .addScaledVector(sideways, sign * 0.1)
      }
      solveLimb(upper, lower, foot, spot, pole, 1)
    }
  }
  private arm(side: 'L' | 'R', target: THREE.Vector3, weight: number) {
    const upper = this.bones.get(`UpperArm${side}`)
    const lower = this.bones.get(`LowerArm${side}`)
    const hand = this.bones.get(`Hand${side}`)
    if (!upper || !lower || !hand) return
    reach.copy(target)
    const site = this.root.parent
    if (site) site.localToWorld(reach)
    pole
      .set(0, -1, 0)
      .addScaledVector(sideways, side === 'L' ? 0.55 : -0.55)
      .addScaledVector(facing, -0.25)
    solveLimb(upper, lower, hand, reach, pole, weight)
  }
  private followWrist(side: 'L' | 'R', dt: number) {
    const site = this.root.parent
    const hand = this.bones.get(`Hand${side}`)
    const upper = this.bones.get(`UpperArm${side}`)
    if (!site || !hand || !upper) return
    const last = this.wrists[side]
    site.worldToLocal(hand.getWorldPosition(goal))
    site.worldToLocal(upper.getWorldPosition(shoulder))
    const distance = goal.distanceTo(last)
    const step = (this.drawingOut ? crewLayout.drawReach : 3.4) * dt
    const room = crewLayout.clearance
    if (this.tracking && (distance > step || last.distanceTo(shoulder) < room)) {
      bendAt.subVectors(goal, last).divideScalar(Math.max(distance, 1e-6))
      elbowAt.subVectors(last, shoulder)
      const gap = elbowAt.length()
      const near = 1 - THREE.MathUtils.smoothstep(gap, room, room * 1.7)
      if (near > 0 && gap > 1e-4) {
        elbowAt.divideScalar(gap)
        const inward = bendAt.dot(elbowAt)
        if (inward < 0) bendAt.addScaledVector(elbowAt, -inward * near)
        bendAt
          .addScaledVector(
            elbowAt.set(Math.sin(this.heading), 0, Math.cos(this.heading)),
            near * 0.6,
          )
          .normalize()
      }
      last.addScaledVector(bendAt, Math.min(step, distance + step * near))
      elbowAt.subVectors(last, shoulder)
      if (elbowAt.length() < room * 0.8)
        last.copy(shoulder).addScaledVector(elbowAt.normalize(), room * 0.8)
      this.arm(side, last, 1)
      site.worldToLocal(hand.getWorldPosition(last))
    } else last.copy(goal)
    this.followElbow(side, dt)
  }
  private followElbow(side: 'L' | 'R', dt: number) {
    const site = this.root.parent
    const upper = this.bones.get(`UpperArm${side}`)
    const lower = this.bones.get(`LowerArm${side}`)
    const hand = this.bones.get(`Hand${side}`)
    if (!site || !upper || !lower || !hand) return
    const previous = this.elbows[side]
    site.worldToLocal(lower.getWorldPosition(elbowAt))
    const distance = elbowAt.distanceTo(previous)
    const step = crewLayout.elbow * dt
    if (this.tracking && distance > step) {
      bendAt.copy(previous).lerp(elbowAt, step / distance)
      site.localToWorld(bendAt)
      upper.getWorldPosition(shoulder)
      hand.getWorldPosition(reach)
      solveLimb(upper, lower, hand, reach, bendAt.sub(shoulder), 1)
      site.worldToLocal(lower.getWorldPosition(previous))
    } else previous.copy(elbowAt)
  }
  private driveSocket(dt: number) {
    const wrench = this.tools.get('wrench')
    if (!wrench) return
    const travel = THREE.MathUtils.smoothstep(this.workWeight, crewLayout.grasp, 1)
    const site = this.root.parent
    aimAt.copy(this.workGoal)
    if (site) site.localToWorld(aimAt)
    this.belt.worldToLocal(aimAt)
    this.shoulder(-1, shoulder)
    shoulder.y -= 0.1
    if (site) site.localToWorld(shoulder)
    this.belt.worldToLocal(shoulder)
    along.subVectors(aimAt, shoulder).normalize()
    across.set(1, 0, 0).addScaledVector(along, -along.x).normalize()
    pole.crossVectors(along, across)
    this.wrenchAngle.setFromRotationMatrix(matrix.makeBasis(across, pole, along))
    wrench.quaternion.copy(still).slerp(this.wrenchAngle, travel)
    wrench.position
      .set(0, -0.025, -0.26)
      .applyQuaternion(this.wrenchAngle)
      .add(aimAt)
      .multiplyScalar(travel)
    const bow = Math.sin(travel * Math.PI)
    wrench.position.x -= bow * 0.12
    wrench.position.y += bow * crewLayout.arc
    const socket = wrench.userData.socket as THREE.Object3D
    socket.rotation.z += this.spin * dt
    if (this.stowed) return
    wrench.localToWorld(this.wrenchGrip.set(0, -0.072, -0.044))
    if (site) site.worldToLocal(this.wrenchGrip)
    this.arm('R', this.wrenchGrip, THREE.MathUtils.smoothstep(this.workWeight, 0, crewLayout.grasp))
  }
  private seatWrench() {
    const wrench = this.tools.get('wrench')
    const hand = this.bones.get('HandR')
    const drawn = THREE.MathUtils.smoothstep(this.workWeight, 0, crewLayout.grasp)
    if (!wrench || !hand || this.stowed || drawn <= 0) return
    wrench.updateWorldMatrix(true, false)
    this.belt.worldToLocal(hand.getWorldPosition(gripAt))
    this.belt.worldToLocal(wrench.localToWorld(heldAt.set(0, -0.072, -0.044)))
    gripAt.sub(heldAt)
    const weight =
      drawn *
      Math.max(
        1 - THREE.MathUtils.smoothstep(this.workWeight, crewLayout.seated, 1),
        THREE.MathUtils.smoothstep(gripAt.length(), crewLayout.handed, crewLayout.handed * 6),
      )
    if (weight <= 0) return
    wrench.position.addScaledVector(gripAt, weight)
    wrench.updateWorldMatrix(false, false)
    wrench.localToWorld(this.wrenchGrip.set(0, -0.072, -0.044))
    const site = this.root.parent
    if (site) site.worldToLocal(this.wrenchGrip)
  }
  private aim(shake: number) {
    const upper = this.bones.get('UpperArmR')
    const lower = this.bones.get('LowerArmR')
    const hand = this.bones.get('HandR')
    if (!upper || !lower || !hand) return
    const site = this.root.parent
    this.measure()
    reach.copy(this.hand)
    aimAt.copy(this.workGoal)
    if (site) {
      site.localToWorld(reach)
      site.localToWorld(aimAt)
    }
    reach.y += shake
    pole.set(0, -1, 0).addScaledVector(sideways, -0.5).addScaledVector(facing, -0.2)
    solveLimb(upper, lower, hand, reach, pole, this.workWeight)
    hand.getWorldPosition(shoulder)
    aimAt.sub(shoulder)
    if (aimAt.lengthSq() < 1e-8) return
    matrix.lookAt(aimAt, origin, up)
    world.setFromRotationMatrix(matrix)
    hand.getWorldQuaternion(parent)
    turn.copy(parent.invert().multiply(world))
    this.holder.quaternion.copy(this.holderRest).slerp(turn, this.workWeight)
    this.holder.updateWorldMatrix(false, true)
    if (this.touching && !this.stowed) {
      this.socketError.copy(this.workGoal)
      if (site) site.localToWorld(this.socketError)
      this.socketError
        .sub(this.toolTip(reach))
        .clampLength(0, 0.085)
        .multiplyScalar(this.workWeight)
      this.holder.getWorldPosition(reach)
      this.holder.position.copy(hand.worldToLocal(reach.add(this.socketError)))
      this.holder.updateWorldMatrix(false, true)
    }
    if (this.brace && !this.leftHeld && !this.stowed) {
      const mesh = this.tools.get(this.tool)
      if (mesh) {
        mesh.updateWorldMatrix(true, false)
        const far = this.tool === 'lance' ? 0.32 : 0.06
        reach.set(0, this.tool === 'lance' ? 0 : -0.1, far).applyMatrix4(mesh.matrixWorld)
        if (site) site.worldToLocal(reach)
        this.arm('L', reach, this.workWeight)
      }
    }
  }
  toolTip(target: THREE.Vector3) {
    const mesh = this.tools.get(this.tool)
    const site = this.root.parent
    if (!mesh || !this.ready || this.stowed) {
      target.copy(this.tip)
      return site ? site.localToWorld(target) : target
    }
    mesh.updateWorldMatrix(true, false)
    const mouth =
      this.tool === 'lance' ? 0.81 : this.tool === 'spray' ? 0.158 : toolReach[this.tool]
    if (this.tool === 'wrench') return target.set(0, 0.025, 0.26).applyMatrix4(mesh.matrixWorld)
    return target.set(0, 0.02, mouth).applyMatrix4(mesh.matrixWorld)
  }
  dispose() {
    this.root.removeFromParent()
    this.equipment.traverse((part) => {
      if (part instanceof THREE.Mesh) part.geometry.dispose()
    })
    this.mixer?.stopAllAction()
    for (const material of this.owned) material.dispose()
    for (const tool of this.tools.values()) {
      const materials = new Set<THREE.Material>()
      tool.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return
        part.geometry.dispose()
        materials.add(part.material as THREE.Material)
      })
      for (const material of materials) material.dispose()
    }
  }
}
