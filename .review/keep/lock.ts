import { MeshoptSimplifier as M } from '/home/user/slow.voyage/node_modules/meshoptimizer/meshopt_simplifier.js'
const { readModel } = await import(`${process.cwd()}/src/game/traffic-trials.ts`)
const { readBody } = await import(`${process.cwd()}/src/game/traffic.ts`)
const { trafficModels } = await import(`${process.cwd()}/src/game/traffic-fleet.ts`)
await M.ready
const sums: any = {}
for (const m of trafficModels) {
  const g = readBody(await readModel(m.id)).geometries[4]
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array, s = g.getAttribute('_surface').array
  const i = Uint32Array.from(g.getIndex().array)
  const N = p.length/3
  const at = new Float32Array(N * 5)
  for (let v = 0; v < N; v++) { for (let k = 0; k < 3; k++) at[v*5+k] = n[v*3+k]; at[v*5+3] = s[v*4+1]/32; at[v*5+4] = s[v*4] / 255 }
  const area = (i: Uint32Array) => { const out: any = {}; for (let t = 0; t < i.length; t += 3) { const [a,b,c] = [i[t]*3,i[t+1]*3,i[t+2]*3]; const u=[0,1,2].map(k=>p[b+k]-p[a+k]),v=[0,1,2].map(k=>p[c+k]-p[a+k]); const ar=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2; const k=s[i[t]*4+1]/32 + (s[i[t]*4]>127?'p':''); out[k]=(out[k]??0)+ar } return out }
  const cnt: any = {}; for (let t = 0; t < i.length; t += 3) { const k=s[i[t]*4+1]/32 + (s[i[t]*4]>127?'p':''); cnt[k]=(cnt[k]??0)+1 }
  console.log(m.id.slice(0,12), JSON.stringify(cnt))
  const lock = Uint8Array.from({length:N},(_, v)=>[1,3,4].includes(s[v*4+1]/32)?1:0)
  for (const [name, L, flags, slip] of [['plain',null,['ErrorAbsolute'],.08],['perm+lock',lock,['ErrorAbsolute','Permissive'],.08],['lock',lock,['ErrorAbsolute'],.08],['perm+lock.05',lock,['ErrorAbsolute','Permissive'],.05]] as any) {
    const [a] = M.simplifyWithAttributes(i, p, 3, at, 5, [.02,.02,.02,1,1], L, 36, slip, flags)
    const A=area(i), B=area(a); sums[name]=(sums[name]??0)+a.length/3
    console.log('   ', name.padEnd(13), a.length/3, Object.keys(A).sort().map(k=>`${k}:${((B[k]??0)/A[k]).toFixed(2)}`).join(' '))
  }
}
console.log(sums)
