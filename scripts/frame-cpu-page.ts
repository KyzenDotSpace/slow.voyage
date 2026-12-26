export interface PageOptions {
  proof: number
  dump: number
  garbage: boolean
  drawn: boolean
  reflections: Record<string, Reflection>
}

export interface Reflection {
  uniforms: { name: string; size: number; type: number }[]
  attributes: { name: string; size: number; type: number; location: number }[]
}

export interface PartCost {
  calls: number
  own: number
  total: number
  bytes: number
}

export interface DriveOptions {
  warm: number
  frames: number
  camera: string
}

export interface Opening {
  clock: number
  seed: number
}

export interface DriveResult {
  frames: number
  mean: number
  median: number
  p99: number
  longest: number
  parts: Record<string, PartCost>
  bytes: number
  path: string
  route: number[]
  opening: Opening
  programs: number
  pictures: {
    frame: number
    hash: string
    draws: number
    hud: string
    labels: string[]
    left: number
    wronged: number
  }[]
  calls: Record<string, number>
  travelled: number
  errors: string[]
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown

export function installFrameLab(options: PageOptions) {
  const realNow = performance.now.bind(performance)
  const realTimeout = window.setTimeout.bind(window)
  const lab = {
    clock: 0,
    seed: 1,
    opened: { clock: 0, seed: 0 },
    counting: false,
    picturing: false,
    errors: [] as string[],
    reflections: options.reflections,
    learned: {} as Record<string, Reflection>,
    calls: {} as Record<string, number>,
    begin: () => {},
    finish: (): { hash: string; draws: number; labels: string[] } => ({
      hash: '',
      draws: 0,
      labels: [],
    }),
    realNow,
    pump: async () => {},
    rest: () => new Promise<void>((resolve) => realTimeout(resolve, 1)),
    frameWork: 0,
  }
  Reflect.set(window, 'frameLab', lab)
  window.addEventListener('error', (event) => lab.errors.push(String(event.message)))
  window.addEventListener('unhandledrejection', (event) => lab.errors.push(String(event.reason)))

  const define = (target: object, name: string, value: unknown) =>
    Object.defineProperty(target, name, { configurable: true, get: () => value })
  define(Navigator.prototype, 'hardwareConcurrency', 8)
  define(Navigator.prototype, 'deviceMemory', 8)
  Reflect.deleteProperty(window, 'Worker')
  document.hasFocus = () => true

  const stir = (seed: number) => {
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  Math.random = () => {
    lab.seed = (lab.seed + 0x6d2b79f5) | 0
    return stir(lab.seed)
  }
  let tag = 0
  Reflect.set(window, 'frameLabTag', () => {
    tag = (tag + 0x6d2b79f5) | 0
    return stir(tag)
  })
  performance.now = () => lab.clock
  Date.now = () => 1700000000000 + Math.floor(lab.clock)

  Object.defineProperty(BaseAudioContext.prototype, 'currentTime', {
    configurable: true,
    get: () => lab.clock / 1000,
  })

  let ticket = 1
  const timers = new Map<number, { due: number; every: number; run: () => void }>()
  let paints = new Map<number, FrameRequestCallback>()
  let idles = new Map<number, IdleRequestCallback>()
  const timer = (repeat: boolean) =>
    ((run: unknown, delay = 0, ...values: unknown[]) => {
      const id = ticket++
      const wait = Math.max(0, Number(delay) || 0)
      timers.set(id, {
        due: lab.clock + wait,
        every: repeat ? Math.max(1, wait) : 0,
        run: () => {
          if (typeof run === 'function') run(...values)
        },
      })
      return id
    }) as unknown as typeof window.setTimeout
  const forget = ((id: number) => {
    timers.delete(id)
  }) as typeof window.clearTimeout
  window.setTimeout = timer(false)
  window.setInterval = timer(true) as unknown as typeof window.setInterval
  window.clearTimeout = forget
  window.clearInterval = forget
  window.requestAnimationFrame = (run) => {
    const id = ticket++
    paints.set(id, run)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    paints.delete(id)
  }
  window.requestIdleCallback = (run) => {
    const id = ticket++
    idles.set(id, run)
    return id
  }
  window.cancelIdleCallback = (id) => {
    idles.delete(id)
  }

  const arrivals: { ready: boolean; release: () => void | Promise<void> }[] = []
  const hold = <Result>(work: Promise<Result>) =>
    new Promise<Result>((resolve, reject) => {
      const arrival = { ready: false, release: () => {} }
      arrivals.push(arrival)
      const land = (release: () => void) => {
        arrival.ready = true
        arrival.release = release
      }
      work.then(
        (value) => land(() => resolve(value)),
        (reason) => land(() => reject(reason)),
      )
    })
  const holding = (target: object, names: string[]) => {
    for (const name of names) {
      const native = Reflect.get(target, name) as Call | undefined
      if (typeof native !== 'function') continue
      Reflect.set(target, name, function (this: unknown, ...values: unknown[]) {
        return hold(Promise.resolve(native.apply(this, values)))
      })
    }
  }
  holding(window, ['fetch', 'createImageBitmap'])
  holding(Response.prototype, ['arrayBuffer', 'blob', 'json', 'text'])
  holding(Blob.prototype, ['arrayBuffer', 'text'])
  holding(WebAssembly, ['instantiate', 'compile'])
  holding(CacheStorage.prototype, ['open', 'match', 'has', 'keys'])
  holding(Cache.prototype, ['match', 'put', 'keys'])
  holding(FontFace.prototype, ['load'])
  holding(Object.getPrototypeOf(document.fonts) as object, ['load'])
  holding(HTMLImageElement.prototype, ['decode'])
  holding(ServiceWorkerContainer.prototype, ['register'])
  holding(AudioWorklet.prototype, ['addModule'])
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  const nativeElement = document.createElementNS.bind(document) as (
    space: string,
    name: string,
  ) => Element
  document.createElementNS = ((space: string, name: string) => {
    const element = nativeElement(space, name)
    if (name !== 'img' || !source?.set) return element
    Object.defineProperty(element, 'src', {
      configurable: true,
      get: () => source.get?.call(element),
      set: (value: string) => {
        const landed = new Promise<void>((resolve) => {
          element.addEventListener('load', () => resolve(), { once: true })
          element.addEventListener('error', () => resolve(), { once: true })
        })
        arrivals.push({
          ready: true,
          release: () => {
            source.set?.call(element, value)
            return landed
          },
        })
      },
    })
    return element
  }) as typeof document.createElementNS

  const NativeChannel = window.MessageChannel
  const errands: (() => void)[] = []
  class LabPort {
    onmessage: ((event: { data: unknown }) => void) | null = null
    other: LabPort | null = null
    postMessage(data: unknown) {
      const { other } = this
      errands.push(() => other?.onmessage?.({ data }))
    }
    start() {}
    close() {
      if (this.other) this.other.other = null
      this.other = null
      this.onmessage = null
    }
  }
  class LabChannel {
    port1 = new LabPort()
    port2 = new LabPort()
    constructor() {
      this.port1.other = this.port2
      this.port2.other = this.port1
    }
  }
  Reflect.set(window, 'MessageChannel', LabChannel)

  const breath = new NativeChannel()
  let wake: (() => void) | null = null
  breath.port1.onmessage = () => {
    const next = wake
    wake = null
    next?.()
  }
  const breathe = () =>
    new Promise<void>((resolve) => {
      wake = resolve
      breath.port2.postMessage(null)
    })
  const breaths = async (turns: number) => {
    for (let turn = 0; turn < turns; turn++) await breathe()
  }
  const calm = async () => {
    await breaths(4)
    while (errands.length || arrivals.length) {
      const errand = errands.shift()
      if (errand) guarded(errand)
      else {
        const next = arrivals.shift()
        while (next && !next.ready) await lab.rest()
        await next?.release()
      }
      await breaths(4)
    }
  }
  const guarded = (run: () => void) => {
    try {
      run()
    } catch (error) {
      lab.errors.push(error instanceof Error ? (error.stack ?? error.message) : String(error))
    }
  }
  lab.pump = async () => {
    if (Reflect.has(window, 'voyage')) lab.clock += 1000 / 60
    for (const [id, entry] of [...timers]) {
      if (entry.due > lab.clock || !timers.has(id)) continue
      if (entry.every) entry.due = lab.clock + entry.every
      else timers.delete(id)
      guarded(entry.run)
    }
    const painting = paints
    paints = new Map()
    const began = realNow()
    for (const run of painting.values()) guarded(() => run(lab.clock))
    lab.frameWork = realNow() - began
    const resting = idles
    idles = new Map()
    for (const run of resting.values())
      guarded(() => run({ didTimeout: false, timeRemaining: () => 40 }))
    await calm()
  }

  const nativeContext = HTMLCanvasElement.prototype.getContext as unknown as Call
  const paintContext = OffscreenCanvas.prototype.getContext as unknown as Call
  let real: WebGL2RenderingContext | null = null
  const reality = () => {
    if (!real) {
      real = paintContext.call(new OffscreenCanvas(8, 8), 'webgl2') as WebGL2RenderingContext
      for (const name of real.getSupportedExtensions() ?? []) real.getExtension(name)
    }
    return real
  }
  const mix = (hash: number, value: number) => {
    const next = Math.imul(hash ^ value, 0x5bd1e995)
    return next ^ (next >>> 15)
  }
  const hashBytes = (bytes: Uint8Array, seed = 7) => {
    let hash = mix(seed, bytes.byteLength)
    const whole = bytes.byteLength & ~3
    const aligned = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice()
    const words = new Uint32Array(aligned.buffer, aligned.byteOffset, whole >> 2)
    for (let index = 0; index < words.length; index++) hash = mix(hash, words[index] ?? 0)
    for (let index = whole; index < bytes.byteLength; index++) hash = mix(hash, bytes[index] ?? 0)
    return hash
  }
  const hashText = (text: string, seed = 7) => {
    let hash = seed
    for (let index = 0; index < text.length; index++) hash = mix(hash, text.charCodeAt(index))
    return hash
  }
  const viewBytes = (view: ArrayBufferView) =>
    new Uint8Array(view.buffer, view.byteOffset, view.byteLength)

  const reflectProgram = (vertex: string, fragment: string): Reflection => {
    const key = `${hashText(vertex)}/${hashText(fragment)}/${vertex.length}/${fragment.length}`
    const known = lab.reflections[key]
    if (known) return known
    const gl = reality()
    const program = gl.createProgram()
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)
      if (!shader) continue
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        lab.errors.push(`shader: ${gl.getShaderInfoLog(shader)}`)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      lab.errors.push(`link: ${gl.getProgramInfoLog(program)}`)
    const found: Reflection = { uniforms: [], attributes: [] }
    const uniforms = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
    for (let index = 0; index < uniforms; index++) {
      const info = gl.getActiveUniform(program, index)
      if (info) found.uniforms.push({ name: info.name, size: info.size, type: info.type })
    }
    const attributes = gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) as number
    for (let index = 0; index < attributes; index++) {
      const info = gl.getActiveAttrib(program, index)
      if (info)
        found.attributes.push({
          name: info.name,
          size: info.size,
          type: info.type,
          location: gl.getAttribLocation(program, info.name),
        })
    }
    gl.deleteProgram(program)
    lab.reflections[key] = found
    lab.learned[key] = found
    return found
  }

