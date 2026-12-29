import { existsSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { servePages } from './work/mouths/scripts/pages-serve'

const { BROWSER_EXECUTABLE } = process.env
const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']
export const frameStep = 16

export function executable() {
  if (BROWSER_EXECUTABLE) return Bun.which(BROWSER_EXECUTABLE) ?? undefined
  for (const name of names) {
    const found = Bun.which(name)
    if (found) return found
  }
}

const settings = {
  quality: 'high',
  volume: 0,
  life: 'none',
  weather: 'clear',
  camera: 'chase',
  season: 'summer',
  roadWidth: 'normal',
  vehicle: 'supercar',
  supercarModel: 'classic',
  color: '#e9e9ea',
  traffic: 'off',
  rocks: true,
  landscape: 'jungle',
}

function begin(value: object) {
  localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
  localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  const shared = window as any
  shared.realNow = performance.now.bind(performance)
  let state = 1
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function watchDrawing() {
  const shared = window as any
  const proto = WebGL2RenderingContext.prototype as any
  const { getParameter, getExtension, shaderSource } = proto
  shared.drawing = false
  shared.layers = 0
  shared.tally = {}
  proto.getParameter = function (name: number) {
    const value = getParameter.call(this, name)
    return name === 0x9246 && /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(value)
      ? 'Test graphics card'
      : value
  }
  proto.getExtension = function (name: string) {
    if (name === 'WEBGL_multi_draw' || name.startsWith('EXT_disjoint_timer_query')) return null
    return getExtension.call(this, name)
  }
  proto.shaderSource = function (shader: WebGLShader, source: string) {
    const picture =
      this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER &&
      source.includes('out highp vec4 pc_fragColor;')
    const counted = () =>
      `${source
        .replace(
          'out highp vec4 pc_fragColor;',
          'out highp vec4 pc_fragColor;\nuniform highp float layerMode;',
        )
        .replace(/\bdiscard\s*;/g, '{ if (layerMode < 1.5) discard; }')
        .replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void picture()')}
void main() {
  picture();
  if (layerMode > 0.5) pc_fragColor = vec4(1.0 / 255.0);
}`
    return shaderSource.call(this, shader, picture ? counted() : source)
  }
  const passOf = (voyage: any) => {
    const target = voyage.renderer.getRenderTarget()
    if (shared.layers && target !== shared.layerTarget) return 'skipped'
    if (target && target === voyage.sun.shadow.map) return 'shadow'
    if (target && target === voyage.cinema?.scene) return 'scene'
    return !target || target.width === voyage.canvas.width ? 'screen' : 'other'
  }
  const places = new WeakMap<WebGLProgram, WebGLUniformLocation | null>()
  const layer = (gl: WebGL2RenderingContext, mode: number) => {
    const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram
    if (!places.has(program)) places.set(program, gl.getUniformLocation(program, 'layerMode'))
    const place = places.get(program)
    if (place) gl.uniform1f(place, mode)
  }
  const countLayers = (gl: WebGL2RenderingContext, draw: () => void) => {
    const blended = gl.isEnabled(gl.BLEND)
    const depth = gl.getParameter(gl.DEPTH_WRITEMASK)
    const paint = gl.getParameter(gl.COLOR_WRITEMASK)
    const factors = [
      gl.BLEND_SRC_RGB,
      gl.BLEND_DST_RGB,
      gl.BLEND_SRC_ALPHA,
      gl.BLEND_DST_ALPHA,
    ].map((name) => gl.getParameter(name)) as [number, number, number, number]
    const sums = [gl.BLEND_EQUATION_RGB, gl.BLEND_EQUATION_ALPHA].map((name) =>
      gl.getParameter(name),
    ) as [number, number]
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.colorMask(true, true, true, true)
    if (shared.layers === 2) {
      gl.depthMask(false)
      layer(gl, 2)
      draw()
      gl.colorMask(false, false, false, false)
      gl.depthMask(depth)
      layer(gl, 0)
      draw()
    } else {
      layer(gl, 1)
      draw()
      layer(gl, 0)
    }
    gl.colorMask(paint[0], paint[1], paint[2], paint[3])
    gl.blendFuncSeparate(...factors)
    gl.blendEquationSeparate(...sums)
    if (!blended) gl.disable(gl.BLEND)
  }
  const counts: Record<string, (all: number[]) => [vertices: number, instances: number]> = {
    drawArrays: ([, , count]) => [count ?? 0, 1],
    drawElements: ([, count]) => [count ?? 0, 1],
    drawRangeElements: ([, , , count]) => [count ?? 0, 1],
    drawArraysInstanced: ([, , count, instances]) => [count ?? 0, instances ?? 0],
    drawElementsInstanced: ([, count, , , instances]) => [count ?? 0, instances ?? 0],
  }
  for (const [name, read] of Object.entries(counts)) {
    const original = proto[name]
    proto[name] = function (...all: number[]) {
      const { voyage } = shared
      if (!voyage?.renderer) return original.apply(this, all)
      const pass = passOf(voyage)
      if (shared.layers) {
        if (pass !== 'skipped') countLayers(this, () => original.apply(this, all))
        return
      }
      if (!shared.drawing) {
        if (pass === 'other' && !shared.idle) original.apply(this, all)
        return
      }
      const [vertices, instances] = read(all)
      shared.tally[pass] ??= { draws: 0, triangles: 0, instances: 0 }
      const tally = shared.tally[pass]
      tally.draws++
      tally.triangles += all[0] === this.TRIANGLES ? (vertices / 3) * instances : 0
      tally.instances += instances
      original.apply(this, all)
    }
  }
}

export async function openGame(side: string, hash: string, daylight: string) {
  const server = servePages(`${import.meta.dir}/work/${side}/dist/client`, 0)
  const browser = await chromium.launch({
    executablePath: executable(),
    headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({
    viewport: { width: 1200, height: 750 },
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(600000)
  page.on('pageerror', (error) => console.log('page error', error.message.slice(0, 300)))
  await page.addInitScript(begin, { ...settings, daylight })
  await page.addInitScript(watchDrawing)
  const clockStart = Date.UTC(2026, 5, 1)
  await page.clock.install({ time: clockStart })
  await page.clock.pauseAt(clockStart + 1000)
  await page.goto(`http://127.0.0.1:${server.port}/?scene=hill#${hash}`, { waitUntil: 'commit' })
  while (!(await page.locator('.intro .primary-button:not([disabled])').count())) {
    await page.clock.runFor(100)
    await Bun.sleep(50)
  }
  await page.locator('.intro .primary-button').click()
  await page.addStyleTag({ content: '.drive > :not(canvas) { display: none !important; }' })
  const wrong = await page.evaluate(() => {
    const { voyage } = window as any
    const { landscape, quality } = voyage.world.settings
    return voyage.software || quality !== 'high' || landscape !== 'jungle'
  })
  if (wrong) throw new Error('Wrong scene')
  const close = async () => {
    await browser.close()
    server.stop(true)
  }
  return { page, close }
}

export async function run(page: Page, frames: number) {
  for (let frame = 0; frame < frames; frame++) {
    const began = performance.now()
    await page.clock.runFor(frameStep)
    await Bun.sleep(Math.max(0, frameStep - (performance.now() - began)))
  }
}

if (import.meta.main) {
  const found = existsSync(executable() ?? chromium.executablePath())
  console.log(found ? 'browser found' : 'no browser found')
  process.exit(found ? 0 : 1)
}
