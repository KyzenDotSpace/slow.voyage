import { open, rig, save } from './lab'
const [land = 'forest', at = '500', kinds = '25,28'] = process.argv.slice(2)
const out = '.review/shots/moving'
await Promise.all(kinds.split(',').map(async (kind) => {
  const lab = await open({ build: ['24', '25', 'fix', 'mut'].includes(kind) ? kind : '28', settings: { landscape: land, quality: 'high' } })
  await rig(lab.page, 'start')
  await rig(lab.page, 'set', { camera: 'chase' })
  await rig(lab.page, 'go', Number(at))
  await rig(lab.page, 'skip', 180)
  await rig(lab.page, 'skip', 10)
  const told = await lab.page.evaluate((kind) => {
      const t = (window as any).voyage.terrain
      let n = 0
      if (kind === 'cast') for (const model of t.boulders.models.values()) for (const part of model?.parts ?? []) { if (!part.cast) continue; for (const pool of [...t.boulders.pools.values()].flatMap((m: any) => [...m.values()])) for (const d of pool.drawn) if (d.share === 'shadow' || d.share === 'mirrored') d.meshes.forEach((m: any, i: number) => { if (pool.model === model) { m.geometry = model.parts[i].light; n++ } }) }
      if (kind === 'fronds') { for (const h of t.stepped.held) { h.mesh.geometry = h.steps[0].geometry; n++ } t.stepped.choose = () => {} }
      if (kind === 'lean') { t.boulders.stepFor = () => -1; for (const pool of [...t.boulders.pools.values()].flatMap((m: any) => [...m.values()])) { pool.sorted = false; n++ } }
      if (kind === 'cores') { t.trees.cores.group.visible = false; n++ }
      if (kind === 'cover') { t.trees.cover.mesh.visible = false; n++ }
      if (kind === 'reach') { t.trees.reach.box = () => true; t.trees.shadeStale = true; n++ }
      return n
    }, kind)

  console.log(kind, told)
  if (kind === 'fix' || kind === 'mut' || kind === '28') console.log(kind, 'tri', JSON.stringify(await lab.page.evaluate(() => {
    const b = (window as any).voyage.terrain.boulders
    const n = (g: any) => (g.index ?? g.attributes.position).count / 3
    const rows: any[] = []
    let cast = 0, light = 0
    for (const m of b.pools.values()) for (const p of m.values()) { if (p.model.rock) continue; const live = p.slots.length; let c = 0, l = 0, f = 0; for (const q of p.model.parts) { c += n(q.cast ?? q.light); l += n(q.light); f += n(q.geometry) } cast += c * live; light += l * live; rows.push([p.model.span.toFixed(1), live, Math.round(c), l, f]) }
    return { cast, light, rows }
  })))
  for (let i = 0; i < Number(process.env.N ?? 9); i++) await save(lab.page, `${out}/${land}-${kind}-${i}.png`)
  console.log(kind, JSON.stringify(await rig(lab.page, 'where')))
  await lab.close()
}))
process.exit(0)
