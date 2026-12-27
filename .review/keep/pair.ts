const read = async (b: string, only: Set<string>) => {
  const all = new Map<string, any>()
  for (const f of only) for (const s of await Bun.file(`.review/ls/full-${b}/${f}`).json()) {
    const e = all.get(s.name) ?? { over: 0, count: 0, drives: 0, mid: [] as number[] }
    e.over += s.over; e.count += s.count; if (s.over) e.drives++; e.mid.push(s.middle); all.set(s.name, e)
  }
  return all
}
const list = (b: string) => [...new Bun.Glob('*-*-*.json').scanSync(`.review/ls/full-${b}`)]
const have = new Set(list('before')); const both = new Set(list('after').filter(f => have.has(f)))
const [a, b] = [await read('before', both), await read('after', both)]
const m = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1] ?? 0
const show = (e: any) => e ? `${(e.over / e.count * 100).toFixed(2)}% ${m(e.mid).toFixed(2)}ms ${e.over}/${e.count} d${e.drives}` : '-'
console.log('pairs', both.size)
const least = Number(process.argv[2] ?? 3)
const rank = (n: string) => Math.max(...[a, b].map(x => { const e = x.get(n); return e && e.drives >= least ? e.over / e.count : 0 }))
for (const n of [...new Set([...a.keys(), ...b.keys()])].filter(n => rank(n) > 0).sort((x, y) => rank(y) - rank(x)).slice(0, 45)) console.log(n, '|', show(a.get(n)), '|', show(b.get(n)))
const total = (x: Map<string, any>) => [...x].filter(([n]) => !/draw\.|field\.work/.test(n)).reduce((s, [, e]) => s + e.over, 0)
console.log('long calls without draws and field work', total(a), total(b))
