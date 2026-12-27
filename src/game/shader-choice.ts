import * as THREE from 'three'

export type Settled = Readonly<Record<string, number>>

type Shader = Pick<THREE.WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>
type Fixed = number | boolean

interface Part {
  text: string
  type?: string
  value?: Fixed
  weight?: number
  open?: boolean
  alone?: string
  even?: number
}

type Note =
  | { kind: 'declared'; name: string; type: string; value?: string }
  | { kind: 'changed'; name: string; operator: string; value: string; whole: boolean }
  | { kind: 'loose' | 'method'; name: string }
  | { kind: 'macro'; name: string; value: Fixed }

interface Facts {
  settled: Settled
  known: ReadonlyMap<string, Fixed>
  unread: ReadonlySet<string>
  changes: ReadonlyMap<string, readonly Extract<Note, { kind: 'changed' }>[]>
  repeated: ReadonlySet<string>
  shared: ReadonlySet<string>
}

const token =
  /#[^\n]*|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?|\w+|[+\-*/<>=!]=|&&|\|\||\+\+|--|[^\s\w]/g
const named = /[A-Za-z_]\w*/g
const starts = /^[A-Za-z_]/
const levels = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']]
const operators = new Set(['=', '+=', '-=', '*=', '/='])
const vector = /^vec[234]$/
const kept = new Set(
  'abs ceil clamp cos dFdx dFdy exp floor fract fwidth inversesqrt max min mix mod normalize pow sign sin smoothstep sqrt step'.split(
    ' ',
  ),
)
const compared: Record<string, (left: number, right: number) => boolean> = {
  '<': (left, right) => left < right,
  '>': (left, right) => left > right,
  '<=': (left, right) => left <= right,
  '>=': (left, right) => left >= right,
  '==': (left, right) => left === right,
  '!=': (left, right) => left !== right,
}
const summed: Record<string, (left: number, right: number) => number> = {
  '+': (left, right) => left + right,
  '-': (left, right) => left - right,
  '*': (left, right) => left * right,
}
const worked: Record<string, (...parts: number[]) => number> = {
  max: Math.max,
  min: Math.min,
  step: (edge = 0, value = 0) => (value < edge ? 0 : 1),
}

function written(value: number) {
  const single = Math.fround(value)
  for (let digits = 1; digits < 9; digits++) {
    const short = Number(single.toPrecision(digits))
    if (Math.fround(short) === single)
      return Number.isInteger(short) ? short.toFixed(1) : String(short)
  }
  return String(single)
}

function fixed(value: Fixed, type = 'float'): Part {
  if (typeof value === 'boolean') return { text: String(value), type: 'bool', value }
  if (type !== 'float') return { text: `${type}(${written(value)})`, type, even: value }
  return { text: written(value), type, value, even: value }
}

function wider(left: Part, right: Part) {
  if (!left.type || !right.type) return undefined
  if (left.type === right.type) return left.type
  if (left.type === 'float' && vector.test(right.type)) return right.type
  if (right.type === 'float' && vector.test(left.type)) return left.type
  return undefined
}

function joined(operator: string, left: Part, right: Part): Part | null {
  if (operator === '&&' || operator === '||') {
    const open = operator === '&&'
    if (left.value === open) return right
    if (right.value === open) return left
    return left.value === !open || right.value === !open ? fixed(!open) : null
  }
  const [from, to] = [left.value ?? left.weight, right.value ?? right.weight]
  const compare = compared[operator]
  if (compare)
    return typeof from === 'number' && typeof to === 'number' ? fixed(compare(from, to)) : null
  const sum = summed[operator]
  if (sum && typeof left.value === 'number' && typeof right.value === 'number')
    return fixed(sum(left.value, right.value))
  const type = wider(left, right)
  if (!type) return null
  const nothing = operator === '*' || operator === '/' ? 1 : 0
  if (right.even === nothing && left.type === type) return left
  if (left.even === nothing && right.type === type && (operator === '*' || operator === '+'))
    return right
  return operator === '*' && (left.even === 0 || right.even === 0) ? fixed(0, type) : null
}

