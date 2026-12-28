import * as THREE from 'three'

type Value = number | boolean | number[] | Matrix | Sampler | undefined
interface Matrix {
  columns: number[][]
}
export interface Sampler {
  name: string
  read(u: number, v: number, across?: number[], down?: number[]): number[]
}
type Lookup = Record<string, unknown>

const swizzles: Record<string, number> = {
  x: 0,
  y: 1,
  z: 2,
  w: 3,
  r: 0,
  g: 1,
  b: 2,
  a: 3,
  s: 0,
  t: 1,
}
const typeNames = new Set(['float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat2', 'mat3', 'void'])
const renamed = (name: string) => `$${name}`

export function chunked(source: string, names: readonly string[]) {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>
  return source.replace(/#include <(\w+)>/g, (_, name: string) =>
    names.includes(name) ? (chunks[name] ?? '') : '',
  )
}

export function preprocessed(source: string, defines: Readonly<Record<string, number | string>>) {
  const kept: string[] = []
  const live = [true]
  const met = [true]
  const holds = (condition: string) => {
    const known = condition
      .replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, name: string) => String(name in defines))
      .replace(/\b[A-Z_][A-Z0-9_]*\b/g, (name) => String(Number(defines[name]) || 0))
    return Boolean(new Function(`return (${known})`)())
  }
  for (const line of source.replace(/\/\/.*$/gm, '').split('\n')) {
    const directive = /^\s*#\s*(\w+)\s*(.*)$/.exec(line)
    if (!directive) {
      if (live.every(Boolean)) kept.push(line)
      continue
    }
    const [, word, rest = ''] = directive
    const depth = live.length - 1
    if (word === 'ifdef' || word === 'ifndef' || word === 'if') {
      const outcome = word === 'if' ? holds(rest) : rest.trim() in defines === (word === 'ifdef')
      live.push(outcome)
      met.push(outcome)
    } else if (word === 'elif') {
      const outcome = !met[depth] && holds(rest)
      live[depth] = outcome
      met[depth] ||= outcome
    } else if (word === 'else') live[depth] = !met[depth]
    else if (word === 'endif') {
      live.pop()
      met.pop()
    }
  }
  return kept.join('\n')
}

class Translator {
  private tokens: string[]
  private at = 0
  private sites = 0
  functions = new Set<string>()
  globals: string[] = []

  constructor(source: string) {
    this.tokens =
      source.match(
        /(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?|\w+|[+\-*/<>=!]=|&&|\|\||\+\+|--|[^\s\w]/g,
      ) ?? []
  }

  private peek(ahead = 0) {
    return this.tokens[this.at + ahead] ?? ''
  }

  private take(expected?: string) {
    const token = this.peek()
    if (expected !== undefined && token !== expected)
      throw new Error(
        `Expected ${expected} but met ${token} near ${this.tokens.slice(this.at - 12, this.at + 6).join(' ')}`,
      )
    this.at++
    return token
  }

  private accept(token: string) {
    if (this.peek() !== token) return false
    this.at++
    return true
  }

  program() {
    let out = ''
    while (this.at < this.tokens.length) {
      const word = this.peek()
      if (word === ';' || word === 'centroid') this.at++
      else if (word === 'uniform' || word === 'varying' || word === 'attribute') {
        while (this.peek() !== ';') {
          if (/^[;,]$/.test(this.peek(1))) this.globals.push(this.peek())
          this.at++
        }
      } else if (word === 'precision') while (this.peek() !== ';') this.at++
      else out += this.topLevel()
    }
    return out
  }

  private topLevel() {
    this.accept('const')
    if (this.peek(2) !== '(') return this.declaration()
    this.take()
    const name = this.take()
    this.functions.add(name)
    this.take('(')
    const parameters: string[] = []
    while (!this.accept(')')) {
      while (!/^[,)]$/.test(this.peek(1))) this.at++
      parameters.push(renamed(this.take()))
      this.accept(',')
    }
    return `function ${renamed(name)}(${parameters.join(',')}) ${this.block()}\n`
  }

