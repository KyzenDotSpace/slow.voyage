import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { LightShafts, marchShader, resolveShader, shaftLook, shaftSteps } from './shafts'

const drawing = { width: 2937, height: 1700 }
const pixels = drawing.width * drawing.height
const former = { steps: 28, reads: (28 + 1 + 14) / 4, bytes: 6 }

interface Draw {
  width: number
  height: number
  channels: number
  shader: string
}

function stage() {
  const draws: Draw[] = []
  let target: THREE.WebGLRenderTarget | null = null
  const renderer = {
    xr: { enabled: false },
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    render: (mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>) => {
      if (!target) throw new Error('The shafts never draw onto the canvas.')
      draws.push({
        width: target.width,
        height: target.height,
        channels: target.texture.format === THREE.RedFormat ? 1 : 2,
        shader: mesh.material.fragmentShader,
      })
    },
  } as unknown as THREE.WebGLRenderer
  const shafts = new LightShafts()
  shafts.resize(drawing.width, drawing.height)
  const shadow = new THREE.DirectionalLight().shadow
  const depth = new THREE.DepthTexture(1, 1)
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  const sun = new THREE.Vector3(0.3, 0.6, 0.2).normalize()
  const texture = shafts.render(renderer, depth, camera, sun, shadow)
  return { shafts, draws, texture, depth }
}

function lattice(x: number, y: number) {
  return (((((x * 4 + y * 3) % 9) + 9) % 9) + 0.5) / 9
}

function gathered(value: (x: number, y: number) => number, x: number, y: number) {
  const cell = [Math.floor(x), Math.floor(y)] as const
  const part = [x - cell[0], y - cell[1]] as const
  const line = (share: number) => [1 - share, 1, 1, share]
  let total = 0
  for (const [column, across] of line(part[0]).entries())
    for (const [row, upward] of line(part[1]).entries())
      total += value(cell[0] - 1 + column, cell[1] - 1 + row) * across * upward
  return total / 9
}

test('the shafts draw in two passes and write a fraction of the bytes', () => {
  const { draws } = stage()
  expect(draws.map(({ width, height }) => [width, height])).toEqual([
    [Math.round(drawing.width * 0.25), Math.round(drawing.height * 0.25)],
    [Math.round(drawing.width * 0.5), Math.round(drawing.height * 0.5)],
  ])
  const bytes = draws.reduce((sum, draw) => sum + draw.width * draw.height * draw.channels * 2, 0)
  expect(bytes / pixels).toBeLessThan(former.bytes * 0.15)
})

test('even the longest ray everywhere reads the sun shadow map 80 percent less than 28 steps at half size', () => {
  const [march, resolve] = stage().draws
  if (!march || !resolve) throw new Error('Both passes must draw.')
  const area = (draw: Draw) => (draw.width * draw.height) / pixels
  const shadow = area(march) * shaftSteps.most
  expect(shadow).toBeLessThan((former.steps / 4) * 0.2)
  expect(shadow + area(march) + area(resolve) * 5).toBeLessThan(former.reads * 0.3)
  expect(march.shader.match(/sunShadow,/g)).toHaveLength(1)
  expect(resolve.shader).not.toContain('sunShadow')
  expect(resolve.shader).toContain('index < 4;')
})

test('every step lands inside the sun shadow map, so none is spent where the answer is known', () => {
  expect(marchShader).toContain('float enter = max(0.0, max(near.x, max(near.y, near.z)));')
  expect(marchShader).toContain('step(0.5, shadowed)')
  expect(marchShader).toContain('if (float(index) >= steps) break;')
  expect(shaftSteps.least).toBeGreaterThanOrEqual(2)
})

test('any three by three cells start their steps at nine even places', () => {
  expect(marchShader).toContain('mod(cell.x * 4.0 + cell.y * 3.0, 9.0) + 0.5) / 9.0')
  for (const [x, y] of [
    [0, 0],
    [5, 2],
    [731, 424],
  ] as const) {
    const starts = new Set<number>()
    for (let index = 0; index < 9; index++)
      starts.add(lattice(x + (index % 3), y + Math.floor(index / 3)))
    expect(starts.size).toBe(9)
  }
})

test('the pass back to half size cancels the step pattern at every place between the cells', () => {
  for (const x of [7, 7.25, 7.6, 7.75, 11.1])
    for (const y of [3, 3.25, 3.5, 3.75]) {
      expect(gathered(lattice, x, y)).toBeCloseTo(0.5, 9)
      expect(gathered(() => 1, x, y)).toBeCloseTo(1, 9)
    }
})

test('the four reads of the way back up fall between the cells they stand for', () => {
  for (const part of [0, 0.25, 0.5, 0.75]) {
    const low = -1 + 1 / (2 - part)
    const high = 1 + part / (1 + part)
    const share = (at: number, cell: number) => Math.max(0, 1 - Math.abs(at - cell))
    const reach = [-1, 0, 1, 2].map(
      (cell) => share(low, cell) * (2 - part) + share(high, cell) * (1 + part),
    )
    for (const [index, wanted] of [1 - part, 1, 1, part].entries())
      expect(reach[index]).toBeCloseTo(wanted, 9)
  }
  expect(resolveShader).toContain('vec2 low = cell - 1.0 + 1.0 / (2.0 - part);')
  expect(resolveShader).toContain('vec2 high = cell + 1.0 + part / (1.0 + part);')
})

test('the way back up reads the same depth and sun as the march and keeps its edges', () => {
  const { shafts, texture, depth } = stage()
  const march = Reflect.get(shafts, 'march') as THREE.ShaderMaterial
  const resolve = Reflect.get(shafts, 'resolve') as THREE.ShaderMaterial
  for (const name of ['depth', 'unprojection', 'cameraWorld', 'sunDirection'])
    expect(resolve.uniforms[name]).toBe(march.uniforms[name] as THREE.IUniform)
  expect(march.uniforms.depth?.value).toBe(depth)
  expect(resolve.uniforms.source?.value).not.toBe(texture)
  expect(resolve.fragmentShader).toContain(
    `smoothstep(0.0, ${shaftLook.match.toFixed(3)}, abs(tap.g - key))`,
  )
})

test('gaps between near leaves read their cells one by one, so no near shade leaks onto the far air', () => {
  const gate = resolveShader.indexOf(`if (weight < ${(9 * shaftSteps.agree).toFixed(2)}) {`)
  const cells = resolveShader.indexOf('index < 16;')
  expect(gate).toBeGreaterThan(resolveShader.indexOf('index < 4;'))
  expect(cells).toBeGreaterThan(gate)
  expect(resolveShader).toContain('mix(vec2(1.0), 1.0 - part, equal(place, ivec2(0)))')
  expect(resolveShader).toContain('mix(cover, part, equal(place, ivec2(3)))')
  expect(shaftSteps.agree).toBeLessThanOrEqual(0.5)
})
