import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { N8AOPostPass } from 'n8ao'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cockpitFrame, createBonnet } from './bonnet'
import { busMirror, createBusCabin } from './bus-cabin'
import { busLayout } from './bus-layout'
import { bodyFootprint } from './car-bodies'
import { wingMirror } from './car-cockpit'
import { unshaded } from './cinema'
import { dressVehicle } from './coachwork'
import type { CarCockpitVehicle } from './cockpit-styles'
import { aimDoorGlass, doorGlass, doorGlassMaterial, mirrorPicture, showMirror } from './door-glass'
import { doorEye } from './driver-eye'
import { takesGrime } from './grime'
import { createVehicleModel } from './model'
import { spareGlass } from './ultra'
import { defaults, type Settings } from './world'

const cars: CarCockpitVehicle[] = ['touring', 'roadster', 'hatchback', 'supercar', 'pickup']
const seats = cars.flatMap((vehicle) => [false, true].map((right) => [vehicle, right] as const))
const nearPlane = 0.1
const depthSteps = 2 ** 24
const realLoad = GLTFLoader.prototype.load
const hadDocument = 'document' in globalThis

beforeAll(() => {
  GLTFLoader.prototype.load = function (url, onLoad, _progress, onError) {
    const bytes = readFileSync(url)
    this.parse(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
      onLoad,
      onError,
    )
  }
  if (!hadDocument)
    Reflect.set(globalThis, 'document', { createElement: () => ({ getContext: () => null }) })
})

