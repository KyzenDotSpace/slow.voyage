import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { installFrameLab, openFrameLab } from '../../scripts/frame-cpu-page'
import { existsSync, renameSync } from 'node:fs'
const flags = process.argv.slice(2)
const value = (name: string, fallback: string) => flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const root = value('root', '.review/out/pbase')
const quality = value('quality', 'ultra')
const frames = Number(value('frames', '900'))
const out = value('out', '.review/progs/base')
const cases = value('cases', 'forest:day:clear').split(',')
mkdirSync(out, { recursive: true })
const memory = `.review/keep/reflect.json`
const types: Record<string, string> = { html: 'text/html', js: 'application/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', avif: 'image/avif', webp: 'image/webp', woff2: 'font/woff2', glb: 'model/gltf-binary', wasm: 'application/wasm' }
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
  const path = decodeURIComponent(new URL(request.url).pathname)
  const name = path.endsWith('/') ? `${path}index.html` : path
  const file = Bun.file(`${root}${name}`)
  if (!(await file.exists())) return new Response('missing', { status: 404 })
  const body = name.endsWith('.js') ? (await file.text()).replace(/Math\.random\(\)(\s*\*\s*4294967295\s*\|\s*0)/g, '(globalThis.frameLabTag ?? Math.random)()$1') : file
  return new Response(body, { headers: { 'content-type': types[name.split('.').pop() ?? ''] ?? 'application/octet-stream', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cache-control': 'no-store' } })
} })
const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
const context = await browser.newContext({ viewport: { width: Number(value('wide', '960')), height: Number(value('tall', '540')) }, serviceWorkers: 'block' })
const page = await context.newPage()
page.setDefaultTimeout(1800000)
page.on('pageerror', (e) => console.error('page', e.message))
const landscape = value('landscape', 'highlands')
await page.addInitScript((s) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(s)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { landscape, daylight: 'day', camera: value('camera', 'chase'), weather: 'clear', quality, cinematicAutodrive: false, autodriveMode: 'full' })
const reflections = existsSync(memory) ? await Bun.file(memory).json() : {}
await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: true, reflections })
  await page.addInitScript(() => {
    const w = window as any
    let held: any
    w.taken = {}; w.skip = true
    Object.defineProperty(window, 'voyage', { configurable: true, get: () => held, set: (v) => {
      held = v
      const native = v.drawScene
      v.drawScene = function (...a: any[]) {
        if (w.skip) return
        const r = native.apply(this, a)
        if (w.want !== undefined) {
          const gl = v.renderer.getContext()
          v.renderer.setRenderTarget(null)
          const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
          const pixels = new Uint8Array(width * height * 4)
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          w.taken[w.want] = { width, height, pixels }
          w.want = undefined
        }
        return r
      }
    } })
  })

await page.goto(`${server.url}#${landscape}-42@0.4`)
Bun.serve({ port: Number(value('port', '8101')), idleTimeout: 0, async fetch(request) {
  const text = await request.text()
  try {
    if (new URL(request.url).pathname === '/eval') return new Response(JSON.stringify(await page.evaluate(text)) ?? 'ok')
    const missed = []; for (const one of text.split(',')) if ((await take(one.trim())) === 'none') missed.push(one)
    return new Response('taken, missed: ' + missed.join(' ') + '\n')
  } catch (error) { return new Response(String(error)) }
} })
const watch = setInterval(() => {}, 100000)
page.on('console', (m) => console.log('say', m.text().slice(0, 200)))
await page.evaluate(() => { const w = window as any; let n = 0; const p = w.frameLab.pump; w.frameLab.pump = async () => { const t = w.frameLab.realNow(); await p(); const d = w.frameLab.realNow() - t; n++; if (d > 3000 || n % 50 === 0) console.log('pump', n, d | 0, !!w.voyage?.rendered, !!document.querySelector('.intro.is-ready')) } })
await page.evaluate(openFrameLab)
clearInterval(watch)
console.log('open', performance.now() | 0)
await page.evaluate(async () => {
  const w = window as any
  w.frameLab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  for (let i = 0; i < 5; i++) await w.frameLab.pump()
})
console.log('started', performance.now() | 0)
async function take(one: string) {
  const [km = '0.4', daylight = 'day', weather = 'clear', season = 'summer', turn = '0', side = '0'] = one.split(':')
  const shot = await page.evaluate(async ({ km, daylight, weather, season, warm, turn, side }) => {
    const w = window as any
    const v = w.voyage
    const lab = w.frameLab
    lab.seed = 20240607
    v.setSettings({ ...v.settings, daylight, weather, season })
    v.travelTo(Number(km) * 1000)
    for (let i = 0; i < warm; i++) await lab.pump()
    v.travelTo(Number(km) * 1000)
    if (turn !== '0' || side !== '0') {
      const native = v.camera.updateMatrixWorld
      v.camera.updateMatrixWorld = function (...a: any[]) { native.apply(this, a) }
    }
    for (let i = 0; i < 20; i++) await lab.pump()
    w.skip = false
    w.tweak?.()
    await lab.pump()
    w.tweak?.()
    w.want = 1
    await lab.pump()
    w.skip = true
    const t = w.taken[1]
    delete w.taken[1]
    if (!t) return null
    let text = ''
    for (let at = 0; at < t.pixels.length; at += 32768) text += String.fromCharCode(...t.pixels.subarray(at, at + 32768))
    return { width: t.width, height: t.height, data: btoa(text), errors: lab.errors, learned: lab.learned }
  }, { km, daylight, weather, season, turn, side, warm: Number(value('warm', '200')) })
  if (!shot) { return 'none' }
  const raw = Buffer.from(shot.data, 'base64')
  await sharp(raw, { raw: { width: shot.width, height: shot.height, channels: 4 } }).flip().removeAlpha().png({ compressionLevel: 3 }).toFile(`${out}/${one.replaceAll(':', '-')}.png`)
  console.log(one, performance.now() | 0, 'errors', shot.errors.length, shot.errors[0] ?? '')
}

console.log('listening')
