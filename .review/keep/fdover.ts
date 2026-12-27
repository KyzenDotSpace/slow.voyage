import { readdir } from 'node:fs/promises'
for (const f of (await readdir('.review/fd/after')).filter(f=>f.endsWith('.json')).sort()) {
  const r = await Bun.file(`.review/fd/after/${f}`).json()
  for (const x of r.frames) if (x.phase==='drive' && (x.pipelines>2 || x.sent>9e5)) console.log(f, x.frame, x.pipelines, (x.sent/1e6).toFixed(2), r.draws.filter((d:any)=>d.phase==='drive'&&d.frame===x.frame).map((d:any)=>d.owner.slice(0,48)+(d.known?'*':'')).join('; '), x.sent>9e5 ? r.sent.filter((d:any)=>d.phase==='drive'&&d.frame===x.frame).map((d:any)=>d.owner+' '+d.bytes).join('; ') : '')
}
