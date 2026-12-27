import { resolved } from '../../src/game/shader-weight'
type T = string
interface X { t: T; s: string; k: number; r: number; inv: boolean }
const sizes: Record<string, number> = { float: 1, int: 1, uint: 1, bool: 1, vec2: 2, vec3: 3, vec4: 4, ivec2: 2, ivec3: 3, ivec4: 4, uvec2: 2, uvec3: 3, uvec4: 4, bvec2: 2, bvec3: 3, bvec4: 4, mat2: 4, mat3: 9, mat4: 16 }
const size = (t: T) => sizes[t] ?? 1
export const price = { read: 16, div: 6, root: 8, exp: 5, sine: 14, branch: 2 }
const fnCost = (name: string, n: number, args: X[]): number | null => {
  switch (name) {
    case 'radians': case 'degrees': return n
    case 'abs': case 'saturate': case 'float': case 'int': case 'bool': case 'uint': return 0
    case 'floor': case 'fract': case 'sign': case 'ceil': case 'min': case 'max': case 'step': case 'dFdx': case 'dFdy': case 'not': case 'isnan': case 'isinf': return n
    case 'lessThan': case 'greaterThan': case 'lessThanEqual': case 'greaterThanEqual': case 'all': case 'any': case 'equal': return size(args[0]!.t)
    case 'fwidth': return n * 3
    case 'clamp': return args[1]!.s.trim() === '0.0' && args[2]!.s.trim() === '1.0' ? 0 : 2 * n
    case 'mix': return 2 * n
    case 'mod': return n * (2 + price.div)
    case 'smoothstep': return n * (args[0]!.inv && args[1]!.inv ? 4 : 5 + price.div)
    case 'sin': case 'cos': case 'tan': case 'asin': case 'acos': case 'atan': return price.sine * n
    case 'exp': case 'log': case 'exp2': case 'log2': return price.exp * n
    case 'pow': return 2 * price.exp * n
    case 'sqrt': case 'inversesqrt': return price.root * n
    case 'dot': return size(args[0]!.t)
    case 'length': return size(args[0]!.t) + price.root
    case 'distance': return 2 * size(args[0]!.t) + price.root
    case 'normalize': return 2 * size(args[0]!.t) + price.root
    case 'cross': return 6
    case 'reflect': return 9
    case 'transpose': case 'inverse': return name === 'inverse' ? 40 : 0
    case 'textureSize': return 1
    case 'texelFetch': return 0
  }
  if (/^(b|i|u)?vec\d$|^mat\d$/.test(name)) return 0
  if (/^texture/.test(name)) return 0
  return null
}
const fnType = (name: string, args: X[]): T => {
  if (/^(b|i|u)?vec\d$|^mat\d$|^(float|int|bool|uint)$/.test(name)) return name
  if (/^texture|texelFetch/.test(name)) return /Shadow/.test(args[0]!.t) ? 'float' : name === 'textureSize' ? 'ivec2' : 'vec4'
  if (['dot', 'length', 'distance'].includes(name)) return 'float'
  if (['all', 'any'].includes(name)) return 'bool'
  if (/^(lessThan|greaterThan|equal)/.test(name)) return `bvec${size(args[0]!.t)}`
  if (['step', 'smoothstep'].includes(name)) return args[args.length - 1]!.t
  if (['cross'].includes(name)) return 'vec3'
  return args[0]!.t
}
interface Fn { ret: T; params: T[]; from?: number; names?: string[]; arrs?: string[]; quals?: string[]; clones: Map<string, string> }
export function instrument(source: string, sections: [string, RegExp][], slice = -1) {
  let stood = 0
  const macro = /^#define cloudLight\(place\) (.*)$/m.exec(source)?.[1]
  if (macro) source = source.replace(/^#define cloudLight\(place\).*$/m, '').replace(/directLight\.color \*= cloudLight\( ?([\w]+) ?\)/g, (_, p) => `directLight.color *= ${macro.replace(/\bplace\b/g, p)}`)
  const clean = resolved(source.replace(/^#version.*$/m, '').replace(/\( (\d) - 0 \+ 0 \)/g, '$1'), { __VERSION__: 300, GL_ES: 1 })
  let live = clean
  for (let turn = 0; turn < 4; turn++) {
    const uses = new Map<string, number>()
    for (const [w] of live.matchAll(/\b[A-Za-z_]\w*\b/g)) uses.set(w, (uses.get(w) ?? 0) + 1)
    const next = live.replace(/^[ \t]*(?:const )?(?:float|bool|vec[234]|mat3) (\w+)(?: = [^;]*)?;[ \t]*$/gm, (whole, name) => (uses.get(name) === 1 && live.indexOf(whole) > live.indexOf('void main') ? '' : whole))
    if (next === live) break
    live = next
  }
  const toks = live.match(/(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[uf]?|0x[\da-fA-F]+u?|\w+|[+\-*/<>=!]=|&&|\|\||\^\^|\+\+|--|<<|>>|[^\s\w]/g) ?? []
  let at = 0
  const fns = new Map<string, Fn[]>()
  const structs = new Map<string, Map<string, T>>()
  const scopes: Map<string, { t: T; inv: boolean }>[] = [new Map()]
  const peek = (n = 0) => toks[at + n] ?? ''
  const take = (want?: string) => { const w = toks[at++]!; if (want && w !== want) throw new Error(`want ${want} got ${w} near ${toks.slice(at - 15, at + 8).join(' ')}`); return w }
  const accept = (w: string) => (peek() === w ? (at++, true) : false)
  const find = (name: string) => { for (let i = scopes.length - 1; i >= 0; i--) { const f = scopes[i]!.get(name); if (f) return f } return null }
  const isType = (w: string) => w in sizes || structs.has(w) || w === 'void' || /sampler/.test(w)
  const quals = new Set(['const', 'in', 'out', 'inout', 'highp', 'mediump', 'lowp', 'uniform', 'flat', 'smooth', 'precise', 'varying', 'invariant'])
  const joinT = (a: T, b: T) => (/^mat/.test(a) && /^vec/.test(b) ? b : /^mat/.test(b) && /^vec/.test(a) ? a : size(a) >= size(b) ? a : b)
  const levels = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']]
  const tl = (x: X) => (x.k || x.r ? `tallied(${x.k.toFixed(1)}, ${x.r.toFixed(1)}, ${x.s})` : x.s)
  function expr(): X {
    const c = binary(0)
    if (!accept('?')) return c
    const a = expr(); take(':'); const b = expr()
    const inv = c.inv && a.inv && b.inv
    const wide = size(a.t) >= size(b.t) ? a.t : b.t
    return { t: wide, s: `(${c.s} ? ${tl(a)} : ${tl(b)})`, k: c.k + (c.inv ? 0 : price.branch), r: c.r, inv }
  }
  function binary(l: number): X {
    const ops = levels[l]
    if (!ops) return unary()
    let a = binary(l + 1)
    while (ops.includes(peek())) {
      const op = take(); const b = binary(l + 1)
      const inv = a.inv && b.inv
      if (op === '&&' || op === '||') { a = { t: 'bool', s: `(${a.s} ${op} ${tl(b)})`, k: a.k + (inv ? 0 : 1), r: a.r, inv }; continue }
      const compare = ['==', '!=', '<', '>', '<=', '>='].includes(op)
      const t = compare ? 'bool' : joinT(a.t, b.t)
      const n = Math.max(size(a.t), size(b.t))
      const mat = (/^mat/.test(a.t) || /^mat/.test(b.t)) && op === '*' && a.t !== 'float' && b.t !== 'float'
      const cost = inv ? 0 : mat ? (/^mat/.test(a.t) && /^mat/.test(b.t) ? 27 : Math.max(size(a.t), size(b.t))) : op === '/' && !b.inv ? price.div * n : n
      a = { t, s: `(${a.s} ${op} ${b.s})`, k: a.k + b.k + cost, r: a.r + b.r, inv }
    }
    return a
  }
  function unary(): X {
    for (const op of ['-', '+', '!', '~', '++', '--']) if (accept(op)) { const x = unary(); return { ...x, s: `(${op}${x.s})` } }
    let x = primary()
    for (;;) {
      if (accept('.')) {
        const f = take(); const st = structs.get(x.t.replace(/\[.*/, ''))
        if (f === 'length') { take('('); take(')'); x = { ...x, t: 'int', s: `${x.s}.length()` }; continue }
        const t = st ? (st.get(f) ?? 'float') : f.length === 1 ? (/^[iub]/.test(x.t) ? { i: 'int', u: 'uint', b: 'bool' }[x.t[0] as 'i'] : 'float') : `${/^[iub]/.test(x.t) ? x.t[0] : ''}vec${f.length}`
        x = { ...x, t, s: `${x.s}.${f}` }
      } else if (accept('[')) { const i = expr(); take(']'); const t = /\[/.test(x.t) ? x.t.replace(/\[.*/, '') : /^mat(\d)/.test(x.t) ? `vec${x.t[3]}` : /sampler|struct/.test(x.t) || structs.has(x.t) ? x.t : 'float'; x = { t, s: `${x.s}[${i.s}]`, k: x.k + i.k, r: x.r + i.r, inv: x.inv && i.inv } } else if (peek() === '++' || peek() === '--') { x = { ...x, s: `${x.s}${take()}`, k: x.k + 1 } } else return x
    }
  }
  let clones = ''
  let assigned = new Set<string>()
  function changedIn(from: number, to: number) { const out = new Set<string>(); for (let i = from; i < to; i++) if (/^([+\-*/]?=|\+\+|--)$/.test(toks[i]!)) { let j = i - 1; while (toks[j] === ']' || toks[j - 1] === '.') { if (toks[j] === ']') { while (toks[j] !== '[') j--; j-- } else j -= 2 } const before = toks[j - 1] ?? ''; if (!(isType(before) && toks[i] === '=')) out.add(toks[j]!) } return out }
  function endOf(from: number) { let d = 0; for (let i = from; ; i++) { if (toks[i] === '{') d++; if (toks[i] === '}' && --d === 0) return i } }
  function clone(name: string, f: Fn, sign: string): string {
    if (f.from === undefined) return name
    const id = `${sign}|${f.params.join()}`
    const known = f.clones.get(id); if (known) return known
    const made = `${name}_${sign}`; f.clones.set(id, made)
    const back = at, held = scopes.splice(1), was = assigned
    at = f.from; assigned = changedIn(f.from, endOf(f.from))
    scopes.push(new Map(f.params.map((p, i) => [f.names![i]!, { t: p + f.arrs![i]!, inv: sign[i] === '1' && !assigned.has(f.names![i]!) }])))
    const text = block()
    clones += `${f.ret} ${made}(${f.params.map((p, i) => `${f.quals![i]}${p} ${f.names![i]}${f.arrs![i]}`).join(', ')}) ${text}`
    at = back; scopes.splice(1); scopes.push(...held); assigned = was
    return made
  }
  function primary(): X {
    const w = take()
    if (w === '(') { const x = expr(); take(')'); return { ...x, s: `(${x.s})` } }
    if (/^[\d.]/.test(w)) return { t: /[.eE]/.test(w) && !/^0x/.test(w) ? 'float' : 'int', s: w, k: 0, r: 0, inv: true }
    if (w === 'true' || w === 'false') return { t: 'bool', s: w, k: 0, r: 0, inv: true }
    if (accept('(')) {
      const args: X[] = []
      while (!accept(')')) { args.push(expr()); accept(',') }
      const k = args.reduce((s, a) => s + a.k, 0), r = args.reduce((s, a) => s + a.r, 0)
      const inv = args.every((a) => a.inv)
      const s = `${w}(${args.map((a) => a.s).join(', ')})`
      const own = fns.get(w)
      if (own) {
        const f = own.find((f) => f.params.length === args.length && f.params.every((p, i) => p === args[i]!.t.replace(/\[.*/, ''))) ?? own.find((f) => f.params.length === args.length) ?? own[0]!
        const sign = args.map((a, i) => (a.inv && !/out/.test(f.quals?.[i] ?? '') ? '1' : '0')).join('')
        const all = args.length > 0 && !sign.includes('0') && !/texture|gl_|varying/.test(w)
        return { t: f.ret, s: `${clone(w, f, sign)}(${args.map((a) => a.s).join(', ')})`, k, r, inv: false, ...(all ? {} : {}) }
      }
      if (structs.has(w)) return { t: w, s, k, r, inv }
      if (/^texture(?!Size)|^texelFetch/.test(w)) return { t: fnType(w, args), s, k, r: r + 1, inv: false }
      const t = fnType(w, args)
      const n = Math.max(size(t), ...args.map((a) => size(a.t)))
      const c = fnCost(w, n, args)
      if (c === null) throw new Error(`unknown fn ${w}`)
      return { t, s, k: k + (inv ? 0 : c), r, inv: inv && !/^dF|fwidth/.test(w) }
    }
    const v = find(w)
    return { t: v?.t ?? 'float', s: w, k: 0, r: 0, inv: v?.inv ?? /^[A-Z_0-9]+$/.test(w) }
  }
  function decl(inv: boolean): { s: string; k: number; r: number } {
    let t = take(); let out = t, k = 0, r = 0
    let arr = ''
    if (peek() === '[') { while (peek() !== ']') arr += take(); arr += take(); out += arr }
    do {
      const name = take(); let own = arr
      let suffix = ''
      if (peek() === '[') { while (peek() !== ']') suffix += take(); suffix += take(); own = suffix }
      let s = ` ${name}${suffix}`; let i = inv
      if (accept('=')) { const x = expr(); s += ` = ${x.s}`; k += x.k; r += x.r; i = x.inv && (inv || !assigned.has(name)) }
      scopes.at(-1)!.set(name, { t: t + (own ? own : ''), inv: i })
      out += s
      if (peek() === ',') out += ','
    } while (accept(','))
    return { s: out, k, r }
  }
  const assignOps = new Set(['=', '+=', '-=', '*=', '/='])
  function assign(): { s: string; k: number; r: number } {
    const left = unary()
    if (assignOps.has(peek())) { const op = take(); const v = expr(); const c = op === '=' ? 0 : op === '/=' && !v.inv ? price.div * size(left.t) : size(left.t); return { s: `${left.s} ${op} ${v.s}`, k: left.k + v.k + c, r: v.r + left.r } }
    return left
  }
  const add = (k: number, r: number) => (k || r ? `tally(${k.toFixed(1)}, ${r.toFixed(1)}); ` : '')
  let topIn = ''
  let current = 0
  function block(): string { take('{'); scopes.push(new Map()); let out = '{\n'; while (!accept('}')) out += statement(); scopes.pop(); return `${out}}\n` }
  function statement(): string {
    if (peek() === '{') return block()
    if (accept(';')) return ''
    if (accept('if')) {
      take('('); const c = expr(); take(')'); const body = statement()
      let s = `${add(c.k + (c.inv ? 0 : price.branch), c.r)}if (${c.s}) { ${body} }`
      if (accept('else')) s += ` else { ${statement()} }`
      return `${s}\n`
    }
    if (accept('for')) {
      take('('); scopes.push(new Map())
      const init = isType(peek()) || quals.has(peek()) ? decl(false) : assign(); take(';')
      const c = expr(); take(';'); const step = assign(); take(')')
      const body = statement(); scopes.pop()
      return `for (${init.s}; ${c.s}; ${step.s}) { ${add(c.k + step.k + price.branch, c.r)}${body} }\n`
    }
    if (accept('while')) { take('('); const c = expr(); take(')'); return `while (${c.s}) { ${add(c.k + 2, c.r)}${statement()} }\n` }
    if (accept('return')) { if (accept(';')) return 'return;\n'; const x = expr(); take(';'); return `{ ${add(x.k, x.r)}return ${x.s}; }\n` }
    if (['discard', 'break', 'continue'].includes(peek())) { const w = take(); take(';'); return `${w};\n` }
    let con = false, q = ''
    while (quals.has(peek())) { const w = take(); if (w === 'const') con = true; if (w !== 'const') q += `${w} `; else q += 'const ' }
    if (isType(peek()) && peek(1) !== '(' ) { const d = decl(con); take(';'); return `${con ? '' : add(d.k, d.r)}${q}${d.s};\n` }
    const a = assign(); take(';'); return `${add(a.k, a.r)}${a.s};\n`
  }
  let head = ''
  let body = ''
  let sections_ = ['start']
  while (at < toks.length) {
    if (accept(';')) continue
    if (peek() === 'precision') { while (peek() !== ';') head += `${take()} `; take(); head += ';\n'; continue }
    if (peek() === 'layout') { while (peek() !== ')') head += take(); head += `${take()} ` }
    if (peek() === 'struct') { take(); const name = take(); take('{'); const m = new Map<string, T>(); let s = `struct ${name} {`; while (!accept('}')) { while (quals.has(peek())) s += `${take()} `; const t = take(); s += `${t} `; do { const f = take(); m.set(f, t); s += f; if (peek() === '[') { while (peek() !== ']') s += take(); s += take() } if (peek() === ',') s += ',' } while (accept(',')); take(';'); s += '; ' } structs.set(name, m); if (peek() !== ';') { throw new Error('struct var') } take(';'); head += `${s}};\n`; continue }
    let q = ''; let con = false, uni = false
    while (quals.has(peek())) { const w = take(); if (w === 'const') con = true; if (w === 'uniform') uni = true; q += `${w} ` }
    if (uni && !isType(peek())) { while (peek() !== ';') q += `${take()} `; take(); head += `${q};\n`; continue }
    if (isType(peek()) && peek(2) === '(') {
      const ret = take(); const name = take(); take('(')
      const scope = new Map<string, { t: T; inv: boolean }>(); const params: T[] = []; const names: string[] = [], arrs: string[] = [], qs: string[] = []; let text = ''
      while (!accept(')')) { let pq = ''; while (quals.has(peek())) pq += `${take()} `; const t = take(); if (t === 'void') continue; const n = isType(t) && !/^[,)]$/.test(peek()) ? take() : ''; let arr = ''; if (peek() === '[') { while (peek() !== ']') arr += take(); arr += take() } params.push(t); names.push(n); arrs.push(arr); qs.push(pq); scope.set(n, { t: t + arr, inv: false }); text += `${text ? ', ' : ''}${pq}${t} ${n}${arr}`; accept(',') }
      const list = fns.get(name) ?? []; if (accept(';')) continue
      list.push({ ret, params, names, arrs, quals: qs, from: at, clones: new Map() }); fns.set(name, list)
      scopes.push(scope)
      if (name !== 'main') { void text; at = endOf(at) + 1 } else {
        assigned = changedIn(at, endOf(at)); take('{'); let out = ''
        while (!accept('}')) {
          const from = at; const s = statement(); const original = toks.slice(from, at).join(' ')
          if (slice >= 0) { const spot = stood++ - slice; const want = spot >= 0 && spot < 13 ? spot + 1 : 0; if (want) sections_[want] = original.slice(0, 110); if (want !== current) { current = want; out += `tallySection = ${want};\n` } }
          else for (const [n, re] of sections) if (re.test(original) && !sections_.includes(n)) { sections_.push(n); current = sections_.length - 1; out += `tallySection = ${current};\n`; break }
          out += s
        }
        body = out
      }
      scopes.pop(); continue
    }
    const before = scopes[0]!.size; void before
    const d = decl(con || uni); take(';'); head += `${q}${d.s};\n`
  }
  return { head: head + clones, body, sections: sections_ }
}
export const tallyHead = `
float tallyWork[16]; float tallyRead[16]; int tallySection = 0;
void tally(float k, float r) { tallyWork[tallySection] += k; tallyRead[tallySection] += r; }
${['float', 'vec2', 'vec3', 'vec4', 'bool', 'int'].map((t) => `${t} tallied(float k, float r, ${t} v) { tally(k, r); return v; }`).join('\n')}

#define saturate(a) clamp(a, 0.0, 1.0)
`
export function counted(source: string, sections: [string, RegExp][], slice = -1) {
  const { head, body, sections: names } = instrument(source, sections, slice)
  const cut = head.search(/precision [^;]*;/)
  void cut
  const outs = Array.from({ length: 8 }, (_, i) => `layout(location = ${i}) out highp vec4 tallyOut${i};`).join('\n')
  const flat = head.replace(/layout\([^)]*\)\s*out[^;]*;/g, 'vec4 pc_fragColor;').replace(/\bout (highp )?vec4 pc_fragColor;/, 'vec4 pc_fragColor;')
  const lines = flat.split('\n'); const p = lines.filter((l) => l.startsWith('precision')); const rest = lines.filter((l) => !l.startsWith('precision'))
  const writes = Array.from({ length: 8 }, (_, i) => `tallyOut${i} = vec4(${[0, 1].map((j) => `tallyWork[${i * 2 + j}], tallyRead[${i * 2 + j}]`).join(', ')});`).join('\n')
  return { text: `#version 300 es\n${p.join('\n')}\n${outs}\n${tallyHead}\n${rest.join('\n')}\nvoid main() {\nfor (int i = 0; i < 16; i++) { tallyWork[i] = 0.0; tallyRead[i] = 0.0; }\n${body}\ntallyWork[15] += 1.0;\n${writes}\n}`, sections: names }
}
if (import.meta.main) { const r = counted(await Bun.file(process.argv[2]!).text(), []); await Bun.write('/tmp/inst.glsl', r.text); console.log(r.text.length, r.sections) }
