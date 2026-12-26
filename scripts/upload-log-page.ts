export interface UploadOptions {
  frames: number
  speed: number
  clock: 'real' | 'still'
  least: number
  check: number
}

export const uploadCounts = [
  'bufferData',
  'bufferSubData',
  'texImage2D',
  'texSubImage2D',
  'reserved',
  'calls',
  'mipmaps',
  'programs',
  'buffersMade',
  'buffersGone',
  'texturesMade',
  'texturesGone',
  'draws',
] as const

export type UploadCount = (typeof uploadCounts)[number]

export interface LargeUpload {
  frame: number
  kind: string
  bytes: number
  size: string
  owner: string
}

export interface UploadResult {
  frames: Record<UploadCount, number>[]
  times: number[]
  large: LargeUpload[]
  linked: { frame: number; name: string; materials: string[] }[]
  mipmapped: { frame: number; size: string; owner: string }[]
  renewed: { frame: number; size: string; owner: string }[]
  gaps: number
  travelled: number
  programs: number
  checked: { draws: number; bytes: number; faults: string[] }
  errors: string[]
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown

interface UploadCopies {
  copies: WeakMap<object, Uint8Array>
  sources: WeakMap<object, object>
}

type Listener = (values: unknown[], result: unknown) => void

export function installUploadRelay(track: boolean) {
  const heard = new Map<string, Listener[]>()
  Reflect.set(window, 'uploadRelay', heard)
  if (track) {
    const copies: UploadCopies['copies'] = new WeakMap()
    const sources: UploadCopies['sources'] = new WeakMap()
    const targets = new Map<unknown, object>()
    Reflect.set(window, 'uploadCopies', { copies, sources })
    const bytesOf = (view: ArrayBufferView) =>
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    heard.set('bindBuffer', [
      ([target, buffer]) => {
        if (buffer) targets.set(target, buffer as object)
      },
    ])
    heard.set('bufferData', [
      ([target, data]) => {
        const buffer = targets.get(target)
        if (!buffer) return
        if (typeof data === 'number') copies.set(buffer, new Uint8Array(data))
        else if (ArrayBuffer.isView(data)) {
          copies.set(buffer, bytesOf(data).slice())
          sources.set(data, buffer)
        }
      },
    ])
    heard.set('bufferSubData', [
      ([target, at, data, from, length]) => {
        const buffer = targets.get(target)
        if (!buffer || !ArrayBuffer.isView(data)) return
        sources.set(data, buffer)
        const unit = (data as Uint8Array).BYTES_PER_ELEMENT
        const start = Number(from ?? 0) * unit
        const end = length ? start + Number(length) * unit : undefined
        copies.get(buffer)?.set(bytesOf(data).subarray(start, end), Number(at))
      },
    ])
  }
  const native = HTMLCanvasElement.prototype.getContext as unknown as Call
  const relayed = new WeakSet<object>()
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    ...values: unknown[]
  ) {
    const context = native.apply(this, values) as Bag | null
    if (!context || !/^webgl/.test(String(values[0])) || relayed.has(context)) return context
    relayed.add(context)
    for (const name of Object.keys(context)) {
      const call = context[name]
      if (!/^(buffer|bind|tex|comp|gen|create|delete|link|active)/.test(name)) continue
      if (typeof call !== 'function') continue
      const listeners: Listener[] = heard.get(name) ?? []
      heard.set(name, listeners)
      context[name] = (...input: unknown[]) => {
        const result = (call as Call).apply(context, input)
        for (const listener of listeners) listener(input, result)
        return result
      }
    }
    return context
  } as typeof HTMLCanvasElement.prototype.getContext
}

