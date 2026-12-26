export interface LevelOptions {
  speed: number
}

export interface LevelStep {
  frame: number
  travelled: number
  buffers: number
  bufferBytes: number
  textures: number
  textureBytes: number
  geometries: number
  programs: number
  objects: number
  median: number
  largest: number
  over: { frame: number; bytes: number; owners: Record<string, number> }[]
  linked: { frame: number; name: string; owners: string[] }[]
  errors: string[]
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown
type Listener = (values: unknown[], result: unknown) => void

export function openLevel(options: LevelOptions) {
  interface Lab {
    clock: number
    seed: number
    errors: string[]
    pump(): Promise<void>
    frameWork: number
    realNow(): number
  }
  const scope = window as unknown as { frameLab: Lab; voyage: Bag }
  const { frameLab: lab, voyage } = scope
  let clock = lab.clock
  let began = lab.realNow()
  Object.defineProperty(lab, 'clock', {
    configurable: true,
    get: () => clock,
    set: (value: number) => {
      clock = value
      began = lab.realNow()
    },
  })
  performance.now = () => clock + Math.min(1000, lab.realNow() - began)
  const { heard, alive } = scope as unknown as {
    heard: { upload: (data: ArrayBufferView | null, bytes: number) => void; link: Listener }
    alive: { buffers: number; bufferBytes: number; textures: number; textureBytes: number }
  }
  const renderer = voyage.renderer as {
    properties: { get(of: object): Bag }
    info: {
      memory: { geometries: number }
      programs: { name: string; program: unknown }[]
    }
  }
  const scene = voyage.scene as { traverse(visit: (object: Bag) => void): void }
  let frame = 0
  let sent = 0
  let pieces: [ArrayBufferView | null, number][] = []
  let fresh: unknown[] = []
  heard.upload = (data, bytes) => {
    sent += bytes
    pieces.push([data, bytes])
  }
  heard.link = ([program]) => {
    fresh.push(program)
  }
  const dug = (from: unknown, ...path: string[]) =>
    path.reduce<unknown>((at, key) => (at as Bag | null)?.[key], from)
  const named = () => {
    const names = new Map<unknown, string>()
    const terrain = voyage.terrain as Bag
    names.set(dug(terrain, 'farShadows', 'mesh', 'instanceMatrix', 'array'), 'far shadows')
    names.set(dug(terrain, 'farShadows', 'ahead', 'spare', 'array'), 'far shadows ahead')
    scene.traverse((part) => {
      const { geometry, name, type } = part as { geometry?: Bag; name: string; type: string }
      const label =
        (part.userData as Bag | undefined)?.label ??
        (name || (dug(part, 'parent', 'userData', 'label') as string) || type)
      const matrix = dug(part, 'instanceMatrix', 'array')
      if (matrix && !names.has(matrix)) names.set(matrix, `${label} matrix`)
      const attributes = (geometry?.attributes ?? {}) as Record<string, Bag>
      for (const [key, value] of Object.entries(attributes))
        if (!names.has(value.array)) names.set(value.array, `${label} ${key}`)
      const index = dug(geometry, 'index', 'array')
      if (index && !names.has(index)) names.set(index, `${label} index`)
    })
    return names
  }
  const ownersOf = (program: unknown) => {
    const listed = renderer.info.programs.find((entry) => entry.program === program)
    const found = new Set<string>()
    if (!listed) return { name: '', owners: [] }
    scene.traverse((part) => {
      for (const material of [part.material, part.customDepthMaterial].flat() as Bag[]) {
        if (!material) continue
        const { programs } = renderer.properties.get(material) as {
          programs?: Map<string, unknown>
        }
        if (![...(programs?.values() ?? [])].includes(listed)) continue
        const line: string[] = []
        for (let at: Bag | null = part; at; at = at.parent as Bag | null)
          line.unshift(String((at.userData as Bag | undefined)?.label ?? (at.name || at.type)))
        found.add(`${line.join(' > ')} [${material.type} ${material.name}]`)
      }
    })
    return { name: listed.name, owners: [...found].slice(0, 5) }
  }

  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  const physics = voyage.physics as Record<string, number> & { update: Call }
  const world = voyage.world as { road(s: number): { x: number; yaw: number } }
  let started = false
  let from = 0
  const start = async () => {
    started = true
    await lab.pump()
    ;(voyage.setAssistance as Call)('full')
    const traffic = voyage.traffic as Bag | null
    if (traffic) traffic.collide = () => {}
    const nativeUpdate = physics.update
    physics.update = function (this: Record<string, number>, ...values: unknown[]) {
      const at = this.s ?? 0
      const result = nativeUpdate.apply(this, values)
      const s = at + options.speed * (values[0] as number)
      const road = world.road(s)
      this.s = s
      this.x = road.x + 2
      this.yaw = road.yaw
      this.speed = options.speed
      return result
    }
    from = physics.s ?? 0
  }
  const run = async (count: number): Promise<LevelStep> => {
    if (!started) await start()
    const times: number[] = []
    const over: LevelStep['over'] = []
    const linked: LevelStep['linked'] = []
    let largest = 0
    for (let step = 0; step < count; step++, frame++) {
      sent = 0
      pieces = []
      fresh = []
      await lab.pump()
      times.push(lab.frameWork)
      largest = Math.max(largest, sent)
      for (const program of fresh) linked.push({ frame, ...ownersOf(program) })
      if (sent <= 1_000_000) continue
      const names = named()
      const owners: Record<string, number> = {}
      for (const [data, bytes] of pieces) {
        const owner = names.get(data) ?? 'other'
        owners[owner] = (owners[owner] ?? 0) + bytes
      }
      const top = Object.entries(owners).sort((a, b) => b[1] - a[1])
      over.push({ frame, bytes: sent, owners: Object.fromEntries(top.slice(0, 12)) })
    }
    pieces = []
    fresh = []
    let objects = 0
    scene.traverse(() => objects++)
    return {
      frame,
      travelled: (physics.s ?? 0) - from,
      ...alive,
      geometries: renderer.info.memory.geometries,
      programs: renderer.info.programs.length,
      objects,
      median: times.sort((a, b) => a - b)[times.length >> 1] ?? 0,
      largest,
      over,
      linked,
      errors: [...new Set(lab.errors.splice(0))].slice(0, 5),
    }
  }
  Reflect.set(window, 'levelRun', run)
}

export function runLevel(count: number) {
  return (window as unknown as { levelRun(count: number): Promise<LevelStep> }).levelRun(count)
}

export function installLevelRelay() {
  const heard = { upload: (_data: unknown, _bytes: number) => {}, link: (_values: unknown[]) => {} }
  const alive = { buffers: 0, bufferBytes: 0, textures: 0, textureBytes: 0 }
  Reflect.set(window, 'heard', heard)
  Reflect.set(window, 'alive', alive)
  const native = HTMLCanvasElement.prototype.getContext as unknown as Call
  const relayed = new WeakSet<object>()
  const texel: Record<number, number> = {
    33321: 1,
    33323: 2,
    33325: 2,
    33327: 4,
    33326: 4,
    33328: 8,
    34842: 8,
    34836: 16,
    35898: 4,
    33189: 2,
    33190: 4,
    36012: 4,
    35056: 4,
    33777: 0.5,
    33779: 1,
    36492: 1,
    37492: 0.5,
    37496: 1,
  }
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...input: unknown[]) {
    const context = native.apply(this, input) as Bag | null
    if (!context || !/^webgl/.test(String(input[0])) || relayed.has(context)) return context
    relayed.add(context)
    const sizes = new WeakMap<object, number>()
    const planes = new WeakMap<object, Map<string, number>>()
    const buffers = new Map<unknown, object | null>()
    const textures = new Map<string, object | null>()
    let unit = 0
    const wrap = (name: string, listener: Listener) => {
      const call = context[name]
      if (typeof call !== 'function') return
      context[name] = (...values: unknown[]) => {
        const result = (call as Call).apply(context, values)
        listener(values, result)
        return result
      }
    }
    const held = (target: unknown) => {
      const plane = Number(target) >= 0x8515 && Number(target) <= 0x851a ? 0x8513 : Number(target)
      return textures.get(`${unit}/${plane}`) ?? null
    }
    const room = (target: unknown, plane: string, bytes: number) => {
      const texture = held(target)
      if (!texture) return
      const known = planes.get(texture) ?? new Map<string, number>()
      planes.set(texture, known)
      alive.textureBytes += bytes - (known.get(plane) ?? 0)
      known.set(plane, bytes)
    }
    const part = (data: ArrayBufferView, from: unknown, length: unknown) => {
      const each = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
      return length ? Number(length) * each : data.byteLength - Number(from ?? 0) * each
    }
    wrap('createBuffer', () => alive.buffers++)
    wrap('deleteBuffer', ([buffer]) => {
      if (!buffer) return
      alive.buffers--
      alive.bufferBytes -= sizes.get(buffer as object) ?? 0
      sizes.delete(buffer as object)
    })
    wrap('bindBuffer', ([target, buffer]) => buffers.set(target, buffer as object | null))
    wrap('bufferData', ([target, data, , from, length]) => {
      const view = ArrayBuffer.isView(data) ? data : null
      const bytes = view ? part(view, from, length) : Number(data)
      const buffer = buffers.get(target)
      if (buffer) {
        alive.bufferBytes += bytes - (sizes.get(buffer) ?? 0)
        sizes.set(buffer, bytes)
      }
      if (view) heard.upload(view, bytes)
    })
    wrap('bufferSubData', ([, , data, from, length]) => {
      if (ArrayBuffer.isView(data)) heard.upload(data, part(data, from, length))
    })
    wrap('activeTexture', ([next]) => {
      unit = Number(next)
    })
    wrap('createTexture', () => alive.textures++)
    wrap('deleteTexture', ([texture]) => {
      if (!texture) return
      alive.textures--
      for (const bytes of planes.get(texture as object)?.values() ?? []) alive.textureBytes -= bytes
      planes.delete(texture as object)
    })
    wrap('bindTexture', ([target, texture]) =>
      textures.set(`${unit}/${target}`, texture as object | null),
    )
    const whole = (levels: unknown, texels: number, format: unknown) => {
      let bytes = 0
      for (let level = 0; level < Number(levels); level++)
        bytes += (texels / 4 ** level) * (texel[Number(format)] ?? 4)
      return bytes
    }
    wrap('texStorage2D', ([target, levels, format, width, height]) =>
      room(
        target,
        'all',
        whole(levels, Number(width) * Number(height), format) * (Number(target) === 0x8513 ? 6 : 1),
      ),
    )
    wrap('texStorage3D', ([target, levels, format, width, height, depth]) =>
      room(target, 'all', whole(levels, Number(width) * Number(height), format) * Number(depth)),
    )
    const texels = (values: unknown[], wide: unknown, tall: unknown, format?: unknown) => {
      const source = [...values].reverse().find((value) => value && typeof value === 'object') as
        | (Partial<ArrayBufferView> & { width?: number; height?: number })
        | undefined
      const area = Number(source?.width ?? wide) * Number(source?.height ?? tall)
      if (format !== undefined)
        room(values[0], `${values[0]}/${values[1]}`, area * (texel[Number(format)] ?? 4))
      if (!source) return
      const view = ArrayBuffer.isView(source) ? source : null
      heard.upload(view, view ? Math.min(view.byteLength, area * 16) : area * 4)
    }
    wrap('texImage2D', (values) => texels(values, values[3], values[4], values[2]))
    wrap('texSubImage2D', (values) => texels(values, values[4], values[5]))
    wrap('texSubImage3D', (values) => texels(values, values[5], values[6]))
    wrap('linkProgram', (values) => heard.link(values))
    return context
  } as typeof HTMLCanvasElement.prototype.getContext
}

