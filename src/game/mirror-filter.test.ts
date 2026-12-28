import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { glContext, paper } from './gl-fixture'
import { filterPace, filterPlan, MirrorFilter } from './mirror-filter'
import { probeDetail, probeDue } from './reflection-probe'

interface Pass {
  name: string
  target: THREE.WebGLCubeRenderTarget
  face: number
  level: number
  look: string
}

function bench() {
  const records = new WeakMap<object, Record<string, unknown>>()
  const passes: Pass[] = []
  let target: THREE.WebGLCubeRenderTarget | null = null
  let face = 0
  let level = 0
  const get = (object: object) => {
    const record = records.get(object) ?? {}
    records.set(object, record)
    return record
  }
  const renderer = {
    xr: { enabled: true },
    coordinateSystem: THREE.WebGLCoordinateSystem,
    state: { buffers: { depth: { getReversed: () => false } } },
    isWebGLRenderer: true,
    autoClear: true,
    properties: { get },
    initRenderTarget: (made: THREE.WebGLCubeRenderTarget) => {
      get(made.texture).__webglTexture ??= { of: made.texture }
    },
    getRenderTarget: () => target,
    getActiveCubeFace: () => face,
    getActiveMipmapLevel: () => level,
    setRenderTarget: (next: THREE.WebGLCubeRenderTarget | null, side = 0, mip = 0) => {
      target = next
      face = side
      level = mip
    },
    render: (box: THREE.Mesh, camera: THREE.PerspectiveCamera) => {
      if (!target) throw new Error('drawn to the screen')
      const material = box.material as THREE.ShaderMaterial
      const numbers = Object.entries(material.uniforms).filter(
        ([, uniform]) => typeof uniform.value === 'number',
      )
      const turn = camera.matrixWorld.elements.map((value) => Math.round(value * 1e6) + 0)
      passes.push({
        name: material.name,
        target,
        face,
        level,
        look: JSON.stringify([
          material.name,
          face,
          level,
          target.viewport.toArray(),
          target.texture.generateMipmaps && target.texture.mipmapsAutoUpdate,
          numbers.map(([name, uniform]) => [name, uniform.value]),
          turn,
          camera.projectionMatrix.elements,
        ]),
      })
    },
  }
  return { renderer: renderer as unknown as THREE.WebGLRenderer, passes, get }
}

function image(size: number) {
  return new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true }).texture
}

test.each([probeDetail.size, probeDetail.ultra])(
  'the split filter draws the same passes as the whole one at %d',
  (size) => {
    const whole = bench()
    const raw = image(size)
    new THREE.PMREMGenerator(whole.renderer).fromCubemap(raw)
    const split = bench()
    const filter = new MirrorFilter(split.renderer, size)
    filter.start(split.renderer)
    let steps = 0
    const spread: number[] = []
    do {
      const before = split.passes.length
      steps++
      const done = filter.step(split.renderer, raw)
      spread.push(split.passes.length - before)
      if (done) break
    } while (steps < 20)
    expect(steps).toBe(filterPace.frames)
    expect(split.passes.map((pass) => pass.look).sort()).toEqual(
      whole.passes.map((pass) => pass.look).sort(),
    )
    expect(Math.min(...spread)).toBeGreaterThan(0)
    expect(split.renderer.xr.enabled).toBe(true)
    expect(split.renderer.getRenderTarget()).toBeNull()
    expect(filter.step(split.renderer, raw)).toBe(false)
  },
)

test('a finished image is shown at once and never drawn on while it is shown', () => {
  const { renderer, passes, get } = bench()
  const raw = image(256)
  const filter = new MirrorFilter(renderer, 256)
  const texture = filter.texture
  const handle = (object: object) => get(object).__webglTexture
  let last: unknown
  for (let round = 0; round < 3; round++) {
    filter.start(renderer)
    const shown = handle(texture)
    if (last) expect(shown).toBe(last)
    for (let step = 1; step < filterPace.frames; step++) {
      expect(filter.step(renderer, raw)).toBe(false)
      expect(handle(texture)).toBe(shown)
    }
    expect(passes.every((pass) => pass.target !== filter.target)).toBe(true)
    expect(filter.step(renderer, raw)).toBe(true)
    expect(handle(texture)).not.toBe(shown)
    expect(filter.texture).toBe(texture)
    expect((texture as THREE.Texture & { isPMREMTexture?: boolean }).isPMREMTexture).toBe(true)
    last = handle(texture)
  }
})

test('the real renderer shows the image that was drawn last', () => {
  const attached = new Map<unknown, unknown>()
  const drawn = new Set<unknown>()
  let frame: unknown = null
  let shown: unknown = null
  const renderer = new THREE.WebGLRenderer({
    canvas: paper() as unknown as HTMLCanvasElement,
    context: glContext({
      bindFramebuffer: (_: unknown, next: unknown) => {
        frame = next
      },
      bindTexture: (kind: string, texture: unknown) => {
        if (kind === 'TEXTURE_CUBE_MAP' && texture) shown = texture
      },
      framebufferTexture2D: (_: unknown, __: unknown, ___: unknown, texture: unknown) =>
        attached.set(frame, texture),
      drawArrays: () => drawn.add(attached.get(frame)),
      drawElements: () => drawn.add(attached.get(frame)),
      getProgramParameter: (_: unknown, name: string) => (name === 'LINK_STATUS' ? true : 0),
      getProgramInfoLog: () => '',
      getShaderInfoLog: () => '',
    }),
  })
  const raw = new THREE.WebGLCubeRenderTarget(256, { generateMipmaps: true })
  renderer.initRenderTarget(raw)
  const filter = new MirrorFilter(renderer, 256)
  const sampled = () => {
    shown = null
    renderer.initTexture(filter.texture)
    return shown
  }
  let before: unknown
  for (let round = 0; round < 3; round++) {
    filter.start(renderer)
    const old = sampled()
    if (round) expect(old).toBe(before)
    drawn.clear()
    while (!filter.step(renderer, raw.texture)) expect(sampled()).toBe(old)
    before = sampled()
    expect(before).toBeTruthy()
    expect(before).not.toBe(old)
    expect(drawn.has(before)).toBe(true)
    expect(drawn.has(old)).toBe(false)
  }
})

test('no frame carries more than its share of the texture reads', () => {
  for (const size of [probeDetail.size, probeDetail.ultra]) {
    const plan = filterPlan(size, Math.log2(size) - 2)
    const total = plan.reduce((sum, step) => sum + step.reads, 0)
    const most = Math.max(...plan.map((step) => step.reads))
    expect(most / total).toBeLessThan(size === probeDetail.size ? 0.26 : 0.27)
    const faces = plan.flatMap((step) => [...step.faces])
    expect(new Set(faces).size).toBe(faces.length)
    expect(faces).toHaveLength(6 * (Math.log2(size) - 2))
  }
})

test('the filter is done before the next image can be', () => {
  let drawn = 0
  let frame = 0
  while (drawn < 6 * probeDetail.bands) if (probeDue(frame++, probeDetail.frames)) drawn++
  expect(frame).toBeGreaterThan(filterPace.frames * 4)
})
