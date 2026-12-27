import * as THREE from 'three'

export interface ShaderWeight {
  sums: number
  reads: number
  samplers: number
  passed: number
  alive: number
}

const parts: Record<string, number> = {
  float: 1,
  int: 1,
  uint: 1,
  bool: 1,
  vec2: 2,
  vec3: 3,
  vec4: 4,
  bvec3: 3,
  ivec2: 2,
  mat2: 4,
  mat3: 9,
  mat4: 16,
}

export function included(source: string): string {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>
  return source.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name: string) =>
    included(chunks[name] ?? ''),
  )
}

export function resolved(source: string, given: Readonly<Record<string, number | string>>) {
  const defines = new Map(Object.entries(given).map(([name, value]) => [name, String(value)]))
  const lines: string[] = []
  const live = [true]
  const met = [true]
  const filled = (text: string) =>
    text.replace(/\b[A-Za-z_]\w*\b/g, (name) => defines.get(name) || name)
  const holds = (condition: string) =>
    Boolean(
      new Function(
        `return (${condition
          .replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, name: string) => String(defines.has(name)))
          .replace(/\b(?!true\b|false\b)[A-Za-z_]\w*\b/g, (name) =>
            String(Number(defines.get(name)) || 0),
          )})`,
      )(),
    )
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  for (const line of text.split('\n')) {
    const [, word = '', rest = ''] = /^\s*#\s*(\w+)\s*(.*)$/.exec(line) ?? []
    const depth = live.length - 1
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') {
      const open = live.every(Boolean)
      const outcome =
        open && (word === 'if' ? holds(rest) : defines.has(rest.trim()) === (word === 'ifdef'))
      live.push(outcome)
      met.push(outcome || !open)
    } else if (word === 'elif') {
      live[depth] = !met[depth] && holds(rest)
      met[depth] ||= live[depth] ?? false
    } else if (word === 'else') live[depth] = !met[depth]
    else if (word === 'endif') {
      live.pop()
      met.pop()
    } else if (live.every(Boolean)) {
      const [, name = '', bracket = '', value = ''] =
        /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(rest.trim()) ?? []
      if (word === 'define' && !bracket) defines.set(name, value.trim())
      else if (word === 'undef') defines.delete(name)
      else if (!word) lines.push(filled(line))
    }
  }
  return lines.join('\n')
}

interface Routine {
  body: string[]
  given: string[]
  returned: number
}

