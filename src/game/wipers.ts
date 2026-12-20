import * as THREE from 'three'
import { wiperLayout } from './grime'

export const wiperSpeeds = {
  sense: 2,
  pace: 25,
  still: 0.4,
  dry: 0.02,
  intermittent: 0.3,
  fast: 0.65,
  snow: 0.42,
  pause: { longest: 6, shortest: 1.6 },
  stroke: { intermittent: 0.65, slow: 0.8, fast: 0.5 },
} as const

export type WiperMode = 'off' | 'intermittent' | 'slow' | 'fast'

export function wiperMode(wetness: number): WiperMode {
  if (wetness < wiperSpeeds.dry) return 'off'
  if (wetness < wiperSpeeds.intermittent) return 'intermittent'
  return wetness < wiperSpeeds.fast ? 'slow' : 'fast'
}

export function screenWetness(rainfall: number, speed: number) {
  const { still, pace } = wiperSpeeds
  return rainfall * (still + (1 - still) * Math.min(1, Math.abs(speed) / pace))
}

export class Wipers {
  mode: WiperMode = 'off'
  wetness = 0
  at = 0
  rising = true
  age = 10
  rate = 1 / wiperSpeeds.stroke.slow
  strokes = 0
  private resting = 0
  private moving = false

  reset() {
    this.mode = 'off'
    this.wetness = 0
    this.at = 0
    this.rising = true
    this.age = 10
    this.resting = 0
    this.moving = false
  }

  update(rainfall: number, speed: number, dt: number) {
    const sensed = screenWetness(rainfall, speed)
    this.wetness +=
      (sensed - this.wetness) * Math.min(1, dt / (sensed > this.wetness ? 0.3 : wiperSpeeds.sense))
    this.mode =
      rainfall >= wiperSpeeds.dry
        ? wiperMode(this.wetness)
        : this.wetness >= wiperSpeeds.intermittent
          ? 'intermittent'
          : 'off'
    this.age += dt
    if (!this.moving) {
      if (this.mode === 'off') return
      this.resting += dt
      if (this.mode === 'intermittent' && this.resting < this.pause()) return
      this.moving = true
      this.rising = true
      this.rate = 1 / wiperSpeeds.stroke[this.mode]
      this.strokes++
    }
    const travel = this.rate * dt
    if (this.rising) {
      this.at = Math.min(1, this.at + travel)
      if (this.at >= 1) this.turn()
    } else {
      this.at = Math.max(0, this.at - travel)
      if (this.at <= 0) {
        this.turn()
        const parking = this.mode === 'off' || this.mode === 'intermittent'
        if (parking) {
          this.moving = false
          this.resting = 0
        } else {
          this.rate = 1 / wiperSpeeds.stroke[this.mode === 'fast' ? 'fast' : 'slow']
          this.strokes++
        }
      }
    }
  }

  get angle() {
    const eased = 0.5 - 0.5 * Math.cos(Math.PI * this.at)
    return wiperLayout.rest + (wiperLayout.reach - wiperLayout.rest) * eased
  }

  private turn() {
    this.rising = !this.rising
    this.age = 0
  }

  private pause() {
    const { longest, shortest } = wiperSpeeds.pause
    const share = Math.min(1, this.wetness / wiperSpeeds.intermittent)
    return longest + (shortest - longest) * share
  }
}

export const bladeLook = {
  pivots: [-0.84, -0.06],
  lift: 0.012,
  inner: 0.1,
  arm: 0.006,
  blade: 0.011,
}

export class WiperBlades {
  group = new THREE.Group()
  private arms: THREE.Group[] = []
  private material = new THREE.MeshStandardMaterial({
    color: '#0c0c0d',
    roughness: 0.55,
    metalness: 0.3,
  })
  private rubber = new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.9 })
  private fitted = ''

  constructor() {
    this.group.name = 'wiper-blades'
    this.group.visible = false
  }

  fit(screen: THREE.Vector4, half: number) {
    const key = `${screen.toArray().map((value) => value.toFixed(3))}|${half.toFixed(3)}`
    if (key === this.fitted) return
    this.fitted = key
    for (const arm of this.arms) {
      arm.removeFromParent()
      arm.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
    }
    this.arms = []
    if (half <= 0.05) return
    const rise = new THREE.Vector2(screen.z - screen.x, screen.w - screen.y)
    const tall = Math.max(0.05, rise.length())
    rise.divideScalar(tall)
    const reach = Math.min(tall * 0.8, half * 0.78)
    const normal = new THREE.Vector3(0, rise.y, -rise.x)
    const up = new THREE.Vector3(0, rise.x, rise.y)
    const across = new THREE.Vector3(-1, 0, 0)
    const basis = new THREE.Matrix4().makeBasis(across, up, normal)
    for (const share of bladeLook.pivots) {
      const pivot = new THREE.Group()
      pivot.position
        .set(share * half, screen.x, screen.y)
        .addScaledVector(up, -0.04)
        .addScaledVector(normal, bladeLook.lift)
      pivot.quaternion.setFromRotationMatrix(basis)
      const swing = new THREE.Group()
      pivot.add(swing)
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(reach * 0.45, bladeLook.arm * 1.6, bladeLook.arm),
        this.material,
      )
      arm.position.set(reach * 0.225, 0, bladeLook.arm)
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(
          reach * (1 - bladeLook.inner),
          bladeLook.blade,
          bladeLook.blade * 0.8,
        ),
        this.rubber,
      )
      blade.position.set(reach * (1 + bladeLook.inner) * 0.5, 0, 0)
      const spine = new THREE.Mesh(
        new THREE.BoxGeometry(reach * (1 - bladeLook.inner) * 0.94, bladeLook.arm, bladeLook.arm),
        this.material,
      )
      spine.position.set(reach * (1 + bladeLook.inner) * 0.5, 0, bladeLook.blade * 0.7)
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.02, 14), this.material)
      hub.rotation.x = Math.PI / 2
      swing.add(arm, blade, spine, hub)
      this.arms.push(pivot)
      this.group.add(pivot)
    }
  }

  sweep(angle: number) {
    for (const pivot of this.arms) {
      const swing = pivot.children[0]
      if (swing) swing.rotation.z = Math.PI - angle
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const arm of this.arms)
      arm.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
    this.material.dispose()
    this.rubber.dispose()
  }
}