  private block(): string {
    this.take('{')
    let out = '{\n'
    while (!this.accept('}')) out += this.statement()
    return `${out}}\n`
  }

  private statement(): string {
    if (this.peek() === '{') return this.block()
    if (this.accept(';')) return ''
    if (this.accept('if')) {
      this.take('(')
      const condition = this.expression()
      this.take(')')
      const body = this.statement()
      return `if (${condition}) {${body}}${this.accept('else') ? ` else {${this.statement()}}` : ''}\n`
    }
    if (this.accept('return')) {
      const value = this.peek() === ';' ? '' : this.expression()
      this.take(';')
      return `return ${value};\n`
    }
    if (this.accept('discard')) {
      this.take(';')
      return ''
    }
    this.accept('const')
    if (typeNames.has(this.peek()) && this.peek(1) !== '(') return this.declaration()
    const out = this.assignment()
    this.take(';')
    return `${out};\n`
  }

  private declaration() {
    this.take()
    const parts: string[] = []
    do {
      const name = renamed(this.take())
      parts.push(this.accept('=') ? `${name} = ${this.expression()}` : name)
    } while (this.accept(','))
    this.take(';')
    return `let ${parts.join(', ')};\n`
  }

  private assignment() {
    const name = this.take()
    const part = this.accept('.') ? this.take() : ''
    const operator = this.take()
    const value = this.expression()
    const whole = renamed(name)
    const held = part ? `$.pick(${whole}, '${part}')` : whole
    const next = operator === '=' ? value : `$.op('${operator[0]}', ${held}, ${value})`
    return `${whole} = ${part ? `$.put(${whole}, '${part}', ${next})` : next}`
  }

  private expression(): string {
    const condition = this.binary(0)
    if (!this.accept('?')) return condition
    const chosen = this.expression()
    this.take(':')
    return `(${condition} ? ${chosen} : ${this.expression()})`
  }

  private binary(level: number): string {
    const levels = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']]
    const operators = levels[level]
    if (!operators) return this.unary()
    let left = this.binary(level + 1)
    while (operators.includes(this.peek())) {
      const operator = this.take()
      const right = this.binary(level + 1)
      left = level < 4 ? `(${left} ${operator} ${right})` : `$.op('${operator}', ${left}, ${right})`
    }
    return left
  }

  private unary(): string {
    if (this.accept('-')) return `$.op('*', -1, ${this.unary()})`
    if (this.accept('+')) return this.unary()
    if (this.accept('!')) return `!${this.unary()}`
    let value = this.primary()
    for (;;) {
      if (this.accept('.')) value = `$.pick(${value}, '${this.take()}')`
      else if (this.accept('[')) {
        value = `$.at(${value}, ${this.expression()})`
        this.take(']')
      } else return value
    }
  }

  private primary(): string {
    const token = this.take()
    if (token === '(') {
      const inner = this.expression()
      this.take(')')
      return `(${inner})`
    }
    if (/^[\d.]/.test(token)) return String(Number(token))
    if (token === 'true' || token === 'false') return token
    if (!this.accept('(')) return renamed(token)
    const values: string[] = []
    while (!this.accept(')')) {
      values.push(this.expression())
      this.accept(',')
    }
    const site = this.sites++
    if (this.functions.has(token))
      return `$.call(${site}, ${renamed(token)}, [${values.join(', ')}])`
    return `$.builtin(${site}, '${token}', [${values.join(', ')}])`
  }
}

function each(values: Value[], apply: (...parts: number[]) => number): Value {
  const wide = values.find(Array.isArray)
  if (!wide) return apply(...(values as number[]))
  return wide.map((_, index) =>
    apply(...values.map((value) => (Array.isArray(value) ? (value[index] ?? 0) : Number(value)))),
  )
}

