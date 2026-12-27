import * as THREE from 'three'
import type { Landscape } from './landscapes'
import { originLayout } from './origin'
import { sendFirst } from './send-first'
import { random, type Weather, type World } from './world'

export const birdLayout = {
  flocks: { high: 2, low: 1 },
  members: { least: 4, most: 9 },
  ahead: { near: 240, far: 560 },
  behind: 260,
  beyond: 900,
  side: 240,
  flock: { altitude: [16, 48], circle: [18, 52], speed: [9, 13], size: [0.3, 0.38] },
  raptor: { altitude: [55, 115], circle: [36, 80], speed: [6, 8.5], size: [1.05, 1.35] },
  spread: 9,
  flap: { flock: 7.5, raptor: 2.1 },
} as const

export const raptorCount: Record<Landscape, number> = {
  highlands: 1,
  alpine: 2,
  desert: 2,
  forest: 0,
  canyon: 2,
  fjord: 1,
  jungle: 0,
}

export const birdWeather: Record<Weather, boolean> = {
  clear: true,
  overcast: true,
  rain: false,
  storm: false,
  fog: false,
}

export const birdTones = { flock: '#2a2724', raptor: '#4a3b2e' } as const

export function birdGeometry() {
  const positions = [
    [0, 0.01, -0.26],
    [-0.045, 0, 0.02],
    [0, 0.01, 0.2],
    [0, 0.01, -0.26],
    [0, 0.01, 0.2],
    [0.045, 0, 0.02],
    [-0.07, 0, 0.18],
    [0.07, 0, 0.18],
    [0, 0, 0.32],
  ]
  const spans = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (const side of [-1, 1]) {
    const wing = [
      [0.04, -0.07],
      [0.04, 0.09],
      [0.27, -0.06],
      [0.27, 0.08],
      [0.52, 0.03],
      [0.46, 0.08],
    ] as const
    const panel = (a: number, b: number, c: number) => {
      for (const index of side > 0 ? [a, b, c] : [a, c, b]) {
        const [across, along] = wing[index] ?? [0, 0]
        positions.push([across * side, 0, along])
        spans.push(across * side)
      }
    }
    panel(0, 1, 2)
    panel(2, 1, 3)
    panel(2, 3, 4)
    panel(4, 3, 5)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3))
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      positions.flatMap(() => [0, 1, 0]),
      3,
    ),
  )
  geometry.setAttribute('span', new THREE.Float32BufferAttribute(spans, 1))
  return geometry
}

