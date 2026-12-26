import { expect, test } from 'bun:test'
import {
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  type Vector2,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import {
  canvasLayout,
  displayCapped,
  frameStrained,
  graphicsBudget,
  PlainFrame,
  renderPace,
  renderWait,
  shadowOffset,
  shadowReach,
  sharpness,
  snapToShadowTexels,
  softwareRelief,
  takeFlatFromFirstCorner,
  textureDetail,
} from './graphics'
import { holdPlan } from './quality-hold'

test('slow frames count as strain unless the display is steadily capped', () => {
  expect(frameStrained(1 / 60, 1 / 60, 0.0002)).toBe(false)
  expect(frameStrained(1 / 24, 1 / 26, 0.006)).toBe(true)
  expect(frameStrained(1 / 30, 1 / 30, 0.0004)).toBe(false)
  expect(frameStrained(1 / 30, 1 / 30, 0.004)).toBe(true)
  expect(frameStrained(1 / 20, 1 / 20, 0.0002)).toBe(true)
  expect(softwareRelief.scales[0]).toBe(1)
  expect([...softwareRelief.scales].sort((a, b) => b - a)).toEqual([...softwareRelief.scales])
})

test('only a steady thirty frames a second counts as a capped display', () => {
  expect(displayCapped(1 / 30, 0.0004)).toBe(true)
  expect(displayCapped(1 / 30, 0.004)).toBe(false)
  expect(displayCapped(1 / 60, 0.0002)).toBe(false)
  expect(displayCapped(1 / 24, 0.0002)).toBe(false)
})

test('the shadow offset is wider than a shadow texel so bodywork does not shade itself in stripes', () => {
  for (const size of [1024, 4096]) {
    const texel = shadowReach.span / size
    expect(shadowOffset(size)).toBeGreaterThan(texel * 1.2)
    expect(shadowOffset(size)).toBeLessThan(texel * 2)
  }
  expect(shadowOffset(4096)).toBeLessThan(0.06)
  expect(shadowOffset(1024)).toBeGreaterThan(shadowOffset(4096) * 3.9)
})

test('textures drop anisotropic filtering when the renderer asks for none', () => {
  expect(sharpness(8)).toBe(8)
  expect(sharpness(4)).toBe(4)
  textureDetail.anisotropy = 1
  expect(sharpness(8)).toBe(1)
  expect(sharpness(4)).toBe(1)
  textureDetail.anisotropy = 8
  expect(sharpness(16)).toBe(8)
})

test('a software renderer draws the scene less often while a panel is open so the interface stays quick', () => {
  expect(renderWait(false, false)).toBe(0)
  expect(renderWait(true, false)).toBe(renderPace.idle)
  expect(renderWait(true, true)).toBe(renderPace.idle)
  expect(renderWait(false, true)).toBe(renderPace.panel)
  expect(renderPace.panel).toBeGreaterThan(holdPlan.softwareSlow * 1000)
  expect(renderPace.panel).toBeLessThanOrEqual(500)
})

test('the sun shadow grid stays fixed to the ground while the car drives, turns and climbs', () => {
  const size = 4096
  const span = shadowReach.span
  const light = new DirectionalLight()
  light.shadow.mapSize.set(size, size)
  light.shadow.camera.left = light.shadow.camera.bottom = -span / 2
  light.shadow.camera.right = light.shadow.camera.top = span / 2
  light.shadow.camera.near = 1
  light.shadow.camera.far = 350
  light.shadow.camera.updateProjectionMatrix()
  const reach = new Vector3(-90, 110, -65)
  const toward = reach.clone().normalize()
  const ground = new Vector3(3.3, 1.2, -41.7)
  const texelOf = (point: Vector3) => {
    const uv = point.clone().applyMatrix4(light.shadow.matrix)
    return [uv.x * size, uv.y * size]
  }
  const offsets = new Set<string>()
  for (let step = 0; step < 240; step++) {
    const heading = step * 0.013
    const car = new Vector3(
      Math.sin(heading) * step * 0.37,
      Math.sin(step * 0.05) * 3,
      -Math.cos(heading) * step * 0.37,
    )
    const centre = snapToShadowTexels(car.clone(), toward, span / size)
    expect(centre.distanceTo(car)).toBeLessThan((span / size) * 1.5)
    light.target.position.copy(centre)
    light.position.copy(centre).add(reach)
    light.updateMatrixWorld()
    light.target.updateMatrixWorld()
    light.shadow.updateMatrices(light)
    const [u = 0, v = 0] = texelOf(ground)
    offsets.add(`${(u - Math.round(u)).toFixed(2)}/${(v - Math.round(v)).toFixed(2)}`)
  }
  expect(offsets.size).toBe(1)
})

test('the graphics card is asked for its name once, however often the resolution changes', () => {
  const card = (name: string) => {
    const asked = { times: 0 }
    const context = {
      getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }),
      getParameter: () => {
        asked.times++
        return name
      },
    }
    const renderer = {
      getContext: () => context,
      capabilities: { maxTextureSize: 16384, maxSamples: 4 },
      extensions: { has: () => true },
    } as unknown as WebGLRenderer
    return { asked, renderer }
  }
  const before = globalThis.devicePixelRatio
  globalThis.devicePixelRatio = 2
  const fast = card('ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro)')
  const slow = card('Google SwiftShader')
  for (let change = 0; change < 5; change++) {
    expect(graphicsBudget(fast.renderer, 'ultra').software).toBe(false)
    expect(graphicsBudget(slow.renderer, 'ultra').software).toBe(true)
  }
  expect(fast.asked.times).toBe(1)
  expect(slow.asked.times).toBe(1)
  globalThis.devicePixelRatio = before
})

