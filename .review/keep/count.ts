Reflect.set(globalThis, 'document', { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) })
const { programsFor, spotsOf } = await import('../../src/game/ground-probe')
const { defaults } = await import('../../src/game/world')
let [all, allNow] = [0, 0]
for (const season of ['summer', 'autumn'] as const)
for (const name of ['meadow', 'verge', 'cut', 'rock', 'cliff', 'shore', 'grove'] as const) {
  const settings = { ...defaults, season }
  const line = []
  for (const reach of [10, 22, 45, 70, 140, 230, 400]) {
    const [a, b] = [false, true].map((own) => { const p = programsFor('highlands', false, season, own); let w = 0, r = 0; for (const s of spotsOf(settings, name, 30, [reach], {}, own)) { const q = p.near.quad(s.own); w += q.weight; r += q.total } return [w / 30, r / 30] })
    line.push(`${reach}: ${a[0].toFixed(0)}>${b[0].toFixed(0)} (${((b[0] / a[0] - 1) * 100).toFixed(1)}%) r ${a[1].toFixed(1)}>${b[1].toFixed(1)}`)
    all += a[0]; allNow += b[0]
  }
  console.log(season, name, line.join(' | '))
}
console.log('all', ((allNow / all - 1) * 100).toFixed(2), '%')
