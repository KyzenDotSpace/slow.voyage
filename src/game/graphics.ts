import { Vector3, WebGLRenderer } from 'three'
import { limitedHardware } from './device'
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

export function createGraphicsRenderer(canvas: HTMLCanvasElement) {
  const limited = limitedHardware()
  const powerPreference = limited ? 'default' : 'high-performance'
  const probe = document.createElement('canvas').getContext('webgl2', { powerPreference })
  const software = softwareRendering(probe)
  probe?.getExtension('WEBGL_lose_context')?.loseContext()
  const renderer = new WebGLRenderer({
    canvas,
    antialias: !software && !limited,
    powerPreference,
    preserveDrawingBuffer: true,
  })
  for (const name of promptExtensions) renderer.extensions.has(name)
  return renderer
}

export const shadowReach = { span: 150, texels: 1.4 }
export const textureDetail = { anisotropy: 8 }

export function sharpness(wanted: number) {
  return Math.max(1, Math.min(wanted, textureDetail.anisotropy))
}

export function shadowOffset(shadowSize: number, span = shadowReach.span) {
  return (span / shadowSize) * shadowReach.texels
}

export const lowSunShadow = { rise: [0.12, 0.45], widen: 1.4 } as const

export function shadowSoftness(sunRise: number) {
  const { rise, widen } = lowSunShadow
  const amount = Math.min(1, Math.max(0, (rise[1] - sunRise) / (rise[1] - rise[0])))
  return 1 + (widen - 1) * amount * amount * (3 - 2 * amount)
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
