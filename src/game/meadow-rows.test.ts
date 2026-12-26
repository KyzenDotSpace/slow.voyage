import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { drawRank } from './draw-order'
import { instances } from './instances'
import { MeadowOrder, type MeadowRows, meadowRowSteps, meadowRows } from './meadow-rows'
import { finished } from './steps'
import { random } from './world'

const start = 240
const length = 120
const reach = 120
const sway = 1.5
const blade = new THREE.PlaneGeometry(0.75, 0.5)

function sow(count = 900) {
  const rng = random(77)
  const sown = instances(blade, new THREE.MeshBasicMaterial(), count + 40)
  const pose = new THREE.Matrix4()
  const color = new THREE.Color()
  for (let index = 0; index < count; index++) {
    pose.makeRotationY(rng() * 6)
    pose.setPosition((rng() - 0.5) * 46, rng(), -rng() * length)
    sown.setMatrixAt(index, pose)
    sown.setColorAt(index, color.setRGB(rng(), rng(), rng()))
  }
  sown.count = count
  sown.receiveShadow = true
  return sown
}

function part(sown: THREE.InstancedMesh) {
  return finished(meadowRowSteps(sown, start, length, reach, sway))
}

function tufts(mesh: THREE.InstancedMesh) {
  return Array.from({ length: mesh.count }, (_, index) =>
    [
      ...mesh.instanceMatrix.array.slice(index * 16, index * 16 + 16),
      ...(mesh.instanceColor?.array.slice(index * 3, index * 3 + 3) ?? []),
    ].join(),
  )
}

function along(mesh: THREE.InstancedMesh) {
  return Array.from(
    { length: mesh.count },
    (_, index) => -(mesh.instanceMatrix.array[index * 16 + 14] as number),
  )
}

function camera(s: number, turn = 0) {
  const eye = new THREE.PerspectiveCamera()
  eye.position.set(0, 2, -s)
  eye.rotation.y = turn
  return eye
}

function climbs(values: number[]) {
  return values.every(
    (value, index) => index === 0 || value >= (values[index - 1] as number) - 0.01,
  )
}

const all = (meadow: MeadowRows) => meadow.rows.flatMap(({ mesh }) => tufts(mesh)).sort()

