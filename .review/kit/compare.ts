import { existsSync, readFileSync } from 'node:fs'
import { openPage } from './browser'
import { out } from './game'
import { places } from './places'

const [quality = 'high'] = process.argv.slice(2)
const folder = `${out}/pictures-${quality}`
const shots = [
  'road',
  'road-moving',
  'dust-1',
  'dust-2',
  'dust-3',
  'dust-side',
  'chase',
  'back',
  'above',
]
const { browser, page } = await openPage(1440, 1000)
const data = (path: string) => `data:image/png;base64,${readFileSync(path).toString('base64')}`

const differing = (pair: string[]) =>
  page.evaluate(async (pair) => {
    const [first, second] = await Promise.all(
      pair.map(async (source) => {
        const image = new Image()
        image.src = source
        await image.decode()
        const sheet = new OffscreenCanvas(image.width, image.height).getContext('2d')!
        sheet.drawImage(image, 0, 0)
        return sheet.getImageData(0, 0, image.width, image.height).data
      }),
    )
    let count = 0
    for (let at = 0; at < first!.length; at += 4) {
      let most = 0
      for (let part = 0; part < 3; part++)
        most = Math.max(most, Math.abs(first![at + part]! - second![at + part]!))
      if (most > 8) count++
    }
    return (count / (first!.length / 4)) * 100
  }, pair)

for (const name of Object.keys(places)) {
  const pairs = shots
    .map((shot) => ({
      shot,
      files: ['before', 'after'].map((side) => `${folder}/${name}/${shot}-${side}.png`),
    }))
    .filter(({ files }) => files.every(existsSync))
  if (!pairs.length) continue
  const shares: string[] = []
  for (const { shot, files } of pairs)
    shares.push(`${shot} ${(await differing(files.map(data))).toFixed(2)}`)
  console.log(name, 'percent of the picture that changed:', shares.join(', '))
  for (let first = 0; first < pairs.length; first += 3) {
    const rows = pairs.slice(first, first + 3)
    await page.setContent(
      `<body style="margin:0;display:grid;grid-template-columns:720px 720px;font:16px sans-serif">${rows
        .flatMap(({ shot, files }) =>
          files.map(
            (file, at) =>
              `<div>${name} ${shot} ${at ? 'after' : 'before'}<br><img width="720" src="${data(file)}"></div>`,
          ),
        )
        .join('')}</body>`,
    )
    await page.screenshot({
      path: `${folder}/sheet-${name}-${first / 3 + 1}.jpg`,
      type: 'jpeg',
      quality: 88,
      fullPage: true,
    })
  }
}
await browser.close()
process.exit(0)
