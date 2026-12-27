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
console.log(await p.evaluate(() => { const v = (window as any).voyage; const out: string[] = []
const walk = (o: any, d: number) => { if (d > 6 || out.length > 140) return; out.push(' '.repeat(d) + (o.name || o.type) + ' vis' + o.visible + ' L' + o.layers.mask + (o.isMesh ? ' ' + (Array.isArray(o.material) ? 'multi' + o.material.length : (o.material.name || o.material.type) + ' v' + o.material.visible) + ' t' + Math.round((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) : '')); o.children.forEach((c: any) => walk(c, d + 1)) }
walk(v.car.group, 0); return 'inScene ' + v.scene.children.includes(v.car.group) + ' parent ' + v.car.group.parent?.type + ' cam ' + v.camera.layers.mask + ' pos ' + v.car.group.position.toArray() + '\n' + out.join('\n') }))
await b.close(); f.stop()