test('flat values come from the first corner of a triangle where the browser offers the choice', () => {
  const asked: number[] = []
  const corner = {
    FIRST_VERTEX_CONVENTION_WEBGL: 0x8e4d,
    provokingVertexWEBGL: (mode: number) => asked.push(mode),
  }
  const context = (extension: typeof corner | null) =>
    ({ getExtension: () => extension }) as unknown as WebGL2RenderingContext
  takeFlatFromFirstCorner(context(null))
  expect(asked).toEqual([])
  takeFlatFromFirstCorner(context(corner))
  expect(asked).toEqual([0x8e4d])
})

test('the canvas keeps one sample a pixel, since only finished pictures are copied to it', () => {
  for (const limited of [false, true]) {
    expect(canvasLayout(limited).antialias).toBe(false)
    expect(canvasLayout(limited).preserveDrawingBuffer).toBe(true)
  }
  expect(canvasLayout(false).powerPreference).toBe('high-performance')
  expect(canvasLayout(true).powerPreference).toBe('default')
})

function plainRenderer() {
  const drawn: (WebGLRenderTarget | null)[] = []
  const copies: number[][] = []
  let target: WebGLRenderTarget | null = null
  const renderer = {
    getDrawingBufferSize: (size: Vector2) => size.set(1280, 720),
    setRenderTarget: (next: WebGLRenderTarget | null) => {
      target = next
    },
    render: () => drawn.push(target),
    properties: { get: () => ({ __webglFramebuffer: {} }) },
    state: { bindFramebuffer: () => true },
    getContext: () => ({ blitFramebuffer: (...place: number[]) => copies.push(place) }),
  } as unknown as WebGLRenderer
  return { drawn, copies, renderer, bound: () => target }
}

test('the low picture keeps four samples and its own colours, then lands on the canvas in one copy', () => {
  const { drawn, copies, renderer, bound } = plainRenderer()
  const plain = new PlainFrame(renderer, true)
  plain.render(new Scene(), new PerspectiveCamera())
  expect(drawn).toEqual([plain.target])
  expect(plain.target.samples).toBe(4)
  expect([plain.target.width, plain.target.height]).toEqual([1280, 720])
  expect(plain.target.texture.internalFormat).toBe('RGBA8')
  expect(plain.target.texture.colorSpace).toBe(SRGBColorSpace)
  expect(plain.target.isXRRenderTarget).toBe(true)
  expect(plain.target.resolveDepthBuffer).toBe(false)
  expect(copies).toHaveLength(1)
  expect(copies[0]?.slice(0, 8)).toEqual([0, 0, 1280, 720, 0, 0, 1280, 720])
  expect(bound()).toBeNull()
  plain.rest()
  expect(plain.target.width).toBe(1)
})

test('phones and software renderers draw the low picture straight to the canvas as before', () => {
  const { drawn, copies, renderer } = plainRenderer()
  const plain = new PlainFrame(renderer, false)
  plain.render(new Scene(), new PerspectiveCamera())
  expect(drawn).toEqual([null])
  expect(copies).toHaveLength(0)
  expect(plain.target.width).toBe(1)
})
