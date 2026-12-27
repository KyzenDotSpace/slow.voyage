const least = Number(process.argv[2] ?? 3)
const read = async (b: string) => {
  const all = new Map<string, any>()
  let files = 0
  for (const f of new Bun.Glob('*-*-*.json').scanSync(`.review/ls/full-${b}`)) {
    files++
    for (const s of await Bun.file(`.review/ls/full-${b}/${f}`).json()) {
      const e = all.get(s.name) ?? { over: 0, count: 0, drives: 0, typ: [] as number[], mid: [] as number[] }
      e.over += s.over; e.count += s.count; if (s.over) { e.drives++; e.typ.push(s.typical) } e.mid.push(s.middle)
      all.set(s.name, e)
    }
  }
  return { all, files }
}
const m = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0
const [a, b] = [await read('base'), await read('survey-after')]
console.log('files', a.files, b.files, '\nname | before share% typ mid over/count drives | after')
const show = (e: any) => e ? `${(e.over / e.count * 100).toFixed(2)}% ${m(e.typ).toFixed(1)} ${m(e.mid).toFixed(2)} ${e.over}/${e.count} d${e.drives}` : '-'
const names = [...new Set([...a.all.keys(), ...b.all.keys()])]
const share = (n: string) => Math.max(...[a, b].map(x => { const e = x.all.get(n); return e && e.drives >= least ? e.over / e.count : 0 }))
for (const n of names.filter(n => share(n) > 0).sort((x, y) => share(y) - share(x)).slice(0, 60)) console.log(n, '|', show(a.all.get(n)), '|', show(b.all.get(n)))
