import count from './count'
export default async function profile(page: any, args: any) {
  const rows: [string, number, number][] = []
  for (let slice = 0; ; slice += 13) {
    const [r] = (await count(page, { ...args, slice })) as any
    if (!r || !r.sections[1]) break
    r.sections.forEach((name: string, i: number) => { if (i > 0 && name) rows.push([name, r.parts[name][0] / r.drawn, r.parts[name][1] / r.drawn]) })
    if (r.sections.length < 14) break
  }
  const all = rows.reduce((s, r) => s + r[1] + 16 * r[2], 0)
  return [`total ${all.toFixed(0)}`, ...rows.map(([n, w, r], i) => `${i} ${w.toFixed(1)} ${r.toFixed(2)} | ${n}`)].join('\n')
}
