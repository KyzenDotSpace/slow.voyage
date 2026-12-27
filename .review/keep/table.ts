import { readdirSync } from 'node:fs'
const mb = (l: any[]) => (l.reduce((a, p) => a + p.vertex.length + p.fragment.length, 0) / 1e6).toFixed(2)
console.log('case | before | in first draw | after frame 1 before click | in first 10 s | later | all | MB before | MB all | MB 10 s')
for (const f of readdirSync(process.argv[2]!).sort()) for (const w of process.argv.slice(2)) {
  const d = await Bun.file(`${w}/${f}`).json(); const l = d.list
  const b = l.filter((p: any) => p.phase === 'before'), a = l.filter((p: any) => p.phase === 'after'), t = l.filter((p: any) => p.phase === 'drive' && p.frame < 600), z = l.filter((p: any) => p.phase === 'drive' && p.frame >= 600)
  console.log(f.replace('.json', '').padEnd(28), w.split('/').pop()!.padEnd(6), '|', [b.length, b.filter((p: any) => p.drawing).length, a.length, t.length, z.length, l.length, mb(b), mb(l), mb(t)].join(' | '))
}
