import { fullGC, heapStats } from 'bun:jsc'
import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { scatterFor } from './atmosphere'
import { CinematicPipeline, cinemaLook, cloudShading, dayToe } from './cinema'
import { ultraReach } from './graphics'
import { sunOnScreen } from './lens'
import { hideUnlit, ReflectionProbe } from './reflection-probe'
import { coveredExposure, uncovered } from './shelter'
import { Suspension } from './suspension'
import { defaults, World } from './world'

const frames = 600

function heapObjects() {
  let total = 0
  for (const count of Object.values(heapStats().objectTypeCounts)) total += count
  return total
}

function made(frame: () => void) {
  for (let index = 0; index < frames; index++) frame()
  fullGC()
  const before = heapObjects()
  for (let index = 0; index < frames; index++) frame()
  return heapObjects() - before
}

function renderer() {
  let target: THREE.WebGLRenderTarget | null = null
  const records = new WeakMap<object, object>()
  return {
    info: { autoReset: true },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    toneMapping: THREE.NoToneMapping,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(2937, 1700),
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    getRenderTarget: () => target,
    initRenderTarget: () => {},
    properties: {
      get: (object: object) => {
        const record = records.get(object) ?? {}
        records.set(object, record)
        return record
      },
    },
    render: () => {},
  } as unknown as THREE.WebGLRenderer
}

test('600 drawn frames make no new objects in the picture passes, the mirror or the light', () => {
  const gl = renderer()
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  camera.updateMatrixWorld()
  const cinema = new CinematicPipeline(gl)
  const air = cinema.air
  air.sunColor.setRGB(1, 0.9, 0.8)
  air.sunDirection.set(0.3, 0.6, 0.2).normalize()
  air.day = air.noon = 1
  air.shadow = new THREE.DirectionalLight().shadow
  cinema.rush = 0.3
  const car = new THREE.Group()
  car.add(new THREE.Mesh(), new THREE.Mesh(), new THREE.PointLight())
  const suspension = new Suspension(new World({ ...defaults }))
  const probe = new ReflectionProbe(gl, 256)
  const hidden: THREE.Object3D[] = []
  const centre = new THREE.Vector3()
  const spot = new THREE.Vector3()
  let sum = 0
  const parts = {
    nothing: () => {},
    passes: () => {
      cinema.shutter.track(car, 0, 1, 2.3, 2.2, 2, suspension)
      cinema.render(scene, camera)
    },
    mirror: () => {
      hidden.length = 0
      hideUnlit(hidden, car)
      probe.update(gl, scene, centre, hidden, 2)
    },
    light: () => {
      scatterFor(0.002, air.scatter)
      sum += uncovered(0.3) + coveredExposure(0.3) + dayToe(air) + cloudShading(air).x
      sunOnScreen(spot, camera, air.sunDirection)
    },
  }
  const counted = Object.fromEntries(
    Object.entries(parts).map(([name, frame]) => [name, made(frame)]),
  ) as Record<keyof typeof parts, number>
  const extra = (name: keyof typeof parts) => (counted[name] - counted.nothing) / frames
  expect(sum).toBeGreaterThan(0)
  expect(hidden).toHaveLength(2)
  expect(extra('passes')).toBeLessThan(0.1)
  expect(extra('mirror')).toBeLessThan(0.1)
  expect(extra('light')).toBeLessThan(0.1)
})

test('high draws the scene with two samples a pixel and ultra keeps four', () => {
  const cinema = new CinematicPipeline(renderer())
  expect(cinemaLook.samples).toBe(2)
  expect(cinema.scene.samples).toBe(2)
  expect(ultraReach.samples).toBe(4)
})
