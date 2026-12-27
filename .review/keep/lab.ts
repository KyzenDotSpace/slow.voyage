import { chromium, type Page } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { installFrameLab, openFrameLab } from '../../scripts/frame-cpu-page'

const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', avif: 'image/avif', webp: 'image/webp', woff2: 'font/woff2', glb: 'model/gltf-binary', wasm: 'application/wasm' }
export interface Place { root: string; landscape: string; camera?: string; daylight?: string; weather?: string; season?: string; seed?: number; km?: number; width?: number; height?: number; scale?: number; quality?: string }
export async function open(place: Place, before: (page: Page) => Promise<void> = async () => {}) {
  const root = place.root
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname)
    const name = path.endsWith('/') ? `${path}index.html` : path
    const file = Bun.file(`${root}${name}`)
    if (!(await file.exists())) return new Response('missing', { status: 404 })
    const tagged = name.endsWith('.js') ? (await file.text()).replace(/Math\.random\(\)(\s*\*\s*4294967295\s*\|\s*0)/g, '(globalThis.frameLabTag ?? Math.random)()$1') : file
    return new Response(tagged, { headers: { 'content-type': types[name.split('.').pop() ?? ''] ?? 'application/octet-stream', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cache-control': 'no-store' } })
  } })
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
  const context = await browser.newContext({ viewport: { width: place.width ?? 960, height: place.height ?? 556 }, deviceScaleFactor: place.scale ?? 1, serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(1800000)
  page.on('pageerror', (error) => console.error(`page: ${error.message}`))
  page.on('console', (message) => { if (message.type() === 'error') console.error(`console: ${message.text().slice(0, 1500)}`) })
  await page.addInitScript((settings) => {
    localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
    ;(window as any).__name = (value: unknown) => value
  }, { landscape: place.landscape, daylight: place.daylight ?? 'day', camera: place.camera ?? 'chase', weather: place.weather ?? 'clear', season: place.season ?? 'summer', quality: place.quality ?? 'high', cinematicAutodrive: false, autodriveMode: 'full' })
  await page.addInitScript(installFrameLab as any, { proof: 0, dump: -1, garbage: false, drawn: true, reflections: {} })
  await page.addInitScript(() => {
    const w = window as any
    const mute = (holder: any) => { for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'generateMipmap', 'blitFramebuffer', 'clear']) { const base = holder[name]; if (!base || (name === 'generateMipmap')) continue; holder[name] = function (...a: any[]) { if (w.painting || !large()) return base.apply(this, a) } } return holder }
    const P = WebGL2RenderingContext.prototype as any
    let wide = 0, tall = 0
    const large = () => wide >= 700 && tall >= 400 && wide !== 768
    const seen = P.viewport; P.viewport = function (x: number, y: number, a: number, b: number) { wide = a; tall = b; return seen.call(this, x, y, a, b) }
    mute(P)
    const get = P.getExtension; const done = new WeakSet()
    P.getExtension = function (n: string) { const e = get.call(this, n); if (n === 'WEBGL_multi_draw' && e && !done.has(e)) { done.add(e); mute(e) } return e }
  })
  await before(page)
  await page.goto(`${server.url}#${place.landscape}-${place.seed ?? 42}@${(place.km ?? 2).toFixed(3)}`)
  await page.evaluate(openFrameLab)
  return { page, close: async () => { await browser.close(); server.stop(true) } }
}
export async function drive(page: Page, frames: number, settle: number) {
  await page.evaluate(async ({ frames, settle }) => {
    const { frameLab: lab, voyage } = window as any
    lab.seed = 20240607
    document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
    await lab.pump()
    voyage.easeQuality = () => {}
    if (voyage.quality?.step) voyage.quality.step = () => null
    voyage.setAssistance('full')
    const draw = voyage.drawScene
    voyage.drawScene = () => {}
    for (let frame = 0; frame < frames - settle; frame++) await lab.pump()
    voyage.drawScene = draw;
    (window as any).painting = true
    for (let frame = 0; frame < settle; frame++) await lab.pump()
  }, { frames, settle })
}
export async function picture(page: Page) {
  const data = await page.evaluate(() => (window as any).voyage.renderer.domElement.toDataURL('image/png') as string)
  return Buffer.from(data.slice(data.indexOf(',') + 1), 'base64')
}
