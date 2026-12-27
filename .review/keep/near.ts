const d = JSON.parse(await Bun.file(process.argv[2]!).text())
const limit = Number(process.argv[3] ?? 6)
const only = process.argv[4]
const strip = (t: string) => t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#define SHADER_NAME') && !l.startsWith('#define SHADER_TYPE'))
const L = d.list.map((p: any) => ({ v: strip(p.vertex), f: strip(p.fragment) }))
const count = (a: string[]) => { const m = new Map<string, number>(); for (const l of a) m.set(l, (m.get(l) ?? 0) + 1); return m }
const C = L.map((p: any) => ({ v: count(p.v), f: count(p.f), tv: p.v.join('\n'), tf: p.f.join('\n') }))
const diff = (a: Map<string, number>, b: Map<string, number>) => { const o: string[] = []; for (const [l, n] of a) for (let i = b.get(l) ?? 0; i < n; i++) o.push('-' + l); for (const [l, n] of b) for (let i = a.get(l) ?? 0; i < n; i++) o.push('+' + l); return o }
for (let j = 1; j < C.length; j++) {
  if (only === 'before' && d.list[j].phase !== 'before') continue
  let best = { n: 1e9, i: -1, o: [] as string[] }
  for (let i = 0; i < j; i++) { if (d.list[i].type === '' ) continue; const o = [...diff(C[i].v, C[j].v).map((x) => 'v' + x), ...diff(C[i].f, C[j].f).map((x) => 'f' + x)]; const order = o.length === 0 && (C[i].tv !== C[j].tv || C[i].tf !== C[j].tf); if (o.length < best.n) best = { n: o.length, i, o: order ? ['ORDER ONLY'] : o } }
  if (best.n <= limit) { const p = d.list[j], q = d.list[best.i]; const ka = q.key.split(','), kb = p.key.split(','); const kd = ka.length === kb.length ? ka.map((x: string, i: number) => x === kb[i] ? '' : `${i}:${x.slice(0, 40)}>${kb[i].slice(0, 40)}`).filter(Boolean).slice(0, 5).join(' ') : 'len'; console.log(`${j}~${best.i}`, p.phase[0], p.type, p.matName, 'n' + p.draws + '/' + q.draws, `(${best.n})`, best.o.slice(0, limit).join(' ; ').slice(0, 330), '||', kd.slice(0, 200)) }
}
