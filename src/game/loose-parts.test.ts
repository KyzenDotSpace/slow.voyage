import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { type Corner, partLayout } from './damage'
import {
  type BodyShape,
  bumperSag,
  capRegion,
  LooseParts,
  looseLook,
  mirrorRegion,
} from './loose-parts'

const shape: BodyShape = {
  front: 2.1,
  rear: 2,
  halfWidth: 0.9,
  headTop: 0.62,
  tailTop: 0.7,
  floor: 0.16,
}

const level = (hang: Partial<Record<Corner, number>>) => ({
  frontLeft: 0,
  frontRight: 0,
  rearLeft: 0,
  rearRight: 0,
  ...hang,
})

function sag(hang: Partial<Record<Corner, number>>, x: number, y: number, s: number) {
  return bumperSag(level(hang), shape, x, y, -s, new THREE.Vector3())
}

describe('hanging bumper', () => {
  test('a touching corner drops the bumper tip to the road and leaves the rest of the car', () => {
    const tip = sag({ frontLeft: partLayout.bumperTouch }, -0.9, shape.floor, 2.1)
    expect(shape.floor + tip.y).toBeCloseTo(-looseLook.graze, 6)
    expect(tip.x).toBeLessThan(0)
    expect(tip.z).toBeLessThan(0)
    expect(sag({ frontLeft: 1 }, -0.9, 0.9, 2.1).length()).toBe(0)
    expect(sag({ frontLeft: 1 }, 0, 0.3, 2.1).length()).toBe(0)
    expect(sag({ frontLeft: 1 }, 0.9, 0.3, 2.1).length()).toBe(0)
    expect(sag({ frontLeft: 1 }, -0.9, 0.3, 0.5).length()).toBe(0)
    expect(sag({ frontLeft: 1 }, -0.9, 0.3, -2).length()).toBe(0)
  })

  test('the drop grows with the hang and from the clip line out to the corner', () => {
    const half = sag({ rearRight: 0.4 }, 0.9, 0.3, -2).y
    const full = sag({ rearRight: 0.8 }, 0.9, 0.3, -2).y
    expect(full).toBeLessThan(half)
    expect(half).toBeLessThan(0)
    expect(sag({ rearRight: 0.8 }, 0.5, 0.3, -2).y).toBeGreaterThan(full)
  })
})

function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth, 4, 4, 4), material)
  mesh.position.set(x, y, z)
  return mesh
}

function car() {
  const group = new THREE.Group()
  const paint = new THREE.MeshStandardMaterial({ name: 'body' })
  const glass = new THREE.MeshStandardMaterial({ name: 'mirror' })
  const body = box(1.8, 1.2, 4.2, 0, 0.7, 0, paint)
  const housing = box(0.18, 0.12, 0.12, 1.0, 1.0, -1.0, paint)
  const face = box(0.14, 0.09, 0.01, 1.0, 1.0, -0.93, glass)
  const inside = box(0.2, 0.06, 0.01, 0, 1.2, -0.8, glass)
  group.add(body, housing, face, inside)
  return { group, body, housing, face, inside }
}

