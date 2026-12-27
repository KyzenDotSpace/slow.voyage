const d = JSON.parse(await Bun.file(process.argv[2]!).text())
const phase = process.argv[3] ?? 'before'
for (const [i, p] of d.list.entries()) {
  if (phase !== 'all' && (phase === 'before') !== (p.phase === 'before')) continue
  const who = p.stack.match(/<\w+\.(sceneSpecimens|warm\w+|compile\w+|precompile|drawScene|render|carryOn|terrain|plant|prefetch\w*|swap\w*|start\w*|update)\b/g)?.slice(-2).join('') ?? ''
  console.log(i, p.phase[0] + p.frame, p.drawing ? 'DRAW' : '', p.type.replace('Material', '').replace('Mesh', ''), p.matName, `${Math.round((p.vertex.length + p.fragment.length) / 1000)}k`, `n${p.draws}@${p.firstDraw}`, p.passes.join('+'), '|', (p.users[0] ?? p.drawnBy[0] ?? '').replaceAll('Group', 'G').replaceAll('<Scene', '').slice(0, 60), '|', who.slice(0, 50))
}
