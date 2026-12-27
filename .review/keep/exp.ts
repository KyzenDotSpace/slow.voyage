import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { productionFixture } from '../../tests/browser/fixture'
const [out = 'x', settingsText = '{}', statesText = 'clean', viewsText = 'chase,side,front', mode = 'all'] = process.argv.slice(2)
const settings = { landscape: 'highlands', quality: 'high', daylight: 'day', weather: 'clear', ...JSON.parse(settingsText) }
await mkdir(`.review/shots/${out}`, { recursive: true })
const f = productionFixture()
const b = await chromium.launch({ executablePath: browserExecutable(), headless: true })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('PE', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('CE', m.text().slice(0, 600)))
await p.addInitScript((s) => {
  localStorage.setItem('slow-voyage-quality-chosen', 'yes'); localStorage.setItem('slow-voyage-settings', JSON.stringify(s))
  const read = WebGL2RenderingContext.prototype.getParameter
  WebGL2RenderingContext.prototype.getParameter = function (n) { return n === 37446 ? 'Discrete graphics' : read.call(this, n) }
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 12 }); Object.defineProperty(navigator, 'deviceMemory', { value: 16 })
  let st = 7; Math.random = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296 }
}, settings)
const t0 = Date.now()
await p.goto(`${f.url}#`)
await p.waitForSelector('.intro.is-ready', { timeout: 200000 })
console.log('ready', Date.now() - t0)
await p.evaluate(() => { const v = (window as any).voyage; cancelAnimationFrame(v.frame); window.requestAnimationFrame = () => 0 })
await p.waitForTimeout(500)
await p.addScriptTag({ content: 'window.__name = (f) => f' })
const r = await p.evaluate(() => {
  const v = (window as any).voyage, R = v.renderer, S = v.scene, W = 1280, H = 720, g = v.car.group, out: string[] = []
  g.position.set(0,0,0); g.quaternion.set(0,0,0,1); g.updateMatrix(); S.updateMatrixWorld(true)
  let Shader: any = null; const hunt = (o: any, d: number) => { if (!o || typeof o !== 'object' || d > 2 || Shader) return; if (o.isShaderMaterial && !o.isRawShaderMaterial) { Shader = o.constructor; return } for (const k of Object.keys(o)) { try { hunt(o[k], d + 1) } catch {} } }; hunt(v.sky, 0); hunt(v.cinema, 0)
  S.traverse((o: any) => { if (o.isMesh || o.isPoints || o.isSprite) { let n = o; while (n && n !== g) n = n.parent; if (!n) o.layers.mask = 0 } }); for (const c of S.children) if (c !== g && !c.isLight) c.visible = false
  const T = v.cinema?.scene?.constructor ?? v.plain.target.constructor, target = new T(W, H, { type: 1016 }), cam = v.camera.clone(); cam.aspect = W / H; cam.fov = 45; cam.near = .1; cam.updateProjectionMatrix(); cam.layers.enable(0)
  R.shadowMap.autoUpdate = false; S.fog = null
  const views: any = { chase: [0.6, 1.9, 5.2], front: [-1.8, 1.4, -4.6], side: [5, 1.2, 0.3], high: [0, 2.4, 7.5] }
  const draw = () => { R.setRenderTarget(target); R.setClearColor(0, 0); R.clear(); R.render(S, cam) }
  const buf = new Uint16Array(W * H * 4), val = (b: number) => { const e = (b >> 10) & 31, m = b & 1023; return e === 0 ? 0 : Math.round((1 + m / 1024) * 2 ** (e - 15)) }
  for (const [name, at] of Object.entries<any>(views)) {
    cam.position.set(...at); cam.lookAt(0, .7, 0); cam.updateMatrixWorld()
    const seq: any[] = [], before = R.renderBufferDirect; R.renderBufferDirect = function (...a: any[]) { seq.push(a[4]); return before.apply(this, a) }; draw(); R.renderBufferDirect = before
    const all = [...new Set(seq)].filter((o) => o.isMesh), solid = all.filter((o) => !o.material.transparent), rest = all.filter((o) => o.material.transparent)
    const marker = new Shader({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'void main(){gl_FragColor=vec4(1.0);}', transparent: true, blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 201 })
    const label = (o: any) => (o.material.name || o.material.color.getHexString())
    const measure = (order: any[]) => { const masks = all.map((o) => o.layers.mask); for (const o of all) o.layers.mask = 0; R.setRenderTarget(target); R.setClearColor(0, 0); R.clear(); const auto = R.autoClear; R.autoClear = false; let last = 0; const rows: string[] = []; let cov = 0
      for (const o of order) { marker.side = o.material.side; marker.depthWrite = o.material.depthWrite; o.layers.mask = 1; S.overrideMaterial = marker; R.setRenderTarget(target); R.render(S, cam); S.overrideMaterial = null; o.layers.mask = 0; R.readRenderTargetPixels(target, 0, 0, W, H, buf); let sum = 0; cov = 0; for (let i = 0; i < buf.length; i += 4) if (buf[i]) { sum += val(buf[i]!); cov++ } rows.push(label(o) + ':' + (sum - last)); last = sum }
      R.autoClear = auto; all.forEach((o, i) => { o.layers.mask = masks[i] }); return { last, cov, rows } }
    const now = measure(solid), back = measure([...solid].reverse())
    const rank = (o: any) => { const n = o.material; return n === v.car.body ? 0 : /tyre/.test(n.name) ? 2 : /interior/.test(n.name) ? 9 : 5 }
    const best = measure([...solid].sort((a, b) => rank(a) - rank(b)))
    out.push(name + ' now ' + now.last + ' reversed ' + back.last + ' paintfirst ' + best.last + ' covered ' + now.cov); out.push('   now ' + now.rows.join(' ')); out.push('   pf  ' + best.rows.join(' '))
    out.push('   transparent ' + rest.map((o) => label(o) + ' op' + o.material.opacity).join(' '))
    const paint = all.filter((o) => o.material === v.car.body); const masks = all.map((o) => o.layers.mask); for (const o of all) o.layers.mask = 0; for (const o of paint) o.layers.mask = 1
    const one = new Uint16Array(4), med = () => { const ts: number[] = []; for (let i = 0; i < 9; i++) { const a = performance.now(); draw(); R.readRenderTargetPixels(target, 0, 0, 1, 1, one); ts.push(performance.now() - a) } return ts.sort((a, b) => a - b)[3]!.toFixed(1) }
    const u = R.properties.get(v.car.body).uniforms; const ripple = u.paintRipple.value.clone()
    if (u.skylineStrength) u.skylineStrength.value = 0
    const full = med(); u.paintRipple.value.set(0, 0.0001); const nopeel = med(); u.paintRipple.value.copy(ripple)
    const f = u.paintFlakes.value; u.paintFlakes.value = 1; const flakes = med(); u.paintFlakes.value = f
    const far = cam.position.clone(); cam.position.multiplyScalar(40); cam.updateMatrixWorld(); const vertex = med(); cam.position.copy(far); cam.updateMatrixWorld()
    out.push('   paint ms full ' + full + ' nopeel ' + nopeel + ' flakes ' + flakes + ' vertices only ' + vertex); all.forEach((o, i) => { o.layers.mask = masks[i] })
  }
  let cast = 0, castDraws = 0; g.traverseVisible((o: any) => { if (o.isMesh && o.castShadow) { castDraws++; cast += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 } }); out.push('shadow draws ' + castDraws + ' tris ' + cast)
  g.traverseVisible((o: any) => { if (o.isMesh && o.castShadow) out.push('  casts ' + (o.name || o.type) + ' ' + (o.material.name || 'paint') + ' ' + Math.round((o.geometry.index?.count ?? 0) / 3)) })
  const lights: string[] = []; S.traverse((o: any) => { if (o.isLight) lights.push(o.type + ' ' + o.visible + ' ' + o.intensity.toFixed(2)) }); out.push(lights.join(', '))
  out.push('env ' + (v.car.body.envMap?.mapping) + ' quality ' + v.settings.quality + ' scale ' + v.quality.scale + ' cookie ' + v.liveMirror)
  return out.join('\n') })
console.log(r)
await b.close(); f.stop()
