import * as THREE from 'three'

export const introduction = { layer: 29, parts: 2 }

export type Drawn = THREE.Mesh | THREE.Points | THREE.Line

export type DrawingRenderer = Pick<THREE.WebGLRenderer, 'render' | 'autoClear' | 'shadowMap'> & {
  properties: { get: (material: unknown) => unknown }
}

function drawn(part: THREE.Object3D): part is Drawn {
  return part instanceof THREE.Mesh || part instanceof THREE.Points || part instanceof THREE.Line
}

function layoutOf(part: Drawn) {
  const { attributes } = part.geometry as THREE.BufferGeometry
  let layout = part.type
  if (part instanceof THREE.InstancedMesh) layout += part.instanceColor ? '+colour' : '+instances'
  if (part instanceof THREE.BatchedMesh) layout += '+batch'
  if (part.receiveShadow) layout += '+shade'
  for (const name in attributes) {
    const { itemSize, normalized } = attributes[name] as THREE.BufferAttribute
    const { array } = attributes[name] as THREE.BufferAttribute
    layout += ` ${name}${itemSize}${normalized ? 'n' : ''}${array.BYTES_PER_ELEMENT}`
  }
  return layout
}

export type TargetRenderer = Pick<THREE.WebGLRenderer, 'getRenderTarget' | 'setRenderTarget'>

export class FirstDraws {
  private known = new Set<string>()

  fresh(
    renderer: DrawingRenderer,
    scene: THREE.Object3D,
    camera: THREE.Camera,
    most: number = introduction.parts,
  ) {
    const found: Drawn[] = []
    scene.traverseVisible((part) => {
      if (found.length >= most || !drawn(part)) return
      if (!part.layers.test(camera.layers)) return
      if ((part as THREE.InstancedMesh).isInstancedMesh && !(part as THREE.InstancedMesh).count)
        return
      const layout = layoutOf(part)
      let met = true
      for (const material of [part.material].flat() as THREE.Material[]) {
        if (!material.visible) continue
        const held = renderer.properties.get(material) as { currentProgram?: { id: number } }
        const key = `${held.currentProgram?.id ?? material.uuid} ${material.side} ${material.blending} ${material.transparent} ${layout}`
        if (this.known.has(key)) continue
        this.known.add(key)
        met = false
      }
      if (!met) found.push(part)
    })
    return found
  }

  forget() {
    this.known.clear()
  }
}

const nextFrame = () => new Promise<unknown>((resolve) => requestAnimationFrame(resolve))

export type Turn = 'urgent' | 'calm' | 'last'

interface Introduction {
  jobs: readonly (() => void)[]
  next: number
  going: () => boolean
  settle: (done: boolean) => void
}

export class Introductions {
  private readonly lines: Record<Turn, Introduction[]> = { urgent: [], calm: [], last: [] }
  private running = false
  private held = false

  constructor(private readonly frame: () => Promise<unknown> = nextFrame) {}

  add(jobs: readonly (() => void)[], going: () => boolean, turn: Turn = 'calm') {
    return new Promise<boolean>((settle) => {
      this.lines[turn].push({ jobs, next: 0, going, settle })
      if (!this.running) void this.run()
    })
  }

  get pressing() {
    return this.lines.urgent.length > 0
  }

  hold() {
    this.held = true
  }

  private get line() {
    const { urgent, calm, last } = this.lines
    return [urgent, calm, last].find(({ length }) => length > 0)
  }

  private async run() {
    this.running = true
    while (this.line) {
      await this.frame()
      const held = this.held && !this.pressing
      this.held = false
      for (let left = held ? 0 : introduction.parts; left > 0; ) {
        const { line } = this
        const first = line?.[0]
        if (!line || !first) break
        const going = first.going()
        const job = going ? first.jobs[first.next++] : undefined
        if (job) {
          left--
          try {
            job()
          } catch {
            first.next = first.jobs.length
          }
        }
        if (going && first.next < first.jobs.length) continue
        line.shift()
        first.settle(going)
      }
    }
    this.running = false
  }
}

export const introductions = new Introductions()

export function drawables(root: THREE.Object3D) {
  const found: Drawn[] = []
  root.traverse((part) => {
    if (drawn(part)) found.push(part)
  })
  return found
}

export function unveiled(root: THREE.Object3D, run: () => void) {
  const veiled: THREE.Object3D[] = []
  root.traverse((part) => {
    if (part.visible || part instanceof THREE.Light) return
    part.visible = true
    veiled.push(part)
  })
  try {
    run()
  } finally {
    for (const part of veiled) part.visible = false
  }
}

function readied(part: Drawn) {
  const { geometry, frustumCulled } = part
  const { count } = geometry.drawRange
  const many = part instanceof THREE.InstancedMesh ? part : null
  const batch = part instanceof THREE.BatchedMesh ? part : null
  const placed = many?.count ?? 0
  const herd = geometry instanceof THREE.InstancedBufferGeometry ? geometry : null
  const members = herd?.instanceCount ?? 0
  const sorted = batch?.perObjectFrustumCulled ?? false
  const shown = batch?.instanceCount ? batch.getVisibleAt(0) : true
  part.frustumCulled = false
  part.layers.enable(introduction.layer)
  if (!count) geometry.drawRange.count = 1
  if (many && !placed && many.instanceMatrix.count) many.count = 1
  if (herd && !members) herd.instanceCount = 1
  if (batch) batch.perObjectFrustumCulled = false
  if (batch && !shown) batch.setVisibleAt(0, true)
  return () => {
    part.frustumCulled = frustumCulled
    part.layers.disable(introduction.layer)
    geometry.drawRange.count = count
    if (many) many.count = placed
    if (herd) herd.instanceCount = members
    if (batch) batch.perObjectFrustumCulled = sorted
    if (batch && !shown) batch.setVisibleAt(0, false)
  }
}

export function drawAlone(
  renderer: DrawingRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  parts: readonly Drawn[],
) {
  const sight = camera.layers.mask
  const { autoClear } = renderer
  const shadows = renderer.shadowMap.autoUpdate
  const lights: THREE.Object3D[] = []
  scene.traverseVisible((part) => {
    if (part instanceof THREE.Light && part.layers.test(camera.layers)) lights.push(part)
  })
  for (const light of lights) light.layers.enable(introduction.layer)
  const restores = parts.map(readied)
  camera.layers.set(introduction.layer)
  renderer.autoClear = false
  renderer.shadowMap.autoUpdate = false
  try {
    renderer.render(scene, camera)
  } finally {
    renderer.autoClear = autoClear
    renderer.shadowMap.autoUpdate = shadows
    camera.layers.mask = sight
    for (const restore of restores) restore()
    for (const light of lights) light.layers.disable(introduction.layer)
  }
}

export function drawInto(
  target: THREE.WebGLRenderTarget,
  renderer: TargetRenderer,
  run: () => void,
) {
  const held = renderer.getRenderTarget()
  const { scissorTest } = target
  const { x, y, z, w } = target.scissor
  target.scissor.set(0, 0, 1, 1)
  target.scissorTest = true
  renderer.setRenderTarget(target, 0)
  try {
    run()
  } finally {
    target.scissor.set(x, y, z, w)
    target.scissorTest = scissorTest
    renderer.setRenderTarget(held)
  }
}
