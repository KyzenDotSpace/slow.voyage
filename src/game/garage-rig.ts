import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bayRoom, type LiftReach, liftGeometry } from './garage-plan'
import { garageLayout } from './garages'
import { finished, type Steps } from './steps'

export const rigPalette = {
  slat: '#9aa0a3',
  groove: '#7f8689',
  bar: '#3a3f43',
  carriage: '#d9a21b',
  arm: '#2b2f33',
  pad: '#1d1e1f',
  steel: '#8d9398',
  post: '#8d9398',
} as const

export const doorLayout = { slats: 16, open: 0.95, time: 1.8, head: 0.1 } as const

function tinted(geometry: THREE.BufferGeometry, color: string) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry
  if (solid !== geometry) geometry.dispose()
  solid.deleteAttribute('uv')
  const tone = new THREE.Color(color)
  const count = solid.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index++) tone.toArray(colors, index * 3)
  solid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return solid
}

function merged(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!geometry) throw new Error('Garage rig could not be assembled')
  geometry.computeVertexNormals()
  return geometry
}

export interface BayRig {
  group: THREE.Group
  posts: THREE.Mesh[]
  door: THREE.Group
  slats: THREE.Mesh[]
  carriages: THREE.Group[]
  arms: THREE.Group[]
  open: number
  wanted: number
}

export function buildBayRig(side: 1 | -1, material: THREE.Material): BayRig {
  return finished(bayRigSteps(side, material))
}

export function* bayRigSteps(side: 1 | -1, material: THREE.Material): Steps<BayRig> {
  const { door, front, bay } = garageLayout
  const group = new THREE.Group()
  group.name = 'bay-rig'
  const width = door.to - door.from - 0.26
  const each = door.height / doorLayout.slats
  const face = tinted(new THREE.BoxGeometry(0.05, each * 0.82, width), rigPalette.slat)
  const groove = new THREE.BoxGeometry(0.03, each * 0.2, width)
  groove.translate(0, -each * 0.5, 0)
  const slat = merged([face, tinted(groove, rigPalette.groove)])
  const foot = tinted(new THREE.BoxGeometry(0.07, each * 0.9, width), rigPalette.bar)
  const shutter = new THREE.Group()
  shutter.position.set(side * (front + 0.2), 0, -(door.from + door.to) / 2)
  const slats: THREE.Mesh[] = []
  for (let index = 0; index < doorLayout.slats; index++) {
    const mesh = new THREE.Mesh(index === doorLayout.slats - 1 ? foot : slat, material)
    mesh.castShadow = true
    mesh.userData.rest = door.height - (index + 0.5) * each
    slats.push(mesh)
    shutter.add(mesh)
  }
  group.add(shutter)
  yield
  const posts: THREE.Mesh[] = []
  const column = tinted(
    new THREE.BoxGeometry(bayRoom.postSize, bayRoom.postHeight, bayRoom.postSize),
    rigPalette.post,
  )
  column.translate(0, 0.06 + bayRoom.postHeight / 2, 0)
  for (const offset of [-1, 1]) {
    const post = new THREE.Mesh(column, material)
    post.position.set(side * bay.v, 0, -(bay.u + offset * bayRoom.post))
    post.castShadow = true
    post.receiveShadow = true
    post.userData.offset = offset
    posts.push(post)
    group.add(post)
  }
  const carriages: THREE.Group[] = []
  const arms: THREE.Group[] = []
  const sleeveGeometry = tinted(
    new THREE.BoxGeometry(liftGeometry.tucked, 0.07, 0.11),
    rigPalette.arm,
  )
  sleeveGeometry.translate(liftGeometry.tucked / 2, 0, 0)
  const slideGeometry = tinted(new THREE.BoxGeometry(1, 0.045, 0.075), rigPalette.steel)
  slideGeometry.translate(0.5, 0, 0)
  const stem = tinted(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), rigPalette.steel)
  stem.translate(0, 0.03, 0)
  const disc = tinted(
    new THREE.CylinderGeometry(0.075, 0.075, liftGeometry.pad, 14),
    rigPalette.pad,
  )
  disc.translate(0, 0.025 + liftGeometry.pad / 2, 0)
  const padGeometry = merged([stem, disc])
  yield
  const blockGeometry = tinted(
    new THREE.BoxGeometry(liftGeometry.carriage, 0.3, liftGeometry.carriage - 0.02),
    rigPalette.carriage,
  )
  blockGeometry.translate(0, 0.1, 0)
  for (const offset of [-1, 1]) {
    const carriage = new THREE.Group()
    carriage.position.set(side * bay.v, liftGeometry.rest, -(bay.u + offset * bayRoom.post))
    const block = new THREE.Mesh(blockGeometry, material)
    block.castShadow = true
    carriage.add(block)
    for (const fore of [-1, 1]) {
      const arm = new THREE.Group()
      arm.position.set(0, 0, offset * (bayRoom.post - liftGeometry.pivot))
      arm.userData.offset = offset
      arm.userData.fore = fore * side
      arm.userData.along = fore
      const sleeve = new THREE.Mesh(sleeveGeometry, material)
      const slide = new THREE.Mesh(slideGeometry, material)
      const pad = new THREE.Mesh(padGeometry, material)
      slide.position.x = 0.04
      for (const mesh of [sleeve, slide, pad]) mesh.castShadow = true
      arm.userData.slide = slide
      arm.userData.pad = pad
      arm.add(sleeve, slide, pad)
      carriage.add(arm)
      arms.push(arm)
    }
    group.add(carriage)
    carriages.push(carriage)
  }
  const rig: BayRig = { group, posts, door: shutter, slats, carriages, arms, open: 0, wanted: 0 }
  setDoor(rig, 0)
  setLift(rig, liftGeometry.rest, 0, null)
  return rig
}