function closed(part: Part): Part {
  return part.open ? { ...part, text: `(${part.text})`, open: false, alone: part.text } : part
}

function called(name: string, inputs: Part[], text: string, own: string | undefined): Part {
  const [first, second, third] = inputs
  if (name === 'mix' && first && second && third) {
    if (third.even === 0) return closed(first)
    if (third.even === 1) return closed(second)
  }
  const work = worked[name]
  const values = inputs.map((part) => part.value).filter((value) => typeof value === 'number')
  if (work && values.length === inputs.length) return fixed(work(...values))
  if (vector.test(name))
    return { text, type: name, even: inputs.length === 1 ? first?.even : undefined }
  if (own) return { text, type: own }
  if (name === 'dot' || name === 'length' || name === 'float') return { text, type: 'float' }
  if (name.startsWith('texture')) return { text, type: 'vec4' }
  if (!kept.has(name)) return { text }
  return { text, type: inputs.reduce((sum, part) => ({ text, type: wider(sum, part) })).type }
}

function bare(body: string) {
  return /^[\s{}]*$/.test(body)
}

class Reader {
  notes: Note[] = []
  private tokens: { text: string; from: number; to: number }[]
  private at = 0
  private depth = 0
  private branch = 0
  private method = ''
  private types = new Map<string, string>()
  private met = new Map<string, number>()
  private gone = new Set<string>()

  constructor(
    private source: string,
    private facts: Facts,
    types?: Map<string, string>,
  ) {
    if (types) this.types = types
    this.tokens = Array.from(source.matchAll(token), (match) => ({
      text: match[0],
      from: match.index,
      to: match.index + match[0].length,
    }))
  }

  text() {
    let text = ''
    while (this.at < this.tokens.length) text += this.gap() + this.outer()
    return text + this.source.slice(this.tokens[this.at - 1]?.to ?? 0)
  }

  private peek(ahead = 0) {
    return this.tokens[this.at + ahead]?.text ?? ''
  }

  private gap() {
    return this.source.slice(
      this.tokens[this.at - 1]?.to ?? 0,
      this.tokens[this.at]?.from ?? this.source.length,
    )
  }

  private take(expected?: string) {
    const text = this.peek()
    if (!text || (expected !== undefined && text !== expected))
      throw new Error(`Expected ${expected} but met ${text} in ${this.method}`)
    this.at++
    return text
  }

  private since(from: number) {
    return this.source.slice(this.tokens[from]?.from, this.tokens[this.at - 1]?.to)
  }

  private declare(name: string, type: string, value?: string) {
    this.notes.push({ kind: 'declared', name, type, value })
    this.types.set(name, this.types.has(name) && this.types.get(name) !== type ? '' : type)
  }

  private outer(): string {
    const first = this.peek()
    if (first.startsWith('#')) return this.directive()
    if (/^(?:uniform|centroid|varying|attribute|precision)$/.test(first)) return this.input()
    return this.peek(2) === '(' ? this.definition() : this.statement()
  }

  private input() {
    const from = this.at
    while (this.take() !== ';');
    const line = this.since(from)
    const [, type = '', name = '', list = ''] = /(\w+) (\w+)(\[\d+\])?;$/.exec(line) ?? []
    if (this.facts.unread.has(name)) return ''
    this.declare(name, list ? '' : type)
    return line
  }