  const drawnContext = (canvas: HTMLCanvasElement, rest: unknown[]) => {
    const gl = nativeContext.call(canvas, 'webgl2', ...rest) as WebGL2RenderingContext
    const extension = gl.getExtension.bind(gl)
    const parameter = gl.getParameter.bind(gl)
    gl.getExtension = ((name: string) =>
      name === 'KHR_parallel_shader_compile' ? null : extension(name)) as typeof gl.getExtension
    gl.getParameter = (name: number) =>
      name === 0x9246 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' : parameter(name)
    return gl
  }

  const makeContext = (canvas: HTMLCanvasElement) => {
    const proto = WebGL2RenderingContext.prototype
    const proof = options.proof > 0
    let made = 0
    interface Held {
      id: number
      [key: string]: unknown
    }
    const thing = (extra: Bag = {}): Held => ({ id: ++made, ...extra })
    interface Program extends Held {
      shaders: Held[]
      look: Reflection | null
      hash: number
      outline: boolean
      values: Map<number, { name: string; hash: number }>
      places: Map<string, Held>
    }
    interface Slot {
      buffer: BufferHeld | null
      pointer: string
      divisor: number
      on: boolean
    }
    interface BufferHeld extends Held {
      bytes: Uint8Array
      hash: number | null
    }
    interface TextureHeld extends Held {
      log: number
      levels: Map<string, { hash: number; width: number; height: number; depth: number }>
      set: Map<number, unknown>
    }
    const params = new Map<number, unknown>()
    const forced = new Map<number, unknown>([
      [0x9246, 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'],
      [0x1f01, 'WebKit WebGL'],
      [0x0d33, 16384],
      [0x8d57, 4],
    ])
    const parameter = (name: number) => {
      if (forced.has(name)) return forced.get(name)
      if (!params.has(name)) params.set(name, reality().getParameter(name))
      return params.get(name)
    }
    const extensions = new Map<string, unknown>()
    const calls = {
      multiDrawArraysWEBGL: () => {},
      multiDrawElementsWEBGL: () => {},
      multiDrawArraysInstancedWEBGL: () => {},
      multiDrawElementsInstancedWEBGL: () => {},
    } as Record<string, Call>
    const offered = [
      'EXT_color_buffer_float',
      'EXT_color_buffer_half_float',
      'EXT_texture_filter_anisotropic',
      'OES_texture_float_linear',
      'WEBGL_debug_renderer_info',
      'WEBGL_multi_draw',
      'KHR_parallel_shader_compile',
      'WEBGL_compressed_texture_s3tc',
    ]
    const extension = (name: string) => {
      if (!offered.includes(name)) return null
      if (extensions.has(name)) return extensions.get(name)
      const found: unknown =
        name === 'WEBGL_multi_draw'
          ? calls
          : name === 'KHR_parallel_shader_compile'
            ? { COMPLETION_STATUS_KHR: 0x91b1 }
            : name === 'EXT_texture_filter_anisotropic'
              ? { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff }
              : name === 'WEBGL_debug_renderer_info'
                ? { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 }
                : {}
      extensions.set(name, found)
      return found
    }
    forced.set(0x84ff, 16)
    const look = (program: Program) => {
      if (!program.look) {
        const text = (type: number) =>
          String(program.shaders.find((shader) => shader.type === type)?.source ?? '')
        const unnamed = (type: number) => text(type).replace(/^#define SHADER_NAME.*\n/gm, '')
        const vertex = unnamed(0x8b31)
        const fragment = unnamed(0x8b30)
        program.look = reflectProgram(vertex, fragment)
        program.outline =
          /#define DEPTH_PACKING/.test(fragment) && !/#define USE_ALPHA/.test(fragment)
        const core = (source: string) =>
          program.outline
            ? source
                .split('\n')
                .filter(
                  (line) =>
                    !/^#define (USE_MAP|MAP_UV .*|USE_UV|DOUBLE_SIDED|FLIP_SIDED)$|^$/.test(line),
                )
                .join('\n')
            : source
        program.hash = hashText(core(fragment), hashText(core(vertex)))
      }
      return program.look
    }
    const gl: Bag = {
      canvas,
      drawingBufferColorSpace: 'srgb',
      unpackColorSpace: 'srgb',
      getContextAttributes: () => ({
        alpha: false,
        antialias: true,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      }),
      getSupportedExtensions: () => offered,
      getExtension: extension,
      getParameter: parameter,
      getError: () => 0,
      isContextLost: () => false,
      getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
      getInternalformatParameter: () => new Int32Array([4, 2]),
      checkFramebufferStatus: () => 0x8cd5,
      createShader: (type: number) => thing({ type, source: '' }),
      shaderSource: (shader: Held, text: string) => {
        shader.source = text
      },
      getShaderSource: (shader: Held) => shader.source,
      getShaderParameter: () => true,
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      createProgram: () =>
        thing({
          shaders: [],
          look: null,
          hash: 0,
          outline: false,
          values: new Map(),
          places: new Map(),
        }),
      attachShader: (program: Program, shader: Held) => {
        program.shaders.push(shader)
      },
      getProgramParameter: (program: Program, name: number) =>
        name === 0x8b86
          ? look(program).uniforms.length
          : name === 0x8b89
            ? look(program).attributes.length
            : true,
      getActiveUniform: (program: Program, index: number) => look(program).uniforms[index] ?? null,
      getActiveAttrib: (program: Program, index: number) => look(program).attributes[index] ?? null,
      getAttribLocation: (program: Program, name: string) =>
        look(program).attributes.find((entry) => entry.name === name)?.location ?? -1,
      getUniformLocation: (program: Program, name: string) => {
        const found = program.places.get(name)
        if (found) return found
        const plain = name.replace(/\[0\]$/, '')
        const listed = look(program).uniforms.some(
          (entry) => entry.name.replace(/\[0\]$/, '') === plain,
        )
        if (!listed) return null
        const place = thing({ name, program })
        program.places.set(name, place)
        return place
      },
      getUniformBlockIndex: () => 0xffffffff,
      createBuffer: () => thing({ bytes: new Uint8Array(0), hash: null }),
      createTexture: () => thing({ log: 1, levels: new Map(), set: new Map() }),
      createFramebuffer: () => thing({ parts: new Map() }),
      createRenderbuffer: () => thing(),
      createVertexArray: () => thing({ slots: new Map(), index: null }),
      createSampler: () => thing(),
      createQuery: () => thing(),
      fenceSync: () => thing(),
      clientWaitSync: () => 0x911a,
      getSyncParameter: () => 0x9119,
      getQueryParameter: () => 0,
      readPixels: () => {},
    }
    Object.defineProperty(gl, 'drawingBufferWidth', { get: () => canvas.width })
    Object.defineProperty(gl, 'drawingBufferHeight', { get: () => canvas.height })
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name in gl || name === 'constructor') continue
      const listed = Object.getOwnPropertyDescriptor(proto, name)
      if (typeof listed?.value === 'number') gl[name] = listed.value
      else if (typeof listed?.value === 'function') gl[name] = () => {}
    }
    if (!proof) return gl

    const count = (name: string) => {
      if (lab.counting) lab.calls[name] = (lab.calls[name] ?? 0) + 1
    }
    const wrapAll = (target: Bag) => {
      for (const name of Object.keys(target)) {
        const run = target[name]
        if (typeof run !== 'function') continue
        target[name] = (...values: unknown[]) => {
          count(name)
          return (run as Call)(...values)
        }
      }
    }
    const state = new Map<string, string>()
    const base = { slots: new Map<number, Slot>(), index: null as BufferHeld | null }
    let array = base
    let program: Program | null = null
    let unit = 0
    const bound = new Map<string, Held | null>()
    const textures = new Map<string, TextureHeld | null>()
    const indexed = new Map<string, unknown>()
    let running = [7, 11]
    let draws = 0
    let labels: string[] = []
    const targetBuffer = (target: number) =>
      (target === 0x8893 ? array.index : bound.get(`buffer${target}`)) as BufferHeld | null
    const set = (name: string, run: (...values: never[]) => void) => {
      gl[name] = run
    }
    const plainState = (name: string, keyed = 0) => {
      const native = gl[name] as Call
      gl[name] = (...values: unknown[]) => {
        state.set(`${name}${values.slice(0, keyed).join('/')}`, values.slice(keyed).join())
        return native(...values)
      }
    }
    for (const name of [
      'blendColor',
      'blendEquationSeparate',
      'blendFuncSeparate',
      'clearColor',
      'clearDepth',
      'clearStencil',
      'colorMask',
      'cullFace',
      'depthFunc',
      'depthMask',
      'depthRange',
      'frontFace',
      'polygonOffset',
      'scissor',
      'stencilFunc',
      'stencilMask',
      'stencilOp',
      'viewport',
      'drawBuffers',
      'readBuffer',
    ])
      plainState(name)
    set('blendEquation', (mode: number) => state.set('blendEquationSeparate', `${mode},${mode}`))
    set('blendFunc', (from: number, to: number) =>
      state.set('blendFuncSeparate', `${from},${to},${from},${to}`),
    )
    set('enable', (name: number) => state.set(`cap${name}`, 'on'))
    set('disable', (name: number) => state.set(`cap${name}`, 'off'))
    set('useProgram', (next: Program | null) => {
      program = next
    })
    set('activeTexture', (next: number) => {
      unit = next - 0x84c0
    })
    set('bindTexture', (target: number, texture: TextureHeld | null) =>
      textures.set(`${unit}/${target}`, texture),
    )
    set('bindVertexArray', (next: typeof base | null) => {
      array = next ?? base
    })
    set('bindBuffer', (target: number, buffer: BufferHeld | null) => {
      if (target === 0x8893) array.index = buffer
      else bound.set(`buffer${target}`, buffer)
    })
    set('bindFramebuffer', (target: number, frame: Held | null) => {
      bound.set(`frame${target}`, frame)
      if (target === 0x8d40) {
        bound.set('frame36009', frame)
        bound.set('frame36008', frame)
      }
    })
    set('bindBufferBase', (target: number, index: number, buffer: BufferHeld) => {
      indexed.set(`${target}/${index}`, buffer)
    })
    const slot = (index: number) => {
      let found = array.slots.get(index)
      if (!found) {
        found = { buffer: null, pointer: '', divisor: 0, on: false }
        array.slots.set(index, found)
      }
      return found
    }
    set('enableVertexAttribArray', (index: number) => {
      slot(index).on = true
    })
    set('disableVertexAttribArray', (index: number) => {
      slot(index).on = false
    })
    const pointer = (index: number, ...values: unknown[]) => {
      const held = slot(index)
      held.buffer = bound.get('buffer34962') as BufferHeld | null
      held.pointer = values.join()
    }
    set('vertexAttribPointer', pointer as never)
    set('vertexAttribIPointer', pointer as never)
    set('vertexAttribDivisor', (index: number, divisor: number) => {
      slot(index).divisor = divisor
    })
    set(
      'bufferData',
      (target: number, data: ArrayBufferView | number, _use: number, from = 0, length = 0) => {
        const buffer = targetBuffer(target)
        if (!buffer) return
        buffer.hash = null
        if (typeof data === 'number') buffer.bytes = new Uint8Array(data)
        else {
          const size = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
          const bytes = viewBytes(data)
          buffer.bytes = bytes.slice(from * size, length ? (from + length) * size : undefined)
        }
      },
    )
    set(
      'bufferSubData',
      (target: number, at: number, data: ArrayBufferView, from = 0, length = 0) => {
        const buffer = targetBuffer(target)
        if (!buffer) return
        const size = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
        buffer.hash = null
        buffer.bytes.set(
          viewBytes(data).subarray(from * size, length ? (from + length) * size : undefined),
          at,
        )
        if (lab.counting)
          lab.calls.uploaded =
            (lab.calls.uploaded ?? 0) + (length ? length * size : data.byteLength)
      },
    )
    const pictures = new WeakMap<object, number>()
    const probe = new OffscreenCanvas(1, 1)
    const brush = paintContext.call(probe, '2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D
    const content = (value: unknown): number => {
      if (value === null || value === undefined) return 0
      if (typeof value === 'number') return value
      if (ArrayBuffer.isView(value)) return hashBytes(viewBytes(value))
      const picture = value as ImageBitmap
      const lasting = !(value instanceof HTMLCanvasElement || value instanceof OffscreenCanvas)
      const known = pictures.get(picture)
      if (lasting && known !== undefined) return known
      if (!picture.width || !picture.height) return 0
      probe.width = picture.width
      probe.height = picture.height
      brush.drawImage(picture, 0, 0)
      const data = brush.getImageData(0, 0, picture.width, picture.height).data
      const hash = hashBytes(new Uint8Array(data.buffer))
      if (lasting) pictures.set(picture, hash)
      return hash
    }
    const held = (target: number) => {
      const plane = target >= 0x8515 && target <= 0x851a ? 0x8513 : target
      return textures.get(`${unit}/${plane}`) ?? null
    }
    const upload = (name: string, wide: number | null) => {
      set(name, (...values: unknown[]) => {
        const target = values[0] as number
        const texture = held(target)
        if (!texture) return
        const level = `${target}/${values[1]}`
        const last = values[values.length - 1]
        const picture = values.find((value) => value !== null && typeof value === 'object')
        const flat = values
          .slice(2)
          .map((value) => (typeof value === 'object' ? content(value) : Number(value)))
        const sum = flat.reduce((hash, value) => mix(hash, value | 0), hashText(name))
        const before = texture.levels.get(level)
        const whole =
          wide === null
            ? true
            : before !== undefined &&
              flat.slice(0, wide).every((value) => value === 0) &&
              ArrayBuffer.isView(picture ?? last) &&
              flat[wide] === before.width &&
              flat[wide + 1] === before.height &&
              (wide < 3 || flat[wide + 2] === before.depth)
        texture.levels.set(level, {
          hash: whole ? sum : mix(before?.hash ?? 1, sum),
          width: before && wide !== null ? before.width : Number(flat[1] ?? 0),
          height: before && wide !== null ? before.height : Number(flat[2] ?? 0),
          depth: before && wide !== null ? before.depth : 0,
        })
        texture.log = 0
      })
    }
    upload('texImage2D', null)
    upload('texImage3D', null)
    upload('compressedTexImage2D', null)
    upload('texSubImage2D', 2)
    upload('texSubImage3D', 3)
    upload('compressedTexSubImage2D', 2)
    const storage = (
      target: number,
      _levels: number,
      format: number,
      width: number,
      height: number,
      depth = 0,
    ) => {
      const texture = held(target)
      if (!texture) return
      const planes = target === 0x8513 ? [0, 1, 2, 3, 4, 5].map((side) => 0x8515 + side) : [target]
      for (const plane of planes)
        texture.levels.set(`${plane}/0`, { hash: format, width, height, depth })
      texture.log = 0
    }
    set('texStorage2D', storage as never)
    set('texStorage3D', storage as never)
    const tune = (target: number, name: number, value: number) => {
      const texture = held(target)
      if (!texture) return
      texture.set.set(name, value)
      texture.log = 0
    }
    set('texParameteri', tune as never)
    set('texParameterf', tune as never)
    set(
      'framebufferTexture2D',
      (target: number, at: number, _plane: number, texture: Held | null, level: number) => {
        const frame = bound.get(`frame${target}`)
        ;(frame?.parts as Map<number, string> | undefined)?.set(at, `${texture?.id ?? 0}/${level}`)
      },
    )
    for (const name of Object.keys(gl)) {
      const matrix = /^uniformMatrix/.test(name)
      if (!/^uniform(Matrix)?\d/.test(name)) continue
      set(name, ((place: Held | null, ...values: unknown[]) => {
        if (!place || !program) return
        const value = values[matrix ? 1 : 0]
        const list =
          typeof value === 'object' && value !== null
            ? Float32Array.from(value as ArrayLike<number>)
            : Float32Array.from(values as number[])
        program.values.set(place.id, {
          name: String(place.name),
          hash: hashBytes(new Uint8Array(list.buffer)),
        })
        ;(place as Bag).last = list
      }) as never)
    }
    const samplerTypes = new Set([
      0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dca, 0x8dcb, 0x8dcc, 0x8dcf,
      0x8dd2, 0x8dd3, 0x8dd4, 0x8dd7,
    ])
    const textureHash = (texture: TextureHeld | null | undefined) => {
      if (!texture) return 0
      if (texture.log === 0) {
        let log = 5
        for (const [level, entry] of [...texture.levels].sort(([a], [b]) => (a < b ? -1 : 1)))
          log = mix(mix(log, hashText(level)), entry.hash)
        for (const [name, value] of [...texture.set].sort(([a], [b]) => a - b))
          log = mix(mix(log, name), Number(value) | 0)
        texture.log = log || 1
      }
      return texture.log
    }
    const bufferHash = (buffer: BufferHeld | null) => {
      if (!buffer) return 0
      buffer.hash ??= hashBytes(buffer.bytes)
      return buffer.hash
    }
    const planeFor = (type: number) =>
      type === 0x8b60 || type === 0x8dc5 || type === 0x8dcc || type === 0x8dd4
        ? 0x8513
        : type === 0x8b5f || type === 0x8dcb || type === 0x8dd3
          ? 0x806f
          : type === 0x8dc1 || type === 0x8dc4 || type === 0x8dcf || type === 0x8dd7
            ? 0x8c1a
            : 0x0de1
    const settings = () => {
      const frame = bound.get('frame36009')
      let hash = hashText(
        [...((frame?.parts as Map<number, string> | undefined)?.keys() ?? [])].join(),
      )
      const offset = state.get('cap32823') === 'on'
      for (const key of [...state.keys()].sort())
        if (offset || key !== 'polygonOffset')
          hash = mix(hash, hashText(`${key}=${state.get(key)}`))
      return hash
    }
    const record = (label: string, hash: number) => {
      running = [mix(running[0] ?? 0, hash), mix(running[1] ?? 0, hash ^ 0x3c6ef372)]
      draws++
      const boned = [...(program?.values.values() ?? [])].some(({ name }) => name === 'boneTexture')
      labels.push(`${label} ${(hash >>> 0).toString(16)}${boned ? '*' : ''}`)
    }
    const drawing = (name: string, values: unknown[]) => {
      if (!lab.picturing) return
      const detail: string[] = []
      let hash = hashText(name)
      if (/draw/i.test(name) && program) {
        const { uniforms, attributes } = look(program)
        hash = mix(hash, program.hash)
        for (const entry of uniforms) {
          const plain = entry.name.replace(/\[0\]$/, '')
          if (program.outline && /^map(Transform)?$/.test(plain)) continue
          const place = program.places.get(entry.name) ?? program.places.get(plain)
          if (!place) continue
          if (samplerTypes.has(entry.type)) {
            const units = (place.last as Float32Array | undefined) ?? new Float32Array([0])
            for (const at of units) {
              const sum = textureHash(textures.get(`${at}/${planeFor(entry.type)}`))
              hash = mix(hash, sum)
              if (options.dump >= 0) detail.push(`${entry.name}:t${(sum >>> 0).toString(16)}`)
            }
          } else {
            const sum = program.values.get(place.id)?.hash ?? 0
            hash = mix(hash, sum)
            if (options.dump >= 0)
              detail.push(
                `${entry.name}:${[...((place.last as Float32Array | undefined) ?? [])].slice(0, 16).join(',')}`,
              )
          }
        }
        for (const entry of attributes) {
          const used = array.slots.get(entry.location)
          if (!used?.on || (program.outline && entry.name === 'uv')) continue
          hash = mix(hash, hashText(`${used.pointer}/${used.divisor}`))
          const sum = bufferHash(used.buffer)
          hash = mix(hash, sum)
          if (options.dump >= 0) detail.push(`@${entry.name}:${(sum >>> 0).toString(16)}`)
        }
        if (/Elements/i.test(name)) hash = mix(hash, bufferHash(array.index))
      }
      for (const value of values)
        hash = mix(hash, ArrayBuffer.isView(value) ? content(value) : Number(value) | 0)
      hash = mix(hash, settings())
      if (options.dump >= 0)
        for (const key of [...state.keys()].sort()) detail.push(`~${key}=${state.get(key)}`)
      if (options.dump >= 0 && program) detail.push(`~program=${program.hash}`)
      const shader = program
        ? /#define SHADER_NAME (.*)/.exec(
            String(program.shaders.find((entry) => entry.type === 0x8b30)?.source ?? ''),
          )?.[1]
        : ''
      record(`${name} ${shader ?? ''} ${detail.join(' ')}`, hash)
    }
    for (const target of [gl, calls])
      for (const name of Object.keys(target)) {
        if (
          !/^(draw(Arrays|Elements|RangeElements)|multiDraw|clear(Buffer.*)?$|blitFramebuffer|generateMipmap|copyTex)/.test(
            name,
          )
        )
          continue
        target[name] = (...values: unknown[]) => drawing(name, values)
      }
    lab.begin = () => {
      running = [7, 11]
      draws = 0
      labels = []
      lab.picturing = true
    }
    lab.finish = () => {
      lab.picturing = false
      return {
        hash: running.map((value) => (value >>> 0).toString(16).padStart(8, '0')).join(''),
        draws,
        labels,
      }
    }
    wrapAll(gl)
    wrapAll(calls)
    return gl
  }

