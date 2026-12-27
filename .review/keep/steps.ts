import * as THREE from 'three'
const root = process.argv[2]!
const { World, defaults } = await import(`${root}/src/game/world`)
const ground = await import(`${root}/src/game/ground`)
const open = await import(`${root}/src/game/open-ground`)
const { nodeSize } = await import(`${root}/src/game/open-grid`)
const { floraSteps } = await import(`${root}/src/game/boulders`)
const src = await Bun.file(`${root}/src/game/terrain.ts`).text()
const stream = await import(`${root}/src/game/tile-streaming`).catch(() => null)
const base = new THREE.Color('#4c5a32'), light = new THREE.Color('#7c8a4c')
const batches = { rows: 1, columns: Number(process.argv[3] ?? 32) }
const best: Record<string, Map<string, number>> = {}
for (let turn = 0; turn < 7; turn++) {
  const world = new World({ ...defaults, landscape: 'highlands' as const })
  for (let tile = 3; tile < 33; tile++) {
    const at = (level: number) => { const size = nodeSize(level); return { level, column: Math.floor((world.road(tile * 120).x + 200) / size), row: Math.floor((tile * 120) / size) } }
    const work: [string, Iterator<unknown>][] = [
      ['road ground', ground.groundRows(world, tile * 120, base, light, 96, 1, 32)],
      ['plants', floraSteps(world, tile * 120, 120, tile)],
      ['open 0', open.openGeometry(world, at(0), base, light, 1, 32)],
      ['open 2', open.openGeometry(world, at(2), base, light, 1, 32)],
    ]
    for (const [name, steps] of work) {
      const held = (best[name] ??= new Map())
      for (let n = 0; ; n++) { const t = performance.now(); const { done } = steps.next(); const d = performance.now() - t; const key = `${tile} ${n}`; if (turn > 1) held.set(key, Math.min(held.get(key) ?? 1e9, d)); if (done) break }
    }
  }
}
for (const [name, held] of Object.entries(best)) { const all = [...held.values()].sort((a, b) => b - a); console.log(name, 'steps', all.length, 'sum', all.reduce((a, b) => a + b, 0).toFixed(1), 'largest', all.slice(0, 4).map((v) => v.toFixed(3)).join(' '), 'median', all[all.length >> 1]!.toFixed(4)) }