afterAll(() => {
  GLTFLoader.prototype.load = realLoad
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

function compiled(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  Reflect.apply(material.onBeforeCompile, material, [shader, null])
  return shader.fragmentShader
}

function expectMirrorFinish(material: THREE.Material | THREE.Material[]) {
  if (!(material instanceof THREE.MeshStandardMaterial)) throw new Error('The glass is not lit')
  expect(material.metalness).toBe(1)
  expect(material.roughness).toBe(0)
  expect(material.userData.sky).toBe(true)
  expect(material.transparent).toBe(false)
  expect(material.customProgramCacheKey()).toContain('clear-glass')
  expect(compiled(material)).toContain(`gl_FragColor.a = ${unshaded.mark.toFixed(4)};`)
}

function wings(vehicle: CarCockpitVehicle, right: boolean) {
  const settings: Settings = { ...defaults, vehicle, rightHandDrive: right }
  const paint = new THREE.MeshStandardMaterial()
  const cabin = createBonnet(settings, paint, new THREE.MeshStandardMaterial())
  cabin.group.updateMatrixWorld(true)
  const place = cockpitFrame(vehicle, right).eye
  const eye = new THREE.Vector3(place.x, place.y, place.z)
  return ['wing-mirror-left', 'wing-mirror-right'].map((name) => {
    const [shell, backing, glass] = cabin.group.getObjectByName(name)?.children ?? []
    if (
      !(shell instanceof THREE.Mesh) ||
      !(backing instanceof THREE.Mesh) ||
      !(glass instanceof THREE.Mesh)
    )
      throw new Error(`${name} has lost a part`)
    return { eye, shell, backing, glass, side: name.endsWith('right') ? 1 : -1 }
  })
}

function front(mesh: THREE.Mesh) {
  mesh.geometry.computeBoundingBox()
  return mesh.position.z + (mesh.geometry.boundingBox?.max.z ?? 0)
}

function reflections(glass: THREE.Mesh, eye: THREE.Vector3, side = 0) {
  const position = glass.geometry.getAttribute('position')
  const normal = glass.geometry.getAttribute('normal')
  const turn = new THREE.Matrix3().getNormalMatrix(glass.matrixWorld)
  const seen: THREE.Vector3[] = []
  for (let index = 0; index < position.count; index++) {
    const point = new THREE.Vector3()
      .fromBufferAttribute(position, index)
      .applyMatrix4(glass.matrixWorld)
    if (side && point.x * side < doorGlass.inboard) continue
    const facing = new THREE.Vector3()
      .fromBufferAttribute(normal, index)
      .applyMatrix3(turn)
      .normalize()
    seen.push(point.sub(eye).normalize().reflect(facing))
  }
  return seen
}

function expectRearPicture(seen: THREE.Vector3[]) {
  expect(seen.length).toBeGreaterThan(3)
  expect(seen.every((ray) => ray.z > 0.6)).toBe(true)
  const middle = seen.reduce((sum, ray) => sum.add(ray), new THREE.Vector3()).normalize()
  expect(middle.z).toBeGreaterThan(0.95)
  expect(Math.max(...seen.map((ray) => ray.y))).toBeGreaterThan(0.05)
  expect(Math.min(...seen.map((ray) => ray.y))).toBeLessThan(-0.1)
}

test('the door mirror glass stands half a millimetre proud of its backing and its housing', () => {
  expect(doorGlass.gap).toBe(0.0005)
  for (const [vehicle, right] of seats)
    for (const { shell, backing, glass } of wings(vehicle, right)) {
      expect(front(glass) - front(backing)).toBeCloseTo(doorGlass.gap, 6)
      expect(front(glass)).toBeGreaterThan(front(shell))
      expect(wingMirror.glass[0]).toBeLessThan(wingMirror.backing[0])
      expect(wingMirror.glass[1]).toBeLessThan(wingMirror.backing[1])
    }
})

test('that gap is far wider than one step of the depth buffer from every seat', () => {
  for (const [vehicle, right] of seats)
    for (const { eye, glass } of wings(vehicle, right)) {
      const reach = glass.getWorldPosition(new THREE.Vector3()).distanceTo(eye)
      expect(doorGlass.gap / (reach ** 2 / nearPlane / depthSteps)).toBeGreaterThan(100)
    }
})

test('the door mirror glass is polished metal that follows the live sky and skips occlusion', () => {
  expectMirrorFinish(doorGlassMaterial())
  for (const [vehicle, right] of seats)
    for (const { glass } of wings(vehicle, right)) expectMirrorFinish(glass.material)
})

test('from every seat both door mirrors show the road behind and the sky above it', () => {
  for (const [vehicle, right] of seats)
    for (const { eye, glass } of wings(vehicle, right)) expectRearPicture(reflections(glass, eye))
})

test('the bus mirrors stand proud of their heads and show the road behind', () => {
  for (const right of [false, true]) {
    const cabin = createBusCabin(new THREE.MeshStandardMaterial(), false, right)
    cabin.group.updateMatrixWorld(true)
    const { x, y, z } = busLayout.driver
    const eye = new THREE.Vector3(right ? -x : x, y, z)
    const panes: THREE.Mesh[] = []
    cabin.group.traverse((part) => {
      if (part instanceof THREE.Mesh && part.material.userData.sky) panes.push(part)
    })
    expect(panes.length).toBe(1)
    for (const pane of panes) {
      expectMirrorFinish(pane.material)
      for (const side of [-1, 1]) expectRearPicture(reflections(pane, eye, side))
      const solid: THREE.Mesh[] = []
      cabin.group.traverse((part) => {
        if (part instanceof THREE.Mesh && part !== pane) solid.push(part)
      })
      pane.geometry.computeBoundingBox()
      const box = pane.geometry.boundingBox?.clone().applyMatrix4(pane.matrixWorld)
      if (!box) throw new Error('The bus glass has no bounds')
      for (const across of [box.min.x + busMirror.glass[0] / 2, box.max.x - busMirror.glass[0] / 2])
        for (const lift of [-0.1, 0, 0.1]) {
          const spot = new THREE.Vector3(across, (box.min.y + box.max.y) / 2 + lift, 0)
          const ray = new THREE.Raycaster(new THREE.Vector3(spot.x, spot.y, box.max.z + 0.05))
          ray.ray.direction.set(0, 0, -1)
          ray.far = 0.3
          const [first, behind] = ray.intersectObjects([pane, ...solid], false)
          expect(first?.object).toBe(pane)
          expect((behind?.distance ?? 1) - (first?.distance ?? 0)).toBeGreaterThan(0.0004)
        }
    }
  }
})

test('modelled door mirrors get the same glass and show the road behind to the door camera', async () => {
  for (const vehicle of cars) {
    const settings: Settings = { ...defaults, vehicle }
    const model = createVehicleModel(settings)
    await new Promise<void>((resolve) => {
      dressVehicle(model, settings, resolve)
    })
    model.group.updateMatrixWorld(true)
    const seat = doorEye(vehicle, bodyFootprint(settings).halfWidth)
    let panes = 0
    model.exterior?.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || part.material.name !== 'mirror') return
      panes++
      expectMirrorFinish(part.material)
      expect(takesGrime(part.material)).toBe(false)
      for (const side of [-1, 1]) {
        const position = part.geometry.getAttribute('position')
        const normal = part.geometry.getAttribute('normal')
        const turn = new THREE.Matrix3().getNormalMatrix(part.matrixWorld)
        const middle = new THREE.Vector3()
        let count = 0
        for (let index = 0; index < position.count; index++) {
          const point = new THREE.Vector3()
            .fromBufferAttribute(position, index)
            .applyMatrix4(part.matrixWorld)
          if (point.x * side < doorGlass.inboard) continue
          middle.add(point)
          count++
          const facing = new THREE.Vector3()
            .fromBufferAttribute(normal, index)
            .applyMatrix3(turn)
            .normalize()
          expect(facing.z).toBeGreaterThan(0.3)
        }
        expect(count).toBeGreaterThan(3)
        middle.divideScalar(count)
        if (middle.z < seat.z)
          expectRearPicture(
            reflections(part, new THREE.Vector3(Math.abs(seat.x) * side, seat.y, seat.z), side),
          )
      }
    })
    expect(panes).toBeGreaterThan(0)
    model.dispose()
  }
})