const clamped = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const perPart: Record<string, (...parts: number[]) => number> = {
  abs: Math.abs,
  floor: Math.floor,
  sin: Math.sin,
  cos: Math.cos,
  exp: Math.exp,
  log2: Math.log2,
  sqrt: Math.sqrt,
  sign: Math.sign,
  pow: (base = 0, power = 0) => base ** power,
  min: Math.min,
  max: Math.max,
  clamp: (value = 0, low = 0, high = 0) => clamped(value, low, high),
  fract: (value = 0) => value - Math.floor(value),
  mix: (from = 0, to = 0, share = 0) => from * (1 - share) + to * share,
  step: (edge = 0, value = 0) => (value < edge ? 0 : 1),
  inversesqrt: (value = 0) => 1 / Math.sqrt(value),
  smoothstep: (from = 0, to = 0, value = 0) => {
    const along = clamped((value - from) / (to - from), 0, 1)
    return along * along * (3 - 2 * along)
  },
}

const weights: Record<string, number> = {
  '/': 6,
  read: 16,
  root: 8,
  clamp: 2,
  mix: 3,
  smoothstep: 9,
  pow: 14,
  sin: 14,
  cos: 14,
  exp: 14,
  log2: 14,
  sqrt: 8,
  inversesqrt: 8,
  dFdx: 1,
  dFdy: 1,
  fwidth: 4,
}

const wide = (values: Value[]) =>
  Math.max(1, ...values.map((value) => (Array.isArray(value) ? value.length : 1)))

class Machine {
  reads: Record<string, number> = {}
  weight = 0
  seen = new Map<string, Value>()
  beside: [Machine, Machine] | null = null
  private path = ''

  call(site: number, body: (...values: Value[]) => Value, values: Value[]) {
    const outer = this.path
    this.path = `${outer}/${site}`
    const result = body(...values)
    this.path = outer
    return result
  }

  op(kind: string, left: Value, right: Value): Value {
    this.weight += (weights[kind] ?? 1) * wide([left, right])
    if (left && typeof left === 'object' && 'columns' in left) {
      const vector = right as number[]
      this.weight += vector.length * vector.length * 2
      return (left.columns[0] ?? []).map((_, row) =>
        left.columns.reduce(
          (sum, column, index) => sum + (column[row] ?? 0) * (vector[index] ?? 0),
          0,
        ),
      )
    }
    return each([left, right], (a = 0, b = 0) =>
      kind === '+' ? a + b : kind === '-' ? a - b : kind === '*' ? a * b : a / b,
    )
  }

  pick(value: Value, parts: string): Value {
    const chosen = [...parts].map((part) => (value as number[])[swizzles[part] ?? 0] ?? 0)
    return chosen.length === 1 ? chosen[0] : chosen
  }

  at(value: Value, index: number): Value {
    if (value && typeof value === 'object' && 'columns' in value) return value.columns[index]
    return (value as number[])[index]
  }

  put(whole: Value, parts: string, value: Value) {
    const next = [...(whole as number[])]
    for (const [index, part] of [...parts].entries())
      next[swizzles[part] ?? 0] = Array.isArray(value) ? (value[index] ?? 0) : Number(value)
    return next
  }

  private along(key: string, value: Value, axis: 0 | 1) {
    this.seen.set(key, value)
    const other = this.beside?.[axis].seen.get(key)
    return each([other ?? value, value], (a = 0, b = 0) => a - b)
  }

