export interface FirstDraw {
  frame: number
  phase: string
  at: number
  key: string
  owner: string
  known: boolean
}

export interface FirstFrame {
  frame: number
  phase: string
  at: number
  spent: number
  sent: number
  reserved: number
  mipmaps: number
  linked: number
  draws: number
  pipelines: number
  textures: number
}

export interface FirstLink {
  frame: number
  phase: string
  name: string
  from: string
}

export interface FirstDrawOptions {
  frames: number
  waiting: number
  speed: number
  clock: 'real' | 'still'
}

export interface FirstDrawResult {
  frames: FirstFrame[]
  draws: FirstDraw[]
  links: FirstLink[]
  sent: { frame: number; phase: string; owner: string; bytes: number }[]
  traffic: string
  errors: string[]
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown

export function installFirstDraws() {
  interface Layout {
    slots: Map<number, { on: boolean; shape: string; divisor: number }>
  }
  interface Target {
    parts: Map<number, object>
    buffers: string
  }
  Error.stackTraceLimit = 40
  const blank = () => ({
    sent: 0,
    reserved: 0,
    mipmaps: 0,
    linked: 0,
    draws: 0,
    pipelines: 0,
    textures: 0,
  })
  const log = {
    frame: 0,
    phase: 'load',
    owner: 'load',
    counts: blank(),
    blank,
    draws: [] as FirstDraw[],
    uploads: [] as { frame: number; phase: string; owner: string; bytes: number }[],
    opened: [] as FirstFrame[],
    links: [] as FirstLink[],
    place: () => 0,
  }
  Reflect.set(window, 'firstDraws', log)
  const seen = new Set<string>()
  const used = new Set<string>()
  const drawnTextures = new WeakSet<object>()
  const programs = new WeakMap<object, string>()
  const sources = new WeakMap<object, string>()
  const formats = new WeakMap<object, string>()
  const layouts = new WeakMap<object, Layout>()
  const targets = new WeakMap<object, Target>()
  const plain: Layout = { slots: new Map() }
  let layout = plain
  let program: object | null = null
  let target: object | null = null
  let renderbuffer: object | null = null
  let unit = 0
  const bound = new Map<string, object | null>()
  const flags = new Map<number, boolean>()
  let blend = ''
  let equation = ''
  let mask = 'true,true,true,true'
  let count = 0
  const slot = (index: unknown) => {
    const { slots } = layout
    const held = slots.get(Number(index)) ?? { on: false, shape: '', divisor: 0 }
    slots.set(Number(index), held)
    return held
  }
  const sizeOf = (values: unknown[]) => {
    const view = values.find((value) => ArrayBuffer.isView(value)) as ArrayBufferView | undefined
    if (view) return view.byteLength
    const picture = values.find(
      (value) => value && typeof value === 'object' && 'width' in value,
    ) as { width: number; height: number } | undefined
    return picture ? picture.width * picture.height * 4 : 0
  }
  const upload = (bytes: number) => {
    log.counts.sent += bytes
    if (bytes > 20000 && log.phase !== 'load')
      log.uploads.push({ frame: log.frame, phase: log.phase, owner: log.owner, bytes })
  }
  const textured = (kind: unknown, format: unknown) => {
    const cube = Number(kind) >= 34069 && Number(kind) <= 34074
    const texture = bound.get(`${unit}/${cube ? 34067 : kind}`) ?? null
    if (texture) formats.set(texture, String(format))
  }
  const listeners: Record<string, (values: unknown[], result: unknown) => void> = {
    shaderSource: ([shader, text]) => {
      sources.set(shader as object, /#define SHADER_NAME (.*)/.exec(String(text))?.[1] ?? '')
    },
    attachShader: ([to, shader]) => {
      if (!programs.has(to as object))
        programs.set(to as object, `${++count} ${sources.get(shader as object) ?? ''}`)
    },
    linkProgram: ([next]) => {
      log.counts.linked++
      if (log.phase === 'load') return
      const callers = [
        ...String(new Error().stack).matchAll(/at (?:async )?([\w$.]+) \(.*?(?:routes|ground)-/g),
      ]
      log.links.push({
        frame: log.frame,
        phase: log.phase,
        name: programs.get(next as object) ?? '',
        from: callers
          .map(([, name]) => name)
          .slice(0, 6)
          .join(' < '),
      })
    },
    useProgram: ([next]) => {
      program = next as object | null
    },
    bindVertexArray: ([next]) => {
      if (!next) layout = plain
      else {
        const held = layouts.get(next as object) ?? { slots: new Map() }
        layouts.set(next as object, held)
        layout = held
      }
    },
    enableVertexAttribArray: ([index]) => {
      slot(index).on = true
    },
    disableVertexAttribArray: ([index]) => {
      slot(index).on = false
    },
    vertexAttribPointer: ([index, size, type, normal, stride]) => {
      slot(index).shape = `${size}/${type}/${normal}/${stride}`
    },
    vertexAttribIPointer: ([index, size, type, stride]) => {
      slot(index).shape = `${size}/${type}/whole/${stride}`
    },
    vertexAttribDivisor: ([index, divisor]) => {
      slot(index).divisor = Number(divisor)
    },
    bindFramebuffer: ([kind, next]) => {
      if (kind !== 0x8ca8) target = next as object | null
      if (next && !targets.has(next as object))
        targets.set(next as object, { parts: new Map(), buffers: '' })
    },
    framebufferTexture2D: ([, point, , texture]) => {
      if (target && texture) targets.get(target)?.parts.set(Number(point), texture as object)
    },
    framebufferRenderbuffer: ([, point, , buffer]) => {
      if (target && buffer) targets.get(target)?.parts.set(Number(point), buffer as object)
    },
    drawBuffers: ([list]) => {
      const held = target && targets.get(target)
      if (held) held.buffers = String(list)
    },
    bindRenderbuffer: ([, next]) => {
      renderbuffer = next as object | null
    },
    renderbufferStorage: ([, format]) => {
      if (renderbuffer) formats.set(renderbuffer, String(format))
    },
    renderbufferStorageMultisample: ([, samples, format]) => {
      if (renderbuffer) formats.set(renderbuffer, `${format}x${samples}`)
    },
    activeTexture: ([next]) => {
      unit = Number(next)
    },
    bindTexture: ([kind, texture]) => {
      bound.set(`${unit}/${kind}`, texture as object | null)
    },
    texStorage2D: ([kind, , format, width, height]) => {
      textured(kind, format)
      log.counts.reserved += Number(width) * Number(height) * 4
    },
    texImage2D: (values) => {
      textured(values[0], values[2])
      const bytes = sizeOf(values)
      if (bytes) upload(bytes)
      else log.counts.reserved += Number(values[3]) * Number(values[4]) * 4
    },
    texSubImage2D: (values) => {
      const view = values.find((value) => ArrayBuffer.isView(value)) as Uint8Array | undefined
      const parts = new Map([
        [0x1903, 1],
        [0x8d94, 1],
        [0x8227, 2],
        [0x8228, 2],
      ])
      const whole = sizeOf(values)
      const area = Number(values[4]) * Number(values[5]) * (parts.get(Number(values[6])) ?? 4)
      upload(view && values.length > 7 ? Math.min(whole, area * view.BYTES_PER_ELEMENT) : whole)
    },
    texSubImage3D: (values) => upload(sizeOf(values)),
    compressedTexSubImage2D: (values) => upload(sizeOf(values)),
    generateMipmap: () => {
      log.counts.mipmaps++
    },
    bufferData: ([, data, , from, length]) => {
      if (typeof data === 'number') log.counts.reserved += data
      else if (ArrayBuffer.isView(data)) {
        const size = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
        upload(length ? Number(length) * size : data.byteLength - Number(from ?? 0) * size)
      }
    },
    bufferSubData: ([, , data, from, length]) => {
      if (!ArrayBuffer.isView(data)) return
      const size = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
      upload(length ? Number(length) * size : data.byteLength - Number(from ?? 0) * size)
    },
    enable: ([flag]) => {
      flags.set(Number(flag), true)
    },
    disable: ([flag]) => {
      flags.set(Number(flag), false)
    },
    blendFunc: (values) => {
      blend = values.join()
    },
    blendFuncSeparate: (values) => {
      blend = values.join()
    },
    blendEquation: (values) => {
      equation = values.join()
    },
    blendEquationSeparate: (values) => {
      equation = values.join()
    },
    colorMask: (values) => {
      mask = values.join()
    },
  }
  const drawn = (mode: unknown) => {
    log.counts.draws++
    if (!program) return
    const name = programs.get(program) ?? ''
    const shape = [...layout.slots]
      .filter(([, held]) => held.on)
      .sort(([a], [b]) => a - b)
      .map(([index, held]) => `${index}:${held.shape}/${held.divisor}`)
      .join(' ')
    const held = target && targets.get(target)
    const into = held
      ? `${[...held.parts]
          .sort(([a], [b]) => a - b)
          .map(([point, part]) => `${point}:${formats.get(part) ?? 'texture'}`)
          .join(' ')} ${held.buffers}`
      : 'canvas'
    const mixing = flags.get(0x0be2) ? `${blend} ${equation}` : 'solid'
    const kind = Number(mode) === 0 ? 'points' : Number(mode) < 4 ? 'lines' : 'triangles'
    const cover = flags.get(0x809e) ? 'cover' : ''
    const key = [name, kind, into, mixing, mask, cover, shape].join(' | ')
    for (const texture of bound.values())
      if (texture && !drawnTextures.has(texture)) {
        drawnTextures.add(texture)
        log.counts.textures++
      }
    if (seen.has(key)) return
    seen.add(key)
    log.counts.pipelines++
    log.draws.push({
      frame: log.frame,
      phase: log.phase,
      at: Math.round(log.place()),
      key,
      owner: log.owner,
      known: used.has(name),
    })
    used.add(name)
  }
  const lab = Reflect.get(window, 'frameLab') as { frameWork: number; pump(): Promise<void> }
  const { pump } = lab
  let hooked = false
  const hook = () => {
    const voyage = Reflect.get(window, 'voyage') as Bag | undefined
    const renderer = voyage?.renderer as Bag | undefined
    if (!renderer || hooked) return
    hooked = true
    const physics = voyage?.physics as { s: number } | undefined
    log.place = () => physics?.s ?? 0
    const native = renderer.renderBufferDirect as Call
    renderer.renderBufferDirect = (...values: unknown[]) => {
      const material = values[3] as { name: string; type: string }
      const object = values[4] as { name: string; type: string; parent: { name: string } | null }
      log.owner = `${object.parent?.name ?? ''}/${object.name || object.type} (${material.name || material.type})`
      const result = native.apply(renderer, values)
      log.owner = 'between draws'
      return result
    }
  }
  lab.pump = async () => {
    hook()
    const voyage = Reflect.get(window, 'voyage') as { frame: number; rendered: boolean } | undefined
    if (!voyage?.frame || voyage.rendered) return pump()
    const { counts } = log
    log.phase = 'open'
    log.counts = blank()
    console.profile('open')
    await pump()
    console.profileEnd('open')
    if (voyage.rendered)
      log.opened.push({ frame: 0, phase: 'open', at: 0, spent: lab.frameWork, ...log.counts })
    log.phase = 'load'
    log.counts = counts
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
    for (const [name, listen] of Object.entries(listeners)) {
      const call = context[name] as Call
      context[name] = (...input: unknown[]) => {
        const result = call.apply(context, input)
        listen(input, result)
        return result
      }
    }
    const multi = (context.getExtension as Call)('WEBGL_multi_draw') as Bag
    for (const holder of [context, multi])
      for (const name of Object.keys(holder)) {
        if (!/^(draw(Arrays|Elements|RangeElements)|multiDraw)/.test(name)) continue
        const call = holder[name] as Call
        holder[name] = (...input: unknown[]) => {
          drawn(input[0])
          return call.apply(holder, input)
        }
      }
    return context
  } as typeof HTMLCanvasElement.prototype.getContext
}

export async function watchFirstDraws(options: FirstDrawOptions): Promise<FirstDrawResult> {
  interface Lab {
    clock: number
    seed: number
    errors: string[]
    pump(): Promise<void>
    frameWork: number
    realNow(): number
  }
  const scope = window as unknown as {
    frameLab: Lab
    voyage: Bag
    firstDraws: {
      frame: number
      phase: string
      counts: Omit<FirstFrame, 'frame' | 'phase' | 'at' | 'spent'>
      blank(): Omit<FirstFrame, 'frame' | 'phase' | 'at' | 'spent'>
      draws: FirstDraw[]
      opened: FirstFrame[]
      links: FirstLink[]
      uploads: FirstDrawResult['sent']
    }
  }
  const { frameLab: lab, voyage, firstDraws: log } = scope
  if (options.clock === 'real') {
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
  }
  const physics = voyage.physics as Record<string, number> & { update: Call }
  const world = voyage.world as { road(s: number): { x: number; yaw: number } }
  const frames: FirstFrame[] = []
  let revealed = ''
  const step = async () => {
    log.counts = log.blank()
    await lab.pump()
    if (!revealed && (voyage.traffic as Bag | null)?.ready) revealed = `${log.phase} ${log.frame}`
    frames.push({
      frame: log.frame,
      phase: log.phase,
      at: Math.round(physics.s ?? 0),
      spent: Math.round(lab.frameWork * 100) / 100,
      ...log.counts,
    })
  }
  frames.push({
    frame: 0,
    phase: 'load',
    at: 0,
    spent: 0,
    ...log.counts,
    pipelines: log.draws.filter(({ phase }) => phase === 'load').length,
  })
  frames.push(...log.opened)
  log.phase = 'wait'
  for (log.frame = 0; log.frame < options.waiting; log.frame++) await step()
  lab.seed = 20240607
  log.phase = 'drive'
  log.frame = 0
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  console.profile('start')
  await step()
  console.profileEnd('start')
  ;(voyage.setAssistance as Call)('full')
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
  for (log.frame = 1; log.frame < options.frames; log.frame++) await step()
  return {
    frames,
    draws: log.draws,
    links: log.links,
    sent: log.uploads,
    traffic: revealed,
    errors: lab.errors,
  }
}
