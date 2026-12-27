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
for (const state of statesText.split(',')) for (const view of viewsText.split(',')) {
  const r = await p.evaluate(({ state, view, mode }) => {
    const v = (window as any).voyage, R = v.renderer, S = v.scene, gl = R.getContext()
    const W = 1280, H = 720
    const car = v.car, g = car.group
    const V3 = v.camera.position.constructor
    g.position.set(0, 0, 0); g.quaternion.set(0, 0, 0, 1); g.scale.setScalar(1)
    for (const w of car.wheels) w.rotation.x = 0.3
    car.setExteriorVisible(view !== 'cockpit')
    if (view === 'cockpit') v.workshop.seat(true)
    const T = v.cinema?.scene?.constructor ?? v.plain.target.constructor
    const target = ((window as any).carTarget ??= new T(W, H, { samples: 0, type: 1016 }))
    const cam = ((window as any).carCam ??= v.camera.clone()); cam.fov = view === 'cockpit' ? 70 : 45; cam.aspect = W / H; cam.near = 0.1; cam.updateProjectionMatrix()
    const L = v.settings.vehicle === 'bus' ? 2.6 : 1
    if (view === 'chase') { cam.position.set(0.6, 1.9 * L ** 0.5, 5.2 * L); cam.lookAt(0, 0.75 * L, 0) }
    if (view === 'far') { cam.position.set(0, 2.4, 7.5 * L); cam.lookAt(0, 1, 0) }
    if (view === 'side') { cam.position.set(5 * L, 1.2, 0.3); cam.lookAt(0, 0.7 * L, 0) }
    if (view === 'front') { cam.position.set(-1.8, 1.4 * L ** 0.5, -4.6 * L); cam.lookAt(0, 0.7 * L, 0) }
    if (view === 'cockpit') { cam.position.set(-0.36, 1.12, 0.3); cam.lookAt(-0.2, 0.95, -1.5) }
    cam.updateMatrixWorld()
    const seen: any[] = []
    for (const c of S.children) { seen.push([c, c.visible]); if (c !== g && !c.isLight) c.visible = false }
    const fog = S.fog; S.fog = null
    v.sun.position.set(30, 60, 20); v.sun.target.position.set(0, 0, 0); v.sun.updateMatrixWorld(); v.sun.target.updateMatrixWorld()
    v.sun.intensity = v.settings.daylight === 'night' ? 0.25 : 3.2; v.ambient.intensity = v.settings.daylight === 'night' ? 0.2 : 1.1
    const live = state.includes('live')
    car.body.envMapIntensity = live ? 1.18 : 0.42
    const grime = v.workshop.grime
    const st = state
    grime.layers.value.set(0, 0, 0, 0); grime.soak.value = 0; grime.wet.value = 0
    if (st.includes('film')) grime.layers.value.set(0.12, 0, 0, 0)
    if (st.includes('trace')) grime.layers.value.set(0.014, 0.0015, 0, 0)
    if (st.includes('dusty')) grime.layers.value.set(0.6, 0.3, 0, 0)
    if (st.includes('muddy')) grime.layers.value.set(0.5, 0.6, 0.5, 0.2)
    if (st.includes('soaked')) grime.soak.value = 0.8
    for (const k of ['paint', 'foam', 'rinse', 'dry']) grime.cover.fill(k, 0)
    if (st.includes('washed')) { grime.layers.value.set(0.5, 0.3, 0.2, 0.1); grime.wet.value = 0.7; grime.stamp('foam', -0.8, 0.8, -0.6, 0.6, false); grime.stamp('foam', 0.1, 1.2, 1, 0.8, true); grime.stamp('rinse', -0.8, 0.7, 1, 0.5, false) }
    if (st.includes('rain')) grime.rain.value = 0.8
    if (st.includes('painted')) { grime.paintNext.value.set(0.05, 0.2, 0.6); grime.stamp('paint', -0.8, 0.8, -0.3, 0.7, false); grime.stamp('paint', 0, 1, 0.8, 0.7, true) }
    g.updateMatrix(); S.updateMatrixWorld(true)
    S.traverse((o: any) => { if (o.isMesh || o.isPoints || o.isSprite) { let n = o; while (n && n !== g) n = n.parent; if (!n) { o.userData.oldMask ??= o.layers.mask; o.layers.mask = 0 } } })
    const uniformsOf = (m: any) => R.properties.get(m)?.uniforms
    const draw = () => { R.setRenderTarget(target); R.setClearColor(0x445566, 1); R.clear(); R.render(S, cam); R.setRenderTarget(null) }
    const keepS = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.toneMapping = 0
    draw()
    const strength = uniformsOf(car.body)?.skylineStrength
    if (strength) strength.value = live ? 0 : 0.38
    R.info.reset?.(); draw()
    const hx = new Uint16Array(W * H * 4); R.readRenderTargetPixels(target, 0, 0, W, H, hx)
    const lut = ((window as any).lut ??= (() => { const l = new Uint8Array(65536); for (let b = 0; b < 65536; b++) { const e = (b >> 10) & 31, m = b & 1023; let x = b >> 15 ? 0 : e === 0 ? m * 2 ** -24 : e === 31 ? 1e9 : (1 + m / 1024) * 2 ** (e - 15); x *= 2.2; x = x / (1 + x * 0.55); x = Math.min(1, x); l[b] = Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)) } return l })())
    const px = new Uint8Array(W * H * 4); let bad = 0; for (let i = 0; i < hx.length; i++) { px[i] = lut[hx[i]!]; if (((hx[i]! >> 10) & 31) === 31) bad++ }
    const res: any = { bad, draws: R.info.render.calls, tris: R.info.render.triangles, programs: R.info.programs.length }
    const list: any[] = []
    S.traverseVisible((o: any) => { if (o.isMesh) list.push(o) })
    if (mode !== 'shots') {
      const times: number[] = []; const one = new Uint16Array(4)
      for (let i = 0; i < 11; i++) { const a = performance.now(); draw(); R.readRenderTargetPixels(target, 0, 0, 1, 1, one); times.push(performance.now() - a) }
      res.ms = times.sort((a, b) => a - b)[5]
      const parts = new Map<string, any>()
      R.setRenderTarget(target)
      const q = (o: any) => {
        const m = o.material, mm = Array.isArray(m) ? m[0] : m
        const inside: string[] = []; for (let n = o; n && n !== g; n = n.parent) inside.push(n.name || n.type)
        const key = `${mm.name || ''}|${mm.type.replace('Mesh', '').replace('Material', '')}|${mm.color?.getHexString() ?? ''}|${mm.transparent ? 'T' : ''}${mm.side === 2 ? 'D' : ''}|${mm.customProgramCacheKey().slice(-26)}|cc${mm.clearcoat ?? 0}`
        return key
      }
      const Basic = Object.values({ a: 1 }); void Basic
      const order: any[] = []
      const before = R.renderBufferDirect
      R.renderBufferDirect = function (...a: any[]) { order.push(a[4]); const c = ((window as any).counter); if (c) c(a); return before.apply(this, a) }
      const ids = new Map<any, number>()
      draw(); const seq = [...order]
      R.renderBufferDirect = before
      res.order = seq.length
      const plainDepth: any[] = []
      const count = () => {
        const t = target; void t
        const buf = new Uint16Array(W * H * 4); const val = (b: number) => { const e = (b >> 10) & 31, m = b & 1023; return e === 0 ? 0 : Math.round((1 + m / 1024) * 2 ** (e - 15)) }
        let Shader: any = null; const hunt = (o: any, deep: number) => { if (!o || typeof o !== 'object' || deep > 2 || Shader) return; if (o.isShaderMaterial && !o.isRawShaderMaterial) { Shader = o.constructor; return } for (const k of Object.keys(o)) { try { hunt(o[k], deep + 1) } catch {} } }; hunt(v.sky, 0); hunt(v.cinema, 0)
        const rows: any[] = []
        const marker = new Shader({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform float k;void main(){gl_FragColor=vec4(k,k,k,1.0);}', uniforms: { k: { value: 1 } }, transparent: true, blending: 5, blendEquation: 100, blendSrc: 201, blendDst: 201, depthTest: true, depthWrite: true })
        const autoclear = R.autoClear; R.autoClear = false
        R.setRenderTarget(target); R.setClearColor(0, 0); R.clear()
        const total = () => { R.readRenderTargetPixels(target, 0, 0, W, H, buf); let sum = 0, cov = 0; for (let i = 0; i < buf.length; i += 4) { sum += val(buf[i]!); if (buf[i]) cov++ } return [sum, cov] }
        let last = 0; const masks = list.map((o) => o.layers.mask); for (const o of list) o.layers.mask = 0
        for (const o of new Set(seq)) {
          const m = Array.isArray(o.material) ? o.material[0] : o.material
          marker.side = m.side; marker.depthWrite = m.depthWrite; marker.needsUpdate = true
          R.setRenderTarget(target)
          o.layers.mask = 1; S.overrideMaterial = marker; R.render(S, cam); S.overrideMaterial = null; o.layers.mask = 0
          const [sum] = total(); const key = q(o)
          const r = parts.get(key) ?? { px: 0, draws: 0, tris: 0 }
          r.px += sum! - last; last = sum!; r.draws++; r.tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); parts.set(key, r)
        }
        list.forEach((o, i) => { o.layers.mask = masks[i] })
        const [sum, cov] = total(); res.shaded = sum; res.covered = cov
        R.autoClear = autoclear; return rows
      }
      count(); void plainDepth; void ids
      if (mode === 'parts') { const masks = list.map((o) => o.layers.mask); for (const o of list) o.layers.mask = 0
        const byKey = new Map<string, any[]>(); for (const o of new Set(seq)) { const k = q(o); byKey.set(k, [...(byKey.get(k) ?? []), [o, masks[list.indexOf(o)]]]) }
        const med = () => { const ts: number[] = []; for (let i = 0; i < 7; i++) { const a = performance.now(); draw(); R.readRenderTargetPixels(target, 0, 0, 1, 1, one); ts.push(performance.now() - a) } return ts.sort((a, b) => a - b)[2]! }
        res.empty = med()
        for (const [k, os] of byKey) { for (const [o, m] of os) o.layers.mask = m ?? 1; parts.get(k).ms = med() - res.empty; for (const [o] of os) o.layers.mask = 0 }
        list.forEach((o, i) => { o.layers.mask = masks[i] }) }
      res.parts = [...parts].sort((a, b) => b[1].px - a[1].px)
    }
    R.shadowMap.autoUpdate = keepS; S.fog = fog; for (const [c, s] of seen) c.visible = s
    let text = ''; for (let i = 0; i < px.length; i += 32766) text += String.fromCharCode(...px.subarray(i, i + 32766))
    return { ...res, raw: btoa(text) }
  }, { state, view, mode })
  await Bun.write(`.review/shots/${out}/${state}-${view}.raw`, Buffer.from(r.raw, 'base64'))
  const { raw, parts, ...rest } = r; void raw
  console.log(state, view, JSON.stringify(rest))
  if (parts && mode === 'parts') for (const [k, x] of parts) console.log('   ', String(x.px).padStart(7), String(x.draws).padStart(3), String(Math.round(x.tris)).padStart(7), (x.ms ?? 0).toFixed(1).padStart(6), k)
}
await b.close(); f.stop()