export function setDoor(rig: BayRig, open: number) {
  rig.open = Math.min(1, Math.max(0, open))
  const height = garageLayout.door.height
  const eased = rig.open * rig.open * (3 - 2 * rig.open)
  const raised = eased * doorLayout.open * height
  for (const slat of rig.slats) {
    const y = (slat.userData.rest as number) + raised
    slat.position.y = y
    slat.visible = y < height + doorLayout.head
  }
}

export function stepDoor(rig: BayRig, dt: number) {
  if (rig.open === rig.wanted) return
  const step = dt / doorLayout.time
  const gap = rig.wanted - rig.open
  setDoor(rig, Math.abs(gap) <= step ? rig.wanted : rig.open + Math.sign(gap) * step)
}

export function setLift(rig: BayRig, height: number, swing: number, reach: LiftReach | null) {
  for (const carriage of rig.carriages) carriage.position.y = height
  const out = Math.min(1, Math.max(0, swing))
  const angle = (reach?.angle ?? 0) * out
  const length =
    liftGeometry.tucked + ((reach?.length ?? liftGeometry.tucked) - liftGeometry.tucked) * out
  for (const arm of rig.arms) {
    const offset = arm.userData.offset as number
    const fore = arm.userData.fore as number
    arm.rotation.y = Math.atan2(-Math.sin(angle) * offset, Math.cos(angle) * fore)
    const slide = arm.userData.slide as THREE.Object3D
    const pad = arm.userData.pad as THREE.Object3D
    slide.scale.x = Math.max(0.2, length - 0.02)
    pad.position.x = length
  }
}

export function disposeBayRig(rig: BayRig) {
  rig.group.removeFromParent()
  const seen = new Set<THREE.BufferGeometry>()
  rig.group.traverse((part) => {
    if (part instanceof THREE.Mesh) seen.add(part.geometry)
  })
  for (const geometry of seen) geometry.dispose()
}

export const hoseLayout = { segments: 26, sides: 6, radius: 0.012 } as const

const hoseAt = new THREE.Vector3()
const hoseNext = new THREE.Vector3()
const hoseSide = new THREE.Vector3()
const hoseUp = new THREE.Vector3()
const hoseAlong = new THREE.Vector3()

