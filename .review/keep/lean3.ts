const p = 'src/game/far-cast.ts'
let t = await Bun.file(p).text()
const swap = (a: string, b: string) => { if (t.split(a).length !== 2) throw new Error(a); t = t.replace(a, b) }
swap(`import * as THREE from 'three'\n`, `import * as THREE from 'three'\nimport { paced } from './paced'\nimport { finished, type Steps } from './steps'\n`)
swap(`export function leanCast(geometry: THREE.BufferGeometry, span: number) {`, `function* leanSteps(geometry: THREE.BufferGeometry, span: number): Steps<THREE.BufferGeometry[]> {`)
swap(`  for (const error of slip) {\n`, `  for (const error of slip) {\n    yield\n`)
swap(`  leaned.set(geometry, steps)
  return steps
}
`, `  leaned.set(geometry, steps)
  return steps
}

export const leanCast = (geometry: THREE.BufferGeometry, span: number) =>
  finished(leanSteps(geometry, span))

function* whileWanted(steps: Steps<unknown>, wanted: () => boolean): Steps<void> {
  while (wanted() && !steps.next().done) yield
}
`)
swap(`  await new Promise((settle) => setTimeout(settle))
  if (wanted()) leanCast(geometry, span)
`, `  await paced(whileWanted(leanSteps(geometry, span), wanted))
`)
await Bun.write(p, t)
