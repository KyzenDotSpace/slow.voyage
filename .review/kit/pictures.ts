import { existsSync, mkdirSync } from 'node:fs'
import {
  begin,
  look,
  openGame,
  out,
  pace,
  paint,
  routes,
  run,
  type Side,
  settle,
  sides,
} from './game'
import { grassy, places, wayLength } from './places'

const [wanted = 'all', quality = 'high'] = process.argv.slice(2)
const names = Object.keys(places).filter(
  (name) => wanted === 'all' || wanted.split(',').includes(name),
)
const chosen = Object.fromEntries(names.map((name) => [name, places[name as keyof typeof places]]))
const ways = await routes(chosen, wayLength)
const folder = `${out}/pictures-${quality}`
let failed = false

async function shoot(side: Side, name: string) {
  const place = ways[name]!
  const { page, close } = await openGame(side, place, { quality })
  const keep = async (shot: string) => {
    await paint(page, 'all')
    await run(page, 3)
    await page.screenshot({ path: `${folder}/${name}/${shot}-${side}.png` })
    await paint(page, 'small')
  }
  await begin(page, { ...place, offset: 0 }, 0)
  await settle(page)
  await run(page, 200)
  await keep('road')
  await begin(page, { ...place, offset: 0 }, 24)
  await run(page, 240)
  await keep('road-moving')

  await begin(page, place, 0)
  await settle(page)
  await pace(page, 24)
  await run(page, 200)
  for (const shot of ['dust-1', 'dust-2', 'dust-3']) {
    await keep(shot)
    await run(page, 40)
  }
  await look(page, { back: 7, side: 5, height: 1.6, turn: 0.75, pitch: -0.03, fov: 55 })
  await keep('dust-side')
  await look(page, null)

  await begin(page, place, 0)
  await settle(page)
  await pace(page, 15)
  await run(page, Math.round((200 / 15 / 16) * 1000))
  await pace(page, 0)
  await run(page, 420)
  await keep('chase')
  await look(page, { back: 3, side: 0, height: 1.7, turn: Math.PI, pitch: -0.2, fov: 55 })
  await keep('back')
  await look(page, { back: 2, side: 0, height: 9, turn: Math.PI, pitch: -0.85, fov: 55 })
  await keep('above')
  const result = await page.evaluate(() => {
    const { marks, voyage } = window as any
    const heights = marks.heights.map(Math.abs).sort((a: number, b: number) => a - b)
    const { render, memory, programs } = voyage.renderer.info
    return {
      earth: marks.earth,
      earthOnRoad: marks.earthOnRoad,
      highest: +(heights.at(-1) ?? 0).toFixed(3),
      usual: +(heights[Math.floor(heights.length * 0.99)] ?? 0).toFixed(3),
      worst: marks.worst,
      calls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      programs: programs.length,
    }
  })
  await close()
  await Bun.write(`${folder}/${name}/${side}.json`, JSON.stringify(result, null, 2))
  return result
}

for (const name of names) {
  mkdirSync(`${folder}/${name}`, { recursive: true })
  for (const side of sides) {
    if (existsSync(`${folder}/${name}/${side}.json`)) continue
    const began = Date.now()
    try {
      const { worst, ...result } = await shoot(side, name)
      console.log(name, side, JSON.stringify(result), Math.round((Date.now() - began) / 1000), 's')
      if (result.earthOnRoad) console.log('FAIL', name, side, 'earth tracks on the road')
      if (grassy.includes(name) && result.earth)
        console.log('FAIL', name, side, 'earth tracks on grass')
      if (worst.length)
        console.log('LOOK', name, side, 'tracks off the ground', JSON.stringify(worst.slice(0, 5)))
    } catch (error) {
      failed = true
      console.log(name, side, 'stopped', String(error).slice(0, 400))
    }
  }
}
process.exit(failed ? 1 : 0)
