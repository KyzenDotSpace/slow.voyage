import { readdir } from 'node:fs/promises'
for (const b of ['base', 'after']) for (const f of (await readdir(`.review/fd/${b}`)).filter(f=>f.endsWith('.json')).sort()) {
  const r = await Bun.file(`.review/fd/${b}/${f}`).json()
  const w = r.frames.filter((x:any)=>x.phase==='wait'), d = r.frames.filter((x:any)=>x.phase==='drive')
  const m = (a:any[],k:string)=>a.reduce((x,y)=>y[k]>x[k]?y:x)
  const p=(a:any[])=>`kinds ${m(a,'pipelines').pipelines}@${m(a,'pipelines').frame} (${a.filter(x=>x.pipelines>2).length} over 2)  sent ${(m(a,'sent').sent/1e6).toFixed(2)}@${m(a,'sent').frame}`
  console.log(b.padEnd(6), f.padEnd(20), 'wait', p(w), '| drive', p(d), '|', r.traffic, '| errors', r.errors.length)
}