export class Hose {
  mesh: THREE.Mesh
  private positions: Float32Array
  constructor(material: THREE.Material) {
    const { segments, sides } = hoseLayout
    this.positions = new Float32Array((segments + 1) * sides * 3)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    const indices: number[] = []
    for (let ring = 0; ring < segments; ring++)
      for (let side = 0; side < sides; side++) {
        const a = ring * sides + side
        const b = ring * sides + ((side + 1) % sides)
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    geometry.setIndex(indices)
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.castShadow = true
  }
  private knots = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]
  point(t: number, target: THREE.Vector3) {
    const spans = 3
    const along = Math.min(spans - 1e-6, Math.max(0, t * spans))
    const index = Math.floor(along)
    const f = along - index
    const [a, b, c, d] = [
      this.knots[index] as THREE.Vector3,
      this.knots[index + 1] as THREE.Vector3,
      this.knots[index + 2] as THREE.Vector3,
      this.knots[index + 3] as THREE.Vector3,
    ]
    const f2 = f * f
    const f3 = f2 * f
    target
      .copy(a)
      .multiplyScalar(-0.5 * f3 + f2 - 0.5 * f)
      .addScaledVector(b, 1.5 * f3 - 2.5 * f2 + 1)
      .addScaledVector(c, -1.5 * f3 + 2 * f2 + 0.5 * f)
      .addScaledVector(d, 0.5 * f3 - 0.5 * f2)
    target.y = Math.max(garageLayout.slab + hoseLayout.radius, target.y)
    return target
  }
  run(from: THREE.Vector3, drop: THREE.Vector3, beside: THREE.Vector3, to: THREE.Vector3) {
    const { segments, sides, radius } = hoseLayout
    this.knots[0]?.copy(from).addScaledVector(hoseAlong.copy(drop).sub(from), -0.3)
    this.knots[1]?.copy(from)
    this.knots[2]?.copy(drop)
    this.knots[3]?.copy(beside)
    this.knots[4]?.copy(to)
    this.knots[5]?.copy(to).addScaledVector(hoseAlong.copy(to).sub(beside), 0.3)
    for (let ring = 0; ring <= segments; ring++) {
      const t = ring / segments
      this.point(t, hoseAt)
      this.point(Math.min(1, t + 0.02), hoseNext)
      hoseAlong.copy(hoseNext).sub(this.point(Math.max(0, t - 0.02), hoseSide))
      if (hoseAlong.lengthSq() < 1e-10) hoseAlong.set(0, -1, 0)
      hoseAlong.normalize()
      hoseSide.set(1, 0, 0)
      if (Math.abs(hoseAlong.x) > 0.9) hoseSide.set(0, 0, 1)
      hoseUp.crossVectors(hoseAlong, hoseSide).normalize()
      hoseSide.crossVectors(hoseUp, hoseAlong)
      for (let side = 0; side < sides; side++) {
        const angle = (side / sides) * Math.PI * 2
        const at = (ring * sides + side) * 3
        const cos = Math.cos(angle) * radius
        const sin = Math.sin(angle) * radius
        this.positions[at] = hoseAt.x + hoseSide.x * cos + hoseUp.x * sin
        this.positions[at + 1] = hoseAt.y + hoseSide.y * cos + hoseUp.y * sin
        this.positions[at + 2] = hoseAt.z + hoseSide.z * cos + hoseUp.z * sin
      }
    }
    const geometry = this.mesh.geometry
    geometry.getAttribute('position').needsUpdate = true
    geometry.computeVertexNormals()
    this.mesh.visible = true
  }
  hide() {
    this.mesh.visible = false
  }
}

export function shadeTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    const fade = context.createRadialGradient(32, 32, 6, 32, 32, 32)
    fade.addColorStop(0, '#ffffff')
    fade.addColorStop(0.55, '#aaaaaa')
    fade.addColorStop(1, '#000000')
    context.fillStyle = fade
    context.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(canvas)
}

export function puddleTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#000000'
    context.fillRect(0, 0, 128, 128)
    let seed = 91
    const next = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let blot = 0; blot < 46; blot++) {
      const x = 64 + (next() - 0.5) * 96
      const y = 64 + (next() - 0.5) * 94
      const radius = Math.min(9 + next() * 20, x, y, 128 - x, 128 - y)
      const fade = context.createRadialGradient(x, y, 1, x, y, radius)
      fade.addColorStop(0, 'rgba(255,255,255,0.85)')
      fade.addColorStop(0.7, 'rgba(255,255,255,0.6)')
      fade.addColorStop(1, 'rgba(255,255,255,0)')
      context.fillStyle = fade
      context.fillRect(0, 0, 128, 128)
    }
  }
  return new THREE.CanvasTexture(canvas)
}

export const trayLayout = { long: 0.3, high: 0.035, wide: 0.2 } as const

export const shadeLayout = { count: 17 } as const

