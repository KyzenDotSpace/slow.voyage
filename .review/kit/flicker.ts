import { existsSync, mkdirSync } from 'node:fs'
import { begin, look, openGame, out, pace, paint, routes, run, settle, sides } from './game'
import { places, wayLength } from './places'

const names = (process.argv[2] ?? 'canyon-day,desert-day,forest-day,snow-day').split(',')
const pictures = 24
const chosen = Object.fromEntries(names.map((name) => [name, places[name as keyof typeof places]]))
const ways = await routes(chosen, wayLength)
const folder = `${out}/flicker`
const views = { still: 0, moving: 0.06 }

for (const name of names)
  for (const side of sides) {
    const file = `${folder}/${name}/${side}.json`
    if (existsSync(file)) continue
    const place = ways[name]!
    const { page, close } = await openGame(side, place)
    await begin(page, place, 0)
    await settle(page)
    await pace(page, 15)
    await run(page, Math.round((130 / 15 / 16) * 1000))
    await pace(page, 0)
    await run(page, 420)
    const result: Record<string, number> = {}
    for (const [kind, step] of Object.entries(views)) {
      mkdirSync(`${folder}/${name}/${kind}-${side}`, { recursive: true })
      await page.evaluate(() => void Object.assign(window, { frames: [] }))
      await paint(page, 'all')
      for (let shot = 0; shot < pictures + 4; shot++) {
        const back = 6 + Math.max(0, shot - 4) * step
        await look(page, { back, side: 1.2, height: 1.5, turn: Math.PI, pitch: -0.12, fov: 50 })
        await run(page, 1)
        if (shot < 4) continue
        const picture = await page.screenshot({
          path: `${folder}/${name}/${kind}-${side}/${String(shot - 3).padStart(2, '0')}.png`,
        })
        await page.evaluate(
          async (source) => {
            const image = new Image()
            image.src = source
            await image.decode()
            const sheet = new OffscreenCanvas(image.width, image.height).getContext('2d')!
            sheet.drawImage(image, 0, 0)
            const { data } = sheet.getImageData(0, 0, image.width, image.height)
            const grey = new Float32Array(data.length / 4)
            for (let at = 0; at < grey.length; at++)
              grey[at] = data[at * 4]! * 0.3 + data[at * 4 + 1]! * 0.59 + data[at * 4 + 2]! * 0.11
            ;(window as any).frames.push(grey)
          },
          `data:image/png;base64,${picture.toString('base64')}`,
        )
      }
      result[kind] = await page.evaluate(() => {
        const { frames } = window as any
        const [first] = frames
        let flips = 0
        for (let shot = 2; shot < frames.length; shot++)
          for (let at = 0; at < first.length; at++) {
            const a = frames[shot - 1][at] - frames[shot - 2][at]
            const b = frames[shot][at] - frames[shot - 1][at]
            if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 6) flips++
          }
        return +((flips / first.length / (frames.length - 2)) * 100).toFixed(3)
      })
      await paint(page, 'small')
    }
    await close()
    await Bun.write(file, JSON.stringify(result))
  }

for (const name of names) {
  const [before, after] = await Promise.all(
    sides.map(
      (side): Promise<Record<string, number>> => Bun.file(`${folder}/${name}/${side}.json`).json(),
    ),
  )
  for (const kind of Object.keys(views)) {
    const was = before![kind]!
    const now = after![kind]!
    const verdict = now > was * 1.1 + 0.02 ? 'LOOK CLOSELY' : 'NOT MORE'
    console.log(
      `${verdict} ${name} ${kind}: percent of the picture that jumps back and forth, before ${was}, after ${now}`,
    )
  }
}
process.exit(0)
