import { mkdirSync, cpSync, readdirSync, rmSync } from 'node:fs'
import { drive, open } from './lab'
const [port = '4100', root = 'before', landscape = 'forest', camera = 'chase', km = '2', extra = ''] = process.argv.slice(2)
const more = Object.fromEntries(extra.split(',').filter(Boolean).map((e) => e.split('=')))
const width = Number(more.width ?? 734)
delete more.width
const held = await open({ root: `.review/b/${root}`, landscape, camera, km: Number(km), ...more, width, height: Math.round((width * 1700) / 2937) } as any, (page) => page.addInitScript(() => {}))
await drive(held.page, 60, 2)
let turn = 0
Bun.serve({ port: Number(port), idleTimeout: 0, async fetch(request) {
  const { file, args } = await request.json() as any
  try {
    const copy = `.review/keep/run-${port}-${turn++}`
    mkdirSync(copy, { recursive: true })
    for (const name of readdirSync('.review/keep')) if (name.endsWith('.ts')) cpSync(`.review/keep/${name}`, `${copy}/${name}`)
    for (const name of readdirSync(copy)) await Bun.write(`${copy}/${name}`, (await Bun.file(`${copy}/${name}`).text()).replaceAll("'../../s", "'../../../s"))
    const made = await import(`${process.cwd()}/${copy}/${file}.ts`)
    const out = await made.default(held.page, { root, landscape, camera, km, width, ...args })
    rmSync(copy, { recursive: true })
    return Response.json(out ?? null)
  } catch (error) { return new Response(String((error as Error).stack), { status: 500 }) }
} })
console.log('ready')
