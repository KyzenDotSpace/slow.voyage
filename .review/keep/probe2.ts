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
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage()
page.setDefaultTimeout(1800000)
page.on('pageerror', (e) => console.error('page', e.message))
await page.addInitScript((s) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(s)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { landscape, daylight, ...(value('season', '') && { season: value('season', '') }), camera: value('camera', 'chase'), weather, quality, cinematicAutodrive: false, autodriveMode: 'full' })
const reflections = existsSync(memory) ? await Bun.file(memory).json() : {}
await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: true, reflections })
await page.goto(`${server.url}#${landscape}-${value('seed', '42')}@0.0`)
await page.evaluate(openFrameLab)

const out = value('out', '.review/shots')
const result = await page.evaluate(async ({ frames, wants, slam, start }) => {
  const lab = (window as any).frameLab
  const voyage = (window as any).voyage
  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  voyage.setAssistance('full')
  const draw = voyage.drawScene
  const shots: any[] = []
  const bands: Record<string, [number, number]> = { close: [6, 13], near: [18, 28], mid: [45, 70], far: [120, 200], distant: [245, 340], folknear: [6, 25], folkmid: [66, 110], folkfar: [130, 220] }
  const left = new Set<string>(wants)
  voyage.drawScene = () => {}
  for (let i = 0; i < frames && left.size; i++) {
    await lab.pump()
    const t = voyage.traffic
    if (!t?.batch || i < start) continue
    const eye = voyage.camera.position
    const way = voyage.camera.getWorldDirection(eye.clone())
    const all = [...t.cars.map((c: any) => ({ c, x: c.x, y: c.y, z: -c.along })), ...t.parked.map((c: any) => ({ c, x: c.x, y: c.y, z: -c.s }))]
    const at = all.map((o) => { const d = eye.clone().set(o.x - eye.x, o.y - eye.y, o.z - eye.z); const far = d.length(); return { ...o, far, cos: d.dot(way) / far } }).filter((o) => o.cos > 0.85)
    const folk = [...voyage.cast.actors.values()].flat().filter((a: any) => a.root.visible && a.member).map((a: any) => { const d = a.root.position.clone().sub(eye); const far = d.length(); return { c: a, far, cos: d.dot(way) / far } }).filter((o: any) => o.cos > 0.9)
    for (const name of left) {
      const [from, to] = bands[name] as [number, number]
      const hit: any = (name.startsWith('folk') ? folk : at).find((o) => o.far > from && o.far < to)
      if (!hit) continue
      left.delete(name)
      if (slam && hit.c.stall !== undefined) hit.c.stall = 4
      voyage.drawScene = draw
      for (let k = 0; k < 3; k++) await lab.pump()
      const B = voyage.traffic.batch; const ids: any[] = []; for (let k = 0; k < B.instanceCount; k++) if (B.getVisibleAt(k)) { const T = (voyage.camera.matrix.clone()); B.getMatrixAt(k, T); ids.push({ k, g: B.getGeometryIdAt(k), at: [12, 13, 14].map((q) => +T.elements[q].toFixed(2)) }) }
      const gl = voyage.renderer.getContext(); const props = voyage.renderer.properties; const readTex = (tex: any, x: number, y: number, w: number, int: boolean) => { const fb = gl.createFramebuffer(); const old = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, props.get(tex).__webglTexture, 0); const out = int ? new Uint32Array(w * 4) : new Float32Array(w * 4); gl.readPixels(x, y, w, 1, int ? gl.RGBA_INTEGER : gl.RGBA, int ? gl.UNSIGNED_INT : gl.FLOAT, out); gl.bindFramebuffer(gl.FRAMEBUFFER, old); return [...out].map((v) => +v.toFixed(2)) }
      const M = B._matricesTexture, C = B._colorsTexture, I = B._indirectTexture; const gpu = ids.map(({ k }) => { const p = k * 4; return { k, m: readTex(M, p % M.image.width, Math.floor(p / M.image.width), 4, false).slice(12, 15), c: readTex(C, k % C.image.width, Math.floor(k / C.image.width), 1, false), cc: [...C.image.data.slice(k * 4, k * 4 + 4)] } })
      const info = { ids, gpu, indirect: readTex(I, 0, 0, Math.min(6, I.image.width), true).filter((_, q) => q % 4 === 0), cpu: [...I.image.data.slice(0, 6)], counts: [...B._multiDrawCounts.slice(0, 6)], starts: [...B._multiDrawStarts.slice(0, 6)], n: B._multiDrawCount, vis: B.visible, gvis: voyage.traffic.group.visible, eye: voyage.camera.position.toArray(), car: voyage.traffic.cars.map((c: any) => ({ x: c.x, y: c.y, along: c.along, detail: c.detail, fade: c.fade, seen: c.seen })) }
      shots.push({ info, cast: [...voyage.cast.actors.entries()].flatMap(([t, pool]: any) => pool.map((a: any, row: number) => ({ t: t.scene.name + t.order, row, vis: a.root.visible, step: a.step, member: !!a.member, shaded: a.shaded, stale: a.stale, d: +a.root.position.distanceTo(voyage.camera.position).toFixed(1), x: +a.root.position.x.toFixed(1), z: +a.root.position.z.toFixed(1) }))).filter((o: any) => o.vis), crowd: voyage.cast.crowded?.flatMap((g: any) => g.children.filter((m: any) => m.visible).map((m: any) => [m.name, m.layers.mask, m.geometry.instanceCount, m.geometry.index?.count, [...m.geometry.attributes.castSeat.array.slice(0, m.geometry.instanceCount)].join(','), m.position.toArray().map((v: number) => +v.toFixed(1)).join(',')])), cars: voyage.traffic.cars.map((c: any) => [c.x, c.y, -c.along, c.detail?.lod ?? c.lod]), name, i, far: hit.far, s: voyage.physics.s, url: voyage.renderer.domElement.toDataURL('image/png') })
      {
        const canvas = voyage.renderer.domElement
        const g2 = voyage.renderer.getContext(); const look = async () => { draw.call(voyage); g2.bindFramebuffer(g2.FRAMEBUFFER, null); const out = new Uint8Array(40 * 30 * 4); g2.readPixels(575, canvas.height - 250, 40, 30, g2.RGBA, g2.UNSIGNED_BYTE, out); voyage.renderer.resetState?.(); return out }
        const gap = (a: any, b: any) => { let n = 0; for (let q = 0; q < a.length; q++) n += Math.abs(a[q] - b[q]); return n }
        await look(); const first = await look(); const list: any[] = [['again', gap(first, await look())]]
        const each = [...voyage.scene.children, ...voyage.traffic.group.children, ...voyage.life.group.children, ...voyage.cast.group.children]
        for (const o of each) { if (!o.visible) continue; const put = Object.getOwnPropertyDescriptor(o, 'visible'); Object.defineProperty(o, 'visible', { get: () => false, set: () => {}, configurable: true }); const d = gap(first, await look()); Object.defineProperty(o, 'visible', { value: true, writable: true, enumerable: true, configurable: true }); if (d > 300) list.push([o.name || o.type, o.parent?.name || o.parent?.type, o.material?.type, o.count, d]) }
        shots[shots.length - 1].list = list
      }
      voyage.drawScene = () => {}
      break
    }
  }
  return { shots, errors: lab.errors, ultra: !!voyage.ultra }
}, { frames, start: Number(value('start', '200')), wants: value('want', 'close,near,mid').split(','), slam: flags.includes('--slam') })
await browser.close(); server.stop(true)
for (const { name, i, far, s, url, cast, crowd, cars } of result.shots as any[]) { console.log('LIST', JSON.stringify((result.shots.find((q: any) => q.name === name) as any).list)); console.log(name, JSON.stringify((result.shots.find((q: any) => q.name === name) as any).info)); for (const o of cast) console.log(JSON.stringify(o)); console.log(JSON.stringify(crowd), JSON.stringify(cars)); await Bun.write(`${out}/${landscape}${value('season', '')}-${daylight}-${weather}-${name}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(out, landscape, daylight, weather, name, 'frame', i, 'distance', far.toFixed(1), 's', s.toFixed(1), 'ultra', result.ultra) }
if (result.errors.length) console.log(result.errors.slice(0, 3))
process.exit(0)
