export interface StartOptions {
  gl: 'silent' | 'software'
  link: number
  lanes: number
  settings: Record<string, unknown>
}

export interface LinkedProgram {
  name: string
  asked: number
  linked: number
  waited: number
  drawn: number
}

export interface Spell {
  name: string
  start: number
  end: number
}

export interface StartRecord {
  marks: Record<string, number>
  spells: Spell[]
  programs: LinkedProgram[]
  long: Spell[]
  uploads: { count: number; pictures: number; spent: number; slowest: number; bytes: number }
  bitmaps: Spell[]
  errors: string[]
  drawn: number
  score: number
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown

const stashed = [
  ['window', ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval']],
  ['window', ['requestAnimationFrame', 'cancelAnimationFrame']],
  ['window', ['requestIdleCallback', 'cancelIdleCallback', 'fetch', 'createImageBitmap']],
  ['window', ['MessageChannel', 'Worker']],
  ['Response.prototype', ['arrayBuffer', 'blob', 'json', 'text']],
  ['Blob.prototype', ['arrayBuffer', 'text']],
  ['WebAssembly', ['instantiate', 'compile']],
  ['CacheStorage.prototype', ['open', 'match', 'has', 'keys']],
  ['Cache.prototype', ['match', 'put', 'keys']],
  ['FontFace.prototype', ['load']],
  ['Object.getPrototypeOf(document.fonts)', ['load']],
  ['HTMLImageElement.prototype', ['decode']],
  ['ServiceWorkerContainer.prototype', ['register']],
  ['AudioWorklet.prototype', ['addModule']],
  ['BaseAudioContext.prototype', ['currentTime']],
  ['performance', ['now']],
  ['Date', ['now']],
  ['Math', ['random']],
  ['document', ['createElementNS', 'hasFocus']],
] as const

export function realClock(install: string) {
  const owners = stashed.map(([owner, names]) => `[${owner}, ${JSON.stringify(names)}]`)
  return `(() => {
    const kept = [];
    for (const [owner, names] of [${owners.join(', ')}])
      for (const name of names) kept.push([owner, name, Object.getOwnPropertyDescriptor(owner, name)]);
    ${install};
    for (const [owner, name, held] of kept) {
      if (held) Object.defineProperty(owner, name, held);
      else delete owner[name];
    }
  })()`
}

export function watchStart(options: StartOptions) {
  const now = () => performance.now()
  const record: StartRecord = {
    marks: {},
    spells: [],
    programs: [],
    long: [],
    uploads: { count: 0, pictures: 0, spent: 0, slowest: 0, bytes: 0 },
    bitmaps: [],
    errors: [],
    drawn: 0,
    score: 0,
  }
  Reflect.set(window, 'startLine', record)
  if (!localStorage.getItem('slow-voyage-settings'))
    localStorage.setItem('slow-voyage-settings', JSON.stringify(options.settings))
  const define = (name: string, value: unknown) =>
    Object.defineProperty(Navigator.prototype, name, { configurable: true, get: () => value })
  define('hardwareConcurrency', 8)
  define('deviceMemory', 8)
  let seed = 42
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  window.addEventListener('error', (event) => record.errors.push(String(event.message)))
  window.addEventListener('unhandledrejection', (event) => record.errors.push(String(event.reason)))
  const mark = (name: string) => {
    record.marks[name] ??= now()
  }
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      record.long.push({
        name: 'long task',
        start: entry.startTime,
        end: entry.startTime + entry.duration,
      })
  }).observe({ type: 'longtask', buffered: true })

  const nativeBitmap = window.createImageBitmap.bind(window) as unknown as Call
  window.createImageBitmap = ((...values: unknown[]) => {
    const spell = { name: 'bitmap', start: now(), end: 0 }
    record.bitmaps.push(spell)
    return (nativeBitmap(...values) as Promise<unknown>).finally(() => {
      spell.end = now()
    })
  }) as typeof window.createImageBitmap

