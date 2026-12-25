import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { cockpitFrame } from './bonnet'
import { rearView, rearViewMask } from './car-cockpit'
import { unshaded } from './cinema'
import { type CarCockpitVehicle, cockpitStyle } from './cockpit-styles'
import { mirrorPicture } from './door-glass'
import { GrimeUniforms, ScreenSpan } from './grime'
import { createVehicleModel } from './model'
import { supercarModels } from './supercars'
import { bladeLook, WiperBlades } from './wipers'
import { defaults, type Settings } from './world'

const cars: [string, CarCockpitVehicle, Partial<Settings>][] = [
  ...(['touring', 'roadster', 'hatchback', 'pickup'] as const).map(
    (vehicle): [string, CarCockpitVehicle, Partial<Settings>] => [vehicle, vehicle, {}],
  ),
  ...supercarModels.map((supercarModel): [string, CarCockpitVehicle, Partial<Settings>] => [
    `supercar ${supercarModel}`,
    'supercar',
    { supercarModel },
  ]),
]

test('the interior mirror shows a bright rear window framed by the dark cabin and the two headrests', () => {
  const mask = rearViewMask()
  const { width, height } = rearView
  const data = mask.image.data as Uint8Array
  const level = (x: number, y: number) =>
    data[(Math.floor(y * (height - 1)) * width + Math.floor(x * (width - 1))) * 4] ?? 0
  expect(level(0.5, 0.6)).toBeGreaterThan(240)
  expect(level(0.01, 0.5)).toBeLessThan(60)
  expect(level(0.5, 0.99)).toBeLessThan(60)
  for (const centre of rearView.rests) expect(level(centre, 0.12)).toBeLessThan(60)
  expect(level(0.5, 0.25)).toBeGreaterThan(200)
})

test('the interior glass carries a mark that skips occlusion without reading as a traced mirror or as a plain surface', () => {
  expect(unshaded.mark - unshaded.band).toBeGreaterThan(1)
  expect(unshaded.mark + unshaded.band).toBeLessThan(1.01)
  expect(unshaded.band).toBeGreaterThan(2 ** -10)
})

test('most of the interior mirror shows the road behind, and the darkest part still reads', () => {
  const data = rearViewMask().image.data as Uint8Array
  let open = 0
  let darkest = 255
  for (let at = 0; at < data.length; at += 4) {
    if ((data[at] ?? 0) > 200) open++
    darkest = Math.min(darkest, data[at] ?? 0)
  }
  expect(open / (data.length / 4)).toBeGreaterThan(0.65)
  expect(darkest).toBeGreaterThan(30)
})

test('the interior mirror neither swallows the light behind the car nor blows it out', () => {
  const { r, g, b } = new THREE.Color(rearView.glass)
  for (const channel of [r, g, b]) {
    expect(channel * mirrorPicture.resting).toBeGreaterThan(0.6)
    expect(channel * mirrorPicture.resting).toBeLessThan(1)
    expect(channel * mirrorPicture.live).toBeGreaterThan(1)
    expect(channel * mirrorPicture.live).toBeLessThan(1.6)
  }
})

describe.each(cars)('the %s cockpit', (_name, vehicle, choice) => {
  const settings = { ...defaults, ...choice, vehicle }
  const frame = cockpitFrame(vehicle)

  test('has a woven, slightly warm roof lining and moulded pillars', () => {
    const { lining, pillar } = cockpitStyle(vehicle, settings)
    if (!frame.roof) {
      expect(lining).toBeUndefined()
      return
    }
    expect(lining?.grain).toBe('woven')
    expect(pillar.grain).toBe('plastic')
    for (const finish of [lining, pillar]) {
      const { r, b } = new THREE.Color(finish?.color)
      expect(r).toBeGreaterThan(b)
    }
  })

  test('stands both wiper arms on the cowl at the foot of its own glass', () => {
    const model = createVehicleModel(settings)
    const pane = model.firstPerson.getObjectByName('cockpit-windscreen') as THREE.Mesh
    const span = new ScreenSpan()
    span.frame(new THREE.Box3().setFromObject(pane))
    const grime = new GrimeUniforms()
    span.settle(grime)
    expect(grime.screen.value.x).toBeCloseTo(frame.base.y, 5)
    expect(grime.screen.value.y).toBeCloseTo(frame.base.z, 5)
    expect(grime.screen.value.w).toBeCloseTo(frame.top.z, 5)
    const blades = new WiperBlades()
    blades.fit(grime.screen.value, grime.screenHalf.value)
    const solid: THREE.Object3D[] = []
    model.firstPerson.visible = true
    model.group.updateMatrixWorld(true)
    model.firstPerson.traverse((part) => {
      if (part instanceof THREE.Mesh && part !== pane && !(part instanceof THREE.InstancedMesh))
        solid.push(part)
    })
    expect(blades.group.children.length).toBe(bladeLook.pivots.length)
    const outward = new THREE.Vector3(
      0,
      frame.top.z - frame.base.z,
      frame.base.y - frame.top.y,
    ).normalize()
    for (const pivot of blades.group.children) {
      expect(Math.abs(pivot.position.x)).toBeLessThan(frame.base.half)
      const from = pivot.position.clone().addScaledVector(outward, 0.05)
      const [seat] = new THREE.Raycaster(from, outward.clone().negate()).intersectObjects(
        solid,
        false,
      )
      expect(Math.abs((seat?.distance ?? 1) - 0.05)).toBeLessThan(0.02)
    }
    blades.dispose()
    model.dispose()
  })
})