describe('meadow rows', () => {
  test('every tuft keeps its place, turn, size and colour, once', () => {
    const sown = sow()
    const meadow = part(sown)
    expect(meadow.rows.length).toBe(length / meadowRows.length)
    expect(all(meadow)).toEqual(tufts(sown).sort())
    for (const { mesh } of meadow.rows) {
      expect(mesh.geometry).toBe(sown.geometry)
      expect(mesh.material).toBe(sown.material)
      expect(mesh.receiveShadow).toBe(true)
      expect(mesh.castShadow).toBe(false)
    }
  })

  test('a row holds its own stretch of road from near to far, inside its bound', () => {
    const meadow = part(sow())
    const at = new THREE.Vector3()
    for (const [index, { mesh, from, to }] of meadow.rows.entries()) {
      expect([from, to]).toEqual([
        start + index * meadowRows.length,
        start + (index + 1) * meadowRows.length,
      ])
      const stretch = along(mesh)
      expect(climbs(stretch)).toBe(true)
      expect(stretch.every((s) => start + s >= from && start + s <= to)).toBe(true)
      for (let tuft = 0; tuft < mesh.count; tuft++) {
        at.fromArray(mesh.instanceMatrix.array, tuft * 16 + 12)
        expect(mesh.boundingSphere?.containsPoint(at)).toBe(true)
      }
    }
  })

  test('the row by the camera comes before the ground and the others after the trees', () => {
    const meadow = part(sow())
    new MeadowOrder().arrange([meadow], camera(start - 5))
    const ranks = meadow.rows.map(({ mesh }) => mesh.userData.drawRank)
    expect(ranks).toEqual([drawRank.tufts, drawRank.blades, drawRank.blades, drawRank.blades])
    expect(drawRank.tufts).toBeLessThan(drawRank.verge)
    expect(drawRank.blades).toBeGreaterThan(drawRank.wood)
  })

  test('only rows whose tufts can still stand are drawn', () => {
    const meadow = part(sow())
    const order = new MeadowOrder()
    const shown = (s: number) => {
      order.arrange([meadow], camera(s))
      return meadow.rows.map(({ mesh }) => mesh.visible)
    }
    expect(shown(start - reach - 1)).toEqual([false, false, false, false])
    expect(shown(start - reach + 31)).toEqual([true, true, false, false])
    expect(shown(start + 60)).toEqual([true, true, true, true])
    expect(shown(start + length + reach - 1)).toEqual([false, false, false, true])
  })

  test('a look back turns the rows round one at a time and keeps every tuft', () => {
    const meadow = part(sow())
    const before = all(meadow)
    const order = new MeadowOrder()
    const back = camera(start + 60, Math.PI)
    const turned = () => meadow.rows.filter(({ mesh }) => !climbs(along(mesh))).length
    order.arrange([meadow], camera(start + 60))
    expect(turned()).toBe(0)
    for (let frame = 1; frame <= 6; frame++) {
      order.arrange([meadow], back)
      expect(turned()).toBe(Math.min(frame, 4))
    }
    for (const { mesh } of meadow.rows) expect(climbs(along(mesh).reverse())).toBe(true)
    expect(all(meadow)).toEqual(before)
  })

  test('a long row turns in small steps, keeps every tuft on the way and sends only what moved', () => {
    const meadow = part(sow(8000))
    const [row] = meadow.rows
    if (!row) throw new Error('A sown tile has rows')
    const before = all(meadow)
    const order = new MeadowOrder()
    const back = camera(start - 60, Math.PI)
    const { mesh } = row
    const steps = Math.ceil(Math.floor(mesh.count / 2) / meadowRows.swaps)
    expect(steps).toBeGreaterThan(1)
    for (let step = 1; step <= steps; step++) {
      expect(row.ahead).toBe(true)
      const old = tufts(mesh)
      mesh.instanceMatrix.clearUpdateRanges()
      order.arrange([meadow], back)
      const sent = mesh.instanceMatrix.updateRanges
      for (const [index, tuft] of tufts(mesh).entries())
        if (tuft !== old[index])
          expect(
            sent.some(
              (range) => index * 16 >= range.start && index * 16 < range.start + range.count,
            ),
          ).toBe(true)
      expect(sent.reduce((sum, range) => sum + range.count, 0)).toBeLessThanOrEqual(
        meadowRows.swaps * 32,
      )
      expect(all(meadow)).toEqual(before)
    }
    expect(row.ahead).toBe(false)
    expect(climbs(along(mesh).reverse())).toBe(true)
  })

  test('a look aside, driving on and standing still send nothing to the card', () => {
    const meadow = part(sow())
    const order = new MeadowOrder()
    const versions = () =>
      meadow.rows.map(
        ({ mesh }) => mesh.instanceMatrix.version + (mesh.instanceColor?.version ?? 0),
      )
    const before = versions()
    for (let frame = 0; frame < 60; frame++)
      order.arrange([meadow, undefined], camera(start + frame, frame % 2 ? 1.5 : -1.6))
    expect(versions()).toEqual(before)
  })

  test('a weaker card keeps the tufts that were sown first, in order', () => {
    const sown = sow()
    const meadow = part(sown)
    meadow.thin(300)
    expect(all(meadow)).toEqual(tufts(sown).slice(0, 300).sort())
    for (const { mesh } of meadow.rows) expect(climbs(along(mesh))).toBe(true)
    const turning = part(sow(8000))
    const whole = sow(8000)
    new MeadowOrder().arrange([turning], camera(start - 60, Math.PI))
    turning.thin(3000)
    expect(all(turning)).toEqual(tufts(whole).slice(0, 3000).sort())
    const light = new THREE.PlaneGeometry()
    meadow.dress(light)
    expect(meadow.rows.every(({ mesh }) => mesh.geometry === light)).toBe(true)
  })

  test('every tuft moves to its new ground when the tile changes shape', () => {
    const meadow = part(sow())
    const ground = (x: number, z: number) => Math.sin(x) + z * 0.1
    const versions = meadow.rows.map(({ mesh }) => mesh.instanceMatrix.version)
    meadow.reseat((tuft) => {
      tuft.elements[13] = ground(tuft.elements[12], tuft.elements[14])
    })
    for (const [index, { mesh }] of meadow.rows.entries()) {
      const { array, version } = mesh.instanceMatrix
      expect(version).toBeGreaterThan(versions[index] as number)
      for (let tuft = 0; tuft < mesh.count; tuft++)
        expect(array[tuft * 16 + 13]).toBeCloseTo(
          ground(array[tuft * 16 + 12] as number, array[tuft * 16 + 14] as number),
          4,
        )
    }
  })

  test('a row that changed out of sight still sends all of it after a turn', () => {
    const covers = (mesh: THREE.InstancedMesh) =>
      mesh.instanceMatrix.updateRanges.some(
        ({ start, count }) => start === 0 && count >= mesh.count * 16,
      )
    for (const change of [
      (meadow: MeadowRows) => meadow.thin(3000),
      (meadow: MeadowRows) => meadow.reseat(() => {}),
    ]) {
      const meadow = part(sow(8000))
      for (const { mesh } of meadow.rows) mesh.instanceMatrix.clearUpdateRanges()
      change(meadow)
      new MeadowOrder().arrange([meadow], camera(start - 60, Math.PI))
      expect(meadow.rows.every(({ mesh }) => covers(mesh))).toBe(true)
    }
  })

  test('a bare tile has no rows', () => {
    expect(part(sow(0)).rows).toEqual([])
  })
})
