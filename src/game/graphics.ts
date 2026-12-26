import {
  type Camera,
  type Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { limitedHardware } from './device'
import { keepDrawVariants } from './draw-variants'
import { shareLightUniforms } from './light-uniforms'
import { uploads } from './upload-desk'
import type { Settings } from './world'

type Context = WebGLRenderingContext | WebGL2RenderingContext

const drivers = new WeakMap<Context, boolean>()

function softwareRendering(context: Context | null) {
  if (!context) return false
  const known = drivers.get(context)
  if (known !== undefined) return known
  const debug = context.getExtension('WEBGL_debug_renderer_info')
  const name = debug ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : ''
  const software = /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(name)
  drivers.set(context, software)
  return software
}

export const promptExtensions = ['WEBGL_multi_draw', 'KHR_parallel_shader_compile'] as const

export function canvasLayout(limited: boolean) {
  return {
    antialias: false,
    powerPreference: limited ? ('default' as const) : ('high-performance' as const),
    preserveDrawingBuffer: true,
  }
}

export function takeFlatFromFirstCorner(context: Pick<WebGL2RenderingContext, 'getExtension'>) {
  const corner = context.getExtension('WEBGL_provoking_vertex')
  corner?.provokingVertexWEBGL(corner.FIRST_VERTEX_CONVENTION_WEBGL)
}

export function createGraphicsRenderer(canvas: HTMLCanvasElement) {
  const layout = canvasLayout(limitedHardware())
  const renderer = new WebGLRenderer({ canvas, ...layout })
  for (const name of promptExtensions) renderer.extensions.has(name)
  const context = renderer.getContext() as WebGL2RenderingContext
  takeFlatFromFirstCorner(context)
  uploads.watch(context, canvas)
  shareLightUniforms(renderer)
  keepDrawVariants(renderer)
  return renderer
}

export class PlainFrame {
  target = Object.assign(
    new WebGLRenderTarget(1, 1, {
      samples: 4,
      colorSpace: SRGBColorSpace,
      internalFormat: 'RGBA8',
      generateMipmaps: false,
      resolveDepthBuffer: false,
    }),
    { isXRRenderTarget: true },
  )
  private size = new Vector2()

  constructor(
    private renderer: WebGLRenderer,
    private smooth: boolean,
  ) {}

  render(scene: Scene, camera: Camera) {
    const { renderer, target, size } = this
    if (!this.smooth) {
      renderer.render(scene, camera)
      return
    }
    const { x, y } = renderer.getDrawingBufferSize(size)
    if (target.width !== x || target.height !== y) target.setSize(x, y)
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    const gl = renderer.getContext() as WebGL2RenderingContext
    const held = renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer }
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, held.__webglFramebuffer)
    gl.blitFramebuffer(0, 0, x, y, 0, 0, x, y, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
  }

  rest() {
    if (this.target.width > 1) this.target.setSize(1, 1)
  }

  dispose() {
    this.target.dispose()
  }
}

export const shadowReach = { span: 150, texels: 1.4 }
export const textureDetail = { anisotropy: 8 }

export function sharpness(wanted: number) {
  return Math.max(1, Math.min(wanted, textureDetail.anisotropy))
}

export function shadowOffset(shadowSize: number, span = shadowReach.span) {
  return (span / shadowSize) * shadowReach.texels
}

const shadowAcross = new Vector3()
const shadowUpward = new Vector3()

export function snapToShadowTexels(centre: Vector3, toward: Vector3, texel: number) {
  const across = shadowAcross.set(toward.z, 0, -toward.x).normalize()
  const upward = shadowUpward.crossVectors(toward, across)
  const along = centre.dot(toward)
  const sideways = Math.round(centre.dot(across) / texel) * texel
  const raised = Math.round(centre.dot(upward) / texel) * texel
  return centre
    .copy(toward)
    .multiplyScalar(along)
    .addScaledVector(across, sideways)
    .addScaledVector(upward, raised)
}