export async function logUploads(options: UploadOptions): Promise<UploadResult> {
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
  const now = lab.realNow
  let clock = lab.clock
  let began = now()
  Object.defineProperty(lab, 'clock', {
    configurable: true,
    get: () => clock,
    set: (value: number) => {
      clock = value
      began = now()
    },
  })
  if (options.clock === 'real') performance.now = () => clock + Math.min(1000, now() - began)

  const names: UploadCount[] = [
    'bufferData',
    'bufferSubData',
    'texImage2D',
    'texSubImage2D',
    'reserved',
    'calls',
    'mipmaps',
    'programs',
    'buffersMade',
    'buffersGone',
    'texturesMade',
    'texturesGone',
    'draws',
  ]
  const blank = () =>
    Object.fromEntries(names.map((name) => [name, 0])) as Record<UploadCount, number>
  let frame = 0
  let current = blank()
  const frames: UploadResult['frames'] = []
  const times: number[] = []
  const large: (LargeUpload & { data: unknown })[] = []
  const linked: UploadResult['linked'] = []
  const mipmapped: (UploadResult['mipmapped'][number] & { texture: unknown })[] = []
  const renewed: (UploadResult['renewed'][number] & { texture: unknown })[] = []
  const renderer = voyage.renderer as Bag & {
    getContext(): Bag
    properties: { get(of: object): Bag }
    info: { programs: { name: string; cacheKey: string; program: unknown }[] }
  }
  const gl = renderer.getContext()

  const owners = new WeakMap<object, string>()
  const described = (value: Bag) => {
    const parts = [value.name, (value as { type?: unknown }).type].filter(
      (part) => typeof part === 'string' && part,
    )
    return parts.length ? `(${parts.join(' ')})` : ''
  }
  const seek = (wanted: Set<object>) => {
    if (!wanted.size) return
    const visited = new Set<object>([window, document])
    let ring: { value: object; path: string }[] = [{ value: voyage, path: '' }]
    visited.add(voyage)
    while (ring.length && wanted.size) {
      const next: typeof ring = []
      for (const { value, path } of ring) {
        const visit = (child: unknown, key: string) => {
          if (!child || typeof child !== 'object' || visited.has(child)) return
          visited.add(child)
          const place = `${path}${key}`
          if (wanted.has(child)) {
            owners.set(child, place)
            wanted.delete(child)
          }
          if (ArrayBuffer.isView(child) || child instanceof Node) return
          next.push({ value: child, path: `${place}${described(child as Bag)}` })
        }
        if (value instanceof Map) {
          for (const [key, child] of value) {
            visit(key, '{key}')
            visit(child, typeof key === 'string' && key.length < 24 ? `{${key}}` : '{}')
          }
        } else if (value instanceof Set) for (const child of value) visit(child, '{}')
        else if (Array.isArray(value)) {
          if (typeof value[0] === 'number') continue
          for (const child of value) visit(child, '[]')
        } else
          for (const key of Object.getOwnPropertyNames(value)) {
            const listed = Object.getOwnPropertyDescriptor(value, key)
            if (listed && 'value' in listed && key !== 'parent') visit(listed.value, `.${key}`)
          }
      }
      ring = next
    }
    for (const lost of wanted) {
      const picture = lost as { src?: string }
      owners.set(lost, picture.src?.split('/').pop() ?? 'no owner')
    }
  }
  const ownerOf = (data: unknown) => {
    if (!data || typeof data !== 'object') return 'no owner'
    return owners.get(data) ?? 'no owner'
  }

  const relay = (window as unknown as { uploadRelay: Map<string, Listener[]> }).uploadRelay
  const wrap = (name: string, listener: Listener) => {
    const listeners = relay.get(name)
    if (!listeners) throw new Error(`${name} is not relayed.`)
    listeners.push(listener)
  }
  const upload = (kind: UploadCount, bytes: number, size: string, data: unknown) => {
    current[kind] += bytes
    current.calls++
    if (bytes >= options.least) large.push({ frame, kind, bytes, size, owner: '', data })
  }
  const sent = (data: ArrayBufferView, from: unknown, length: unknown) => {
    const unit = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
    if (length) return Number(length) * unit
    return data.byteLength - Number(from ?? 0) * unit
  }
  wrap('bufferData', ([, data, , from, length]) => {
    if (ArrayBuffer.isView(data))
      upload('bufferData', sent(data, from, length), `${data.byteLength}`, data)
    else if (typeof data === 'number') current.reserved += data
  })
  wrap('bufferSubData', ([, at, data, from, length]) => {
    if (ArrayBuffer.isView(data))
      upload('bufferSubData', sent(data, from, length), `${at} in ${data.byteLength}`, data)
  })
  let unit = 0
  const bound = new Map<string, object | null>()
  const plane = (target: unknown) =>
    Number(target) >= 0x8515 && Number(target) <= 0x851a ? 0x8513 : Number(target)
  wrap('activeTexture', ([next]) => {
    unit = Number(next)
  })
  const shapes = new WeakMap<object, string>()
  const contents = new WeakMap<object, object>()
  wrap('bindTexture', ([target, texture]) => {
    bound.set(`${unit}/${target}`, texture as object | null)
  })
  const held = (target: unknown) => bound.get(`${unit}/${plane(target)}`)
  const channels = new Map([
    [0x1903, 1],
    [0x8d94, 1],
    [0x8227, 2],
    [0x8228, 2],
    [0x1907, 3],
    [0x8d98, 3],
    [0x1908, 4],
    [0x8d99, 4],
  ])
  const texels = (kind: UploadCount, values: unknown[], width: unknown, height: unknown) => {
    const source = [...values].reverse().find((value) => value && typeof value === 'object')
    const texture = held(values[0])
    const picture = source as { width?: number; height?: number } | undefined
    const wide = Number(picture?.width ?? width)
    const tall = Number(picture?.height ?? height)
    if (texture && !shapes.has(texture)) shapes.set(texture, `${wide}x${tall}`)
    if (!source) {
      current.reserved += wide * tall * 4
      return
    }
    if (texture) contents.set(texture, source)
    const format = [...values].reverse().find((value) => channels.has(Number(value)))
    const unit = (source as Uint8Array).BYTES_PER_ELEMENT ?? 1
    const bytes = ArrayBuffer.isView(source)
      ? Math.min(
          source.byteLength,
          format ? wide * tall * unit * (channels.get(Number(format)) ?? 4) : source.byteLength,
        )
      : wide * tall * 4
    upload(kind, bytes, `${wide}x${tall}`, source)
  }
  wrap('texImage2D', (values) => texels('texImage2D', values, values[3], values[4]))
  wrap('texImage3D', (values) => texels('texImage2D', values, values[3], values[4]))
  wrap('texSubImage2D', (values) => texels('texSubImage2D', values, values[4], values[5]))
  wrap('texSubImage3D', (values) => texels('texSubImage2D', values, values[5], values[6]))
  wrap('compressedTexSubImage2D', (values) => texels('texSubImage2D', values, values[4], values[5]))
  wrap('texStorage2D', ([target, levels, , width, height]) => {
    const texture = held(target)
    if (texture) shapes.set(texture, `${width}x${height}/${levels}`)
    current.reserved += Number(width) * Number(height) * 4
  })
  wrap('generateMipmap', ([target]) => {
    current.mipmaps++
    const texture = held(target)
    if (texture) mipmapped.push({ frame, size: shapes.get(texture) ?? '', owner: '', texture })
  })
  wrap('createBuffer', () => {
    current.buffersMade++
  })
  wrap('deleteBuffer', () => {
    current.buffersGone++
  })
  wrap('createTexture', (_values, texture) => {
    current.texturesMade++
    renewed.push({ frame, size: '', owner: '', texture })
  })
  wrap('deleteTexture', () => {
    current.texturesGone++
  })
  const fresh: { frame: number; program: unknown }[] = []
  wrap('linkProgram', ([program]) => {
    current.programs++
    fresh.push({ frame, program })
  })
  const multi = (gl.getExtension as Call)('WEBGL_multi_draw') as Bag
  for (const target of [gl, multi])
    for (const name of Object.keys(target)) {
      if (!/^(draw(Arrays|Elements|RangeElements)|multiDraw)/.test(name)) continue
      const native = target[name] as Call
      target[name] = (...values: unknown[]) => {
        current.draws++
        return native.apply(target, values)
      }
    }

  let checking = false
  const checked: UploadResult['checked'] = { draws: 0, bytes: 0, faults: [] }
  if (options.check) {
    interface Held {
      array: ArrayBufferView & { BYTES_PER_ELEMENT: number; length: number }
      itemSize: number
    }
    interface Drawn {
      name: string
      type: string
      isBatchedMesh?: boolean
      isInstancedMesh?: boolean
      count: number
      instanceMatrix: Held
      instanceColor: Held | null
      _multiDrawStarts: Int32Array
      _multiDrawCounts: Int32Array
      _multiDrawCount: number
    }
    const { copies, sources } = (window as unknown as { uploadCopies: UploadCopies }).uploadCopies
    const bytesOf = (view: ArrayBufferView) =>
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    const same = (label: string, held: Held, from: number, to: number) => {
      const buffer = sources.get(held.array)
      const copy = buffer && copies.get(buffer)
      if (!copy) {
        if (checked.faults.length < 40) checked.faults.push(`${frame} ${label} never sent`)
        return
      }
      const unit = held.array.BYTES_PER_ELEMENT
      const whole = bytesOf(held.array)
      const end = Math.min(to * unit, whole.length)
      for (let at = from * unit; at < end; at++)
        if (whole[at] !== copy[at]) {
          if (checked.faults.length < 40) checked.faults.push(`${frame} ${label} at ${at}`)
          break
        }
      checked.bytes += Math.max(0, end - from * unit)
    }
    const nativeDraw = renderer.renderBufferDirect as Call
    renderer.renderBufferDirect = (...values: unknown[]) => {
      const result = nativeDraw.apply(renderer, values)
      if (!checking) return result
      const geometry = values[2] as {
        attributes: Record<string, Held & { isInstancedBufferAttribute?: boolean }>
        index: Held | null
        drawRange: { start: number; count: number }
      }
      const object = values[4] as Drawn
      const label = `${object.name || object.type}`
      checked.draws++
      const { index } = geometry
      const spans: [number, number][] = []
      if (object.isBatchedMesh) {
        const unit = index?.array.BYTES_PER_ELEMENT ?? 1
        for (let draw = 0; draw < object._multiDrawCount; draw++) {
          const start = (object._multiDrawStarts[draw] ?? 0) / unit
          spans.push([start, start + (object._multiDrawCounts[draw] ?? 0)])
        }
      } else {
        const total = index?.array.length ?? Number.POSITIVE_INFINITY
        const { start, count } = geometry.drawRange
        spans.push([start, Math.min(total, start + count)])
      }
      for (const [start, end] of spans) {
        let [least, most] = [start, end]
        if (index) {
          same(`${label} index`, index, start, end)
          const corners = index.array as unknown as Uint32Array
          least = Number.POSITIVE_INFINITY
          most = 0
          for (let at = start; at < end; at++) {
            const corner = corners[at] ?? 0
            if (corner < least) least = corner
            if (corner >= most) most = corner + 1
          }
        }
        for (const [name, held] of Object.entries(geometry.attributes)) {
          if (!held.array) continue
          const { itemSize } = held
          if (held.isInstancedBufferAttribute)
            same(`${label} ${name}`, held, 0, object.count * itemSize)
          else same(`${label} ${name}`, held, least * itemSize, most * itemSize)
        }
      }
      if (object.isInstancedMesh) {
        same(`${label} matrix`, object.instanceMatrix, 0, object.count * 16)
        if (object.instanceColor)
          same(
            `${label} colour`,
            object.instanceColor,
            0,
            object.count * object.instanceColor.itemSize,
          )
      }
      return result
    }
  }

  const materialsOf = (program: unknown) => {
    const found = new Set<string>()
    const listed = renderer.info.programs.find((entry) => entry.program === program)
    if (!listed) return []
    const visited = new Set<object>()
    const look = (value: unknown, path: string, depth: number) => {
      if (!value || typeof value !== 'object' || visited.has(value) || depth > 7) return
      if (ArrayBuffer.isView(value) || value instanceof Node || value === renderer) return
      visited.add(value)
      const entry = value as Bag
      if (entry.isMaterial) {
        const { programs, currentProgram } = renderer.properties.get(entry) as {
          programs?: Map<string, unknown>
          currentProgram?: unknown
        }
        if (currentProgram === listed || [...(programs?.values() ?? [])].includes(listed))
          found.add(`${path}${described(entry)}`)
      }
      if (value instanceof Map)
        for (const child of value.values()) look(child, `${path}{}`, depth + 1)
      else if (Array.isArray(value)) for (const child of value) look(child, `${path}[]`, depth + 1)
      else
        for (const key of Object.getOwnPropertyNames(value)) {
          const listed = Object.getOwnPropertyDescriptor(value, key)
          if (listed && 'value' in listed && key !== 'parent')
            look(
              listed.value,
              `${path}.${key}`,
              depth + (key === 'children' || key.length < 1 ? 0 : 1),
            )
        }
    }
    look(voyage, '', 0)
    return [...found].slice(0, 4)
  }

  const settle = () => {
    const wanted = new Set<object>()
    const ask = (data: unknown) => {
      if (data && typeof data === 'object' && !owners.has(data)) wanted.add(data)
    }
    for (const entry of large) if (!entry.owner) ask(entry.data)
    for (const list of [mipmapped, renewed])
      for (const entry of list) if (!entry.owner) ask(contents.get(entry.texture as object) ?? null)
    seek(wanted)
    for (const entry of large)
      if (!entry.owner) {
        entry.owner = ownerOf(entry.data)
        entry.data = null
      }
    for (const list of [mipmapped, renewed])
      for (const entry of list)
        if (!entry.owner) {
          const texture = entry.texture as object
          entry.size ||= shapes.get(texture) ?? ''
          entry.owner = ownerOf(contents.get(texture))
          entry.texture = null
        }
    for (const { frame, program } of fresh.splice(0)) {
      const listed = renderer.info.programs.find((entry) => entry.program === program)
      linked.push({ frame, name: listed?.name ?? '', materials: materialsOf(program) })
    }
  }

  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  ;(voyage.setAssistance as Call)('full')

  const physics = voyage.physics as Record<string, number> & { update: Call }
  const world = voyage.world as { road(s: number): { x: number; yaw: number } }
  const traffic = voyage.traffic as Bag | null
  if (traffic) traffic.collide = () => {}
  const nativeUpdate = physics.update
  physics.update = function (this: Record<string, number>, ...values: unknown[]) {
    const from = this.s ?? 0
    const result = nativeUpdate.apply(this, values)
    const s = from + options.speed * (values[0] as number)
    const road = world.road(s)
    this.s = s
    this.x = road.x + 2
    this.yaw = road.yaw
    this.speed = options.speed
    return result
  }
  const terrain = voyage.terrain as { tiles: Map<number, unknown> }
  const from = physics.s ?? 0
  let gaps = 0
  settle()
  current = blank()
  for (frame = 0; frame < options.frames; frame++) {
    current = blank()
    checking = options.check > 0 && frame % options.check === 0
    await lab.pump()
    checking = false
    frames.push(current)
    times.push(Math.round(lab.frameWork * 1000) / 1000)
    if (!terrain.tiles.has(Math.floor((physics.s ?? 0) / 120))) gaps++
    settle()
  }
  return {
    frames,
    times,
    large: large
      .filter((entry) => entry.frame >= 0)
      .map(({ frame, kind, bytes, size, owner }) => ({ frame, kind, bytes, size, owner })),
    linked,
    mipmapped: mipmapped.map(({ frame, size, owner }) => ({ frame, size, owner })),
    renewed: renewed.map(({ frame, size, owner }) => ({ frame, size, owner })),
    gaps,
    travelled: (physics.s ?? 0) - from,
    programs: renderer.info.programs.length,
    checked,
    errors: lab.errors,
  }
}
