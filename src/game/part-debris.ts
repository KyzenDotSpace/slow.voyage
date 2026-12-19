import * as THREE from 'three'
import { type DebrisCar, type DebrisGround, Tumbler, type Tumbling } from './debris'
import type { LoosePiece } from './loose-parts'
import { originAlong, worldZ } from './origin'

export const partDebrisLayout = {
  capacity: 18,
  far: 900,
  keep: [0.35, 0.7],
  fling: [1, 3],
  lift: [1.2, 3],
  spin: 9,
}

interface Shard extends Tumbling {
  object: THREE.Group
  geometries: THREE.BufferGeometry[]
}

export interface Launch {
  carX: number
  carS: number
  velocityX: number
  velocityS: number
  severity: number
}

function between([low, high]: readonly number[], amount: number) {
  return (low ?? 0) + ((high ?? 0) - (low ?? 0)) * amount
}

export class PartDebris {
  group = new THREE.Group()
  shards: Shard[] = []
  private tumbler = new Tumbler()
  private course = ''

  sync(course: string) {
    if (course === this.course) return
    this.course = course
    this.clear()
  }

  spawn(piece: LoosePiece, launch: Launch) {
    const s = originAlong() - piece.place.z
    const outX = piece.place.x - launch.carX
    const outS = s - launch.carS
    const out = Math.hypot(outX, outS) || 1
    const force = Math.min(1, 0.4 + launch.severity * 0.6)
    const keep = between(partDebrisLayout.keep, Math.random())
    const fling = between(partDebrisLayout.fling, Math.random()) * force
    const { spin } = partDebrisLayout
    const shard: Shard = {
      object: piece.object,
      geometries: piece.geometries,
      resting: false,
      still: 0,
      x: piece.place.x,
      y: piece.place.y,
      s,
      vx: launch.velocityX * keep + (outX / out) * fling,
      vy: between(partDebrisLayout.lift, Math.random()) * force,
      vs: launch.velocityS * keep + (outS / out) * fling,
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * spin,
        (Math.random() - 0.5) * spin,
        (Math.random() - 0.5) * spin,
      ),
      turn: piece.turn.clone(),
      size: piece.size.clone(),
    }
    this.shards.push(shard)
    this.group.add(shard.object)
    while (this.shards.length > partDebrisLayout.capacity) this.drop(0)
    this.place(shard)
    return shard
  }

  update(dt: number, ground: DebrisGround, car: DebrisCar | null) {
    let knock = 0
    for (let index = this.shards.length - 1; index >= 0; index--) {
      const shard = this.shards[index] as Shard
      if (car && Math.abs(shard.s - car.s) > partDebrisLayout.far) {
        this.drop(index)
        continue
      }
      if (dt > 0 && (!shard.resting || this.tumbler.touched(shard, car)))
        knock = Math.max(knock, this.tumbler.advance(shard, Math.min(dt, 1 / 30), ground, car))
      this.place(shard)
    }
    return knock
  }

  clear() {
    while (this.shards.length) this.drop(this.shards.length - 1)
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
  }

  private place(shard: Shard) {
    shard.object.position.set(shard.x, shard.y, worldZ(shard.s))
    shard.object.quaternion.copy(shard.turn)
  }

  private drop(index: number) {
    const [shard] = this.shards.splice(index, 1)
    if (!shard) return
    shard.object.removeFromParent()
    for (const geometry of shard.geometries) geometry.dispose()
    shard.object.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.ownMaterial)
        (object.material as THREE.Material).dispose()
    })
  }
}
