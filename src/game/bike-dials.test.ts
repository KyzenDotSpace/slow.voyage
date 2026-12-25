import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { bikeCockpits } from './bike-cockpits'
import { createMotorcycleCabin } from './motorcycle-cabin'
import { type BikeId, bikeIds, bikes } from './motorcycles'
import { Gearbox } from './powertrain'

const step = 1 / 60
const digital = bikeIds.filter((bike) =>
  ['round-screen', 'screen'].includes(bikeCockpits[bike].clocks),
)

function clocksOf(bike: BikeId) {
  const cabin = createMotorcycleCabin({ bike }, new THREE.MeshStandardMaterial())
  const clocks = cabin.group.getObjectByName('clocks')
  if (!clocks) throw new Error('Clocks not found')
  cabin.group.updateMatrixWorld(true)
  return { cabin, clocks }
}

function boxIn(root: THREE.Object3D, object: THREE.Object3D) {
  const inverse = root.matrixWorld.clone().invert()
  const box = new THREE.Box3()
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    part.geometry.computeBoundingBox()
    if (part.geometry.boundingBox)
      box.union(
        part.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(part.matrixWorld)),
      )
  })
  return new THREE.Box2(
    new THREE.Vector2(box.min.x, box.min.y),
    new THREE.Vector2(box.max.x, box.max.y),
  )
}

function named(root: THREE.Object3D, names: string[]) {
  const found: THREE.Object3D[] = []
  root.traverse((object) => {
    if (names.includes(object.name)) found.push(object)
  })
  return found
}

test.each(bikeIds)('%s maker name sits clear of every number and legend', (bike) => {
  const { clocks } = clocksOf(bike)
  const [maker, ...others] = named(clocks, ['maker'])
  if (!maker) throw new Error('Maker name not found')
  expect(others).toHaveLength(0)
  const name = boxIn(clocks, maker)
  expect(name.isEmpty()).toBe(false)
  const lettering = named(clocks, ['number', 'legend', 'speed-readout', 'gear-readout'])
  expect(lettering.length).toBeGreaterThanOrEqual(digital.includes(bike) ? 2 : 5)
  for (const object of lettering)
    expect(name.intersectsBox(boxIn(clocks, object).expandByScalar(0.001))).toBe(false)
  const dial = clocks.getObjectByName('speed-dial')
  if (!dial) return
  const face = boxIn(dial, dial)
  const print = boxIn(dial, maker)
  const reach = Math.max(-print.min.x, print.max.x)
  expect(Math.hypot(reach, print.min.y)).toBeLessThan(face.max.x * 0.86)
})

const segments: Record<string, string> = {
  bc: '1',
  abdeg: '2',
  abcdg: '3',
  bcfg: '4',
  acdfg: '5',
  acdefg: '6',
  ceg: 'N',
  eg: 'R',
}

function readGear(clocks: THREE.Object3D) {
  const readout = clocks.getObjectByName('gear-readout')
  if (!readout) throw new Error('Gear readout not found')
  const lit = readout.children
    .map((segment, index) =>
      segment instanceof THREE.Mesh && segment.material.emissiveIntensity > 0.5
        ? 'abcdefg'[index]
        : '',
    )
    .join('')
  return segments[lit]
}

test.each(digital)('%s gear readout matches the game in N, 1, top gear and R', (bike) => {
  const { cabin, clocks } = clocksOf(bike)
  const { profile } = bikes[bike]
  const gearbox = new Gearbox(profile)
  const top = profile.gearTops.length
  const check = (speed: number, expected?: string) => {
    cabin.update({
      speed,
      rpm: gearbox.rpm,
      gear: gearbox.shown(speed),
      steering: 0,
      night: false,
    })
    const label = gearbox.label(speed)
    expect(readGear(clocks)).toBe(label)
    if (expected) expect(label).toBe(expected)
  }
  gearbox.update(0, 0, step)
  check(0, 'N')
  for (let time = 0; time < 1; time += step) gearbox.update(0, 1, step)
  check(0, '1')
  const seen = new Set<string>()
  const fastest = bikes[bike].topSpeed / 3.6
  for (let speed = 0; speed < fastest; speed += 0.05) {
    gearbox.update(speed, 0.5, step)
    check(speed)
    seen.add(gearbox.label(speed))
  }
  for (let time = 0; time < 3; time += step) gearbox.update(fastest, 0.2, step)
  check(fastest, String(top))
  expect(seen.size).toBeGreaterThanOrEqual(top - 1)
  gearbox.update(fastest, 0, step, false, true)
  check(fastest, 'N')
  gearbox.reset()
  gearbox.update(-2, 0.3, step)
  check(-2, 'R')
  gearbox.reset()
  gearbox.update(0, 0, step, true)
  check(0, '1')
  gearbox.gear = -1
  check(0, 'R')
})
