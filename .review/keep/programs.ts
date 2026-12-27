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
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' })
  const page = await context.newPage(); const swap = Number(value('swap', '0'))
  page.setDefaultTimeout(1800000)
  page.on('pageerror', (e) => console.error('page', e.message))
  await page.addInitScript((s) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(s)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { landscape, daylight, ...(season && { season }), camera: 'chase', weather, quality, cinematicAutodrive: false, autodriveMode: 'full' })
  const reflections = existsSync(memory) ? await Bun.file(memory).json() : {}
  await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: false, reflections })
  await page.addInitScript(() => {
    const w = window as any
    const list: any[] = (w.madePrograms = [])
    const state = (w.progState = { phase: 'before', frame: 0, clicked: false })
    let held: any
    Object.defineProperty(window, 'voyage', { configurable: true, get: () => held, set: (v) => {
      held = v
      const r = v.renderer
      const gl = r.getContext()
      const text = new Map<any, string>()
      const source = gl.shaderSource
      gl.shaderSource = (s: any, t: string) => { text.set(s, t); return source.call(gl, s, t) }
      let mat: any = null
      const get = r.properties.get.bind(r.properties)
      r.properties.get = (o: any) => { if (o?.isMaterial) mat = o; return get(o) }
      const seen = new Map<any, any>()
      w.programSeen = seen
      let object: any = null
      let drawing = false
      const add = (p: any, late: boolean) => {
        const users: string[] = []
        const look = (o: any) => { const m = [o.material, o.customDepthMaterial].flat(); if (mat && m.some((x: any) => x && (x === mat || Object.getPrototypeOf(mat) === x))) { let path = ''; for (let u = o, n = 0; u && n < 4; u = u.parent, n++) path += `<${u.name || u.type}`; users.push(path + (o.isSkinnedMesh ? ' skin' : o.isInstancedMesh ? ' inst' : o.isBatchedMesh ? ' batch' : '') + (o.visible ? '' : ' hidden')) } }
        if (!late) { v.scene.traverse(look); if (object) look(object) }
        const e = { key: p.cacheKey, name: p.name, type: p.type, matName: late ? '' : mat?.name ?? '', matType: late ? '' : mat?.type ?? '', vertex: text.get(p.vertexShader) ?? '', fragment: text.get(p.fragmentShader) ?? '', phase: state.phase, frame: state.frame, drawing, users: [...new Set(users)].slice(0, 6), target: r.getRenderTarget() ? (r.getRenderTarget() === (v.ultra ?? v.cinema)?.scene ? 'scene' : 'other') : 'canvas', stack: late ? '' : (new Error().stack ?? '').split('\n').slice(3, 18).map((l: string) => l.trim().split(' ')[1]).join('<'), draws: 0, firstDraw: -1, drawnBy: [] as string[], passes: [] as string[] }
        list.push(e); seen.set(p, e)
      }
      for (const p of r.info.programs) add(p, true)
      const push = r.info.programs.push
      r.info.programs.push = function (...p: any[]) { for (const x of p) add(x, false); return push.apply(this, p) }
      const own = new Map<any, any>()
      const use = gl.useProgram
      let bound: any = null
      gl.useProgram = (p: any) => { bound = p; return use.call(gl, p) }
      const native = r.renderBufferDirect
      r.renderBufferDirect = function (...a: any[]) {
        object = a[4]; drawing = true
        const before = r.info.render.calls
        const res = native.apply(this, a)
        drawing = false
        if (r.info.render.calls === before) { object = null; return res }
        let e = own.get(bound)
        if (!e) { const p = r.info.programs.find((x: any) => x.program === bound); if (p) { e = seen.get(p); own.set(bound, e) } }
        if (e) { e.draws++; if (e.firstDraw < 0) e.firstDraw = state.frame; if (e.drawnBy.length < 4) { let path = ''; for (let u = object, n = 0; u && n < 4; u = u.parent, n++) path += `<${u.name || u.type}`; if (!e.drawnBy.includes(path)) e.drawnBy.push(path) } const t = r.getRenderTarget(); const s = a[1] === null ? 'shadow' : t === (v.ultra ?? v.cinema)?.scene ? 'scene' : t === null ? 'canvas' : t === v.mirror?.target ? 'mirror' : 'post'; if (!e.passes.includes(s)) e.passes.push(s) }
        object = null
        return res
      }
      const render = v.render
      v.render = (t: number) => { if (state.phase === 'before') state.phase = 'after'; return render(t) }
    } })
  })
  await page.goto(`${server.url}#${landscape}-${value('seed', '42')}@0.0`)
  await page.evaluate(openFrameLab)
  const result = await page.evaluate(async ({ frames, swap }) => {
    const w = window as any
    const lab = w.frameLab
    lab.seed = 20240607
    document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
    await lab.pump()
    w.progState.phase = 'drive'
    w.voyage.setAssistance('full')
    for (let i = 0; i < frames; i++) { w.progState.frame++; if (swap && i === swap) w.voyage.setSettings({ ...w.voyage.settings, camera: 'cockpit' }); await lab.pump() }
    return { list: w.madePrograms, learned: lab.learned, errors: lab.errors, held: w.voyage.renderer.info.programs.length, ultra: !!w.voyage.ultra, cinema: !!w.voyage.cinema }
  }, { frames, swap })
  { const held = existsSync(memory) ? await Bun.file(memory).json().catch(() => ({})) : {}; const part = `${memory}.${process.pid}`; await Bun.write(part, JSON.stringify(Object.assign(held, result.learned))); renameSync(part, memory) }
  await context.close()
  await Bun.write(`${out}/${quality}-${one.replaceAll(':', '-')}.json`, JSON.stringify(result))
  const n = (f: (p: any) => boolean) => result.list.filter(f).length
  const size = (f: (p: any) => boolean) => (result.list.filter(f).reduce((a: number, p: any) => a + p.vertex.length + p.fragment.length, 0) / 1e6).toFixed(2)
  console.log(quality, one, 'before', n((p) => p.phase === 'before'), `${size((p) => p.phase === 'before')}MB`, 'after', n((p) => p.phase !== 'before'), `${size((p) => p.phase !== 'before')}MB`, 'made in a draw', n((p) => p.phase !== 'before' && p.drawing), 'before never drawn', n((p) => p.phase === 'before' && !p.draws), 'ultra', result.ultra, 'errors', result.errors.length, result.errors[0] ?? '')
}
await browser.close(); server.stop(true)
