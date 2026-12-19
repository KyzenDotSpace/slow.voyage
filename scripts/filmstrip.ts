import { readdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { browserExecutable } from './browser'

export async function filmstrip(
  folders: { folder: string; title: string }[],
  output: string,
  step = 1000,
) {
  const strips = await Promise.all(
    folders.map(async ({ folder, title }) => {
      const frames = (await readdir(folder))
        .filter((name) => name.endsWith('.jpg'))
        .map((name) => ({ name, time: Number(name.slice(0, -4)) }))
        .sort((a, b) => a.time - b.time)
      const last = frames.at(-1)?.time ?? 0
      const cells: string[] = []
      for (let time = 0; time <= last + step; time += step) {
        const shown = frames.filter((frame) => frame.time <= time).at(-1)
        const image = shown
          ? `data:image/jpeg;base64,${Buffer.from(await Bun.file(`${folder}/${shown.name}`).arrayBuffer()).toString('base64')}`
          : ''
        cells.push(
          `<figure>${image ? `<img src="${image}">` : '<div class="blank"></div>'}<figcaption>${(time / 1000).toFixed(0)} s</figcaption></figure>`,
        )
      }
      return `<h2>${title}</h2><div class="strip">${cells.join('')}</div>`
    }),
  )
  const html = `<!doctype html><style>
    body { margin: 16px; font: 14px system-ui, sans-serif; background: #fff; color: #222; }
    h2 { font-size: 15px; margin: 12px 0 6px; }
    .strip { display: grid; grid-template-columns: repeat(8, 200px); gap: 6px; }
    figure { margin: 0; }
    img, .blank { width: 200px; height: 112px; display: block; background: #eee; object-fit: cover; }
    figcaption { text-align: center; font-size: 12px; padding: 2px 0; }
  </style>${strips.join('')}`
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1700, height: 400 } })
    await page.setContent(html)
    await page.screenshot({ path: output, fullPage: true, type: 'jpeg', quality: 85 })
  } finally {
    await browser.close()
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const output = args.find((arg) => arg.startsWith('--out='))?.slice(6) ?? 'filmstrip.jpg'
  const step = Number(args.find((arg) => arg.startsWith('--step='))?.slice(7) ?? 1000)
  const folders = args
    .filter((arg) => !arg.startsWith('--'))
    .map((arg) => {
      const [folder = '', title = folder] = arg.split('=')
      return { folder, title }
    })
  await filmstrip(folders, output, step)
  console.log(output)
}
