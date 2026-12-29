import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { executable } from './browser'
import { scenes, sides } from './sides'

const out = `${import.meta.dir}/out/look`
const browser = await chromium.launch({ executablePath: executable(), headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const tell = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(0))
for (const [name, scene] of Object.entries(scenes)) {
  const done = sides.filter((side) => existsSync(`${out}/${name}-${side}.json`))
  if (!done.length) continue
  const rows = Object.fromEntries(
    done.map((side) => [side, JSON.parse(readFileSync(`${out}/${name}-${side}.json`, 'utf8'))]),
  )
  for (const view of scene.views) {
    if (!done.every((side) => rows[side][view.name])) continue
    console.log(`\n${name} ${view.name}`)
    for (const side of done) {
      const { tally, plants, drawn, tried } = rows[side][view.name]
      const passes = ['scene', 'shadow', 'other', 'screen'].map((pass) => {
        const { draws = 0, triangles = 0, instances = 0 } = tally[pass] ?? {}
        return `${pass} ${draws} draws ${tell(triangles)} triangles ${tell(instances)} instances`
      })
      console.log(`  ${side}: ${passes.join(' | ')}`)
      console.log(
        `    layers per pixel: drawn ${drawn.mean.toFixed(2)}, tried ${tried.mean.toFixed(2)}, pixels with 10 or more tried ${(tried.deep * 100).toFixed(1)} percent, most ${tried.most}`,
      )
      console.log(
        `    plants: ${Object.entries(
          plants as Record<string, { instances: number; triangles: number }>,
        )
          .map(
            ([kind, { instances, triangles }]) =>
              `${kind} ${tell(instances)} (${tell(triangles)} triangles)`,
          )
          .join(', ')}`,
      )
    }
    for (const [kind, ending] of [
      ['picture', ''],
      ['tried', '-tried'],
    ] as const) {
      const cells = done.map((side) => {
        const file = `${out}/${name}-${view.name}-${side}${ending}.jpg`
        const data = readFileSync(file).toString('base64')
        return `<div>${side}<br><img width="720" src="data:image/jpeg;base64,${data}"></div>`
      })
      await page.setContent(
        `<body style="margin:0;display:grid;grid-template-columns:720px 720px;font:16px sans-serif">${cells.join('')}</body>`,
      )
      await page.screenshot({
        path: `${out}/sheet-${name}-${view.name}-${kind}.jpg`,
        type: 'jpeg',
        quality: 88,
        fullPage: true,
      })
    }
  }
}
await browser.close()
process.exit(0)
