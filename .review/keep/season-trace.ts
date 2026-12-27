import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
const [root = 'two', landscape = 'forest', daylight = 'day', start = 'summer', steps = 'winter,summer', name = 'x', weather = 'clear'] = process.argv.slice(2)
const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', avif: 'image/avif', webp: 'image/webp', woff2: 'font/woff2', glb: 'model/gltf-binary', wasm: 'application/wasm' }
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
  const path = decodeURIComponent(new URL(request.url).pathname); const f = path.endsWith('/') ? `${path}index.html` : path
  const file = Bun.file(`.review/b/${root}${f}`); if (!(await file.exists())) return new Response('missing', { status: 404 })
  return new Response(file, { headers: { 'content-type': types[f.split('.').pop() ?? ''] ?? 'application/octet-stream' } }) } })
const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-gpu-program-cache', '--disable-gpu-shader-disk-cache'] })
const page = await (await browser.newContext({ viewport: { width: 400, height: 232 }, serviceWorkers: 'block' })).newPage()
page.setDefaultTimeout(200000)
page.on('pageerror', (e) => console.error('page', e.message))
await page.addInitScript((settings) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(settings)); localStorage.setItem('slow-voyage-quality-chosen', 'yes'); (window as any).__name = (v: unknown) => v
  const w = window as any; const P = WebGL2RenderingContext.prototype as any
  const log = (w.log = { frame: 0, links: [] as any[], frames: [] as any[], blocked: 0 })
  const sources = new WeakMap<any, string>(); const held = new WeakMap<any, any>()
  const parameter = P.getParameter; P.getParameter = function (n: number) { return n === 0x9246 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' : parameter.call(this, n) }
  const source = P.shaderSource; P.shaderSource = function (s: any, t: string) { sources.set(s, t); return source.call(this, s, t) }
  const attach = P.attachShader; const parts = new WeakMap<any, string>()
  P.attachShader = function (p: any, s: any) { const t = sources.get(s) ?? ''; parts.set(p, (parts.get(p) ?? '') + t); return attach.call(this, p, s) }
  const kind = (t: string) => /roadConditionMap/.test(t) ? 'road' : /markDrift|markPosition/.test(t) ? 'marking' : /fieldPosition/.test(t) ? (!/fieldWideFace/.test(t) ? 'far ground' : /define FIELD_OPEN/.test(t) ? 'open ground' : 'corridor') : 'other'
  const link = P.linkProgram; P.linkProgram = function (p: any) { const e = { kind: kind(parts.get(p) ?? ''), at: performance.now(), frame: log.frame, first: -1, early: false, wait: 0, drawn: -1 }; held.set(p, e); log.links.push(e); return link.call(this, p) }
  const pp = P.getProgramParameter
  const ask = (gl: any, p: any, run: () => any) => { const e = held.get(p); if (!e || e.first >= 0) return run(); const ready = pp.call(gl, p, 0x91b1); const t = performance.now(); const out = run(); e.first = log.frame; e.early = !!w.inside && w.painted && !w.voyage?.compiling; e.said = String(ready); e.asked = performance.now(); e.held = !!w.voyage?.compiling; e.who = (new Error().stack ?? '').split('\n').slice(2, 9).map((x: string) => x.trim().split(' ')[1]).join('<'); e.wait = performance.now() - t; log.blocked += e.wait; return out }
  P.getProgramParameter = function (p: any, n: number) { return n === 0x91b1 ? pp.call(this, p, n) : ask(this, p, () => pp.call(this, p, n)) }
  const info = P.getProgramInfoLog; P.getProgramInfoLog = function (p: any) { return ask(this, p, () => info.call(this, p)) }
  const use = P.useProgram; P.useProgram = function (p: any) { const e = p && held.get(p); if (e && e.drawn < 0) e.drawn = log.frame; return use.call(this, p) }
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (run) => raf((t) => { const s = performance.now(); log.blocked = 0; w.inside = true; run(t); w.inside = false; const v = w.voyage; if (v?.terrain) { const veil = document.querySelector('.scene-veil'); log.frames.push({ n: log.frame++, at: s, took: performance.now() - s, blocked: log.blocked, compiling: !!v.compiling, tiles: v.terrain.tiles?.size, veil: veil ? Number(getComputedStyle(veil).opacity) : 0, calls: v.renderer.info.render.frame }) } })
}, { landscape, daylight, season: start, weather, camera: 'chase', quality: 'high', cinematicAutodrive: false, autodriveMode: 'full' })
const began = performance.now()
await page.goto(`${server.url}#${landscape}-42@2.000`)
await page.waitForFunction(() => { const b = document.querySelector<HTMLButtonElement>('.intro .primary-button'); return b && !b.disabled && (window as any).voyage?.rendered }, null, { timeout: 200000, polling: 200 })
await page.evaluate(() => { document.querySelector<HTMLButtonElement>('.intro .primary-button')!.click(); const v = (window as any).voyage; v.setAssistance('full'); v.easeQuality = () => {}; if (v.quality?.step) v.quality.step = () => null })
const quiet = async (from: number, least: number) => { for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); const [n, busy] = await page.evaluate(() => { const v = (window as any).voyage; return [(window as any).log.frame, !!v.compiling || v.crossfade.active] }) as [number, boolean]; if (n - from >= least && !busy) break } await page.waitForTimeout(4000) }
await quiet(0, 12)
const sum = (o: any[]) => { const by: any = {}; for (const l of o) { const r = (by[l.kind] ??= { built: 0, early: 0, wait: 0 }); r.built++; if (l.early) { r.early++; r.wait += l.wait } } return Object.entries(by).map(([k, r]: any) => `${k} ${r.built} (finished while drawing ${r.early}, ${Math.round(r.wait)} ms)`).join(', ') || 'none' }
const report = async (title: string, from: number, at: number) => {
  const l = await page.evaluate(() => (window as any).log); let shown = -1; const frames = l.frames.filter((f: any) => { const real = f.took > 1.5 || f.calls !== shown; shown = f.calls; return f.n >= from && real }); const links = l.links.filter((x: any) => x.at >= at)
  const long = frames.reduce((a: any, b: any) => (b.took > a.took ? b : a), frames[0]); const others = frames.map((f: any) => f.took).sort((a: number, b: number) => a - b)
  const speed = await page.evaluate(() => Math.round((window as any).voyage.physics.speed * 3.6)); console.log(`${title}, ${speed} km/h, ${frames.length} frames\n  programs: ${sum(links)}\n  built at ms after the change: ${links.length ? Math.round(Math.min(...links.map((x: any) => x.at - at))) + ' to ' + Math.round(Math.max(...links.map((x: any) => x.at - at))) : '-'}; first drawn in frames ${[...new Set(links.filter((x: any) => x.kind !== 'other' && x.drawn >= 0).map((x: any) => x.drawn - from))].join(' ')}\n  longest frame ${Math.round(long.took)} ms (frame ${long.n - from}, ${Math.round(long.blocked)} blocked on links), median ${Math.round(others[others.length >> 1])}, held ${(() => { const h = l.frames.filter((f: any) => f.n >= from && f.compiling); return h.length ? Math.round(h.at(-1).at - h[0].at) : 0 })()} ms, longest gap ${Math.round(Math.max(...l.frames.filter((f: any) => f.n >= from).map((f: any, i: number, a: any[]) => (i ? f.at - a[i - 1].at : 0))))} ms, fewest tiles once uncovered ${Math.min(...frames.filter((f: any) => f.veil < 0.99).map((f: any) => f.tiles))}`)
}
await report(`${root} ${landscape} ${daylight} start in ${start}`, 0, 0)
for (const step of steps.split(',')) {
  const change: any = /summer|autumn|winter/.test(step) ? { season: step } : { landscape: step }
  const [from, at] = await page.evaluate((change) => { const w = window as any; w.painted = true; w.tasks = []; new PerformanceObserver((list) => { for (const t of list.getEntries()) w.tasks.push([Math.round(t.startTime), Math.round(t.duration)]) }).observe({ entryTypes: ['longtask'] }); const at = performance.now(); w.voyage.setSettings({ ...w.voyage.settings, ...change }); return [w.log.frame, at] }, change) as [number, number]
  for (let shot = 0; shot < 3; shot++) {  await page.waitForTimeout(500) }
  await quiet(from, 12)
  await page.screenshot({ path: `.review/shots/s-${name}-${step}-5.png` })
  await report(`${root} ${landscape} ${daylight} to ${step}`, from, at)
}
console.log(`took ${Math.round((performance.now() - began) / 1000)} s`)
if (process.env.TRACE) { const l = await page.evaluate(() => (window as any).log); const fr = l.frames; console.log('change at', Math.round(fr.find((f: any) => f.compiling)?.at ?? 0), 'main thread tasks over 200 ms', JSON.stringify(await page.evaluate(() => (window as any).tasks.filter((t: any) => t[1] > 200)))); for (let i = 1; i < fr.length; i++) if (fr[i].at - fr[i-1].at > 400) console.log('gap', Math.round(fr[i-1].at), 'to', Math.round(fr[i].at), 'frame', fr[i].n, 'took before', Math.round(fr[i-1].took), 'held', fr[i-1].compiling, 'veil', fr[i].veil); for (const e of l.links.slice(-70)) console.log(e.kind, 'link', Math.round(e.at), 'asked', Math.round((e.asked ?? 0) - e.at), 'said', e.said, 'wait', Math.round(e.wait), 'held', e.held, 'drawn', e.drawn, e.who) }
await browser.close(); server.stop(true)