test('aiming the glass holds up under a turned and scaled shell and leaves the cabin mirror alone', () => {
  const frame = new THREE.Group()
  const shell = new THREE.Group()
  shell.rotation.y = Math.PI
  shell.scale.setScalar(2)
  frame.add(shell)
  const geometry = new THREE.BoxGeometry(0.07, 0.035, 0.002)
  geometry.translate(-0.5, 0.5, 0.4)
  const cabin = new THREE.BoxGeometry(0.1, 0.03, 0.002)
  const mesh = new THREE.Mesh<THREE.BufferGeometry>(geometry, doorGlassMaterial())
  const inside = new THREE.Mesh<THREE.BufferGeometry>(cabin, mesh.material)
  shell.add(mesh, inside)
  frame.updateMatrixWorld(true)
  const before = Array.from(cabin.getAttribute('normal').array)
  const eye = new THREE.Vector3(1.05, 1.15, -0.3)
  aimDoorGlass(mesh, frame, eye)
  aimDoorGlass(inside, frame, eye)
  expectRearPicture(reflections(mesh, eye))
  expect(Array.from(cabin.getAttribute('normal').array)).toEqual(before)
})

test('the Ultra occlusion pass spares marked glass and nothing else', () => {
  const pass = new N8AOPostPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 1, 1)
  pass.configuration.halfRes = true
  const { material } = pass.effectCompositerQuad
  const before = material.fragmentShader
  spareGlass(material)
  const spared = `finalAo = mix(finalAo, 1.0, step(abs(sceneTexel.a - ${unshaded.mark.toFixed(4)}), ${unshaded.band.toFixed(4)}));`
  expect(before).not.toContain(spared)
  expect(material.fragmentShader.split(spared)).toHaveLength(2)
  expect(material.fragmentShader.indexOf(spared)).toBeLessThan(
    material.fragmentShader.indexOf('vec3 aoApplied'),
  )
})

test('the mirror glass is never left without a picture', () => {
  const glass = doorGlassMaterial()
  const environment = new THREE.Texture()
  const probe = new THREE.Texture()
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: '',
    fragmentShader: '#include <common>\n#include <opaque_fragment>\n#include <dithering_fragment>',
  }
  glass.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  )
  expect(shader.fragmentShader).toContain('diffuseColor.rgb * mix(skylineSeen')
  expect(shader.fragmentShader).toContain('max(skylineGain, 1.0 - smoothstep(')
  const drawn = () => glass.envMapIntensity + Number(shader.uniforms.skylineGain?.value)
  for (const dusk of [0, 0.5, 1]) {
    showMirror(glass, null, environment, dusk)
    expect(glass.envMap).toBe(environment)
    expect(drawn()).toBeGreaterThanOrEqual(mirrorPicture.resting)
    showMirror(glass, probe, environment, dusk)
    expect(glass.envMap).toBe(probe)
    expect(glass.envMapIntensity).toBeGreaterThanOrEqual(mirrorPicture.live)
  }
  expect(shader.uniforms.skylineGain?.value).toBeGreaterThan(0)
})
