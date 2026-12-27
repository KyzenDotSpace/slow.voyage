const read = async (b: string) => { const all = new Map<string, number>(); for (const f of new Bun.Glob('*-*-*.json').scanSync(`.review/ls/full-${b}`)) for (const s of await Bun.file(`.review/ls/full-${b}/${f}`).json()) if (!/draw\.|field\.work/.test(s.name)) all.set(s.name, (all.get(s.name) ?? 0) + s.over); return all }
for (const [x, y] of [['base', 'survey-after'], ['before', 'after']] as const) {
  const [a, b] = [await read(x), await read(y)]
  const t = (m: Map<string, number>) => [...m.values()].reduce((p, c) => p + c, 0)
  console.log(x, t(a), y, t(b))
  for (const n of [...new Set([...a.keys(), ...b.keys()])].sort((p, q) => Math.abs((b.get(q) ?? 0) - (a.get(q) ?? 0)) - Math.abs((b.get(p) ?? 0) - (a.get(p) ?? 0))).slice(0, 14)) console.log('  ', n, a.get(n) ?? 0, b.get(n) ?? 0)
}