  const made = new WeakMap<HTMLCanvasElement, unknown>()
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    kind: string,
    ...rest: unknown[]
  ) {
    if (kind !== 'webgl2' && kind !== 'webgl') return nativeContext.call(this, kind, ...rest)
    let found = made.get(this)
    if (!found) {
      found = options.drawn ? drawnContext(this, rest) : makeContext(this)
      made.set(this, found)
    }
    return found
  } as typeof HTMLCanvasElement.prototype.getContext
}

export async function openFrameLab() {
  const scope = window as unknown as {
    frameLab: {
      pump(): Promise<void>
      rest(): Promise<void>
      realNow(): number
      errors: string[]
      seed: number
      clock: number
      opened: Opening
    }
    voyage?: Bag
  }
  const patience = 300000
  const began = scope.frameLab.realNow()
  while (!scope.voyage && scope.frameLab.realNow() - began < patience) {
    await scope.frameLab.pump()
    await scope.frameLab.rest()
  }
  for (let turn = 0; turn < 4000; turn++) {
    await scope.frameLab.pump()
    if (document.querySelector('.intro.is-ready') && scope.voyage?.rendered) {
      const { clock, seed } = scope.frameLab
      scope.frameLab.opened = { clock, seed }
      return turn
    }
  }
  throw new Error(`The start screen never opened. ${scope.frameLab.errors.join('\n')}`)
}

