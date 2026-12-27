let t = await Bun.file('src/game/grime.ts').text()
const one = (a: string, b: string) => { if (t.split(a).length !== 2) throw new Error(a); t = t.replace(a, () => b) }
one("* grimeOpen;\n    vec3 grimeDrawn =", "* grimeOpen;\n    if (grimeThrown > 0.02) {\n    vec3 grimeDrawn =")
one("float grimeStreaks = 0.6 * smoothstep(0.56, 0.7, grimeCloud(grimeDrawn)) * smoothstep(0.15, 0.5, grimeThrown);", "float grimeStreaks = grimeThrown > 0.15 ? 0.6 * smoothstep(0.56, 0.7, grimeCloud(grimeDrawn)) * smoothstep(0.15, 0.5, grimeThrown) : 0.0;")
one("* smoothstep(0.02, 0.2, grimeThrown);\n  }", "* smoothstep(0.02, 0.2, grimeThrown);\n    }\n  }")
one("    grimeClump = smoothstep(0.5, 0.68,", "    if (grimeCaked > 0.0) {\n    grimeClump = smoothstep(0.5, 0.68,")
one("smoothstep(0.0, 0.6, grimeMudSeat)), grimeCrusted);\n  }", "smoothstep(0.0, 0.6, grimeMudSeat)), grimeCrusted);\n    }\n  }")
const a = t.indexOf('    if (grimeThrown > 0.02) {'), indent = (from: number, to: number) => { t = t.slice(0, from) + t.slice(from, to).split('\n').map((l) => l ? `  ${l}` : l).join('\n') + t.slice(to) }
let s = t.indexOf('\n', a) + 1; indent(s, t.indexOf('\n    }\n  }', s))
s = t.indexOf('\n', t.indexOf('    if (grimeCaked > 0.0) {')) + 1; indent(s, t.indexOf('\n    }\n  }', s))
await Bun.write('src/game/grime.ts', t)
let u = await Bun.file('src/game/grime.test.ts').text()
const k = "  expect(paint.match(/if \\(grimeWorn\\) \\{/g)).toHaveLength(2)\n"
if (u.split(k).length !== 2) throw new Error('test')
u = u.replace(k, () => `${k}  expect(paint.indexOf('grimeDots(vGrimePosition * vec3(18.0')).toBeGreaterThan(
    paint.indexOf('if (grimeThrown > 0.02) {'),
  )
  expect(paint.indexOf('grimePlate = grimeCloud(')).toBeGreaterThan(
    paint.indexOf('if (grimeCaked > 0.0) {'),
  )
`)
await Bun.write('src/game/grime.test.ts', u)
