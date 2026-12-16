import * as THREE from 'three'
import { pinToWorld } from './origin'
import { random } from './world'

export const sprayLayout = { life: 0.55, drag: 2.2, gravity: 4.5 } as const

export function sprayTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    const fade = context.createRadialGradient(32, 32, 2, 32, 32, 32)
    fade.addColorStop(0, 'rgba(255,255,255,1)')
    fade.addColorStop(0.45, 'rgba(255,255,255,0.55)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, 64, 64)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function sprayPace(distance: number, life: number) {
  const { drag } = sprayLayout
  return (distance * drag) / (1 - Math.exp(-drag * life))
}

const direction = new THREE.Vector3()
const hiddenHeight = -9999

export class GarageSpray {
  points: THREE.Points
  live = 0
  private material: THREE.PointsMaterial
  private positions: Float32Array
  private velocities: Float32Array
  private ages: Float32Array
  private lives: Float32Array
  private shades: Float32Array
  private next = 0
  private owed = 0
  private rng: () => number
  gravity: number = sprayLayout.gravity
  drag: number = sprayLayout.drag
  constructor(
    private count: number,
    map: THREE.Texture | null,
    seed = 4411,
  ) {
    this.rng = random(seed)
    this.positions = new Float32Array(count * 3)
    this.velocities = new Float32Array(count * 3)
    this.ages = new Float32Array(count).fill(1)
    this.lives = new Float32Array(count).fill(1)
    this.shades = new Float32Array(count * 4).fill(1)
    for (let index = 0; index < count; index++) {
      this.positions[index * 3 + 1] = hiddenHeight
      this.shades[index * 4 + 3] = 0
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(this.shades, 4))
    this.material = new THREE.PointsMaterial({
      size: 0.09,
      map,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      vertexColors: true,
      color: '#e8f2f8',
    })
    this.points = new THREE.Points(geometry, this.material)
    this.points.frustumCulled = false
    pinToWorld(this.points)
    this.points.renderOrder = 3
    this.points.visible = false
  }
  style(
    color: THREE.ColorRepresentation,
    size: number,
    opacity: number,
    gravity: number = sprayLayout.gravity,
    drag: number = sprayLayout.drag,
  ) {
    this.material.color.set(color)
    this.material.size = size
    this.material.opacity = opacity
    this.gravity = gravity
    this.drag = drag
  }
  cone(
    from: THREE.Vector3,
    toward: THREE.Vector3,
    rate: number,
    dt: number,
    spread: number,
    speed: number,
  ) {
    const distance = from.distanceTo(toward)
    if (distance < 1e-4) return
    this.emit(from, toward, rate, dt, spread, (distance / speed) * 1.04, speed)
  }
  burst(at: THREE.Vector3, away: THREE.Vector3, rate: number, dt: number, speed: number) {
    direction.copy(away).multiplyScalar(0.35).add(at)
    this.emit(at, direction, rate, dt, 1.7, 0.34, speed)
  }
  emit(
    from: THREE.Vector3,
    toward: THREE.Vector3,
    rate: number,
    dt: number,
    spread: number,
    life: number = sprayLayout.life,
    speed = 0,
  ) {
    this.owed += rate * dt
    direction.copy(toward).sub(from)
    const distance = direction.length()
    if (distance < 1e-5) return
    direction.multiplyScalar(1 / distance)
    const reach = speed > 0 ? speed : sprayPace(distance, life)
    while (this.owed >= 1) {
      this.owed -= 1
      const index = this.next
      this.next = (this.next + 1) % this.count
      const at = index * 3
      this.ages[index] = -this.rng() * dt
      this.lives[index] = life * (0.85 + this.rng() * 0.3)
      const pace = reach * (0.82 + this.rng() * 0.36)
      const vx = (direction.x + (this.rng() - 0.5) * spread) * pace
      const vy = (direction.y + (this.rng() - 0.5) * spread) * pace
      const vz = (direction.z + (this.rng() - 0.5) * spread) * pace
      this.velocities[at] = vx
      this.velocities[at + 1] = vy
      this.velocities[at + 2] = vz
      this.positions[at] = from.x
      this.positions[at + 1] = from.y
      this.positions[at + 2] = from.z
    }
    this.live = Math.max(this.live, life * 1.2)
    this.points.visible = true
  }
  update(dt: number, floor: number) {
    if (this.live <= 0) return
    this.live -= dt
    const { drag, gravity } = this
    const slow = Math.exp(-drag * dt)
    const { positions, velocities, ages, lives, shades } = this
    for (let index = 0; index < this.count; index++) {
      const at = index * 3
      if ((positions[at + 1] as number) === hiddenHeight) continue
      const age = (ages[index] as number) + dt
      ages[index] = age
      const life = lives[index] as number
      if (age >= life) {
        positions[at + 1] = hiddenHeight
        shades[index * 4 + 3] = 0
        continue
      }
      const share = Math.max(0, age / life)
      shades[index * 4 + 3] = Math.min(1, share * 8) * (1 - share) ** 1.4
      const step = Math.max(0, Math.min(age, dt))
      const dragFactor = step === dt ? slow : Math.exp(-drag * step)
      velocities[at] = (velocities[at] as number) * dragFactor
      velocities[at + 1] = (velocities[at + 1] as number) * dragFactor - gravity * step
      velocities[at + 2] = (velocities[at + 2] as number) * dragFactor
      positions[at] = (positions[at] as number) + (velocities[at] as number) * step
      positions[at + 1] = Math.max(
        floor,
        (positions[at + 1] as number) + (velocities[at + 1] as number) * step,
      )
      positions[at + 2] = (positions[at + 2] as number) + (velocities[at + 2] as number) * step
    }
    this.points.geometry.getAttribute('position').needsUpdate = true
    this.points.geometry.getAttribute('color').needsUpdate = true
    if (this.live <= 0) this.points.visible = false
  }
  get active() {
    return this.live > 0
  }
  clear() {
    this.live = 0
    this.owed = 0
    for (let index = 0; index < this.count; index++) this.positions[index * 3 + 1] = hiddenHeight
    this.points.geometry.getAttribute('position').needsUpdate = true
    this.points.visible = false
  }
  dispose() {
    this.points.removeFromParent()
    this.points.geometry.dispose()
    this.material.dispose()
  }
}
