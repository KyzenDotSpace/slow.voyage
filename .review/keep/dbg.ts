import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { installFrameLab, openFrameLab } from '../../scripts/frame-cpu-page'
import { existsSync } from 'node:fs'
const flags = process.argv.slice(2)
const value = (name: string, fallback: string) => flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const root = value('root', 'dist/client')
const landscape = value('landscape', 'forest')
const daylight = value('daylight', 'day')
const weather = value('weather', 'clear')
const warm = Number(value('warm', '600'))
const frames = Number(value('frames', '1200'))
const quality = value('quality', 'ultra')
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
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' })).newPage()
page.setDefaultTimeout(1800000)
page.on('pageerror', (e) => console.error('page', e.message))
await page.addInitScript((s) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(s)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { landscape, daylight, ...(value('season', '') && { season: value('season', '') }), camera: 'chase', weather, quality, cinematicAutodrive: false, autodriveMode: 'full' })
const reflections = existsSync(memory) ? await Bun.file(memory).json() : {}
await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: false, reflections })
await page.goto(`${server.url}#${landscape}-${value('seed', '42')}@0.0`)
page.on('console', (m) => console.log('con', m.text().slice(0,200))); page.on('requestfailed', (r) => console.log('failed', r.url())); page.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()) }); for (let k = 0; k < 9; k++) { console.log(await page.evaluate(async () => { const w = window as any; const t = w.frameLab.realNow(); let n = 0; while (w.frameLab.realNow() - t < 6000) { await w.frameLab.pump(); await w.frameLab.rest(); n++ } return [n, !!w.voyage, w.voyage?.rendered, document.querySelector('.intro')?.className, document.querySelector('.loading-cover')?.textContent, w.voyage?.renderer?.info?.programs?.length, Object.keys(w.frameLab.learned ?? {}).length, w.frameLab.errors.slice(0, 2).join('|').slice(0, 300)].join(' ; ') })) } process.exit(0)
const result = await page.evaluate(async ({ warm, frames }) => {
  const lab = (window as any).frameLab
  const voyage = (window as any).voyage
  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  voyage.setAssistance('full')
  for (let i = 0; i < warm; i++) await lab.pump()
  const renderer = voyage.renderer
  const gl = renderer.getContext()
  let owner = 'none'
  let pass = 'none'
  let drawn = 0
  let on = false
  const table: Record<string, any> = {}
  const add = (kind: string, bytes: number, broke: boolean) => {
    if (!on) return
    const key = `${pass} | ${owner} | ${kind}`
    const e = (table[key] ??= { count: 0, bytes: 0, breaks: 0 })
    e.count++; e.bytes += bytes; if (broke) e.breaks++
  }
  let pending = false
  const watch: string[] = []; (window as any).watched = watch
  const cond = voyage.terrain?.roadSurface?.condition; let v0 = cond?.version; const totals = { breaks: 0, passes: 0, draws: 0, subs: 0, bytes: 0, scene: 0, shadow: 0, traffic: { frames: 0, draws: 0, subs: 0, tris: 0, shadowSubs: 0, shadowTris: 0 }, cast: { draws: 0, tris: 0 } } as any
  const wrap = (target: any, name: string, before: (v: any[]) => void) => { const native = target[name]; if (typeof native !== 'function') return; target[name] = (...v: any[]) => { before(v); return native.apply(target, v) } }
  let shadowing = false
  wrap(gl, 'bindFramebuffer', ([, f]) => { if (on) totals.passes++; drawn = 0; pending = false })
  const name = () => { const t = renderer.getRenderTarget(); pass = shadowing ? 'shadow' : t === (voyage.ultra ?? voyage.cinema)?.scene ? 'scene' : t && t === voyage.mirror?.target ? 'mirror' : 'post' }
  const known = new Map<any, string>()
  const find = (data: any) => {
    if (!on || !data || typeof data !== 'object' || owner !== 'none') return ''
    if (known.has(data)) return known.get(data)
    let found = 'lost'
    voyage.scene.traverse((o: any) => {
      const list = { ...(o.geometry?.attributes ?? {}), index: o.geometry?.index, matrix: o.instanceMatrix, colour: o.instanceColor }
      for (const [k, a] of Object.entries<any>(list)) if ((a?.array ?? a?.data?.array) === data) { let path = ''; for (let u = o; u; u = u.parent) path += `<${u.name || u.type}`; found = `${k} mask${o.layers.mask} ${path}` }
    })
    known.set(data, found)
    return found
  }
  const upload = (kind: string, bytes: number) => {
    name()
    const broke = drawn > 0 && !pending
    if (on) { totals.bytes += bytes; if (broke) { totals.breaks++; totals[pass] = (totals[pass] ?? 0) + 1 } }
    if (broke) pending = true
    add(kind, bytes, broke)
  }
  const size = (d: any, from: any, len: any) => typeof d === 'number' ? 0 : len ? len * d.BYTES_PER_ELEMENT : d?.byteLength ?? 0
  wrap(gl, 'bufferData', ([, d, , a, b]) => { if (typeof d !== 'number') upload(`buffer ${find(d)}`, size(d, a, b)) })
  wrap(gl, 'bufferSubData', ([, , d, a, b]) => upload(`buffer ${find(d)}`, size(d, a, b)))
  wrap(gl, 'texSubImage2D', (v) => { const d = v[v.length - 1]; const px = v.length === 9 ? v[4] * v[5] : 0; const bpp = d?.constructor?.name === 'Float32Array' ? 16 : 4; upload(`texture ${v[4]}x${v[5]} ${on && v[4] !== v[5] ? (new Error().stack ?? '').split('\n').slice(5, 9).map((l) => l.trim().split(' ')[1]).join('<') : ''}`, px * bpp) })
  const multi = gl.getExtension('WEBGL_multi_draw')
  const draw = (subs: number) => { name(); drawn++; pending = false; if (on) { totals.draws++; totals.subs += subs; const k = `${pass} ${owner}`; (totals.by ??= {})[k] = (totals.by[k] ?? 0) + subs } }
  for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(gl, n, (v) => { draw(1); if (!on) return; const corners = n === 'drawElements' ? v[1] : n === 'drawArrays' ? v[2] : n === 'drawElementsInstanced' ? v[1] * v[4] : v[2] * v[3]; totals.tris = (totals.tris ?? 0) + corners / 3; if (owner === 'cast') { const k = `tris ${pass}`; totals.cast[k] = (totals.cast[k] ?? 0) + corners / 3 } if (owner.startsWith('traffic ')) { const k = `${pass} ${owner}`; (totals.extra ??= {})[k] = ((totals.extra ??= {})[k] ?? 0) + 1 } })
  wrap(multi, 'multiDrawElementsWEBGL', (v) => { const n = v[6]; if (on) { let all = 0; for (let i = 0; i < n; i++) all += v[1][i]; totals.tris = (totals.tris ?? 0) + all / 3 } let live = 0; for (let i = 0; i < n; i++) if (v[1][i]) live++; draw(live); if (on && owner === 'traffic') { const t = totals.traffic; let c = 0; for (let i = 0; i < n; i++) c += v[1][i]; if (pass === 'shadow') { t.shadowSubs += live; t.shadowTris += c / 3 } else if (pass === 'scene') { t.draws++; t.subs += live; t.tris += c / 3 } } })
  wrap(multi, 'multiDrawArraysWEBGL', (v) => { let live = 0; for (let i = 0; i < v[5]; i++) if (v[3][i]) live++; draw(live) })
  const native = renderer.renderBufferDirect
  renderer.renderBufferDirect = function (...v: any[]) {
    const o = v[4]
    let up = o, cast = false
    while (up) { if (up === voyage.cast?.group) cast = true; up = up.parent }
    owner = o === voyage.traffic?.batch ? 'traffic' : o.parent === voyage.traffic?.group ? `traffic ${o.type}` : cast ? 'cast' : o.name || `${o.type} ${v[3].name || v[3].type}`
    name(); if (on && cast) { if (pass === 'scene') totals.cast.draws++; if (pass === 'shadow') totals.cast.shadow = (totals.cast.shadow ?? 0) + 1 }
    const r = native.apply(this, v)
    owner = 'none'
    return r
  }
  const sm = renderer.shadowMap.render
  renderer.shadowMap.render = function (...v: any[]) { shadowing = true; const r = sm.apply(this, v); shadowing = false; return r }
  on = true
  const cars: number[] = []
  for (let i = 0; i < frames; i++) { drawn = 0; await lab.pump(); if (cond && cond.version !== v0) { watch.push(`${i}:v${cond.version} r${cond.updateRanges.length}`); v0 = cond.version } cars.push(voyage.traffic?.cars.length ?? -1) }
  on = false
  const listed = voyage.traffic?.shapes.map((s: any) => s.parts.map((p: number) => { const r = voyage.traffic.batch.getGeometryRangeAt(p); return [r.vertexCount, r.indexCount / 3] }))
  return { watch: watch.slice(0, 20), condSize: cond && [cond.image.width, cond.image.height], totals, table, frames, s: voyage.physics.s, cars: cars.reduce((a, b) => a + b, 0) / frames, parked: voyage.traffic?.parked.length, listed, learned: lab.learned, errors: lab.errors, pipeline: !!voyage.ultra, vertices: voyage.traffic?.batch?.geometry.attributes.position.count, programs: renderer.info.programs.length }
}, { warm, frames })
await Bun.write(memory, JSON.stringify(Object.assign(reflections, result.learned)))
await browser.close(); server.stop(true)
const { totals, table } = result
console.log(result.watch.join(' '), result.condSize)
console.log(root, landscape, daylight, weather, 's', result.s.toFixed(1), 'cars', result.cars, 'parked', result.parked, 'ultra', result.pipeline, 'vertices', result.vertices, 'programs', result.programs)
const per = (n: number) => (n / frames).toFixed(2)
console.log(`per frame: draws ${per(totals.draws)} subs ${per(totals.subs)} passes ${per(totals.passes)} KB ${per(totals.bytes / 1024)} breaks ${per(totals.breaks)} (shadow ${per(totals.shadow)}, scene ${per(totals.scene)}, mirror ${per(totals.mirror ?? 0)}, post ${per(totals.post ?? 0)})`)
const t = totals.traffic
console.log(`traffic: draws ${per(t.draws)} subs ${per(t.subs)} tris ${per(t.tris)} shadow subs ${per(t.shadowSubs)} tris ${per(t.shadowTris)}; cast draws ${per(totals.cast.draws)} shadow ${per(totals.cast.shadow ?? 0)}`)
console.log('all tris', per(totals.tris), 'cast', Object.entries(totals.cast).map(([k, v]: any) => `${k} ${per(v)}`).join(', '), '| extra', Object.entries(totals.extra ?? {}).map(([k, v]: any) => `${k} ${per(v)}`).join(', '))
for (const [k, e] of Object.entries(table).sort((a: any, b: any) => b[1].breaks - a[1].breaks || b[1].bytes - a[1].bytes).slice(0, Number(value('top', '40')))) console.log(per((e as any).breaks).padStart(6), per((e as any).count).padStart(7), per((e as any).bytes / 1024).padStart(9), k)
if (flags.includes('--by')) await Bun.write(value('byout', '/dev/stdout'), JSON.stringify(totals.by, null, 1))
if (flags.includes('--parts')) console.log(JSON.stringify(result.listed))
if (result.errors.length) console.log([...new Set(result.errors)].slice(0, 4))
process.exit(0)
