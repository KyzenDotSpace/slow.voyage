const { readModel } = await import(`${process.cwd()}/src/game/traffic-trials.ts`)
const { readBody } = await import(`${process.cwd()}/src/game/traffic.ts`)
const { trafficModels } = await import(`${process.cwd()}/src/game/traffic-fleet.ts`)
let sum = 0
for (const m of trafficModels) {
  const b = readBody(await readModel(m.id))
  const n = b.geometries.map((g: any) => [g.getAttribute('position').count, g.getIndex().count / 3])
  sum += n.reduce((a: number, x: any) => a + x[0], 0)
  console.log(m.id.padEnd(28), n.map((x: any) => x.join('/')).join('  '), b.halfWidth.toFixed(2), b.halfLength.toFixed(2))
}
console.log('vertices', sum)