const triangles = (mesh: THREE.Mesh) => {
  const geometry = mesh.geometry as THREE.BufferGeometry
  return (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3
}

describe('detaching parts', () => {
  test('the door mirror comes off whole while the body and the cabin mirror stay', () => {
    const { group, body, housing, face, inside } = car()
    const meshes = [body, housing, face, inside]
    const before = meshes.map(triangles)
    expect(mirrorRegion(meshes, group, -1, 0.8)).toBeNull()
    const region = mirrorRegion(meshes, group, 1, 0.8)
    expect(region).not.toBeNull()
    const loose = new LooseParts()
    const piece = loose.detach(group, meshes, region as NonNullable<typeof region>, false)
    expect(piece).not.toBeNull()
    expect(triangles(housing)).toBe(0)
    expect(triangles(face)).toBe(0)
    expect([triangles(body), triangles(inside)]).toEqual([before[0] ?? -1, before[3] ?? -1])
    expect(piece?.place.x).toBeCloseTo(1, 1)
    expect(piece?.size.x).toBeLessThan(0.3)
    expect(piece?.object.children.length).toBe(2)
    loose.restore()
    expect(meshes.map(triangles)).toEqual(before)
    expect(loose.cut).toBe(false)
  })

  test('the door stays closed where the mirror was bolted on', () => {
    const { group, body, housing, face } = car()
    const paint = body.material as THREE.Material
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 0.8, 16, 8).rotateY(Math.PI / 2).translate(0.9, 0.9, -1),
      paint,
    )
    const wing = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 2, 16, 32).rotateX(-Math.PI / 2).translate(0.9, 0.92, -1),
      paint,
    )
    group.add(door, wing)
    const meshes = [body, door, wing, housing, face]
    const region = mirrorRegion(meshes, group, 1, 0.8)
    const before = [door, wing].map(triangles)
    new LooseParts().detach(group, meshes, region as NonNullable<typeof region>, false)
    expect([door, wing].map(triangles)).toEqual(before)
    expect(triangles(housing)).toBe(0)
    expect(triangles(face)).toBe(0)
  })

  test('a hub cap is cut from its own wheel copy so the other wheels keep theirs', () => {
    const group = new THREE.Group()
    const rim = new THREE.MeshStandardMaterial({ name: 'rim' })
    const tyre = new THREE.MeshStandardMaterial({ name: 'tyre' })
    const spokes = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 24, 1).rotateZ(Math.PI / 2)
    const centre = new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16, 1)
      .rotateZ(Math.PI / 2)
      .translate(0.09, 0, 0)
    const wheel = (x: number) => {
      const disc = new THREE.Mesh(spokes, rim)
      const cap = new THREE.Mesh(centre, rim)
      disc.position.set(x, 0.33, -1.35)
      cap.position.set(x, 0.33, -1.35)
      group.add(disc, cap)
      return { disc, cap }
    }
    const left = wheel(-0.8)
    const right = wheel(0.8)
    const rubber = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.08).rotateY(Math.PI / 2), tyre)
    rubber.position.copy(right.disc.position)
    group.add(rubber)
    const capTriangles = triangles(right.cap)
    const discTriangles = triangles(right.disc)
    const loose = new LooseParts()
    const piece = loose.detach(
      group,
      [right.disc, right.cap, rubber],
      capRegion(right.disc.position, 1, 0.33),
      true,
    )
    expect(piece).not.toBeNull()
    expect(triangles(right.cap)).toBeLessThan(capTriangles)
    expect(triangles(right.disc)).toBe(discTriangles)
    expect(triangles(left.cap)).toBe(capTriangles)
    expect(triangles(rubber)).toBe((rubber.geometry.getIndex()?.count ?? 0) / 3)
    expect((piece?.place.x ?? 0) - right.disc.position.x).toBeGreaterThan(0.05)
    loose.restore()
    expect(right.cap.geometry).toBe(centre)
    expect(triangles(right.cap)).toBe(capTriangles)
  })
})

test('a part that comes off keeps the colours and finish painted into its corners', () => {
  const group = new THREE.Group()
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2)
  const { count } = geometry.getAttribute('position')
  const paint = (values: number[]) => Array.from({ length: count }, () => values).flat()
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(paint([0.1, 0.2, 0.3, 1]), 4))
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(paint([0.5, 0.9, 1, 0]), 4))
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
  group.add(mesh)
  const piece = new LooseParts().detach(group, [mesh], () => true, false)
  const [cut] = piece?.geometries ?? []
  expect(cut?.getAttribute('color').itemSize).toBe(4)
  expect(cut?.getAttribute('color').count).toBe(cut?.getAttribute('position').count ?? 0)
  expect(cut?.getAttribute('color').getZ(5)).toBeCloseTo(0.3, 5)
  expect(cut?.getAttribute('surface').getY(5)).toBeCloseTo(0.9, 5)
})
