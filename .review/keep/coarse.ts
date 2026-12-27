import { MeshoptSimplifier as M } from '/home/user/slow.voyage/node_modules/meshoptimizer/meshopt_simplifier.js'
const { readModel } = await import(`${process.cwd()}/src/game/traffic-trials.ts`)
const { readBody } = await import(`${process.cwd()}/src/game/traffic.ts`)
const { trafficModels } = await import(`${process.cwd()}/src/game/traffic-fleet.ts`)
await M.ready
for (const m of trafficModels) {
  const g = readBody(await readModel(m.id)).geometries[4]
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array, c = g.getAttribute('color').array, s = g.getAttribute('_surface').array
  const i = Uint32Array.from(g.getIndex().array)
  const at = new Float32Array(p.length / 3 * 7)
  for (let v = 0; v < p.length / 3; v++) { for (let k = 0; k < 3; k++) { at[v*7+k] = n[v*3+k]; at[v*7+3+k] = c[v*3+k]/255 } at[v*7+6] = s[v*4+1]/32 }
  const out = []
  for (const slip of [0.06,0.1,0.15,0.2]) for (const flags of [['ErrorAbsolute'], ['ErrorAbsolute','Permissive'], ['ErrorAbsolute','Permissive','Prune']] as any) {
    const [a, e] = M.simplify(i, p, 3, 12, slip, flags)
    const mixed = (() => { let q = 0; for (let t = 0; t < a.length; t += 3) if (new Set([0,1,2].map((k) => s[a[t+k]*4+1])).size > 1) q++; return q })()
    out.push(`${slip}${flags.length}:${a.length/3}(${mixed})`)
  }
  const base = (() => { let q = 0; for (let t = 0; t < i.length; t += 3) if (new Set([0,1,2].map((k) => s[i[t+k]*4+1])).size > 1) q++; return q })()
  console.log(m.id.slice(0,14), i.length/3, 'mixed', base, out.join(' '))
}
