import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import { bayRoom, liftGeometry, liftReach } from './garage-plan'
import {
  bayRigSteps,
  buildBayRig,
  disposeBayRig,
  GarageProps,
  Hose,
  hoseLayout,
  nutLayout,
  setLift,
  shadeLayout,
} from './garage-rig'
import { garageLayout } from './garages'
import { finished } from './steps'

const { bay } = garageLayout

const car = {
  halfWidth: 0.93,
  front: 2.25,
  rear: 2.3,
  height: 1.28,
  clearance: 0.11,
  wheelbase: 2.46,
  lifts: true,
}

describe('garage rig', () => {
  it('pauses between the door, the posts and the arms', () => {
    const material = new THREE.MeshStandardMaterial()
    const steps = bayRigSteps(1, material)
    let pauses = 0
    let step = steps.next()
    for (; !step.done; step = steps.next()) pauses++
    expect(pauses).toBe(2)
    const whole = finished(bayRigSteps(1, material))
    const count = (group: THREE.Object3D) => {
      let parts = 0
      group.traverse(() => parts++)
      return parts
    }
    expect(count(step.value.group)).toBe(count(whole.group))
    disposeBayRig(step.value)
    disposeBayRig(whole)
  })
  it('stands a post either side of the bay centre with two arms each', () => {
    for (const side of [1, -1] as const) {
      const rig = buildBayRig(side, new THREE.MeshStandardMaterial())
      expect(rig.posts.length).toBe(2)
      expect(rig.arms.length).toBe(4)
      for (const post of rig.posts) {
        const offset = post.userData.offset as number
        expect(-post.position.z).toBeCloseTo(bay.u + offset * bayRoom.post, 6)
        expect(side * post.position.x).toBeCloseTo(bay.v, 6)
      }
      const [left, right] = rig.posts
      expect(Math.abs((left?.position.z ?? 0) - (right?.position.z ?? 0))).toBeCloseTo(
        2 * bayRoom.post,
        6,
      )
      disposeBayRig(rig)
    }
  })
  it('keeps both posts solid and opaque so the lift never looks broken', () => {
    for (const side of [1, -1] as const) {
      const rig = buildBayRig(side, new THREE.MeshStandardMaterial())
      for (const post of rig.posts) {
        const look = post.material as THREE.MeshStandardMaterial
        expect(look.transparent).toBe(false)
        expect(look.opacity).toBe(1)
        expect(look.depthWrite).toBe(true)
        expect(post.visible).toBe(true)
      }
      disposeBayRig(rig)
    }
  })
  it('tucks the arms short along the car and reaches every pad to its sill point', () => {
    for (const side of [1, -1] as const) {
      const rig = buildBayRig(side, new THREE.MeshStandardMaterial())
      const reach = liftReach(car)
      rig.group.updateMatrixWorld(true)
      const pad = new THREE.Vector3()
      setLift(rig, liftGeometry.rest, 0, reach)
      rig.group.updateMatrixWorld(true)
      for (const arm of rig.arms) {
        ;(arm.userData.pad as THREE.Object3D).getWorldPosition(pad)
        expect(Math.abs(-pad.z - bay.u)).toBeGreaterThan(car.halfWidth + 0.3)
        expect(Math.abs(side * pad.x - bay.v)).toBeLessThan(liftGeometry.tucked + 0.1)
      }
      setLift(rig, 0.4, 1, reach)
      rig.group.updateMatrixWorld(true)
      const corners = new Set<string>()
      for (const arm of rig.arms) {
        ;(arm.userData.pad as THREE.Object3D).getWorldPosition(pad)
        const across = -pad.z - bay.u
        const along = side * pad.x - bay.v
        expect(Math.abs(across)).toBeCloseTo(reach.across, 1)
        expect(Math.abs(along)).toBeCloseTo(reach.along, 1)
        expect(Math.abs(across)).toBeLessThan(car.halfWidth)
        corners.add(`${Math.sign(across)}/${Math.sign(along)}`)
        expect(pad.y).toBeGreaterThanOrEqual(0.4)
      }
      expect(corners.size).toBe(4)
      disposeBayRig(rig)
    }
  })
  it('runs a hose from the reel down to the floor, round the mechanic and up to the tool', () => {
    const hose = new Hose(new THREE.MeshBasicMaterial())
    const reel = new THREE.Vector3(2, 3.1, 0)
    const drop = new THREE.Vector3(2.2, 0.1, 0)
    const beside = new THREE.Vector3(1.2, 0.1, 1.4)
    const tool = new THREE.Vector3(0.9, 1.1, 1.2)
    hose.run(reel, drop, beside, tool)
    expect(hose.mesh.visible).toBe(true)
    const at = new THREE.Vector3()
    expect(hose.point(0, at).distanceTo(reel)).toBeLessThan(1e-6)
    expect(hose.point(1 / 3, at).distanceTo(drop)).toBeLessThan(1e-6)
    expect(hose.point(2 / 3, at).distanceTo(beside)).toBeLessThan(1e-6)
    expect(hose.point(1, at).distanceTo(tool)).toBeLessThan(1e-3)
    const positions = hose.mesh.geometry.getAttribute('position')
    expect(positions.count).toBe((hoseLayout.segments + 1) * hoseLayout.sides)
    for (let index = 0; index < positions.count; index++) {
      expect(Number.isFinite(positions.getX(index) + positions.getY(index))).toBe(true)
      expect(positions.getY(index)).toBeGreaterThanOrEqual(garageLayout.slab - 1e-6)
      expect(positions.getY(index)).toBeLessThan(3.6)
    }
    hose.hide()
    expect(hose.mesh.visible).toBe(false)
  })
  it('keeps a tray for every wheel, a wet floor that fades and a shadow per body', () => {
    const props = new GarageProps()
    expect(props.trays.length).toBe(nutLayout.trays)
    expect(props.shades.length).toBe(shadeLayout.count)
    expect(props.parts.length).toBe(2)
    props.wet(0.5, 1, 2, 7, 4)
    expect(props.puddle.visible).toBe(true)
    expect(props.wetness).toBeCloseTo(0.5, 5)
    props.wet(0)
    expect(props.puddle.visible).toBe(false)
    props.shade(0, 3, 0.06, -4, 0.2, 2.4, 5, 0.5)
    const under = props.shades[0]
    if (!under) throw new Error('No shadow')
    expect(under.position.x).toBe(3)
    expect(under.scale.z).toBe(5)
    expect((under.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.25, 5)
    props.dispose()
  })
})
