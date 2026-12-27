let a = 0, b = 0
for (const n of ['night','roadster','bus','bike','wet']) {
  const rows = async (d: string) => new Map((await Bun.file(`${d}/.review/${n}.txt`).text()).split('\n').flatMap((l) => { const m = /^(\w+) (\w+) (\{.*\})/.exec(l); if (!m) { if (l && !l.startsWith('ready')) console.log('!!', d, l.slice(0, 200)); return [] } return [[`${m[1]} ${m[2]}`, JSON.parse(m[3]!)] as const] }))
  const [x, y] = [await rows('../carbase'), await rows('.')]
  for (const [k, v] of x) { const w: any = y.get(k); a += v.ms; b += w?.ms; console.log(n.padEnd(9), k.padEnd(16), 'ms', v.ms.toFixed(0), '->', w?.ms.toFixed(0), 'draws', v.draws, w?.draws, 'tris', v.tris, w?.tris, 'px', v.covered, 'bad', v.bad, w?.bad) }
}
console.log('sum', a.toFixed(0), b.toFixed(0))
