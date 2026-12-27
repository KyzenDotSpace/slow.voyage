import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
import { counted } from './instrument'
import { groundSections, roadSections } from './count'
const browser = await chromium.launch({ executablePath: browserExecutable(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage()
for (const file of process.argv.slice(2)) {
  const src = await Bun.file(file).text()
  const { text, sections } = counted(src, /roadSnowField/.test(src) ? roadSections : groundSections)
  const log = await page.evaluate((t) => { const gl = document.createElement('canvas').getContext('webgl2')!; const s = gl.createShader(gl.FRAGMENT_SHADER)!; gl.shaderSource(s, t); gl.compileShader(s); return gl.getShaderInfoLog(s) }, text)
  console.log(file, sections.join(' '), log)
  for (const m of (log ?? '').matchAll(/0:(\d+):/g)) { console.log(text.split('\n')[Number(m[1]) - 1]?.slice(0, 200)); }
}
await browser.close()
