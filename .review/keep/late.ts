import { Glob } from 'bun'
for (const d of process.argv.slice(2)) for (const file of [...new Glob('*.json').scanSync(d)].sort()) {
  const r = await Bun.file(`${d}/${file}`).json()
  const big = r.frames.filter((f: any) => f.phase === 'drive' && f.sent > 1e6).map((f: any) => `${f.frame}@${f.at}m ${(f.sent / 1e6).toFixed(2)}`)
  const links = r.links.filter((l: any) => l.phase !== 'load')
  const by: Record<string, number> = {}
  for (const l of links) { const k = `${l.phase} ${l.frame}: ${l.from}`; by[k] = (by[k] ?? 0) + 1 }
  const late = r.draws.filter((x: any) => x.phase === 'drive' && !x.known)
  console.log(d, file, 'big', big.join(', ') || 'none', '| links after load', links.length, '| links', r.links.length, '| new shader draws in drive', late.length, 'errors', new Set(r.errors).size)
  if (process.env.MORE) { console.log(by, Object.keys(r.links[0] ?? {})); for (const x of late.slice(0, 60)) console.log('  ', x.frame, x.at, x.owner) }
}
