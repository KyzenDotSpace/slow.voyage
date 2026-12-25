import * as THREE from 'three'
import { bodyFor } from './car-bodies'
import { finishRanges } from './car-finish'
import type { VehicleModel } from './model'
import type { BikeId } from './motorcycles'
import { originAlong } from './origin'
import { type Particles, particleKind } from './particles'
import { airTemperature } from './snow'
import type { Settings } from './world'

export type Tip = [x: number, y: number, z: number, pitch?: number]

const bikeMouths: Record<BikeId, Tip[]> = {
  bullet350: [[0.17, 0.276, 1.025]],
  bullet350ci: [[0.168, 0.29, 1.04]],
  bullet500: [[0.16, 0.262, 1.14]],
  classic350: [[0.205, 0.298, 0.995]],
  goan350: [[0.16, 0.312, 0.925]],
  hunter350: [[0.185, 0.35, 0.615]],
  meteor350: [[0.18, 0.29, 0.916]],
  scram440: [[0.175, 0.535, 0.87, 0.36]],
  himalayan450: [[0.18, 0.49, 0.715, 0.42]],
  guerrilla450: [[0.165, 0.42, 0.675, 0.35]],
  interceptor650: [
    [-0.24, 0.47, 0.959, 0.28],
    [0.24, 0.47, 0.959, 0.28],
  ],
  continental650: [
    [-0.198, 0.52, 0.999, 0.32],
    [0.198, 0.52, 0.999, 0.32],
  ],
  bear650: [[0.175, 0.455, 0.785]],
  supermeteor650: [
    [-0.19, 0.282, 1.02],
    [0.19, 0.282, 1.02],
  ],
  shotgun650: [
    [-0.178, 0.372, 1.053],
    [0.178, 0.372, 1.053],
  ],
  classic650: [
    [-0.19, 0.328, 1.143],
    [0.19, 0.328, 1.143],
  ],
  fatboy114: [
    [0.215, 0.36, 0.982],
    [0.18, 0.245, 0.842],
  ],
  panigalev4: [
    [0.06, 0.28, 0.362],
    [-0.06, 0.28, 0.362],
  ],
  ninjazx10r: [[0.165, 0.565, 0.88, 0.41]],
  streettriple765: [[0.17, 0.343, 0.498, 0.39]],
  r1300gs: [[0.205, 0.595, 0.869, 0.37]],
  duke390: [[0.119, 0.245, 0.363]],
  rx100: [[0.13, 0.217, 0.94]],
  cb350: [[0.178, 0.368, 0.888]],
}

const ports: Record<string, [number, number, number?]> = {
  'skoda-octavia-rs': [0.51, 0.348],
  'volkswagen-tiguan-2-0-tsi': [0.57, 0.398],
  'volkswagen-touareg-v6-tdi': [0.57, 0.38],
  'audi-a6-3-0-tdi': [0.59, 0.348],
  'audi-a8-3-0-tdi': [0.62, 0.345],
  'audi-q7-3-0-tdi': [0.58, 0.4],
  'ferrari-f2004': [0.405, 0.485, 0.89],
  'mclaren-mp4-20-mercedes': [0.405, 0.485, 0.89],
  'williams-fw26-bmw': [0.405, 0.485, 0.89],
  'audi-rs-3': [0.54, 0.32],
  'audi-tt-rs': [0.52, 0.31],
  'audi-rs-q3': [0.58, 0.38],
  'audi-r8-v10': [0.7, 0.36],
  'seat-leon-cupra': [0.52, 0.335],
  'lamborghini-aventador-svj': [0.12, 0.645],
  'lamborghini-sian': [0.2, 0.645],
  'bugatti-veyron': [0, 0.38],
}

export function roundOutlets(shell: THREE.Object3D, inverse: THREE.Matrix4) {
  const tips: Tip[] = []
  shell.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !part.visible) return
    const positions = part.geometry.getAttribute('position')
    const placement = inverse.clone().multiply(part.matrixWorld)
    for (const { from, count } of finishRanges(part, /^seam$/)) {
      const points: THREE.Vector3[] = []
      for (let i = from; i < from + count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(placement)
        if (p.z > 1.1 && p.y < 0.85 && !points.some((q) => q.distanceToSquared(p) < 1e-8))
          points.push(p)
      }
      for (const p of points) {
        const circle = points.filter(
          (q) =>
            Math.abs(p.z - q.z) < 0.001 &&
            p.distanceToSquared(q) < 0.005 &&
            p.distanceToSquared(q) > 0.0001,
        )
        if (circle.length < 8) continue
        const distances = circle.map((q) => q.distanceTo(p)).sort((a, b) => a - b)
        const radius = distances[4] ?? 0
        if (distances.filter((r) => Math.abs(r - radius) < 0.0012).length < 8) continue
        const rear = points.some(
          (q) =>
            Math.abs(q.x - p.x) < 0.001 &&
            Math.abs(q.y - p.y) < 0.001 &&
            p.z - q.z > 0.05 &&
            p.z - q.z < 0.27,
        )
        if (rear) tips.push([p.x, p.y, p.z + 0.03])
      }
    }
  })
  return tips
}

