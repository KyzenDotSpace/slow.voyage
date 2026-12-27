import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { CinematicPipeline, passLayout } from './cinema'
import { levelLayout } from './glow'
import type { ShaftMarch } from './shafts'

const drawing = { width: 2937, height: 1700 }

function renderer() {
  let target: THREE.WebGLRenderTarget | null = null
  return {
    info: { autoReset: true },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    toneMapping: THREE.NoToneMapping,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(drawing.width, drawing.height),
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    getRenderTarget: () => target,
    render: () => {},
  } as unknown as THREE.WebGLRenderer
}

function passTargets(cinema: CinematicPipeline) {
  const own = ['rough', 'smooth', 'shade', 'quarter', 'levels', 'spread'].map((name) => {
    const held = Reflect.get(cinema, name) as
      | THREE.WebGLRenderTarget
      | { target: THREE.WebGLRenderTarget }
    return 'target' in held ? held.target : held
  })
  const rays = Reflect.get(cinema, 'rays') as ShaftMarch
  return [...own, ...(Reflect.get(rays, 'layers') as THREE.WebGLRenderTarget[])]
}

function drawn(scale: number) {
  const cinema = new CinematicPipeline(renderer())
  cinema.scale = scale
  cinema.resize()
  return cinema
}

const sizes = (targets: THREE.WebGLRenderTarget[]) =>
  targets.map(({ width, height }) => [width, height])

function mainLayout(scale: number) {
  const width = Math.max(1, Math.round(drawing.width * scale))
  const height = Math.max(1, Math.round(drawing.height * scale))
  const half = (size: number) => Math.max(1, Math.floor(size / 2))
  const joined = [half(width), half(height)]
  const quarter = [half(half(width)), half(half(height))] as [number, number]
  const levels = levelLayout(...quarter)
  const march = [Math.max(1, Math.round(width * 0.25)), Math.max(1, Math.round(height * 0.25))]
  return [joined, joined, joined, quarter, [levels.width, levels.height], quarter, march]
}

function settle(cinema: CinematicPipeline) {
  for (let frame = 0; frame < passLayout.settleFrames; frame++) cinema.resize()
}

test('a render scale ramp rebuilds only the scene target, and the pass targets once when it settles', () => {
  const cinema = drawn(1)
  const passes = passTargets(cinema)
  let rebuilt = 0
  for (const target of passes) target.addEventListener('dispose', () => rebuilt++)
  let sceneRebuilt = 0
  cinema.scene.addEventListener('dispose', () => sceneRebuilt++)
  const ramp = [0.95, 0.9, 0.85, 0.8, 0.75]
  for (const scale of ramp) {
    cinema.scale = scale
    for (let frame = 0; frame < passLayout.settleFrames / 3; frame++) cinema.resize()
    expect([cinema.scene.width, cinema.scene.height]).toEqual([
      Math.round(drawing.width * scale),
      Math.round(drawing.height * scale),
    ])
  }
  expect(rebuilt).toBe(0)
  expect(sceneRebuilt).toBe(ramp.length)
  settle(cinema)
  expect(rebuilt).toBe(passes.length)
  expect(sizes(passes)).toEqual(mainLayout(0.75))
  settle(cinema)
  expect(rebuilt).toBe(passes.length)
})

test('once settled, every scale lays the targets out exactly as before', () => {
  for (const scale of [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5]) {
    const cinema = drawn(1)
    cinema.scale = scale
    cinema.resize()
    settle(cinema)
    expect([cinema.scene.width, cinema.scene.height]).toEqual([
      Math.round(drawing.width * scale),
      Math.round(drawing.height * scale),
    ])
    expect(sizes(passTargets(cinema))).toEqual(mainLayout(scale))
  }
  expect(sizes(passTargets(drawn(1)))).toEqual(mainLayout(1))
})

test('a new drawing size, going bare and resting lay the pass targets out at once', () => {
  const cinema = drawn(0.8)
  const bloom = passTargets(cinema)[0]
  const half = (scale: number) => Math.floor(Math.round(drawing.width * scale) / 2)
  expect(bloom?.width).toBe(half(0.8))
  cinema.bare = true
  cinema.resize()
  expect(bloom?.width).toBe(1)
  cinema.bare = false
  cinema.resize()
  expect(bloom?.width).toBe(half(0.8))
  cinema.rest()
  expect([cinema.scene.width, bloom?.width]).toEqual([1, 1])
  cinema.resize()
  expect([cinema.scene.width, bloom?.width]).toEqual([Math.round(drawing.width * 0.8), half(0.8)])
  drawing.width = 2000
  cinema.resize()
  expect(bloom?.width).toBe(half(0.8))
  drawing.width = 2937
})
