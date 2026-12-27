const m = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1] ?? 0
for (const set of ['base', 'survey-after', 'before', 'after']) {
  const by = new Map<string, number[]>()
  for (const f of new Bun.Glob('*.json').scanSync(`.review/ls/full-${set}`)) for (const s of await Bun.file(`.review/ls/full-${set}/${f}`).json()) if (/^call (life\.update|terrain\.trees\.update|draw\.main|draw\.mirror|pilot\.plan|minimap\.draw|voyage\.driveTraffic|terrain\.update|audio\.burst)$/.test(s.name)) by.set(s.name, [...(by.get(s.name) ?? []), s.middle])
  console.log(set, [...by].sort().map(([n, v]) => `${n.slice(5)} ${m(v).toFixed(3)}`).join('  '))
}
const one = async (s: string, f: string) => (await Bun.file(`.review/ls/full-${s}/${f}`).json()).find((e: any) => e.name === 'call life.update')?.middle.toFixed(3)
for (const l of ['alpine-summer', 'jungle-summer', 'alpine-winter', 'jungle-winter']) console.log(l, await one('after', `${l}-130.json`), await one('before', `${l}-130.json`))