export function exhaustSeats(
  model: VehicleModel,
  settings: Settings,
  inverse: THREE.Matrix4,
  rear: number,
  id: string | undefined,
  supercar: Tip[],
): Tip[] {
  if (settings.vehicle === 'motorcycle') return bikeMouths[settings.bike]
  if (settings.vehicle === 'bus') return [[-0.86, 0.235, 4.86]]
  const tips = roundOutlets(model.exterior ?? model.group, inverse)
  if (tips.length) return tips
  if (!id && settings.vehicle === 'supercar')
    return supercar.map(([x, y, z]) => [x, y, Math.min(z, rear + 0.01)])
  const port = id && ports[id]
  if (port) {
    const [x, y, station = rear] = port
    const pitch = port[2] !== undefined ? Math.atan2(0.6, 0.8) : 0
    return x === 0
      ? [[0, y, station]]
      : [
          [x, y, station, pitch],
          [-x, y, station, pitch],
        ]
  }
  const body = bodyFor(settings)
  const x = -(body?.footprint.halfWidth ?? 0.98) * 0.61
  const y = Math.max(0.13, (body?.clearance ?? 0.21) + 0.056)
  const z = rear - 0.125
  const steel = new THREE.MeshStandardMaterial({
    color: '#555452',
    metalness: 0.82,
    roughness: 0.53,
    side: THREE.DoubleSide,
  })
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.038, 0.32, 20, 1, true), steel)
  pipe.rotation.x = -1.14
  pipe.position.set(x, y + 0.067, z - 0.145)
  ;(model.exterior ?? model.group).add(pipe)
  const dispose = model.dispose.bind(model)
  model.dispose = () => {
    steel.dispose()
    dispose()
  }
  return [[x, y, z, -0.43]]
}

export function condensation(temperature: number, heat: number, speed: number, load: number) {
  const cold = THREE.MathUtils.clamp((12 - temperature) / 20, 0, 1)
  const dew = THREE.MathUtils.clamp((19 - temperature) / 14, 0, 1)
  return (
    (cold * 0.32 + dew * (1 - heat) * 0.68) * (0.65 + load * 0.35) * Math.exp(-Math.abs(speed) / 13)
  )
}

export const vapourPlume = { spread: 0.2, size: 0.038, growth: 7.5, exit: 2.6 } as const

export class ExhaustVapour {
  private heat = 0
  private carry = 0
  private cursor = 0
  private origin = new THREE.Vector3()
  private jet = new THREE.Vector3()
  private color = new THREE.Color('#c5cbd1')
  reset() {
    this.heat = this.carry = this.cursor = 0
  }
  emit(
    particles: Particles,
    tips: Tip[],
    group: THREE.Group,
    settings: Settings,
    rpm: number,
    load: number,
    speed: number,
    seconds: number,
    dt: number,
  ) {
    if (dt <= 0 || rpm <= 0 || !tips.length) return
    const revs = Math.min(1, rpm / 6500)
    const effort = THREE.MathUtils.clamp(load, 0, 1)
    this.heat += (1 - this.heat) * (1 - Math.exp((-dt * (1 + effort * 2 + revs)) / 85))
    const density = condensation(airTemperature(settings), this.heat, speed, effort)
    if (density < 0.035 || !particles.capacity) return
    this.carry +=
      Math.sqrt(particles.rate) * Math.min(dt, 0.1) * (36 + revs * 34) * Math.sqrt(tips.length)
    const pulse = 1 + Math.sin((seconds * rpm) / 30) * 0.13
    while (this.carry >= 1) {
      this.carry--
      const tip = tips[this.cursor++ % tips.length]
      if (!tip) continue
      const [x, y, z, pitch = 0] = tip
      const velocity = (vapourPlume.exit + revs * 2.3 + effort) * pulse
      this.origin
        .set(x, y, z)
        .multiply(group.scale)
        .applyQuaternion(group.quaternion)
        .add(group.position)
      this.jet
        .set(
          (Math.random() - 0.5) * vapourPlume.spread,
          Math.sin(pitch) * velocity + (Math.random() - 0.55) * vapourPlume.spread * 0.6,
          Math.cos(pitch) * velocity - speed,
        )
        .applyQuaternion(group.quaternion)
      particles.emit(
        particleKind.vapour,
        this.origin.x,
        this.origin.y,
        this.origin.z + originAlong(),
        this.jet.x,
        this.jet.y,
        this.jet.z,
        0.57 + density * (0.54 + Math.random() * 0.32),
        vapourPlume.size + Math.random() * vapourPlume.size * 0.6,
        vapourPlume.growth,
        0.75,
        this.color,
        density * (0.17 / Math.sqrt(particles.rate)),
        seconds,
      )
    }
  }
}