export function measureLists() {
  const { voyage } = window as unknown as { voyage: object }
  const lists: Record<string, number> = {}
  const seen = new Set<object>([window, document, voyage])
  const add = (path: string, size: number) => {
    lists[path] = (lists[path] ?? 0) + size
  }
  let ring: [object, string][] = [[voyage, '']]
  while (ring.length) {
    const next: typeof ring = []
    for (const [value, path] of ring) {
      const visit = (child: unknown, key: string) => {
        if (!child || typeof child !== 'object' || seen.has(child)) return
        seen.add(child)
        if (child instanceof ArrayBuffer || child instanceof Node) return
        const place = key === '[]' && path.endsWith('.children') ? path : `${path}${key}`
        if (ArrayBuffer.isView(child)) return add(`${place} bytes`, child.byteLength)
        next.push([child, place.length > 160 ? place.slice(0, 160) : place])
      }
      if (value instanceof Map) {
        add(path, value.size)
        for (const [key, child] of value) {
          visit(key, '{key}')
          visit(child, '{}')
        }
      } else if (value instanceof Set) {
        add(path, value.size)
        for (const child of value) visit(child, '{}')
      } else if (Array.isArray(value)) {
        add(path, value.length)
        if (typeof value[0] !== 'number') for (const child of value) visit(child, '[]')
      } else
        for (const key of Object.getOwnPropertyNames(value)) {
          const listed = Object.getOwnPropertyDescriptor(value, key)
          if (listed && 'value' in listed && key !== 'parent') visit(listed.value, `.${key}`)
        }
    }
    ring = next
  }
  Reflect.set(window, 'levelSeen', seen)
  return lists
}

export function strayLists(this: (Map<unknown, unknown> | Set<unknown>)[]) {
  const { levelSeen } = window as unknown as { levelSeen: Set<object> }
  const lists: Record<string, number> = {}
  const shape = (value: unknown) => {
    if (!value || typeof value !== 'object') return typeof value
    const keys = Object.keys(value).slice(0, 6).join(' ')
    return `${value.constructor?.name ?? 'bare'}(${Array.isArray(value) ? value.length && shapeOf(value[0]) : keys})`
  }
  const shapeOf = (value: unknown) =>
    value && typeof value === 'object' ? Object.keys(value).slice(0, 6).join(' ') : typeof value
  for (const list of this) {
    if (levelSeen.has(list) || !list.size || list === (levelSeen as unknown)) continue
    const [key, value] = (
      list instanceof Map ? [...list.entries()].at(-1) : [[...list].at(-1), 0]
    ) as [unknown, unknown]
    const label = `stray ${list instanceof Map ? 'Map' : 'Set'} ${shape(key)} ${shape(value)}`
    lists[label] = (lists[label] ?? 0) + list.size
  }
  return lists
}
