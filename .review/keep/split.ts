const [a, b] = await Promise.all(process.argv.slice(2, 4).map((f) => Bun.file(f!).json()))
const text = (p: any) => `${p.vertex}|${p.fragment}`
const sum = (d: any, name: string) => {
  const n: Record<string, number> = {}
  for (const p of d.list) n[p.phase] = (n[p.phase] ?? 0) + 1
  console.log(name, n, 'distinct', new Set(d.list.map(text)).size, 'all', d.list.length)
}
sum(a, 'base'); sum(b, 'new')
const early = (d: any, before: boolean) => new Map(d.list.filter((p: any) => (p.phase === 'before') === before).map((p: any) => [text(p), p]))
const show = (p: any) => `  ${p.phase} f${p.frame} ${p.type} ${p.matName} ${Math.round((p.vertex.length + p.fragment.length) / 1000)}k draws ${p.draws}@${p.firstDraw} ${p.passes.join('+')} | ${(p.users[0] ?? p.drawnBy[0] ?? '').slice(0, 70)} | ${(p.stack.match(/\w+\.(sceneSpecimens|warm\w+|compile\w+|precompile|drawScene|carryOn|askSteps)|\b(warm\w+|compileInSlices|compileAside|judgeUltra)\b/g) ?? []).slice(-2).join('<')}`
for (const before of [false, true]) {
  const x = early(a, before), y = early(b, before)
  console.log(before ? 'BEFORE first frame' : 'AFTER first frame')
  console.log(' only new'); for (const [t, p] of y) if (!x.has(t)) console.log(show(p))
  console.log(' only base'); for (const [t, p] of x) if (!y.has(t)) console.log(show(p))
}
