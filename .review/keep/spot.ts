import { open, rig, save } from './lab'
const [land = 'forest', at = '584.82', camera = 'chase'] = process.argv.slice(2)
const out = `.review/shots/spot`
await Promise.all(['25', '28'].map(async (build) => {
  const lab = await open({ build, settings: { landscape: land, quality: 'high' } })
  await rig(lab.page, 'start')
  await rig(lab.page, 'set', { camera })
  await rig(lab.page, 'go', Number(at))
  await rig(lab.page, 'still')
  await rig(lab.page, 'skip', 180)
  await rig(lab.page, 'run', 5)
  await save(lab.page, `${out}/${land}-${build}.png`)
  console.log(build, JSON.stringify(await rig(lab.page, 'where')))
  if (build === '28') for (const kind of ['cast', 'fronds', 'lean', 'cores', 'cover', 'reach']) {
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
    await rig(lab.page, 'run', 4)
    await save(lab.page, `${out}/${land}-28-${kind}.png`)
    console.log(kind, told)
  }
  await lab.close()
}))
process.exit(0)
