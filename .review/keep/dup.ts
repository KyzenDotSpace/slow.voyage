import { compiled } from '../../src/game/ground-probe'
import { defaults } from '../../src/game/world'
Reflect.set(globalThis, 'document', { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) })
const t = compiled({ ...defaults, landscape: 'alpine', season: 'winter' }).shader.fragmentShader
await Bun.write('.review/alpine.glsl', t)
const found = new Map<string, number>()
for (const m of t.matchAll(/(?=(\b[\w.]+\([^;{}]{12,90}?\)))/g)) { const s = m[1]!; let d = 0; let ok = true; for (const c of s) { if (c === '(') d++; if (c === ')') d-- ; if (d < 0) ok = false } if (ok && d === 0) found.set(s, (found.get(s) ?? 0) + 1) }
console.log(t.length, [...found].filter(([, n]) => n > 1).sort((a, b) => (b[1] - 1) * b[0].length - (a[1] - 1) * a[0].length).slice(0, 25).map(([s, n]) => `${n}x ${s}`).join('\n'))
