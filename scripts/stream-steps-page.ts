export interface StreamOptions {
  frames: number
  warm: number
  speed: number
  clock: 'real' | 'still'
  hashes: boolean
  bare: boolean
  parts?: boolean
  pilot?: boolean
  every?: boolean
}

export interface StepCost {
  name: string
  count: number
  total: number
  worst: number
  over: number[]
  slowest: { frame: number; spent: number }[]
}

export interface StreamResult {
  frames: number[]
  streaming: number[]
  heaviest: { frame: number; spent: number; parts: [string, number][] }[]
  steps: StepCost[]
  names: string[]
  log: { names: number[]; spent: number[]; frames: number[] }
  packed: string
  noticed: { index: number; began: number; whole: number }[]
  parts: StepCost[]
  own: Record<string, number[]>
  whole: Record<string, number[]>
  poses: number[]
  owners: Record<string, string>
  driven: Driven
  seen: Record<string, number>
  hashes: Record<string, string>
  gaps: number
  uploads: { frame: number; bytes: number }[]
  batches: { frame: number; name: string; bytes: number }[]
  travelled: number
  errors: string[]
  collections?: { began: number; spent: number }[]
}

export interface Driven {
  hits: number
  rescues: number
  offroad: number
  sideways: number
  passed: number
}

type Bag = Record<string, unknown>
type Call = (...values: unknown[]) => unknown

