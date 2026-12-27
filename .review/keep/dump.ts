import { drive, open, picture } from './lab'
const landscape = process.argv[2] ?? 'forest'
const t = Date.now()
const { page, close } = await open({ root: '.review/b/before', landscape }, (page) => page.addInitScript(() => {
  const list: string[] = []; (window as any).sources = list
  const own = WebGL2RenderingContext.prototype.shaderSource
  WebGL2RenderingContext.prototype.shaderSource = function (s, text) { list.push(text); return own.call(this, s, text) }
}))
console.log('open', Date.now() - t)
await drive(page, 60, 6)
console.log('drive', Date.now() - t)
await Bun.write(`.review/dump/${landscape}.png`, await picture(page))
const sources = await page.evaluate(() => (window as any).sources as string[])
let n = 0
for (const text of sources) if (/fieldPosition|roadSnowField|asphalt/i.test(text)) await Bun.write(`.review/dump/${landscape}-${n++}-${/gl_Position/.test(text) ? 'v' : 'f'}.glsl`, text)
console.log(sources.length, n, await page.evaluate(() => { const v = (window as any).voyage; const s = v.renderer.getDrawingBufferSize(new v.camera.position.constructor()); return [s.x, s.y, v.renderer.info.programs.length] }))
await close()
