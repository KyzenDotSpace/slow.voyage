import { MeshoptSimplifier as M } from '/home/user/slow.voyage/node_modules/meshoptimizer/meshopt_simplifier.js'
const { readModel } = await import(`${process.cwd()}/src/game/traffic-trials.ts`)
const { readBody } = await import(`${process.cwd()}/src/game/traffic.ts`)
const { trafficModels } = await import(`${process.cwd()}/src/game/traffic-fleet.ts`)
await M.ready
for (const m of trafficModels) {
  const g = readBody(await readModel(m.id)).geometries[4]
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array, s = g.getAttribute('_surface').array
  const i = Uint32Array.from(g.getIndex().array)
  const at = new Float32Array(p.length / 3 * 5)
  for (let v = 0; v < p.length / 3; v++) { for (let k = 0; k < 3; k++) at[v*5+k] = n[v*3+k]; at[v*5+3] = s[v*4+1]/32; at[v*5+4] = s[v*4] / 255 }
  const out = []
  for (const slip of [0.1]) for (const [w, k] of [[0,0],[0,.3],[0,1],[.02,.3],[.05,.3],[.05,1]] as any) {
    const t0 = performance.now()
    const [a] = M.simplifyWithAttributes(i, p, 3, at, 5, [w,w,w,k,k], null, 12, slip, ['ErrorAbsolute','Permissive'])
    const ms = performance.now() - t0
    let q = 0, area = [0,0]; for (let t = 0; t < a.length; t += 3) if (new Set([0,1,2].map((c) => `${s[a[t+c]*4+1]}`)).size > 1) q++
    out.push(`${w}/${k}:${a.length/3}(${q}) ${new Set(a).size}v ${ms.toFixed(1)}ms`)
  }
  console.log(m.id.slice(0,14), i.length/3, out.join('  '))
}