export const nutLayout = {
  perWheel: 5,
  wheels: 4,
  ring: 0.057,
  fall: 0.42,
  trays: 4,
  palm: 0.075,
  grasp: 0.07,
  handoff: 0.12,
} as const
export const exhaustLayout = { stand: 0.6, inset: 0.59 } as const
export const exhaustJoint = { side: 0.2, depth: 0.215, height: -0.02, radius: 0.043, strap: 0.166 }

const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
const placing = new THREE.Matrix4()
const spinning = new THREE.Quaternion()
const facingTurn = new THREE.Quaternion()
const spot = new THREE.Vector3()
const unit = new THREE.Vector3(1, 1, 1)
const upward = new THREE.Vector3(0, 1, 0)
const axle = new THREE.Vector3(1, 0, 0)

export class GarageProps {
  group = new THREE.Group()
  nuts: THREE.InstancedMesh
  trays: THREE.Mesh[] = []
  hubs: THREE.Mesh[] = []
  readonly steel = new THREE.MeshStandardMaterial({
    color: '#c9ced2',
    roughness: 0.28,
    metalness: 0.9,
  })
  private dark = new THREE.MeshStandardMaterial({
    color: '#30353a',
    roughness: 0.7,
    metalness: 0.3,
  })
  hoses: Hose[]
  reels: THREE.Mesh[] = []
  parts: THREE.Group[] = []
  puddle: THREE.Mesh
  jets: THREE.Mesh[] = []
  shades: THREE.Mesh[] = []
  private jetLooks: THREE.MeshBasicMaterial[] = []
  private blot = shadeTexture()
  private shadeLooks: THREE.MeshBasicMaterial[] = []
  private rubber = new THREE.MeshStandardMaterial({ color: '#16181a', roughness: 0.8 })
  private aged = new THREE.MeshStandardMaterial({
    color: '#6b6258',
    roughness: 0.85,
    metalness: 0.35,
  })
  private wetLook: THREE.MeshStandardMaterial
  private pool = puddleTexture()
  private count = nutLayout.perWheel * nutLayout.wheels
  private falling: Float32Array
  constructor() {
    this.hoses = [new Hose(this.rubber), new Hose(this.rubber)]
    const reel = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 16)
    reel.rotateZ(Math.PI / 2)
    for (const hose of this.hoses) {
      const mesh = new THREE.Mesh(reel, this.dark)
      this.reels.push(mesh)
      this.group.add(hose.mesh, mesh)
    }
    for (const fresh of [false, true]) {
      const part = new THREE.Group()
      const skin = fresh ? this.steel : this.aged
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.5, 18), skin)
      can.rotation.z = Math.PI / 2
      part.add(can)
      for (const side of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.109, 0.109, 0.028, 24), this.dark)
        strap.rotation.z = Math.PI / 2
        strap.position.x = side * exhaustJoint.strap
        part.add(strap)
        const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.023, 6), this.steel)
        stud.position.set(side * exhaustJoint.strap, -0.11, 0)
        part.add(stud)
        const { side: offset, depth, height, radius } = exhaustJoint
        const socket = new THREE.Group()
        socket.name = 'outlet-socket'
        socket.position.set(side * offset, height, -depth)
        const pipe = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, depth, 24, 1, true),
          skin,
        )
        pipe.rotation.x = Math.PI / 2
        pipe.position.z = depth / 2
        const joint = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.005, 6, 24), skin)
        const bore = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), this.rubber)
        bore.rotation.y = Math.PI
        bore.position.z = 0.022
        socket.add(pipe, joint, bore)
        part.add(socket)
        const seam = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.005, 6, 28), skin)
        seam.rotation.y = Math.PI / 2
        seam.position.x = side * 0.243
        part.add(seam)
      }
      const inlet = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10), skin)
      inlet.rotation.x = Math.PI / 2
      inlet.position.set(0, 0, 0.2)
      part.add(inlet)
      part.traverse((piece) => {
        if (piece instanceof THREE.Mesh) piece.castShadow = true
      })
      part.visible = false
      this.parts.push(part)
      this.group.add(part)
    }
    this.wetLook = new THREE.MeshStandardMaterial({
      color: '#07090c',
      roughness: 0.04,
      metalness: 0.2,
      transparent: true,
      opacity: 0,
      alphaMap: this.pool,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const pool = new THREE.PlaneGeometry(1, 1)
    pool.rotateX(-Math.PI / 2)
    this.puddle = new THREE.Mesh(pool, this.wetLook)
    this.puddle.visible = false
    this.puddle.receiveShadow = true
    this.puddle.renderOrder = 1
    this.group.add(this.puddle)
    const stream = new THREE.CylinderGeometry(1, 0.22, 1, 10, 1, true)
    for (let index = 0; index < 2; index++) {
      const look = new THREE.MeshBasicMaterial({
        color: '#e6f3fb',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(stream, look)
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 3
      this.jetLooks.push(look)
      this.jets.push(mesh)
      this.group.add(mesh)
    }
    const blob = new THREE.PlaneGeometry(1, 1)
    blob.rotateX(-Math.PI / 2)
    for (let index = 0; index < shadeLayout.count; index++) {
      const look = new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0,
        alphaMap: this.blot,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
      const mesh = new THREE.Mesh(blob, look)
      mesh.renderOrder = 2
      this.shadeLooks.push(look)
      this.shades.push(mesh)
      this.group.add(mesh)
    }
    const nut = new THREE.CylinderGeometry(0.017, 0.017, 0.032, 6)
    nut.rotateZ(Math.PI / 2)
    this.nuts = new THREE.InstancedMesh(nut, this.steel, this.count)
    this.nuts.frustumCulled = false
    this.nuts.castShadow = true
    this.falling = new Float32Array(this.count * 8).fill(-1)
    const tray = new THREE.BoxGeometry(trayLayout.long, trayLayout.high, trayLayout.wide)
    for (let index = 0; index < nutLayout.trays; index++) {
      const mesh = new THREE.Mesh(tray, this.dark)
      mesh.visible = false
      mesh.receiveShadow = true
      this.trays.push(mesh)
      this.group.add(mesh)
    }
    const hub = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 20)
    hub.rotateZ(Math.PI / 2)
    for (let index = 0; index < nutLayout.wheels; index++) {
      const mesh = new THREE.Mesh(hub, this.steel)
      mesh.visible = false
      this.hubs.push(mesh)
      this.group.add(mesh)
    }
    this.group.add(this.nuts)
    this.clear()
  }
  slot(wheel: number, nut: number) {
    return (wheel % nutLayout.wheels) * nutLayout.perWheel + (nut % nutLayout.perWheel)
  }
  nut(slot: number, position: THREE.Vector3 | null, yaw = 0, roll = 0) {
    this.falling[slot * 8] = -1
    if (!position) {
      this.nuts.setMatrixAt(slot, hidden)
    } else {
      facingTurn.setFromAxisAngle(upward, yaw)
      spinning.setFromAxisAngle(axle, roll)
      placing.compose(position, facingTurn.multiply(spinning), unit)
      this.nuts.setMatrixAt(slot, placing)
    }
    this.nuts.instanceMatrix.needsUpdate = true
  }
  drop(slot: number, from: THREE.Vector3, to: THREE.Vector3) {
    const at = slot * 8
    this.falling[at] = 0
    this.falling[at + 1] = from.x
    this.falling[at + 2] = from.y
    this.falling[at + 3] = from.z
    this.falling[at + 4] = to.x
    this.falling[at + 5] = to.y
    this.falling[at + 6] = to.z
    this.falling[at + 7] = slot * 1.7
  }
  tray(index: number, x: number, y: number, z: number, yaw: number) {
    const tray = this.trays[index]
    if (!tray) return
    tray.visible = true
    tray.position.set(x, y, z)
    tray.castShadow = true
    tray.rotation.y = yaw
  }
  hub(index: number, position: THREE.Vector3 | null, yaw = 0) {
    const hub = this.hubs[index % nutLayout.wheels]
    if (!hub) return
    hub.visible = position !== null
    if (!position) return
    hub.position.copy(position)
    hub.rotation.y = yaw
  }
  shade(
    index: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    wide: number,
    long: number,
    strength: number,
  ) {
    const mesh = this.shades[index]
    const look = this.shadeLooks[index]
    if (!mesh || !look) return
    mesh.position.set(x, y + 0.008, z)
    mesh.visible = strength > 0.001
    mesh.rotation.y = yaw
    mesh.scale.set(wide, 1, long)
    look.opacity = 0.5 * strength
  }
  jet(index: number, from: THREE.Vector3 | null, to?: THREE.Vector3, wide = 0.05, opacity = 0.5) {
    const mesh = this.jets[index]
    const look = this.jetLooks[index]
    if (!mesh || !look) return
    mesh.visible = from !== null && to !== undefined
    if (!from || !to) return
    spot.copy(to).sub(from)
    const length = spot.length()
    if (length < 1e-4) {
      mesh.visible = false
      return
    }
    mesh.quaternion.setFromUnitVectors(upward, spot.multiplyScalar(1 / length))
    mesh.position.copy(from).addScaledVector(spot, length / 2)
    mesh.scale.set(wide, length, wide)
    look.opacity = opacity
  }
  wet(level: number, x = 0, z = 0, wide = 4, long = 7) {
    const shown = Math.min(1, Math.max(0, level))
    this.puddle.visible = shown > 0.004
    this.wetLook.opacity = shown * 0.62
    if (!this.puddle.visible) return
    this.puddle.position.set(x, 0.066, z)
    this.puddle.scale.set(wide, 1, long)
  }
  get wetness() {
    return this.wetLook.opacity / 0.62
  }
  update(dt: number) {
    let moved = false
    for (let slot = 0; slot < this.count; slot++) {
      const at = slot * 8
      const age = this.falling[at] as number
      if (age < 0) continue
      const next = Math.min(1, age + dt / nutLayout.fall)
      const flat = next * (2 - next)
      const fx = this.falling[at + 1] as number
      const fy = this.falling[at + 2] as number
      const fz = this.falling[at + 3] as number
      const ty = this.falling[at + 5] as number
      spot.set(
        fx + ((this.falling[at + 4] as number) - fx) * flat,
        fy + (ty - fy) * next * next + Math.sin(next * Math.PI) * 0.05,
        fz + ((this.falling[at + 6] as number) - fz) * flat,
      )
      facingTurn.setFromAxisAngle(upward, (this.falling[at + 7] as number) + next * 5)
      spinning.setFromAxisAngle(axle, next * 9)
      placing.compose(spot, facingTurn.multiply(spinning), unit)
      this.nuts.setMatrixAt(slot, placing)
      this.falling[at] = next >= 1 ? -1 : next
      moved = true
    }
    if (moved) this.nuts.instanceMatrix.needsUpdate = true
  }
  settle() {
    for (let slot = 0; slot < this.count; slot++) {
      const at = slot * 8
      if ((this.falling[at] as number) < 0) continue
      spot.set(
        this.falling[at + 4] as number,
        this.falling[at + 5] as number,
        this.falling[at + 6] as number,
      )
      this.falling[at] = -1
      placing.compose(spot, facingTurn.identity(), unit)
      this.nuts.setMatrixAt(slot, placing)
    }
    this.nuts.instanceMatrix.needsUpdate = true
  }
  clear() {
    this.falling.fill(-1)
    for (let slot = 0; slot < this.count; slot++) this.nuts.setMatrixAt(slot, hidden)
    this.nuts.instanceMatrix.needsUpdate = true
    for (const tray of this.trays) if (tray.parent === this.group) tray.visible = false
    for (const hub of this.hubs) hub.visible = false
    for (const hose of this.hoses) hose.hide()
    for (const jet of this.jets) jet.visible = false
    for (const part of this.parts) part.visible = false
  }
  dispose() {
    this.group.removeFromParent()
    this.nuts.geometry.dispose()
    this.nuts.dispose()
    this.trays[0]?.geometry.dispose()
    this.hubs[0]?.geometry.dispose()
    this.steel.dispose()
    this.dark.dispose()
    this.rubber.dispose()
    this.aged.dispose()
    this.wetLook.dispose()
    this.pool?.dispose()
    this.blot?.dispose()
    this.shades[0]?.geometry.dispose()
    for (const look of this.shadeLooks) look.dispose()
    for (const look of this.jetLooks) look.dispose()
    this.jets[0]?.geometry.dispose()
    this.puddle.geometry.dispose()
    for (const hose of this.hoses) hose.mesh.geometry.dispose()
    this.reels[0]?.geometry.dispose()
    for (const part of this.parts)
      part.traverse((piece) => {
        if (piece instanceof THREE.Mesh) piece.geometry.dispose()
      })
  }
}
