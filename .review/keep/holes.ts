const root = process.argv[2]!
const { LodField, buildLead, lodGuard, lodFade } = await import(`${root}/src/game/lod-field.ts`)
const { openLayout, nodeKey, nodeSize } = await import(`${root}/src/game/open-grid.ts`)
const { sceneryLayout } = await import(`${root}/src/game/grove-sowing.ts`)
for (const [name, layout, guard] of [['ground', openLayout, lodGuard.reach], ['trees', sceneryLayout, 0]] as const) for (const [speed, builds, every] of [[28, 1, 6], [45, 4, 1], [45, 1, 6], [45, 1, 12], [60, 40, 1], [60, 1, 6]] as const) {
  const amounts = new Map<string, any>(); let time = 0
  const lod = new LodField(layout, function* (node: any) { yield; const key = nodeKey(node); amounts.set(key, { node, amount: 0 }); return key }, (k: any, a: number) => { const e = amounts.get(k); if (e) e.amount = a }, (k: any) => { amounts.delete(k) })
  lod.rear = 2; lod.guard = guard; lod.clock = () => time
  let s = 0, x = 0; const look = () => { lod.update(x, s, -Infinity, { x, s: s + buildLead(speed), reach: buildLead(speed) }) }
  look(); lod.work(Infinity); look(); time += 9; look()
  let bad = 0, seen = 0, worst = 0, frames = 0, steep = 0
  for (let f = 0; f < 60 * 40; f++) {
    time += 1 / 60; s += speed / 60; x = Math.sin(s / 300) * 150
    const old = new Map([...amounts].map(([k, e]) => [k, e.amount]))
    look(); if (f % every === 0) for (let b = 0; b < builds; b++) lod.work(performance.now() - 1)
    for (const [k, e] of amounts) { const d = Math.abs(Math.abs(e.amount) - Math.abs(old.get(k) ?? 0)); if (d > 0.1) steep++ }
    if (f % 6) continue
    let any = false
    for (let a = -290; a <= 900; a += 34) for (let b = -600; b <= 600; b += 34) {
      let up = 0, down = 0
      for (let level = 0; level < layout.levels; level++) { const size = nodeSize(level, layout.leaf); const e = amounts.get(`${level}/${Math.floor((x + b) / size)}/${Math.floor((s + a) / size)}`); if (e) { if (e.amount > 0) up = Math.max(up, e.amount); else down = Math.max(down, -e.amount) } }
      const hole = 1 - up - down; seen++; if (hole > 1e-6) { bad++; any = true; worst = Math.max(worst, hole) }
    }
    if (any) frames++
  }
  console.log(name, speed, builds, every, 'places with holes', bad, 'of', seen, 'frames', frames, 'of 400 worst', worst.toFixed(2), 'jumps', steep)
}
