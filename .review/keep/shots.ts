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
for (const one of cases) {
  const [landscape, daylight, weather, season] = one.split(':')
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' })
  const page = await context.newPage(); const swap = Number(value('swap', '0'))
  page.setDefaultTimeout(1800000)
  page.on('pageerror', (e) => console.error('page', e.message))
  await page.addInitScript((s) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(s)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { landscape, daylight, ...(season && { season }), camera: one.split(':')[4] || 'chase', weather, quality, cinematicAutodrive: false, autodriveMode: 'full' })
  const reflections = existsSync(memory) ? await Bun.file(memory).json() : {}
  await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: true, reflections })
  await page.addInitScript(() => {
    const w = window as any
    let held: any
    w.taken = {}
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
  await page.goto(`${server.url}#${landscape}-${value('seed', '42')}@${one.split(':')[5] || '0.0'}`)
  await page.evaluate(openFrameLab)
  const stops = value('stops', '2,60,130').split(',').map(Number)
  const result = await page.evaluate(async ({ stops }) => {
    const w = window as any
    const lab = w.frameLab
    lab.seed = 20240607
    document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
    await lab.pump()
    w.voyage.setAssistance('full')
    const out: any[] = []
    for (let i = 1; i <= stops[stops.length - 1]; i++) {
      w.skip = !stops.some((stop: number) => i <= stop && i > stop - 3)
      if (stops.includes(i)) w.want = i
      await lab.pump()
      if (stops.includes(i)) {
        w.want = undefined
        const t = w.taken[i]
        if (!t) { out.push({ frame: i, none: true }); continue }
        let text = ''
        for (let at = 0; at < t.pixels.length; at += 32768) text += String.fromCharCode(...t.pixels.subarray(at, at + 32768))
        out.push({ frame: i, width: t.width, height: t.height, data: btoa(text) })
      }
    }
    return { out, learned: lab.learned, errors: lab.errors }
  }, { stops })
  { const held = existsSync(memory) ? await Bun.file(memory).json().catch(() => ({})) : {}; const part = `${memory}.${process.pid}`; await Bun.write(part, JSON.stringify(Object.assign(held, result.learned))); renameSync(part, memory) }
  await context.close()
  for (const shot of result.out) {
    const name = `${out}/${quality}-${one.replaceAll(':', '-')}-${shot.frame}`
    if (shot.none) { console.log(name, 'no picture'); continue }
    const raw = Buffer.from(shot.data, 'base64')
    await sharp(raw, { raw: { width: shot.width, height: shot.height, channels: 4 } }).flip().removeAlpha().png({ compressionLevel: 3 }).toFile(`${name}.png`)
  }
  console.log(quality, one, result.out.length, 'errors', result.errors.length, result.errors[0] ?? '')
}
await browser.close(); server.stop(true)
