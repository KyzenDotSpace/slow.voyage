const blank: any = new Proxy(() => blank, { get: (_, n) => (n === Symbol.toPrimitive ? () => 0 : blank), set: () => true, apply: () => blank }); (globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: () => blank }) }
const { Life } = await import(`${process.cwd()}/src/game/life.ts`)
const { World, defaults } = await import(`${process.cwd()}/src/game/world.ts`)
for (const landscape of ['forest','jungle','alpine']) {
  const settings = { ...defaults, landscape, season: landscape === 'alpine' ? 'winter' : defaults.season }
  const world = new World(settings); const life = new Life(world)
  let n = 0, all = 0, draws = 0, kinds = 0, shaded = 0, some = 0, far1 = 0, far2 = 0, most = 0
  for (let s = 500; s < 12500; s += 20) {
    const r = world.road(s)
    life.update(settings, { x: r.x, s, yaw: r.yaw, speed: 20, halfWidth: .9, front: 2, rear: 2 }, s / 20, true, true)
    const seen = life.placed.filter((p: any) => { const dx = p.x - r.x, ds = p.s - s, d = Math.hypot(dx, ds); return d < 5 || (-Math.sin(r.yaw) * dx + Math.cos(r.yaw) * ds) / d > .66 })
    n++; all += life.placed.length; draws += seen.length; most = Math.max(most, seen.length); if (seen.length) some++
    kinds += new Set(seen.map((p: any) => p.kind)).size
    for (const p of seen) { const d = Math.hypot(p.x - r.x, p.s - s); if (d > 120) far2++; else if (d > 60) far1++ }
    shaded += life.placed.filter((p: any) => Math.hypot(p.x - r.x, p.s - s) < 90).length
  }
  console.log(landscape, 'level', settings.life, 'placed', (all/n).toFixed(1), 'in view cone', (draws/n).toFixed(1), 'most', most, 'kinds', (kinds/n).toFixed(1), 'within 90 m', (shaded/n).toFixed(1), 'seen 60-120', (far1/n).toFixed(1), 'beyond 120', (far2/n).toFixed(1))
}