export function birdMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.92,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float span;\nattribute float flap;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float birdReach = abs(span);
if (birdReach > 0.0) {
  float birdFold = flap * 1.35;
  transformed.x = sign(span) * (min(birdReach, 0.27) * cos(flap) + max(birdReach - 0.27, 0.0) * cos(birdFold));
  transformed.y += min(birdReach, 0.27) * sin(flap) + max(birdReach - 0.27, 0.0) * sin(birdFold);
}`,
      )
  }
  material.customProgramCacheKey = () => 'flapping-birds'
  return material
}

export interface Flight {
  raptor: boolean
  members: number
  x: number
  s: number
  ground: number
  altitude: number
  circle: number
  speed: number
  size: number
  phase: number
  turn: number
  seed: number
}

function between(rng: () => number, range: readonly number[]) {
  const low = range[0] ?? 0
  return low + rng() * ((range[1] ?? low) - low)
}

export function birdFlap(raptor: boolean, time: number, phase: number) {
  if (raptor) {
    const flapping = Math.sin(time * 0.31 + phase * 5) > 0.82
    return flapping
      ? 0.2 + Math.sin(time * birdLayout.flap.raptor * Math.PI * 2 + phase) * 0.55
      : 0.16 + Math.sin(time * 0.7 + phase) * 0.04
  }
  const gliding = Math.sin(time * 0.9 + phase * 3) < -0.35
  return gliding
    ? 0.08
    : Math.sin(time * birdLayout.flap.flock * Math.PI * 2 + phase * 11) * 0.72 + 0.1
}

const grounded: readonly Flight[] = []

export class Birds {
  mesh: THREE.InstancedMesh
  material = birdMaterial()
  private flights: Flight[] = []
  private flap: THREE.InstancedBufferAttribute
  private pose = new THREE.Object3D()
  private tone = new THREE.Color()
  private serial = 1
  private daylight = true

  constructor(
    private world: World,
    private light: boolean,
  ) {
    const capacity =
      birdLayout.flocks.high * birdLayout.members.most + Math.max(...Object.values(raptorCount))
    const geometry = birdGeometry()
    this.flap = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1)
    this.flap.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('flap', this.flap)
    this.mesh = new THREE.InstancedMesh(geometry, this.material, capacity)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    this.mesh.receiveShadow = false
    this.mesh.name = 'birds'
    this.mesh.count = 0
    this.mesh.setColorAt(0, this.tone.set(birdTones.flock))
  }

  covered = false

  get shown() {
    return this.daylight && !this.covered && birdWeather[this.world.settings.weather]
  }

  get airborne(): readonly Flight[] {
    return this.shown ? this.flights : grounded
  }

  setDaylight(day: boolean) {
    this.daylight = day
  }

  setDetail(light: boolean) {
    if (light === this.light) return
    this.light = light
    this.reset()
  }

  reset() {
    this.flights = []
  }

  private launch(raptor: boolean, cameraS: number) {
    const rng = random(Math.imul(this.serial++, 7919) ^ Math.imul(this.world.settings.seed, 104729))
    const kind = raptor ? birdLayout.raptor : birdLayout.flock
    const s = cameraS + between(rng, [birdLayout.ahead.near, birdLayout.ahead.far])
    const x = this.world.road(s).x + (rng() - 0.5) * 2 * birdLayout.side
    const ground = Math.max(0, this.world.height(x, s))
    this.flights.push({
      raptor,
      members: raptor
        ? 1
        : birdLayout.members.least +
          Math.floor(rng() * (birdLayout.members.most - birdLayout.members.least + 1)),
      x,
      s,
      ground,
      altitude: between(rng, kind.altitude),
      circle: between(rng, kind.circle),
      speed: between(rng, kind.speed) * (rng() < 0.5 ? -1 : 1),
      size: between(rng, kind.size),
      phase: rng() * Math.PI * 2,
      turn: rng() * Math.PI * 2,
      seed: rng() * 1000,
    })
  }

  update(time: number, cameraS: number) {
    const shown = this.shown
    this.mesh.visible = shown
    if (!shown) return
    this.flights = this.flights.filter(
      (flight) => flight.s > cameraS - birdLayout.behind && flight.s < cameraS + birdLayout.beyond,
    )
    const flocks = this.light ? birdLayout.flocks.low : birdLayout.flocks.high
    const raptors = Math.min(
      raptorCount[this.world.settings.landscape],
      this.light ? 1 : Number.POSITIVE_INFINITY,
    )
    while (this.flights.filter((flight) => !flight.raptor).length < flocks)
      this.launch(false, cameraS)
    while (this.flights.filter((flight) => flight.raptor).length < raptors)
      this.launch(true, cameraS)
    const anchor = Math.round(cameraS / originLayout.step) * originLayout.step
    this.mesh.position.z = -anchor
    let index = 0
    const capacity = this.flap.count
    for (const flight of this.flights) {
      const angle = flight.turn + (time * flight.speed) / flight.circle
      const heading = Math.sign(flight.speed)
      this.tone.set(flight.raptor ? birdTones.raptor : birdTones.flock)
      for (let member = 0; member < flight.members && index < capacity; member++) {
        const wander = member * 2.399 + flight.seed
        const lag = flight.raptor
          ? 0
          : (member * 0.09 + Math.sin(time * 0.4 + wander) * 0.03) * heading
        const at = angle - lag
        const reach =
          flight.circle + (flight.raptor ? 0 : Math.sin(wander) * birdLayout.spread * 0.5)
        const x = flight.x + Math.cos(at) * reach
        const s = flight.s + Math.sin(at) * reach
        const y =
          flight.ground +
          flight.altitude +
          Math.sin(time * 0.37 + wander) * (flight.raptor ? 6 : 2.5) +
          (flight.raptor ? 0 : Math.cos(wander * 1.7) * 2)
        const moveX = -Math.sin(at) * heading
        const moveS = Math.cos(at) * heading
        const yaw = Math.atan2(-moveX, moveS)
        const bank = heading * (flight.raptor ? 0.32 : 0.22) + Math.sin(time * 1.3 + wander) * 0.08
        this.pose.position.set(x, y, anchor - s)
        this.pose.rotation.set(0, yaw, bank, 'YXZ')
        this.pose.scale.setScalar(flight.size * (flight.raptor ? 1 : 0.9 + Math.sin(wander) * 0.12))
        this.pose.updateMatrix()
        this.mesh.setMatrixAt(index, this.pose.matrix)
        this.mesh.setColorAt(index, this.tone)
        this.flap.setX(index, birdFlap(flight.raptor, time, flight.phase + member * 1.37))
        index++
      }
    }
    this.mesh.count = index
    sendFirst(this.mesh.instanceMatrix, index)
    sendFirst(this.mesh.instanceColor, index)
    sendFirst(this.flap, index)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.dispose()
    this.material.dispose()
  }
}
