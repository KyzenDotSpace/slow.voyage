import * as THREE from 'three'
import { type DebrisCar, type DebrisGround, Tumbler, type Tumbling } from './debris'
import { originAlong } from './origin'

export const cubeLayout = {
  outside: 900,
  inside: 420,
  density: 1700,
  most: 240,
  size: [0.009, 0.016],
  far: 900,
  burst: [0.4, 1.6],
  blown: [1.2, 3.4],
  keep: [0.6, 0.95],
  spin: 14,
  gravity: 9.81,
  bounce: 0.25,
  settle: 4,
  lean: 0.21,
} as const

export interface CubeSeat {
  floor: number
  halfWidth: number
  front: number
  rear: number
}

export interface CubeBurst {
  points: THREE.Vector3[]
  inward: THREE.Vector3
  share: number
}

interface Cube extends Tumbling {
  slot: number
  lean: THREE.Quaternion
}

interface Loose {
  slot: number
  position: THREE.Vector3
  velocity: THREE.Vector3
  turn: THREE.Quaternion
  spin: THREE.Vector3
  size: number
  resting: boolean
  awake: boolean
}

const scratch = new THREE.Object3D()
const hidden = new THREE.Matrix4().makeScale(0, 0, 0)

function between([low, high]: readonly number[], amount: number) {
  return (low ?? 0) + ((high ?? 0) - (low ?? 0)) * amount
}

export const cubeLook = { tint: '#5f7069', roughness: 0.06, sky: 0.6, opacity: 0.9, ior: 2.4 }

export function cubeMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: cubeLook.tint,
    ior: cubeLook.ior,
    roughness: cubeLook.roughness,
    metalness: 0,
    envMapIntensity: cubeLook.sky,
    transparent: true,
    opacity: cubeLook.opacity,
  })
}

export function restingLean(random = Math.random) {
  const heading = random() * Math.PI * 2
  return new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading)),
    Math.sqrt(random()) * cubeLayout.lean,
  )
}

export function scatter(triangles: readonly THREE.Triangle[], count: number, random = Math.random) {
  const areas = triangles.map((triangle) => triangle.getArea())
  const total = areas.reduce((sum, area) => sum + area, 0)
  const points: THREE.Vector3[] = []
  if (total <= 0) return points
  for (let index = 0; index < count; index++) {
    let pick = random() * total
    let chosen = triangles[0] as THREE.Triangle
    for (const [at, area] of areas.entries()) {
      pick -= area
      if (pick <= 0) {
        chosen = triangles[at] as THREE.Triangle
        break
      }
    }
    let u = random()
    let v = random()
    if (u + v > 1) {
      u = 1 - u
      v = 1 - v
    }
    points.push(
      new THREE.Vector3()
        .copy(chosen.a)
        .addScaledVector(new THREE.Vector3().subVectors(chosen.b, chosen.a), u)
        .addScaledVector(new THREE.Vector3().subVectors(chosen.c, chosen.a), v),
    )
  }
  return points
}

export function cubeCount(area: number) {
  return Math.max(12, Math.min(cubeLayout.most, Math.round(area * cubeLayout.density)))
}

export class GlassCubes {
  group = new THREE.Group()
  cabin: THREE.InstancedMesh
  outside: Cube[] = []
  inside: Loose[] = []
  private road: THREE.InstancedMesh
  private material = cubeMaterial()
  private geometry = new THREE.BoxGeometry(1, 1, 1)
  private tumbler = new Tumbler()
  private course = ''
  private roadNext = 0
  private cabinNext = 0
  private seat: CubeSeat = { floor: 0.5, halfWidth: 0.6, front: 0.6, rear: 1.2 }

  constructor() {
    this.road = new THREE.InstancedMesh(this.geometry, this.material, cubeLayout.outside)
    this.cabin = new THREE.InstancedMesh(this.geometry, this.material, cubeLayout.inside)
    for (const mesh of [this.road, this.cabin]) {
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.receiveShadow = true
      for (let slot = 0; slot < mesh.count; slot++) mesh.setMatrixAt(slot, hidden)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
    }
    this.road.name = 'glass-cubes-road'
    this.cabin.name = 'glass-cubes-cabin'
    this.group.add(this.road)
  }

  sync(course: string) {
    if (course === this.course) return
    this.course = course
    this.clearRoad()
  }

  fit(parent: THREE.Object3D, seat: CubeSeat) {
    this.clearCabin()
    this.seat = seat
    parent.add(this.cabin)
  }