export const ultraReach = { pixelRatio: 2, samples: 4, textureSize: 8192 }

export function graphicsBudget(renderer: WebGLRenderer, quality: Settings['quality']) {
  const software = softwareRendering(renderer.getContext())
  const limited = limitedHardware()
  const full = quality !== 'low'
  const shadowSize = Math.min(
    renderer.capabilities.maxTextureSize,
    software ? (full ? 256 : 128) : limited ? (full ? 1024 : 512) : full ? 4096 : 1024,
  )
  const shadowSpan = software
    ? shadowReach.span
    : Math.min(shadowReach.span, Math.max(40, shadowSize / 18))
  const cinematic =
    !software &&
    full &&
    (renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'))
  const ultra =
    cinematic &&
    quality === 'ultra' &&
    renderer.capabilities.maxSamples >= ultraReach.samples &&
    renderer.capabilities.maxTextureSize >= ultraReach.textureSize
  return {
    software,
    cinematic,
    ultra,
    detail: software || !full ? ('low' as const) : ('high' as const),
    pixelRatio: software
      ? full
        ? 0.5
        : 0.375
      : Math.min(devicePixelRatio, ultra ? ultraReach.pixelRatio : full ? 1.7 : 1),
    shadowSize,
    shadowSpan,
    anisotropy: software ? 1 : limited ? 2 : 8,
    shadowRadius: software ? 1 : Math.min(2.5, (shadowSize * 0.095) / shadowSpan),
    shadowBias: software ? -0.00015 : -0.000025,
    shadowNormalBias: software ? 0.05 : shadowOffset(shadowSize, shadowSpan),
  }
}

export class GpuClock {
  private extension: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  private spare: WebGLQuery[] = []
  private waiting: WebGLQuery[] = []
  private running: WebGLQuery | null = null

  constructor(private context: WebGL2RenderingContext) {
    this.extension = context.getExtension('EXT_disjoint_timer_query_webgl2')
  }

  begin() {
    if (!this.extension || this.running || this.waiting.length >= 6) return
    this.running = this.spare.pop() ?? this.context.createQuery()
    if (this.running) this.context.beginQuery(this.extension.TIME_ELAPSED_EXT, this.running)
  }

  end() {
    if (!this.extension || !this.running) return
    this.context.endQuery(this.extension.TIME_ELAPSED_EXT)
    this.waiting.push(this.running)
    this.running = null
  }

  read() {
    const query = this.waiting[0]
    const { context, extension } = this
    if (!query || !extension) return 0
    if (!context.getQueryParameter(query, context.QUERY_RESULT_AVAILABLE)) return 0
    const elapsed = Number(context.getQueryParameter(query, context.QUERY_RESULT)) / 1e9
    this.waiting.shift()
    this.spare.push(query)
    return context.getParameter(extension.GPU_DISJOINT_EXT) ? 0 : elapsed
  }

  dispose() {
    if (this.running) this.end()
    for (const query of [...this.waiting, ...this.spare]) this.context.deleteQuery(query)
    this.waiting.length = this.spare.length = 0
  }
}

export const cinemaRelief = {
  frame: 1 / 40,
  cappedFrame: 1 / 30,
  steadyJitter: 0.0015,
}

export const renderPace = { idle: 46, panel: 400 }

export function renderWait(paused: boolean, softwarePanel: boolean) {
  return paused ? renderPace.idle : softwarePanel ? renderPace.panel : 0
}

export const softwareRelief = {
  scales: [1, 0.75, 0.56, 0.42],
}

export function displayCapped(pace: number, jitter: number) {
  return Math.abs(pace - cinemaRelief.cappedFrame) < 0.002 && jitter < cinemaRelief.steadyJitter
}

export function frameStrained(elapsed: number, pace: number, jitter: number) {
  return elapsed > cinemaRelief.frame && !displayCapped(pace, jitter)
}