  const prototypeDraws = [
    'drawArrays',
    'drawElements',
    'drawRangeElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
    'multiDrawArraysWEBGL',
    'multiDrawElementsWEBGL',
    'multiDrawArraysInstancedWEBGL',
    'multiDrawElementsInstancedWEBGL',
  ]
  const drawn = new WeakSet<object>()
  const names = new WeakMap<object, LinkedProgram>()
  const sources = new WeakMap<object, string>()
  const free = Array.from({ length: options.lanes }, () => 0)
  const done = new WeakMap<object, number>()
  const observe = (gl: Bag) => {
    const native = (name: string) => (gl[name] as Call).bind(gl)
    const wrap = (name: string, run: (call: Call, values: unknown[]) => unknown) => {
      const call = native(name)
      gl[name] = (...values: unknown[]) => run(call, values)
    }
    wrap('shaderSource', (call, values) => {
      const name = /#define SHADER_NAME (.*)/.exec(String(values[1]))?.[1]
      if (name) sources.set(values[0] as object, name)
      return call(...values)
    })
    wrap('attachShader', (call, values) => {
      const program = values[0] as object
      if (!names.has(program)) {
        const entry = { name: '', asked: 0, linked: 0, waited: 0, drawn: 0 }
        names.set(program, entry)
        record.programs.push(entry)
      }
      const entry = names.get(program)
      if (entry) entry.name = sources.get(values[1] as object) ?? entry.name
      return call(...values)
    })
    wrap('linkProgram', (call, values) => {
      const entry = names.get(values[0] as object)
      if (entry) entry.asked = now()
      const lane = free.indexOf(Math.min(...free))
      const ends = Math.max(now(), free[lane] ?? 0) + options.link
      free[lane] = ends
      done.set(values[0] as object, ends)
      return call(...values)
    })
    const settled = (values: unknown[], run: () => unknown) => {
      const entry = names.get(values[0] as object)
      if (!entry || entry.linked) return run()
      const began = now()
      const ends = done.get(values[0] as object) ?? 0
      while (now() < ends);
      const result = run()
      entry.waited += now() - began
      entry.linked = now()
      return result
    }
    wrap('getProgramParameter', (call, values) => {
      if (values[1] === 0x91b1) {
        if (now() < (done.get(values[0] as object) ?? 0)) return false
        const ready = call(...values)
        const entry = names.get(values[0] as object)
        if (ready && entry && !entry.linked) entry.linked = now()
        return ready
      }
      return settled(values, () => call(...values))
    })
    for (const name of ['getProgramInfoLog', 'getUniformLocation', 'getAttribLocation'])
      wrap(name, (call, values) => settled(values, () => call(...values)))
    for (const name of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D'])
      wrap(name, (call, values) => {
        const picture = values.find(
          (value) => value instanceof HTMLImageElement || value instanceof ImageBitmap,
        ) as { width: number; height: number } | undefined
        const array = values.find((value) => ArrayBuffer.isView(value)) as
          | ArrayBufferView
          | undefined
        const began = now()
        const result = call(...values)
        const spent = now() - began
        const { uploads } = record
        uploads.count++
        if (picture) uploads.pictures++
        uploads.spent += spent
        uploads.slowest = Math.max(uploads.slowest, spent)
        uploads.bytes += array?.byteLength ?? (picture ? picture.width * picture.height * 4 : 0)
        return result
      })
    let used: LinkedProgram | undefined
    wrap('useProgram', (call, values) => {
      used = values[0] ? names.get(values[0] as object) : undefined
      return call(...values)
    })
    const drawing = (holder: Bag) => {
      for (const name of Object.keys(holder).concat(prototypeDraws)) {
        const native = holder[name]
        if (!/^(multiD|d)raw(Arrays|Elements|RangeElements)/.test(name)) continue
        if (typeof native !== 'function' || drawn.has(native)) continue
        const counted = (...values: unknown[]) => {
          mark('first draw')
          record.drawn++
          if (used) used.drawn ||= now()
          return (native as Call).apply(holder, values)
        }
        drawn.add(counted)
        holder[name] = counted
      }
    }
    drawing(gl)
    wrap('getExtension', (call, values) => {
      const found = call(...values)
      if (values[0] === 'WEBGL_multi_draw' && found) drawing(found as Bag)
      return found
    })
  }

  const context = HTMLCanvasElement.prototype.getContext as unknown as Call
  const seen = new WeakSet<object>()
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...values: never[]) {
    const found = context.apply(this, values) as Bag | null
    if (values[0] !== 'webgl2' || !found || seen.has(found)) return found
    seen.add(found)
    mark('graphics asked')
    if (options.gl === 'software') {
      const parameter = (found.getParameter as Call).bind(found)
      found.getParameter = (name: number) =>
        name === 0x9246 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' : parameter(name)
    }
    observe(found)
    return found
  } as never

