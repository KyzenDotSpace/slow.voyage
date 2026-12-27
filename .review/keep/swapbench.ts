const n = Number(process.argv[2] ?? 700000), size = 16
const a = new Float32Array(n).map(() => Math.random()), b = a.slice()
for (let i = 0; i < 40; i++) b[Math.floor(Math.random() * n)] = 5
const time = (name: string, f: () => unknown) => { const l: number[] = []; let r: unknown; for (let i = 0; i < 30; i++) { const t = performance.now(); r = f(); l.push(performance.now() - t) } l.sort((x, y) => x - y); console.log(name, 'first-ish', l.at(-1)!.toFixed(2), 'median', l[15]!.toFixed(2), r) }
time('object.is', () => { let c = 0; for (let s = 0; s < n; s += size) { let same = true; for (let at = s; same && at < Math.min(n, s + size); at++) same = Object.is(a[at], b[at]); if (!same) c++ } return c })
time('words', () => { const x = new Uint32Array(a.buffer), y = new Uint32Array(b.buffer); let c = 0; for (let s = 0; s < n; s += size) { let d = 0; for (let at = s; at < s + size; at++) d |= (x[at] as number) ^ (y[at] as number); if (d) c++ } return c })
time('set', () => b.set(a))