function tokens(source: string) {
  return (
    source.match(
      /(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?u?|\w+|[+\-*/<>=!]=|&&|\|\||\+\+|--|<<|>>|[^\s\w]/g,
    ) ?? []
  )
}

function closing(list: readonly string[], from: number) {
  const open = list[from] as string
  const close = open === '(' ? ')' : open === '{' ? '}' : ']'
  let depth = 0
  for (let at = from; at < list.length; at++) {
    if (list[at] === open) depth++
    else if (list[at] === close && --depth === 0) return at
  }
  throw new Error(`Unclosed ${open} after ${list.slice(from, from + 12).join(' ')}`)
}

const free = new Set(['if', 'for', 'while', 'return', 'switch', ...Object.keys(parts)])
const working = /^(?:[+\-*/<>]|[+\-*/<>=!]=|&&|\|\||\?|\+\+|--)$/

export function shaderWeight(source: string): ShaderWeight {
  const list = tokens(source)
  const routines = new Map<string, Routine[]>()
  const outside: string[] = []
  for (let at = 0; at < list.length; at++) {
    const name = list[at] as string
    if (list[at + 1] !== '(' || !/^[A-Za-z_]\w*$/.test(name)) {
      outside.push(name)
      continue
    }
    const end = closing(list, at + 1)
    if (list[end + 1] !== '{') {
      outside.push(name)
      continue
    }
    const last = closing(list, end + 1)
    const known = routines.get(name) ?? []
    known.push({
      body: list.slice(end + 2, last),
      given: list.slice(at + 2, end),
      returned: parts[list[at - 1] ?? ''] ?? 0,
    })
    routines.set(name, known)
    at = last
  }
  const globals = new Map<string, { kind: string; size: number; type: string }>()
  for (const [, kind = '', type = '', names = ''] of outside
    .join(' ')
    .matchAll(/\b(uniform|varying|in)\s+((?:(?:highp|mediump|lowp|flat)\s+)*\w+)\s+([^;]+);/g))
    for (const [name = ''] of names.matchAll(/[A-Za-z_]\w*/g)) {
      const plain = type.split(' ').at(-1) ?? ''
      globals.set(name, { kind, size: parts[plain] ?? 0, type: plain })
    }
  const reached = new Set<string>()
  const known = new Map<string, { sums: number; reads: number; alive: number }>()

  function weigh(name: string): { sums: number; reads: number; alive: number } {
    const held = known.get(name)
    if (held) return held
    const total = { sums: 0, reads: 0, alive: 0 }
    known.set(name, total)
    for (const routine of routines.get(name) ?? []) {
      const { body } = routine
      const spans = new Map<string, { from: number; to: number; size: number; waits?: boolean }>()
      for (let at = 0; at < routine.given.length; at++) {
        const size = parts[routine.given[at] ?? '']
        if (size) spans.set(routine.given[at + 1] ?? '', { from: 0, to: 0, size })
      }
      const within: [number, number][] = []
      const loops: { until: number; times: number }[] = []
      for (let at = 0; at < body.length; at++) {
        const word = body[at] as string
        while (loops.length && at > (loops.at(-1)?.until ?? 0)) loops.pop()
        const times = loops.reduce((product, loop) => product * loop.times, 1)
        if (word === 'for') {
          const end = closing(body, at + 1)
          const [, count = '1'] = /< (\d+)/.exec(body.slice(at + 1, end).join(' ')) ?? []
          loops.push({
            until: body[end + 1] === '{' ? closing(body, end + 1) : body.indexOf(';', end),
            times: Number(count),
          })
        }
        if (working.test(word)) total.sums += times
        if (globals.has(word)) reached.add(word)
        const span = spans.get(word)
        if (span) {
          if (span.waits && body[at - 1] !== undefined && !parts[body[at - 1] ?? '']) {
            span.from = at
            span.waits = false
          }
          span.to = at
          const loop = loops[0]
          if (loop && span.from < at) span.to = Math.max(span.to, loop.until)
        }
        const size = parts[word]
        const next = body[at + 1] ?? ''
        if (size && /^[A-Za-z_]\w*$/.test(next) && body[at - 1] !== 'const')
          spans.set(next, { from: at, to: at, size, waits: body[at + 2] === ';' })
        if (next === '(' && /^[A-Za-z_]\w*$/.test(word) && !free.has(word)) {
          if (/^texture/.test(word)) total.reads += times
          else if (routines.has(word)) {
            const inner = weigh(word)
            total.sums += inner.sums * times
            total.reads += inner.reads * times
            within.push([at, inner.alive])
          } else total.sums += times
        }
      }
      const changes = new Array<number>(body.length + 1).fill(0)
      for (const { from, to, size } of spans.values()) {
        changes[from] = (changes[from] ?? 0) + size
        changes[to + 1] = (changes[to + 1] ?? 0) - size
      }
      let now = 0
      const held = changes.map((change) => {
        now += change
        return now
      })
      total.alive = Math.max(
        total.alive,
        ...held,
        ...within.map(([at, inner]) => (held[at] ?? 0) + inner),
      )
    }
    return total
  }

  const { sums, reads, alive } = weigh('main')
  const met = [...reached].map((name) => globals.get(name))
  return {
    sums,
    reads,
    samplers: met.filter((entry) => entry?.type.startsWith('sampler')).length,
    passed: met.reduce(
      (total, entry) => total + (entry && entry.kind !== 'uniform' ? entry.size : 0),
      0,
    ),
    alive,
  }
}