  const spelled = (holder: Bag | null | undefined, name: string, label: string) => {
    const native = holder?.[name]
    if (!holder || typeof native !== 'function') return
    holder[name] = function (this: unknown, ...values: unknown[]) {
      const spell = { name: label, start: now(), end: 0 }
      record.spells.push(spell)
      const end = () => {
        spell.end = now()
      }
      const result = (native as Call).apply(this, values)
      if (result instanceof Promise) result.then(end, end)
      else end()
      return result
    }
  }
  const arrival = (label: string, ready: unknown) => {
    if (ready instanceof Promise) ready.then(() => mark(label))
  }
  let voyage: Bag | null = null
  Object.defineProperty(window, 'voyage', {
    configurable: true,
    get: () => voyage,
    set: (value: Bag) => {
      voyage = value
      mark('engine built')
      const terrain = value.terrain as Bag & { tiles: Map<number, unknown>; foliage: Bag }
      arrival('ground pictures', ((terrain.grassMaterial as Bag).rock as Bag).ready)
      arrival('stone models', (terrain.boulders as Bag | null)?.ready)
      arrival('tree pictures', terrain.foliage.ready)
      const put = terrain.tiles.set.bind(terrain.tiles)
      terrain.tiles.set = (id, tile) => {
        mark('first terrain')
        return put(id, tile)
      }
      const dressed = value.bodyArrived as Call
      value.bodyArrived = () => {
        mark('car dressed')
        dressed()
      }
      for (const [name, label] of [
        ['sceneSpecimens', 'gather materials'],
        ['warmAhead', 'ask for programs'],
        ['linkPrograms', 'wait for programs'],
        ['settleGraphics', 'settle textures'],
        ['drawScene', 'draw'],
        ['judgeUltra', 'judge quality'],
        ['configureCinema', 'build effects'],
        ['paint', 'lay ground'],
      ] as const)
        spelled(value, name, label)
      spelled(terrain, 'prime', 'ground step')
      spelled(terrain, 'update', 'terrain update')
      spelled(value.scatter as Bag, 'update', 'scatter update')
      spelled(value.workshop as Bag, 'raiseSites', 'raise garages')
      spelled(value.renderer as Bag, 'compile', 'compile')
      spelled(value.renderer as Bag, 'compileAsync', 'compile and wait')
    },
  })

  const check = () => {
    if (!record.marks.shown && document.querySelector('.intro')) mark('shown')
    if (!record.marks.ready && document.querySelector('.intro.is-ready')) {
      mark('ready')
      const renderer = voyage?.renderer as { info: { programs: Bag[] } } | undefined
      for (const held of renderer?.info.programs ?? []) {
        const entry = names.get(held.program as object)
        const key = String(held.cacheKey)
        if (entry) entry.name = `${held.type} ${entry.name} ${key.slice(-70).replace(/\s+/g, ' ')}`
      }
      document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
    }
    if (!record.marks.driving && document.querySelector('main.is-driving')) {
      mark('driving')
      requestAnimationFrame(() => requestAnimationFrame(() => mark('driving frame')))
    }
  }
  new MutationObserver(check).observe(document, {
    subtree: true,
    attributes: true,
    childList: true,
    attributeFilter: ['class'],
  })
}