  builtin(site: number, name: string, values: Value[]): Value {
    const plain = perPart[name]
    if (plain || name.startsWith('dF') || name === 'fwidth')
      this.weight += (weights[name] ?? 1) * wide(values)
    if (plain) return each(values, plain)
    const [first, second] = values as number[][]
    const key = `${this.path}/${site}`
    switch (name) {
      case 'texture2D': {
        const sampler = values[0] as unknown as Sampler
        this.reads[sampler.name] = (this.reads[sampler.name] ?? 0) + 1
        this.weight += weights.read ?? 0
        const across = this.along(key, values[1], 0) as number[]
        const down = this.along(key, values[1], 1) as number[]
        return sampler.read(second?.[0] ?? 0, second?.[1] ?? 0, across, down)
      }
      case 'textureGrad': {
        const sampler = values[0] as unknown as Sampler
        this.reads[sampler.name] = (this.reads[sampler.name] ?? 0) + 1
        return sampler.read(
          second?.[0] ?? 0,
          second?.[1] ?? 0,
          values[2] as number[],
          values[3] as number[],
        )
      }
      case 'textureLod': {
        const sampler = values[0] as unknown as Sampler
        this.reads[sampler.name] = (this.reads[sampler.name] ?? 0) + 1
        this.weight += weights.read ?? 0
        const width = 2 ** Number(values[2]) / 128
        return sampler.read(second?.[0] ?? 0, second?.[1] ?? 0, [width, 0], [0, width])
      }
      case 'dFdx':
        return this.along(key, values[0], 0)
      case 'dFdy':
        return this.along(key, values[0], 1)
      case 'fwidth':
        return each(
          [this.along(key, values[0], 0), this.along(key, values[0], 1)],
          (a = 0, b = 0) => Math.abs(a) + Math.abs(b),
        )
      case 'float':
        return Number(Array.isArray(first) ? first[0] : first)
      case 'length':
        this.weight += wide(values) * 2 + (weights.root ?? 0)
        return Math.hypot(...(first ?? []))
      case 'dot':
        this.weight += wide(values) * 2
        return (first ?? []).reduce((sum, part, index) => sum + part * (second?.[index] ?? 0), 0)
      case 'normalize': {
        this.weight += wide(values) * 3 + (weights.root ?? 0)
        const length = Math.hypot(...(first ?? [])) || 1
        return (first ?? []).map((part) => part / length)
      }
      case 'cross': {
        this.weight += 9
        const [a = 0, b = 0, c = 0] = first ?? []
        const [d = 0, e = 0, f = 0] = second ?? []
        return [b * f - c * e, c * d - a * f, a * e - b * d]
      }
    }
    const size = Number(/^(?:vec|mat)(\d)$/.exec(name)?.[1])
    if (!size) throw new Error(`Unknown shader function ${name}`)
    const parts = values.flatMap((value) => (Array.isArray(value) ? value : [Number(value)]))
    if (name.startsWith('mat'))
      return {
        columns: Array.from({ length: size }, (_, column) =>
          parts.slice(column * size, (column + 1) * size),
        ),
      }
    return parts.length === 1 ? new Array<number>(size).fill(parts[0] ?? 0) : parts.slice(0, size)
  }
}

export interface Probe {
  run(inputs: Lookup): { values: Record<string, Value>; machine: Machine }
  quad(at: (x: number, y: number) => Lookup): {
    values: Record<string, Value>
    reads: Record<string, number>
    total: number
    weight: number
  }
}

export function shaderProbe(head: string, body: string, outputs: readonly string[]): Probe {
  const translator = new Translator(`${head}\nvoid probed() {\n${body}\n}`)
  const code = translator.program()
  const globals = [...new Set(translator.globals)]
  const close = code.lastIndexOf('}')
  const compiled = new Function(
    '$',
    '$input',
    `let {${globals.map((name) => `${name}: ${renamed(name)}`).join(', ')}} = $input;
${code.slice(0, close)}
return {${outputs.map((name) => `${name}: ${renamed(name)}`).join(', ')}};
}
return $probed();`,
  ) as (machine: Machine, inputs: Lookup) => Record<string, Value>
  const run = (inputs: Lookup, beside: [Machine, Machine] | null = null) => {
    const machine = new Machine()
    machine.beside = beside
    return { values: compiled(machine, inputs), machine }
  }
  return {
    run: (inputs) => run(inputs),
    quad(at) {
      const across = run(at(1, 0)).machine
      const down = run(at(0, 1)).machine
      const { values, machine } = run(at(0, 0), [across, down])
      return {
        values,
        reads: machine.reads,
        weight: machine.weight,
        total: Object.values(machine.reads).reduce((sum, count) => sum + count, 0),
      }
    },
  }
}