  burst(burst: CubeBurst, frame: THREE.Matrix4, car: { velocityX: number; velocityS: number }) {
    const world = new THREE.Vector3()
    if (burst.points.length) {
      this.road.count = cubeLayout.outside
      this.cabin.count = cubeLayout.inside
    }
    for (const point of burst.points) {
      const size = between(cubeLayout.size, Math.random())
      const inward = Math.random() < burst.share
      const kick = between(inward ? cubeLayout.blown : cubeLayout.burst, Math.random())
      if (inward) {
        const slot = this.cabinNext++ % cubeLayout.inside
        this.inside = this.inside.filter((cube) => cube.slot !== slot)
        this.inside.push({
          slot,
          position: point.clone(),
          velocity: burst.inward
            .clone()
            .multiplyScalar(kick)
            .add(new THREE.Vector3(0, Math.random() * 0.6, 0)),
          turn: new THREE.Quaternion().random(),
          spin: new THREE.Vector3().randomDirection().multiplyScalar(cubeLayout.spin),
          size,
          resting: false,
          awake: true,
        })
        continue
      }
      world.copy(point).applyMatrix4(frame)
      const out = burst.inward.clone().negate().transformDirection(frame)
      const keep = between(cubeLayout.keep, Math.random())
      const slot = this.roadNext++ % cubeLayout.outside
      this.outside = this.outside.filter((cube) => cube.slot !== slot)
      this.outside.push({
        slot,
        resting: false,
        still: 0,
        x: world.x,
        y: world.y,
        s: originAlong() - world.z,
        vx: car.velocityX * keep + out.x * kick,
        vy: Math.random() * 0.8,
        vs: car.velocityS * keep - out.z * kick,
        spin: new THREE.Vector3().randomDirection().multiplyScalar(cubeLayout.spin),
        turn: new THREE.Quaternion().random(),
        size: new THREE.Vector3(size, size * 0.8, size),
        lean: restingLean(),
      })
    }
  }

  update(dt: number, ground: DebrisGround, car: DebrisCar | null) {
    let knock = 0
    const step = Math.min(dt, 1 / 30)
    let moved = false
    for (let index = this.outside.length - 1; index >= 0; index--) {
      const cube = this.outside[index] as Cube
      if (car && Math.abs(cube.s - car.s) > cubeLayout.far) {
        this.road.setMatrixAt(cube.slot, hidden)
        this.outside.splice(index, 1)
        moved = true
        continue
      }
      if (dt > 0 && (!cube.resting || this.tumbler.touched(cube, car))) {
        knock = Math.max(knock, this.tumbler.advance(cube, step, ground, car))
        moved = true
      }
      scratch.position.set(cube.x, cube.y, -cube.s)
      scratch.quaternion.copy(cube.turn)
      if (cube.resting) scratch.quaternion.premultiply(cube.lean)
      scratch.scale.copy(cube.size)
      scratch.updateMatrix()
      this.road.setMatrixAt(cube.slot, scratch.matrix)
    }
    if (moved || this.outside.length) this.road.instanceMatrix.needsUpdate = true
    if (dt > 0) this.settleCabin(step)
    return knock
  }

  clear() {
    this.clearRoad()
    this.clearCabin()
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
    this.cabin.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
    this.road.dispose()
    this.cabin.dispose()
  }

  private settleCabin(step: number) {
    const { floor, halfWidth, front, rear } = this.seat
    let moved = false
    for (const cube of this.inside) {
      if (cube.resting) continue
      moved = true
      cube.awake = true
      cube.velocity.y -= cubeLayout.gravity * step
      cube.position.addScaledVector(cube.velocity, step)
      const angle = cube.spin.length() * step
      if (angle > 1e-6)
        cube.turn.premultiply(
          new THREE.Quaternion().setFromAxisAngle(cube.spin.clone().normalize(), angle),
        )
      const reach = halfWidth - cube.size
      if (Math.abs(cube.position.x) > reach) {
        cube.position.x = Math.sign(cube.position.x) * reach
        cube.velocity.x *= -cubeLayout.bounce
      }
      cube.position.z = THREE.MathUtils.clamp(cube.position.z, -front, rear)
      const bed = floor + cube.size * 0.4
      if (cube.position.y <= bed) {
        cube.position.y = bed
        if (cube.velocity.y < 0) cube.velocity.y = -cube.velocity.y * cubeLayout.bounce
        const drag = Math.exp(-cubeLayout.settle * step)
        cube.velocity.x *= drag
        cube.velocity.z *= drag
        cube.spin.multiplyScalar(drag)
        if (cube.velocity.lengthSq() < 0.01 && cube.spin.lengthSq() < 0.05) {
          cube.resting = true
          cube.velocity.set(0, 0, 0)
        }
      }
    }
    for (const cube of this.inside) {
      if (!cube.awake) continue
      cube.awake = !cube.resting
      scratch.position.copy(cube.position)
      scratch.quaternion.copy(cube.turn)
      scratch.scale.set(cube.size, cube.size * 0.8, cube.size)
      scratch.updateMatrix()
      this.cabin.setMatrixAt(cube.slot, scratch.matrix)
    }
    if (moved) this.cabin.instanceMatrix.needsUpdate = true
  }

  private clearRoad() {
    for (const cube of this.outside) this.road.setMatrixAt(cube.slot, hidden)
    this.outside = []
    this.road.count = 0
    this.road.instanceMatrix.needsUpdate = true
  }

  private clearCabin() {
    for (const cube of this.inside) this.cabin.setMatrixAt(cube.slot, hidden)
    this.inside = []
    this.cabin.count = 0
    this.cabin.instanceMatrix.needsUpdate = true
  }
}