export async function driveFrameLab(options: DriveOptions & PageOptions): Promise<DriveResult> {
  interface Lab {
    clock: number
    seed: number
    opened: Opening
    counting: boolean
    errors: string[]
    calls: Record<string, number>
    begin(): void
    finish(): { hash: string; draws: number; labels: string[] }
    pump(): Promise<void>
    frameWork: number
    realNow(): number
  }
  const scope = window as unknown as { frameLab: Lab; voyage: Bag }
  const { frameLab: lab, voyage } = scope
  const holder = performance as unknown as { memory: { usedJSHeapSize: number } }
  const heap = () => holder.memory.usedJSHeapSize
  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  ;(voyage.setAssistance as Call)('full')

  const parts: Record<string, PartCost> = {}
  const stack: { inner: number; spent: number }[] = []
  let metering = false
  const wrap = (label: string, holder: unknown, name: string) => {
    if (!holder) return
    const target = holder as Bag
    const native = target[name]
    if (typeof native !== 'function') return
    const part = { calls: 0, own: 0, total: 0, bytes: 0 }
    const listed = parts[label] ?? part
    parts[label] = listed
    const replacement = function (this: unknown, ...values: unknown[]) {
      if (!metering) return (native as Call).apply(this, values)
      const frame = { inner: 0, spent: 0 }
      stack.push(frame)
      const held = options.garbage ? heap() : 0
      const began = lab.realNow()
      try {
        return (native as Call).apply(this, values)
      } finally {
        const passed = lab.realNow() - began
        const grown = options.garbage ? Math.max(0, heap() - held) : 0
        stack.pop()
        listed.calls++
        listed.total += passed
        listed.own += passed - frame.inner
        listed.bytes += grown - frame.spent
        const outer = stack[stack.length - 1]
        if (outer) {
          outer.inner += passed
          outer.spent += grown
        }
      }
    }
    Object.defineProperty(target, name, {
      configurable: true,
      writable: true,
      enumerable: false,
      value: replacement,
    })
  }
  const at = (path: string) =>
    path
      .split('.')
      .filter(Boolean)
      .reduce<unknown>((value, key) => (value as Bag | null | undefined)?.[key], voyage)
  const timed = (label: string, path: string, ...names: string[]) => {
    for (const name of names) wrap(label, at(path), name)
  }

  for (let frame = 0; frame < options.warm; frame++) await lab.pump()

  timed('frame rest', '', 'advance')
  timed('draw rest', '', 'drawScene')
  timed('state to page', '', 'emitState')
  timed('quality hold', 'quality', 'step')
  timed('car physics', 'physics', 'update')
  timed('autodrive', 'pilot', 'drive')
  timed('traffic collide', 'traffic', 'collide')
  timed('crash', 'crash', 'sense', 'frame', 'drain', 'contact')
  timed('input', '', 'pollController', 'manualInput')
  timed('sky and film', '', 'advanceSky')
  timed('water', 'water', 'update')
  timed('tyre trails', '', 'trailTyres')
  timed('effects', 'effects', 'update', 'chimneys')
  timed('wake', 'wake', 'place', 'follow', 'hide')
  timed('fences', '', 'breakFences')
  timed('car model', 'car', 'update')
  timed('signals', 'signals', 'update')
  timed('lamps', 'lamps', 'update', 'damage')
  timed('lamps', 'signalLamps', 'update')
  timed('lamps', '', 'aimHeadlights', 'lightCabin', 'lightBay')
  timed('brake glow and calipers', 'discGlow', 'update')
  timed('brake glow and calipers', 'calipers', 'update')
  timed('garage and grime', 'workshop', 'update', 'drive', 'frame', 'seat')
  timed('driver figure', 'seated', 'update')
  timed('horizon', 'horizon', 'trace')
  timed('mirror warm-up', '', 'turnMirror')
  timed('camera', 'view', 'update', 'controllerLook')
  timed('camera', 'hood', 'measure')
  timed('camera', 'director', 'frame', 'reset')
  timed('camera', '', 'frameAround')
  timed('life', 'life', 'update')
  timed('life', 'terrain', 'brush')
  timed('traffic', '', 'driveTraffic')
  timed('shelter and dip', '', 'shelterFrame')
  timed('precipitation', 'precipitation', 'update', 'light', 'cover', 'setAppearance')
  timed('terrain stream', 'terrain', 'update')
  timed('ground scatter', 'scatter', 'update')
  timed('sun', '', 'aimSun')
  timed('audio', 'audio', 'update', 'traffic', 'wildlife')
  timed('closure', 'closure', 'update', 'veil', 'mistPlane')
  timed('minimap', 'minimap', 'update')
  timed('car matrices', 'car.group', 'updateMatrixWorld')
  timed('plant sorting', 'terrain.boulders', 'sort')
  timed('tree lists', 'terrain.trees', 'update')
  timed('scene matrices', 'scene', 'updateMatrixWorld')
  timed('mirror rest', '', 'mirrorScene')
  timed('mirror rest', 'mirror', 'update')
  timed('post rest', 'cinema', 'render')
  timed('shadow map', 'renderer.shadowMap', 'render')
  timed('page HUD', 'minimap', 'draw')
  const scene = voyage.scene
  const renderer = voyage.renderer as Bag
  const nativeRender = renderer.render as Call
  const split = {
    main: (...values: unknown[]) => nativeRender.apply(renderer, values),
    mirror: (...values: unknown[]) => nativeRender.apply(renderer, values),
    pass: (...values: unknown[]) => nativeRender.apply(renderer, values),
  }
  wrap('main view', split, 'main')
  wrap('mirror view', split, 'mirror')
  wrap('post passes', split, 'pass')
  const mainCamera = voyage.camera
  renderer.render = (...values: unknown[]) =>
    values[0] !== scene
      ? split.pass(...values)
      : values[1] === mainCamera
        ? split.main(...values)
        : split.mirror(...values)

  interface Point {
    x: number
    y: number
    z: number
    clone(): Point
    applyMatrix4(matrix: Grid): Point
  }
  interface Grid {
    clone(): Grid
    compose(position: Point, turn: unknown, size: Point): Grid
    invert(): Grid
    premultiply(matrix: Grid): Grid
    lookAt(eye: Point, target: Point, up: Point): Grid
    setPosition(at: Point): Grid
  }
  interface Shape {
    isMesh?: boolean
    visible: boolean
    matrixWorld: Grid
    geometry: { attributes: { position: { count: number } } }
    layers: { mask: number }
    getVertexPosition(index: number, into: Point): Point
    traverse(visit: (part: Shape) => void): void
    updateMatrixWorld(force: boolean): void
  }
  const leftOut = () => {
    const cast = voyage.cast as
      | {
          group: Shape
          sight?: object
          used: Map<unknown, number>
          actors: Map<unknown, { root: Shape; meshes: Shape[]; shaded: boolean }[]>
        }
      | undefined
    let left = 0
    let wronged = 0
    if (!cast?.sight) return { left, wronged }
    const eye = voyage.camera as Shape & {
      position: Point
      quaternion: unknown
      scale: Point
      projectionMatrix: Grid
    }
    const sun = voyage.sun as {
      position: Point
      target: { position: Point }
      shadow: { camera: { up: Point; right: number; top: number } }
    }
    const clip = eye.matrixWorld.clone().compose(eye.position, eye.quaternion, eye.scale).invert()
    clip.premultiply(eye.projectionMatrix)
    const lens = sun.shadow.camera
    const box = eye.matrixWorld.clone().compose(sun.position, eye.quaternion, eye.scale)
    box.lookAt(sun.position, sun.target.position, lens.up).setPosition(sun.position).invert()
    const home = cast.group.matrixWorld.clone().invert()
    for (const [template, pool] of cast.actors)
      for (const actor of pool.slice(0, cast.used.get(template) ?? 0)) {
        const lit = actor.root.visible
        const seen = lit && actor.meshes.some((mesh) => mesh.layers.mask & 1)
        if (seen) continue
        left++
        actor.root.updateMatrixWorld(true)
        let touching = false
        for (const mesh of actor.meshes) {
          const point = eye.position.clone()
          for (let index = 0; index < mesh.geometry.attributes.position.count; index++) {
            const place = mesh
              .getVertexPosition(index, point)
              .applyMatrix4(mesh.matrixWorld)
              .applyMatrix4(home)
            const shade = place.clone().applyMatrix4(box)
            const { x, y, z } = place.applyMatrix4(clip)
            if (Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1) touching = true
            if (
              !lit &&
              actor.shaded &&
              Math.abs(shade.x) <= lens.right &&
              Math.abs(shade.y) <= lens.top
            )
              touching = true
          }
        }
        if (touching) wronged++
      }
    return { left, wronged }
  }

  const times: number[] = []
  const route: number[] = []
  const pictures: DriveResult['pictures'] = []
  const p = voyage.physics as Record<string, number>
  const float = new Float64Array(8)
  const words = new Uint32Array(float.buffer)
  let one = 17
  let two = 23
  const blend = (hash: number, value: number) => {
    const next = Math.imul(hash ^ value, 0x5bd1e995)
    return next ^ (next >>> 15)
  }
  let bytes = 0
  const from = p.s ?? 0
  metering = true
  for (let frame = 0; frame < options.frames; frame++) {
    const picture = options.proof > 0 && frame % options.proof === 0
    lab.counting = options.proof > 0
    if (picture) lab.begin()
    const held = options.garbage ? heap() : 0
    await lab.pump()
    if (options.garbage) bytes += Math.max(0, heap() - held)
    if (picture) {
      const { hash, draws, labels } = lab.finish()
      const map = document.querySelector<HTMLCanvasElement>('canvas.minimap, .minimap canvas')
      const hud = (document.querySelector('main') ?? document.body).innerHTML
      const text = `${hud}${map?.toDataURL() ?? ''}`
      let sum = 7
      for (let index = 0; index < text.length; index++) sum = blend(sum, text.charCodeAt(index))
      pictures.push({
        frame,
        hash,
        draws,
        hud: (sum >>> 0).toString(16),
        ...leftOut(),
        labels:
          options.dump === frame ? labels : labels.map((label) => label.split(' ').pop() ?? ''),
      })
    }
    times.push(lab.frameWork)
    float.set([p.x ?? 0, p.y ?? 0, p.s ?? 0, p.yaw ?? 0, p.speed ?? 0, p.pitch ?? 0, p.roll ?? 0])
    const camera = mainCamera as { position: { x: number; y: number; z: number } }
    float[7] = camera.position.x + camera.position.y * 3 + camera.position.z * 7
    for (const word of words) {
      one = blend(one, word)
      two = blend(two, word ^ 0x3c6ef372)
    }
    if (frame % 60 === 0) route.push(Math.round((p.s ?? 0) * 1000) / 1000)
  }
  metering = false
  const sorted = [...times].sort((a, b) => a - b)
  return {
    frames: options.frames,
    mean: times.reduce((sum, time) => sum + time, 0) / times.length,
    median: sorted[Math.floor(sorted.length / 2)] ?? 0,
    p99: sorted[Math.floor(sorted.length * 0.99)] ?? 0,
    longest: sorted[sorted.length - 1] ?? 0,
    parts,
    bytes,
    path: `${(one >>> 0).toString(16)}${(two >>> 0).toString(16)}`,
    route,
    opening: lab.opened,
    programs: (renderer.info as { programs: unknown[] }).programs.length,
    pictures,
    calls: lab.calls,
    travelled: (p.s ?? 0) - from,
    errors: lab.errors,
  }
}

export async function shootFrame(options: { frames: number; settle: number }) {
  const { frameLab: lab, voyage } = window as unknown as {
    frameLab: { pump(): Promise<void>; seed: number }
    voyage: Bag
  }
  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  ;(voyage.setAssistance as Call)('full')
  const draw = voyage.drawScene
  voyage.drawScene = () => {}
  for (let frame = 0; frame < options.frames - options.settle; frame++) await lab.pump()
  voyage.drawScene = draw
  for (let frame = 0; frame < options.settle; frame++) await lab.pump()
  return (voyage.renderer as { domElement: HTMLCanvasElement }).domElement.toDataURL('image/png')
}