  private definition() {
    const from = this.at
    const mark = this.notes.length
    const type = this.take()
    const name = this.take()
    this.take('(')
    while (this.peek() !== ')') {
      if (/^[,)]$/.test(this.peek(1))) {
        this.declare(this.peek(), this.peek(-1))
        this.notes.push({ kind: 'loose', name: this.peek() })
      }
      this.take()
    }
    this.take(')')
    const head = this.since(from)
    const key = `${name}(`
    this.types.set(key, this.types.has(key) && this.types.get(key) !== type ? '' : type)
    this.notes.push({ kind: 'method', name })
    this.method = name
    const body = this.gap() + this.block()
    if (!this.facts.unread.has(key)) return head + body
    this.notes.length = mark
    return ''
  }

  private directive() {
    const line = this.take()
    if (/^#\s*if/.test(line)) this.branch++
    if (/^#\s*endif/.test(line)) this.branch--
    const [, name, inputs = '', body = ''] =
      /^#\s*define (\w+)(\([\w, ]*\))? +(\S.*)$/.exec(line) ?? []
    if (!name) return line
    if (this.facts.known.has(name)) return ''
    const inside = new Reader(body, this.facts, this.types)
    try {
      const part = inside.expression()
      if (inside.at < inside.tokens.length) return line
      if (part.value !== undefined && !inputs)
        this.notes.push({ kind: 'macro', name, value: part.value })
      if (part.text.replace(/^\((.*)\)$/, '$1') === name + inputs) return ''
      return `#define ${name}${inputs} ${part.text}`
    } catch {
      return line
    }
  }

  private block() {
    this.take('{')
    this.depth++
    let text = '{'
    while (this.peek() !== '}') text += this.gap() + this.statement()
    this.depth--
    return text + this.gap() + this.take('}')
  }

  private statement(): string {
    const first = this.peek()
    if (first.startsWith('#')) return this.directive()
    if (first === '{') return this.block()
    if (first === 'if') return this.choice()
    if (first === 'for') return this.loop()
    if (first === 'return' && this.peek(1) !== ';') {
      this.take()
      return `return${this.gap()}${this.expression().text}${this.take(';')}`
    }
    if (/^(?:return|discard|continue|break)$/.test(first)) return this.take() + this.take(';')
    const type = first === 'const' ? 1 : 0
    if (starts.test(this.peek(type)) && starts.test(this.peek(type + 1))) return this.declaration()
    return this.change()
  }

  private loosely(until: () => boolean) {
    const from = this.at
    while (!until()) {
      const name = this.take()
      if (starts.test(name)) this.notes.push({ kind: 'loose', name })
    }
    return this.since(from)
  }

  private loop() {
    let open = 0
    const head = this.loosely(() => {
      if (this.peek(-1) === '(') open++
      return this.peek(-1) === ')' && --open === 0
    })
    this.depth++
    const body = this.gap() + this.statement()
    this.depth--
    return head + body
  }

  private choice(): string {
    const from = this.at
    this.take('if')
    this.take('(')
    const opening = this.since(from)
    const condition = this.expression()
    const closing = this.gap() + this.take(')') + this.gap()
    this.depth++
    const mark = this.notes.length
    let body = this.statement()
    const inner = this.notes.slice(mark)
    if (condition.value === false) this.notes.length = mark
    const middle = this.notes.length
    let link = ''
    let other = ''
    if (this.peek() === 'else') {
      link = this.gap() + this.take() + this.gap()
      other = this.statement()
    }
    this.depth--
    if (condition.value === true) this.notes.length = middle
    if (condition.value === false) return bare(other) ? '' : other
    if (condition.value === true) {
      const clash = inner.some((note) => this.facts.repeated.has(note.name))
      if (body.startsWith('{') && !clash) body = body.slice(1, -1).trim()
      return body
    }
    if (bare(body) && bare(other)) return ''
    return opening + condition.text + closing + (body || '{}') + (bare(other) ? '' : link + other)
  }

  private declaration() {
    const constant = this.peek() === 'const' ? this.take() + this.gap() : ''
    const type = this.take()
    const items: string[] = []
    do {
      if (items.length || this.peek() === ',') this.take(',')
      const before = this.gap()
      const name = this.take()
      const mark = this.at
      while (this.peek() !== '=' && this.peek() !== ',' && this.peek() !== ';') this.take()
      const list = this.at > mark ? this.since(mark) : ''
      const equals = this.peek() === '=' ? this.gap() + this.take() + this.gap() : ''
      const part = equals ? this.expression() : undefined
      const value = type === 'float' && part?.even === 0 ? '0.0' : (part?.alone ?? part?.text)
      if (this.facts.unread.has(name) || this.facts.known.has(name)) continue
      this.declare(name, list ? '' : type, value)
      items.push(before + name + list + equals + (value ?? ''))
    } while (this.peek() === ',')
    this.take(';')
    return items.length ? `${constant}${type}${items.join(',')};` : ''
  }

  private change() {
    const from = this.at
    let ahead = 0
    while (!operators.has(this.peek(ahead)) && this.peek(ahead) !== ';') ahead++
    if (this.peek(ahead) === ';') return this.loosely(() => this.peek() === ';') + this.take(';')
    const name = this.peek()
    this.at += ahead
    const target = this.since(from)
    const before = this.gap()
    const operator = this.take()
    const after = this.gap()
    const part = this.expression()
    const value = { ...part, text: part.alone ?? part.text }
    this.take(';')
    const place = this.met.get(name) ?? 0
    this.met.set(name, place + 1)
    const { unread, known, changes, shared, repeated } = this.facts
    if (unread.has(name) || unread.has(target) || known.has(name) || this.gone.has(name)) return ''
    const idle = operator === '*=' || operator === '/=' ? 1 : operator === '=' ? undefined : 0
    if (idle === undefined ? value.text === target : value.even === idle) return ''
    const whole = target === name
    this.notes.push({ kind: 'changed', name, operator, value: value.text, whole })
    if (
      operator === '*=' &&
      value.value === 0 &&
      whole &&
      this.method === 'main' &&
      this.depth === 1 &&
      this.branch === 0 &&
      !shared.has(name) &&
      !repeated.has(name) &&
      changes
        .get(name)
        ?.slice(place + 1)
        .every((later) => later.operator === '*=' && later.whole)
    )
      this.gone.add(name)
    return `${target}${before}${operator}${after}${value.text};`
  }

  private expression(): Part {
    const condition = this.binary(0)
    if (this.peek() !== '?') return condition
    const opening = this.gap() + this.take('?') + this.gap()
    const chosen = this.expression()
    const middle = this.gap() + this.take(':') + this.gap()
    const other = this.expression()
    if (typeof condition.value === 'boolean') return condition.value ? chosen : other
    return {
      text: condition.text + opening + chosen.text + middle + other.text,
      type: chosen.type === other.type ? chosen.type : undefined,
      open: true,
    }
  }

  private binary(level: number): Part {
    const signs = levels[level]
    if (!signs) return this.unary()
    let left = this.binary(level + 1)
    while (signs.includes(this.peek())) {
      const before = this.gap()
      const sign = this.take()
      const after = this.gap()
      const right = this.binary(level + 1)
      left = joined(sign, left, right) ?? {
        text: left.text + before + sign + after + right.text,
        type: level < 4 ? 'bool' : wider(left, right),
        even: sign === '*' && (left.even === 0 || right.even === 0) ? 0 : undefined,
        open: true,
      }
    }
    return left
  }

  private unary(): Part {
    const sign = this.peek()
    if (sign !== '-' && sign !== '!' && sign !== '+') return this.postfix()
    this.take()
    const gap = this.gap()
    const part = this.unary()
    if (sign === '!' && typeof part.value === 'boolean') return fixed(!part.value)
    if (sign === '-' && typeof part.value === 'number') return fixed(-part.value)
    return { text: sign + gap + part.text, type: part.type }
  }

  private postfix(): Part {
    let part = this.primary()
    for (;;) {
      if (this.peek() === '.') {
        this.take()
        const member = this.take()
        const plain = /^[xyzwrgba]+$/.test(member) && part.type && vector.test(part.type)
        const type = plain ? (member.length > 1 ? `vec${member.length}` : 'float') : undefined
        part = { text: `${part.text}.${member}`, type }
      } else if (this.peek() === '[') {
        this.take()
        const before = this.gap()
        const index = this.expression()
        const after = this.gap()
        this.take(']')
        part = { text: `${part.text}[${before}${index.text}${after}]` }
      } else return part
    }
  }

  private primary(): Part {
    const first = this.take()
    if (first === '(') {
      const before = this.gap()
      const part = this.expression()
      const after = this.gap()
      this.take(')')
      if (/^[\w.]+$/.test(part.text)) return part
      return { ...part, text: `(${before}${part.text}${after})`, open: false, alone: undefined }
    }
    if (/^[\d.]/.test(first)) {
      if (!/[.eE]/.test(first)) return { text: first, type: 'int' }
      return { text: first, type: 'float', value: Number(first), even: Number(first) }
    }
    if (first === 'true' || first === 'false') return fixed(first === 'true')
    if (!starts.test(first)) throw new Error(`Unexpected ${first} in ${this.method}`)
    if (this.peek() !== '(') {
      const value = this.gone.has(first) ? 0 : this.facts.known.get(first)
      if (value !== undefined) return fixed(value)
      return {
        text: first,
        type: this.types.get(first) || undefined,
        weight: this.facts.settled[first],
      }
    }
    this.take('(')
    const inputs: Part[] = []
    let text = `${first}(`
    while (this.peek() !== ')') {
      if (inputs.length) text += this.gap() + this.take(',')
      const gap = this.gap()
      const part = this.expression()
      inputs.push(part)
      text += gap + part.text
    }
    text += this.gap() + this.take(')')
    return called(first, inputs, text, this.types.get(`${first}(`) || undefined)
  }
}

function plainValue(text: string | undefined) {
  if (text === 'true' || text === 'false') return text === 'true'
  return text && /^-?\d+\.\d*$/.test(text) ? Number(text) : undefined
}

function learned(notes: readonly Note[], text: string, given: Facts): Facts {
  const counts = new Map<string, number>()
  for (const [name] of text.matchAll(named)) counts.set(name, (counts.get(name) ?? 0) + 1)
  const known = new Map(given.known)
  const unread = new Set(given.unread)
  const loose = new Set<string>()
  const methods = new Map<string, number>()
  const declared = new Map<string, Extract<Note, { kind: 'declared' }>[]>()
  const changes = new Map<string, Extract<Note, { kind: 'changed' }>[]>()
  for (const note of notes) {
    const { name } = note
    if (note.kind === 'loose') loose.add(name)
    if (note.kind === 'macro') known.set(name, note.value)
    if (note.kind === 'method') methods.set(name, (methods.get(name) ?? 0) + 1)
    if (note.kind === 'declared') declared.set(name, [...(declared.get(name) ?? []), note])
    if (note.kind === 'changed') changes.set(name, [...(changes.get(name) ?? []), note])
  }
  for (const [name, places] of declared) {
    if (given.shared.has(name) || loose.has(name)) continue
    const changed = changes.get(name) ?? []
    if (counts.get(name) === places.length + changed.length) unread.add(name)
    const text = places[0]?.value
    const value = plainValue(text)
    if (value === undefined || places.length > 1) continue
    if (changed.every((note) => note.whole && note.operator === '=' && note.value === text))
      known.set(name, value)
  }
  for (const [name, places] of methods)
    if (name !== 'main' && !given.shared.has(name) && counts.get(name) === places)
      unread.add(`${name}(`)
  const repeated = new Set([...declared].filter(([, all]) => all.length > 1).map(([name]) => name))
  return { ...given, known, unread, changes, repeated }
}

function tidied(text: string) {
  return text
    .replace(/#if[^\n]*\n(?:\s*#else[^\n]*\n)?\s*#endif[^\n]*(?=\n|$)/g, '')
    .replace(/\n[ \t]*(?=\n)/g, '')
}

function wordsOf(text: string, seen = new Set<string>()): Set<string> {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>
  const words = new Set(Array.from(text.matchAll(named), ([name]) => name))
  for (const [, name = ''] of text.matchAll(/#include <(\w+)>/g)) {
    if (seen.has(name)) continue
    seen.add(name)
    for (const word of wordsOf(chunks[name] ?? '', seen)) words.add(word)
  }
  return words
}

export function chosen(
  source: string,
  settled: Settled,
  shared: ReadonlySet<string>,
  unread: ReadonlySet<string> = new Set(),
) {
  const plain: Facts = {
    settled: {},
    known: new Map(),
    unread,
    changes: new Map(),
    repeated: new Set(),
    shared,
  }
  const first = new Reader(source, plain)
  let text = first.text()
  let facts = learned(first.notes, text, plain)
  const known = Object.entries(settled).filter(([, value]) => value === 0 || value === 1)
  facts = { ...facts, settled, known: new Map([...facts.known, ...known]) }
  for (let round = 0; round < 24; round++) {
    const reader = new Reader(text, facts)
    const next = tidied(reader.text())
    if (round > 0 && next === text) return text
    facts = learned(reader.notes, next, facts)
    text = next
  }
  return text
}

function narrowed({ vertexShader, fragmentShader }: Shader) {
  let vertex = vertexShader
  let fragment = fragmentShader
  const unread = new Set<string>()
  const letters = [...'xyzw']
  for (const [line, name = ''] of fragment.matchAll(/varying vec[234] (\w+);/g)) {
    const size = Number(line[11])
    const uses = [...fragment.matchAll(new RegExp(`\\b${name}\\b(?:\\.([xyzw]+)\\b)?`, 'g'))]
    const parts = uses.slice(1).map(([, part]) => part)
    const wanted = letters.filter((letter) => parts.some((part) => part?.includes(letter)))
    if (parts.includes(undefined) || !wanted.length || wanted.length === size) continue
    const type = wanted.length > 1 ? `vec${wanted.length}` : 'float'
    const whole = `${name}Whole`
    fragment = fragment
      .replace(line, `varying ${type} ${name};`)
      .replace(new RegExp(`\\b${name}\\.([xyzw]+)\\b`, 'g'), (_, part: string) =>
        wanted.length > 1
          ? `${name}.${[...part].map((letter) => letters[wanted.indexOf(letter)]).join('')}`
          : part.length > 1
            ? `vec${part.length}(${name})`
            : name,
      )
    vertex = vertex.replace(new RegExp(`\\b${name}\\b`, 'g'), whole)
    vertex = vertex.replace(
      `varying vec${size} ${whole};`,
      `varying ${type} ${name};\nvec${size} ${whole};`,
    )
    const last = vertex.lastIndexOf(whole)
    const next = vertex.indexOf('#include <', last)
    const end = next < 0 ? vertex.lastIndexOf('}') : next
    vertex = `${vertex.slice(0, end)}${name} = ${whole}.${wanted.join('')};\n${vertex.slice(end)}`
    for (const letter of letters) if (!wanted.includes(letter)) unread.add(`${whole}.${letter}`)
  }
  return { vertex, fragment, unread }
}

export function settledWhere(values: Readonly<Record<string, readonly number[]>>): Settled {
  const steady = Object.entries(values).filter(([, all]) => new Set(all).size === 1)
  return Object.fromEntries(steady.map(([name, [value = 0]]) => [name, value]))
}

export function programKey(material: THREE.Material) {
  const own = material.customProgramCacheKey
  const key = own.call(material)
  return own === THREE.Material.prototype.customProgramCacheKey
    ? () => key
    : () => own.call(material)
}

const remembered = new Map<string, Shader>()

export function blocksKey(settled: Settled) {
  return Object.entries(settled)
    .map(([name, value]) => `${name}:${value}`)
    .join(',')
}

export function chooseBlocks(shader: Shader, settled: Settled) {
  const key = blocksKey(settled)
  if (!key) return shader
  const { vertexShader, fragmentShader } = shader
  const place = [key, vertexShader, fragmentShader].join('\n')
  const before = remembered.get(place)
  if (before) return Object.assign(shader, before)
  const base = THREE.ShaderLib.standard
  const pixel = chosen(fragmentShader, settled, wordsOf(base.fragmentShader))
  const passed = (text: string) =>
    Array.from(text.matchAll(/varying \w+ (\w+);/g), ([, name = '']) => name)
  const taken = new Set(passed(pixel))
  const idle = passed(vertexShader).filter((name) => !taken.has(name))
  const corner = Object.fromEntries(
    Object.entries(settled).filter(([name]) => !passed(vertexShader).includes(name)),
  )
  const shared = new Set([...wordsOf(base.vertexShader), ...taken])
  const slim = narrowed({
    vertexShader: chosen(vertexShader, corner, shared, new Set(idle)),
    fragmentShader: pixel,
  })
  const text = {
    vertexShader: chosen(slim.vertex, corner, shared, slim.unread),
    fragmentShader: slim.fragment,
  }
  remembered.set(place, text)
  return Object.assign(shader, text)
}
