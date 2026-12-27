const { readModel } = await import(`${process.cwd()}/src/game/traffic-trials.ts`)
const { readBody } = await import(`${process.cwd()}/src/game/traffic.ts`)
const { farBody } = await import(`${process.cwd()}/src/game/far-body.ts`)
const { trafficModels } = await import(`${process.cwd()}/src/game/traffic-fleet.ts`)
for (const m of trafficModels) {
  const far = readBody(await readModel(m.id)).geometries[4]
  const area = (g: any) => { const p = g.getAttribute('position').array, s = g.getAttribute('_surface').array, i = g.getIndex().array, out: any = {}
    for (let t = 0; t < i.length; t += 3) { const [a,b,c] = [i[t]*3,i[t+1]*3,i[t+2]*3]; const u=[0,1,2].map(k=>p[b+k]-p[a+k]),v=[0,1,2].map(k=>p[c+k]-p[a+k]); const ar=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2; const k=s[i[t]*4+1]/32 + (s[i[t]*4]>127?'p':''); out[k]=(out[k]??0)+ar } return out }
  const [a,b] = [area(far), area(await farBody(far))]
  console.log(m.id.slice(0,12), Object.keys(a).sort().map(k=>`${k}:${a[k].toFixed(3)}>${(b[k]??0).toFixed(3)}`).join('  '))
}