export async function driveStream(options: StreamOptions): Promise<StreamResult> {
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
  lab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await lab.pump()
  ;(voyage.setAssistance as Call)('full')

  const physics = voyage.physics as Record<string, number> & { update: Call }
  const world = voyage.world as {
    road(s: number): { x: number; yaw: number }
  }
  const traffic = voyage.traffic as Bag | null
  if (traffic && !options.pilot) traffic.collide = () => {}
  const nativeUpdate = physics.update
  const lane = 2
  const driven: Driven = { hits: 0, rescues: 0, offroad: 0, sideways: 0, passed: 0 }
  physics.update = function (this: Record<string, number>, ...values: unknown[]) {
    const from = this.s ?? 0
    const result = nativeUpdate.apply(this, values)
    if (options.pilot) {
      this.speed = Math.min(this.speed ?? 0, options.speed)
      if (!metering) return result
      if (this.offroad) driven.offroad += values[0] as number
      driven.sideways = Math.max(driven.sideways, Math.abs(this.speed * (this.yawRate ?? 0)))
      return result
    }
    const s = from + options.speed * (values[0] as number)
    const road = world.road(s)
    this.s = s
    this.x = road.x + lane
    this.yaw = road.yaw
    this.speed = options.speed
    return result
  }

  const limits = [2, 4, 8]
  const table = () => new Map<string, StepCost>()
  const steps = table()
  const parts = table()
  let metering = false
  let frame = 0
  let frameParts = new Map<string, number>()
  const own = new Map<string, number[]>()
  const whole = new Map<string, number[]>()
  const poses: number[] = []
  const trace = (into: Map<string, number[]>, name: string, spent: number) => {
    let line = into.get(name)
    if (!line) {
      line = new Array<number>(options.frames).fill(0)
      into.set(name, line)
    }
    line[frame] = (line[frame] ?? 0) + spent
  }
  const note = (into: Map<string, StepCost>, name: string, spent: number) => {
    let cost = into.get(name)
    if (!cost) {
      cost = { name, count: 0, total: 0, worst: 0, over: limits.map(() => 0), slowest: [] }
      into.set(name, cost)
    }
    cost.count++
    cost.total += spent
    cost.worst = Math.max(cost.worst, spent)
    for (const [index, limit] of limits.entries())
      if (spent > limit) cost.over[index] = (cost.over[index] ?? 0) + 1
    if (cost.slowest.length < 3 || spent > (cost.slowest[2]?.spent ?? 0)) {
      cost.slowest.push({ frame, spent })
      cost.slowest.sort((a, b) => b.spent - a.spent)
      cost.slowest.length = Math.min(3, cost.slowest.length)
    }
  }
  const stack: number[] = []
  const metered = (name: string, run: () => unknown) => {
    stack.push(0)
    const start = now()
    try {
      return run()
    } finally {
      const spent = now() - start
      const own = spent - (stack.pop() ?? 0)
      if (stack.length) stack[stack.length - 1] = (stack[stack.length - 1] ?? 0) + spent
      note(parts, name, own)
      if (options.every || (options.bare && /^(terrain|scatter)/.test(name)))
        keep(`call ${name}`, own, start, spent)
      frameParts.set(name, (frameParts.get(name) ?? 0) + own)
      if (options.parts) trace(whole, name, spent)
    }
  }

  const names = new Map<string, number>()
  const log = { names: [] as number[], spent: [] as number[], frames: [] as number[] }
  const noticed: StreamResult['noticed'] = []
  const keep = (name: string, spent: number, began: number, whole: number) => {
    let id = names.get(name)
    if (id === undefined) {
      id = names.size
      names.set(name, id)
    }
    if (options.every && spent > 0.25)
      noticed.push({ index: log.names.length, began: began - opened, whole })
    log.names.push(id)
    log.spent.push(Math.max(0, Math.round(spent * 1000)))
    log.frames.push(frame)
  }
  const probe = function* () {}
  const generator = Object.getPrototypeOf(Object.getPrototypeOf(probe())) as { next: Call }
  const nativeNext = generator.next
  const places = new WeakMap<object, string>()
  let depth = 0
  generator.next = function (this: object, ...values: unknown[]) {
    if (!metering || depth) return nativeNext.apply(this, values)
    depth++
    const start = now()
    let result: IteratorResult<unknown>
    try {
      result = nativeNext.apply(this, values) as IteratorResult<unknown>
    } finally {
      depth--
    }
    const spent = now() - start
    const label = result.value
    const known = places.get(this)
    const marked = typeof label === 'string' && label.startsWith('@')
    if (marked) places.set(this, label)
    if (marked || known) {
      const name = `${known?.slice(1) ?? 'start'} > ${marked ? label.slice(1) : 'end'}`
      note(steps, name, spent)
      if (options.bare || options.every) keep(name, spent, start, spent)
      if (stack.length) stack[stack.length - 1] = (stack[stack.length - 1] ?? 0) + spent
      const kind = 'streaming steps'
      frameParts.set(kind, (frameParts.get(kind) ?? 0) + spent)
    }
    return result
  }

  const at = (path: string) =>
    path
      .split('.')
      .filter(Boolean)
      .reduce<unknown>((value, key) => (value as Bag | null | undefined)?.[key], voyage)
  const timed = (path: string, ...names: string[]) => {
    const holder = at(path) as Bag | null | undefined
    if (!holder) return
    for (const name of names) {
      const native = holder[name]
      if (typeof native !== 'function') continue
      Object.defineProperty(holder, name, {
        configurable: true,
        writable: true,
        value: function (this: unknown, ...values: unknown[]) {
          if (!metering) return (native as Call).apply(this, values)
          return metered(`${path || 'voyage'}.${name}`, () => (native as Call).apply(this, values))
        },
      })
    }
  }

  const terrain = voyage.terrain as Bag & {
    tiles: Map<number, Bag>
    openMaterial: unknown
  }
  const tileLength = 120
  if (options.bare || options.pilot) voyage.drawScene = () => {}
  timed('', 'advance', 'drawScene', 'emitState', 'mirrorScene', 'driveTraffic')
  timed(
    'terrain',
    'update',
    'stream',
    'relight',
    'foresee',
    'settleStones',
    'removeTile',
    'disposeGroup',
  )
  timed('terrain.open.field', 'update', 'work')
  timed('terrain.scenery.field', 'update', 'work')
  timed('terrain.scenery', 'update')
  timed('terrain.farShadows', 'show', 'aim')
  timed('terrain.farShores', 'update')
  timed('terrain.light', 'follow', 'setSun')
  timed('terrain.meadow', 'update')
  timed('terrain.boulders', 'follow', 'sort', 'reflect', 'add', 'show', 'stand')
  timed('terrain.trees', 'update', 'adopt')
  timed('terrain.sections', 'update')
  timed('scatter', 'update')
  timed('life', 'update')
  timed('minimap', 'update', 'draw')
  timed('horizon', 'trace')
  timed('physics', 'update')
  timed('pilot', 'drive')
  timed('scene', 'updateMatrixWorld')
  if (options.parts) {
    timed(
      'pilot',
      'feel',
      'shouldRoam',
      'recover',
      'plan',
      'gather',
      'avoid',
      'meets',
      'assemble',
      'solve',
      'profile',
      'pedals',
      'steer',
    )
    timed('pilot.overtake', 'update')
    timed('minimap', 'advanceRaster', 'paintRow', 'show')
    timed('terrain.boulders', 'shift')
    timed('life', 'foresee', 'settlePlan')
    timed('cast', 'actor', 'rehearse', 'end', 'cull')
    timed('terrain.trees', 'restart', 'grow')
    for (const path of ['terrain.scenery.field', 'terrain.open.field'])
      timed(path, 'want', 'secure', 'lead')
    timed('', 'follow')
  }
  const owners: Record<string, string> = {}
  const calls = new Map<string, { count: number; restore: () => void }>()
  const discover = () => {
    const visited = new Set<unknown>()
    const enter = (path: string, depth: number) => {
      const holder = at(path) as Bag | null | undefined
      if (!holder || typeof holder !== 'object' || visited.has(holder)) return
      if (Array.isArray(holder) || holder instanceof Map || holder instanceof Set) return
      if (ArrayBuffer.isView(holder) || holder instanceof Node) return
      visited.add(holder)
      const place = Object.getPrototypeOf(holder) as Bag | null
      const kind = holder.constructor?.name ?? ''
      if (!place || place === Object.prototype || 'isObject3D' in holder || 'isMaterial' in holder)
        return
      if ('isBufferGeometry' in holder || 'isTexture' in holder || 'getContext' in holder) return
      for (const name of Object.getOwnPropertyNames(place)) {
        const listed = Object.getOwnPropertyDescriptor(place, name)
        const native = listed?.value
        if (name === 'constructor' || typeof native !== 'function') continue
        const label = `${path || 'voyage'}.${name}`
        owners[label] = `${kind}.${name}`
        if (Object.hasOwn(holder, name) || Object.getPrototypeOf(native) !== Function.prototype)
          continue
        const entry = { count: 0, restore: () => Reflect.deleteProperty(holder, name) }
        calls.set(label, entry)
        Object.defineProperty(holder, name, {
          configurable: true,
          writable: true,
          value: function (this: unknown, ...values: unknown[]) {
            entry.count++
            if (!metering) return (native as Call).apply(this, values)
            return metered(label, () => (native as Call).apply(this, values))
          },
        })
      }
      if (depth < 3)
        for (const key of Object.keys(holder)) enter(path ? `${path}.${key}` : key, depth + 1)
    }
    enter('', 0)
  }
  const thin = (frames: number) => {
    for (const [label, entry] of calls)
      if (entry.count > frames * 12) {
        entry.restore()
        calls.delete(label)
      }
  }
  if (options.every) discover()
  timed('renderer.shadowMap', 'render')
  const renderer = voyage.renderer as Bag
  const nativeRender = renderer.render as Call
  renderer.render = (...values: unknown[]) => {
    if (options.every && metering && frame % 4) return
    const draw = () => nativeRender.apply(renderer, values)
    if (!metering) return draw()
    const pass =
      values[0] !== voyage.scene ? 'post' : values[1] === voyage.camera ? 'main' : 'mirror'
    return metered(`draw.${pass}`, draw)
  }

  let bytes = 0
  const gl = (voyage.renderer as { getContext(): Bag }).getContext()
  const room = new Uint8Array(1 << 26)
  const pour = (data: unknown, from: number, length: number) => {
    if (!ArrayBuffer.isView(data)) return
    const size = (data as Uint8Array).BYTES_PER_ELEMENT ?? 1
    const whole = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const sent = length ? whole.subarray(from * size, (from + length) * size) : whole
    room.set(sent.length > room.length ? sent.subarray(0, room.length) : sent)
    bytes += sent.length
  }
  gl.bufferData = (_target: number, data: unknown, _use: number, from = 0, length = 0) => {
    if (metering) metered('gl.bufferData', () => pour(data, from, length))
  }
  gl.bufferSubData = (_target: number, _at: number, data: unknown, from = 0, length = 0) => {
    if (metering) metered('gl.bufferSubData', () => pour(data, from, length))
  }

  const mix = (hash: number, value: number) => {
    const next = Math.imul(hash ^ value, 0x5bd1e995)
    return next ^ (next >>> 15)
  }
  const hashView = (view: ArrayBufferView, seed: number) => {
    let hash = mix(seed, view.byteLength)
    const data = new DataView(view.buffer, view.byteOffset, view.byteLength)
    const whole = view.byteLength & ~3
    for (let index = 0; index < whole; index += 4) hash = mix(hash, data.getInt32(index, true))
    for (let index = whole; index < view.byteLength; index++) hash = mix(hash, data.getUint8(index))
    return hash
  }
  const hashText = (text: string, seed: number) => {
    let hash = seed
    for (let index = 0; index < text.length; index++) hash = mix(hash, text.charCodeAt(index))
    return hash
  }
  interface Shape {
    name: string
    visible: boolean
    count?: number
    castShadow: boolean
    receiveShadow: boolean
    renderOrder: number
    matrix: { elements: number[] }
    position: { x: number; y: number; z: number }
    geometry?: {
      attributes: Record<string, { array: ArrayBufferView }>
      index: { array: ArrayBufferView } | null
    }
    instanceMatrix?: { array: Float32Array }
    instanceColor?: { array: Float32Array } | null
    boundingSphere?: { center: { x: number; y: number; z: number }; radius: number } | null
    children: Shape[]
  }
  const hashShape = (shape: Shape, seed = 7): number => {
    let hash = hashText(
      `${shape.name}/${shape.castShadow}/${shape.receiveShadow}/${shape.renderOrder}/${shape.position.x}/${shape.position.y}/${shape.position.z}`,
      seed,
    )
    const { geometry } = shape
    if (geometry) {
      for (const name of Object.keys(geometry.attributes)) {
        const attribute = geometry.attributes[name]
        if (attribute?.array) hash = hashView(attribute.array, hashText(name, hash))
      }
      if (geometry.index) hash = hashView(geometry.index.array, hash)
    }
    const count = shape.count ?? 0
    if (shape.instanceMatrix)
      hash = hashView(shape.instanceMatrix.array.subarray(0, count * 16), mix(hash, count))
    if (shape.instanceColor) hash = hashView(shape.instanceColor.array.subarray(0, count * 3), hash)
    if (shape.instanceMatrix && shape.boundingSphere)
      hash = hashText(
        `${shape.boundingSphere.radius}/${Object.values(shape.boundingSphere.center).join()}`,
        hash,
      )
    for (const child of shape.children) hash = hashShape(child, hash)
    return hash
  }
  const plain = (value: unknown) =>
    JSON.stringify(value, (_key, held) =>
      typeof held === 'function' || (held && typeof held === 'object' && 'isObject3D' in held)
        ? undefined
        : ArrayBuffer.isView(held)
          ? Array.from(held as Float64Array)
          : held instanceof Map
            ? [...held]
            : held,
    ) ?? ''
  const hashes: Record<string, string> = {}
  const record = (key: string, hash: number) => {
    const text = (hash >>> 0).toString(16).padStart(8, '0')
    if (hashes[key] !== undefined && hashes[key] !== text) hashes[`${key}!`] = text
    else hashes[key] = text
  }
  interface Field {
    tiles: Map<
      string,
      { node: { level: number; column: number; row: number }; item: Bag; amount: number }
    >
    layout: { leaf: number }
  }
  const open = at('terrain.open.field') as Field
  const scenery = at('terrain.scenery.field') as Field
  const seen: Record<string, number> = {}
  const held = new Set<string>()
  const survey = () => {
    const x = physics.x ?? 0
    const s = physics.s ?? 0
    for (const [id, site] of (at('workshop.sites.built') ?? []) as Iterable<
      [unknown, { garage: { s: number } }]
    >)
      seen[`garage ${id}`] ??= Math.abs(site.garage.s - s)
    for (const [id, group] of terrain.tiles) {
      const shown = ((group.userData as Bag).stones as { shown?: string } | undefined)?.shown
      const [standing, loose] = shown?.split('/') ?? []
      if (standing && standing !== 'null' && standing !== 'false')
        seen[`stones ${id}`] ??= Math.max(0, id * tileLength - s)
      if (loose === 'true') seen[`loose ${id}`] ??= Math.max(0, id * tileLength - s)
      const key = `road ${id}`
      if (held.has(key)) continue
      held.add(key)
      seen[key] = Math.max(0, id * tileLength - s)
      if (!options.hashes) continue
      let hash = hashShape(group as unknown as Shape)
      const cover = (terrain.pools as Map<number, { cells: Map<unknown, number[]> }>).get(id)
      hash = hashText(plain([...(cover?.cells.values() ?? [])]), hash)
      for (const name of ['trunks', 'fences', 'softs'])
        hash = hashText(plain((terrain[name] as Map<number, unknown> | undefined)?.get(id)), hash)
      const stones = (group.userData as Bag).stones as { list: unknown; seats: unknown } | undefined
      if (stones) hash = hashText(plain([stones.list, stones.seats]), hash)
      record(key, hash)
    }
    for (const [name, field] of [
      ['ground', open],
      ['scenery', scenery],
    ] as const)
      for (const [id, tile] of field.tiles) {
        const key = `${name} ${id}`
        if (tile.amount > 0 && seen[key] === undefined) {
          const size = field.layout.leaf * 2 ** tile.node.level
          const left = tile.node.column * size
          const near = tile.node.row * size
          seen[key] = Math.hypot(
            Math.max(0, left - x, x - left - size),
            Math.max(0, near - s, s - near - size),
          )
        }
        if (!options.hashes || held.has(key)) continue
        held.add(key)
        if (name === 'ground') record(key, hashShape(tile.item as unknown as Shape))
        else {
          const grove = tile.item
          let hash = hashShape(grove.group as unknown as Shape)
          for (const part of ['trunks', 'pools', 'far', 'casters', 'floraCasters'])
            hash = hashText(plain(grove[part]), hash)
          record(key, hash)
        }
      }
    if (options.hashes && frame % 60 === 0) {
      const shores = at('terrain.farShores.group') as Shape | undefined
      if (shores) record(`shores ${frame}`, hashShape(shores))
      const image = at('terrain.light.texture.image.data') as Uint8Array | undefined
      if (image) record(`light ${frame}`, hashView(image, 7))
      const meadow = at('terrain.meadow.mesh') as Shape | undefined
      if (meadow) record(`meadow ${frame}`, hashShape(meadow))
      const pools = at('terrain.boulders.poolList') as
        | { matrices: { array: Float32Array }; slots: unknown[] }[]
        | undefined
      for (const [index, pool] of (pools ?? []).entries())
        record(
          `stones ${frame} ${index}`,
          pool.slots
            .map((_, slot) => hashView(pool.matrices.array.subarray(slot * 16, slot * 16 + 16), 7))
            .sort((a, b) => a - b)
            .reduce(mix, 7),
        )
      record(`car ${frame}`, hashText(`${physics.x}/${physics.y}/${physics.s}`, 7))
    }
  }

  const times: number[] = []
  const streaming: number[] = []
  const heaviest: StreamResult['heaviest'] = []
  const uploads: StreamResult['uploads'] = []
  const batches: StreamResult['batches'] = []
  const counted = new Set<unknown>()
  const inspect = () => {
    const drawn = at('terrain.sections.drawn') as
      | { name: string; geometry: NonNullable<Shape['geometry']> }[]
      | undefined
    for (const batch of drawn ?? []) {
      if (counted.has(batch)) continue
      counted.add(batch)
      const views = [...Object.values(batch.geometry.attributes), batch.geometry.index]
      const size = views.reduce((sum, view) => sum + (view?.array.byteLength ?? 0), 0)
      batches.push({ frame, name: batch.name, bytes: size })
    }
  }
  let gaps = 0
  const pump = async () => {
    frameParts = new Map()
    bytes = 0
    await lab.pump()
    survey()
    inspect()
  }
  for (frame = -options.warm; frame < 0; frame++) await pump()
  if (options.every) thin(Math.max(1, options.warm))
  const from = physics.s ?? 0
  const hits = physics.hits ?? 0
  if (options.pilot) physics.speed = options.speed
  metering = true
  if (options.every) performance.mark('drive')
  const opened = now()
  for (frame = 0; frame < options.frames; frame++) {
    await pump()
    times.push(Math.round(lab.frameWork * 1000) / 1000)
    if (options.parts) {
      for (const [name, spent] of frameParts) trace(own, name, spent)
    }
    poses.push(physics.x ?? 0, physics.y ?? 0, physics.s ?? 0, physics.yaw ?? 0)
    let spent = 0
    for (const [name, own] of frameParts)
      if (/^(terrain|scatter|streaming)/.test(name)) spent += own
    streaming.push(Math.round(spent * 1000) / 1000)
    if (!terrain.tiles.has(Math.floor((physics.s ?? 0) / tileLength))) gaps++
    uploads.push({ frame, bytes })
    if (uploads.length > 400) {
      uploads.sort((a, b) => b.bytes - a.bytes)
      uploads.length = 30
    }
    if (lab.frameWork > 14)
      heaviest.push({
        frame,
        spent: lab.frameWork,
        parts: [...frameParts].sort(([, a], [, b]) => b - a).slice(0, 8),
      })
  }
  metering = false
  driven.hits = (physics.hits ?? 0) - hits
  driven.rescues = Number(at('pilot.rescues') ?? 0)
  driven.passed = Number(at('pilot.overtake.passed') ?? 0)
  uploads.sort((a, b) => b.bytes - a.bytes)
  uploads.length = Math.min(30, uploads.length)
  heaviest.sort((a, b) => b.spent - a.spent)
  let packed = ''
  if (options.every) {
    const words = new Uint32Array(log.names.length * 3)
    words.set(log.names)
    words.set(log.spent, log.names.length)
    words.set(log.frames, log.names.length * 2)
    const bytes = new Uint8Array(words.buffer)
    const parts: string[] = []
    for (let at = 0; at < bytes.length; at += 24576)
      parts.push(btoa(String.fromCharCode(...bytes.subarray(at, at + 24576))))
    packed = parts.join('')
    log.names = log.spent = log.frames = []
  }
  return {
    frames: times,
    streaming,
    heaviest: heaviest.slice(0, 60),
    steps: [...steps.values()].sort((a, b) => b.worst - a.worst),
    names: [...names.keys()],
    log,
    packed,
    noticed,
    parts: [...parts.values()].sort((a, b) => b.worst - a.worst),
    own: Object.fromEntries(own),
    whole: Object.fromEntries(whole),
    poses,
    owners,
    driven,
    seen,
    hashes,
    gaps,
    uploads,
    batches,
    travelled: (physics.s ?? 0) - from,
    errors: lab.errors,
  }
}
