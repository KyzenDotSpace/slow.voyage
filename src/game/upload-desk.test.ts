import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { originSteps } from './origin'
import { UploadDesk, uploadPace } from './upload-desk'

function card() {
  const sizes: number[] = []
  const sent: { at: number; values: number[] }[] = []
  const context = {
    bufferData: (_target: number, data: THREE.TypedArray | number) => {
      sizes.push(typeof data === 'number' ? data : -data.byteLength)
    },
    bufferSubData: (
      _target: number,
      at: number,
      data: THREE.TypedArray,
      from: number,
      count: number,
    ) => {
      sent.push({ at, values: Array.from(data.subarray(from, from + count)) })
    },
  }
  const lost = new EventTarget()
  const desk = new UploadDesk()
  desk.watch(context as unknown as WebGL2RenderingContext, lost)
  const create = (attribute: THREE.BufferAttribute) => {
    context.bufferData(0x8892, attribute.array)
    attribute.onUploadCallback()
  }
  return { sizes, sent, desk, create, lost }
}

function bytesIn(attribute: THREE.BufferAttribute) {
  return attribute.updateRanges.reduce((sum, { count }) => sum + count, 0) * 4
}

function meshIn(scene: THREE.Scene, count: number) {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), [], count)
  for (let index = 0; index < count; index++)
    mesh.setMatrixAt(index, new THREE.Matrix4().makeTranslation(index, 0, 0))
  mesh.visible = false
  scene.add(mesh)
  return mesh
}

test('a reserved buffer is made without its values, and only the ranges asked for follow', () => {
  const { sizes, sent, desk, create } = card()
  const attribute = new THREE.BufferAttribute(
    Float32Array.from({ length: 100 }, (_, at) => at),
    1,
  )
  desk.reserve(attribute)
  attribute.addUpdateRange(10, 3)
  create(attribute)
  expect(sizes).toEqual([400])
  expect(sent).toEqual([{ at: 40, values: [10, 11, 12] }])
  expect(attribute.updateRanges).toEqual([])
  create(attribute)
  expect(sizes).toEqual([400, -400])
})

test('a lost context forgets what was reserved, so a new buffer is sent whole', () => {
  const { sizes, desk, create, lost } = card()
  const attribute = new THREE.BufferAttribute(new Float32Array(8), 1)
  desk.reserve(attribute)
  lost.dispatchEvent(new Event('webglcontextlost'))
  create(attribute)
  expect(sizes).toEqual([-32])
})

test('waiting uploads leave in order, one budget each frame', () => {
  const { desk } = card()
  const [first, second] = [40000, 60000].map(
    (length) => new THREE.BufferAttribute(new Float32Array(length), 1),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute]
  desk.hold([
    { attribute: first, from: 0, to: 40000 },
    { attribute: second, from: 1000, to: 60000 },
  ])
  let frames = 0
  let total = 0
  while (desk.waiting) {
    desk.flush(100_000)
    const bytes = bytesIn(first) + bytesIn(second)
    expect(bytes).toBeLessThanOrEqual(100_000 + uploadPace.piece)
    total += bytes
    first.clearUpdateRanges()
    second.clearUpdateRanges()
    frames++
  }
  expect(total).toBe((40000 + 59000) * 4)
  expect(frames).toBe(4)
})

test('a hidden mesh is carried to the card in parts, and is whole in the frame it is shown', () => {
  const { sizes, sent, desk, create } = card()
  const scene = new THREE.Scene()
  const mesh = meshIn(scene, 2000)
  mesh.count = 1500
  desk.deliver(mesh)
  desk.flush(uploadPace.piece)
  const matrices = mesh.instanceMatrix
  expect(Object.values(desk.courier.geometry.attributes)).toEqual([matrices])
  expect(bytesIn(matrices)).toBe(uploadPace.piece)
  create(matrices)
  expect(sizes).toEqual([2000 * 64])
  desk.flush(0)
  expect(desk.courier.visible).toBe(false)
  mesh.visible = true
  desk.flush(0)
  expect(desk.waiting).toBe(0)
  expect(bytesIn(matrices)).toBe(1500 * 64 - uploadPace.piece)
  expect(sent[0]?.values).toEqual(Array.from(matrices.array.slice(0, uploadPace.piece / 4)))
})

test('a mesh shown before its turn goes whole in that frame, even where the camera does not look', () => {
  const { sizes, sent, desk, create } = card()
  const scene = new THREE.Scene()
  const mesh = meshIn(scene, 10)
  desk.deliver(mesh)
  mesh.visible = true
  desk.flush(0)
  create(mesh.instanceMatrix)
  expect(Object.values(desk.courier.geometry.attributes)).toEqual([mesh.instanceMatrix])
  expect(sizes).toEqual([640])
  expect(sent.map(({ values }) => values)).toEqual([Array.from(mesh.instanceMatrix.array)])
  expect(mesh.instanceMatrix.updateRanges).toEqual([])
})

test('a mesh thrown away takes its waiting uploads and its buffers along', () => {
  const { desk } = card()
  const mesh = meshIn(new THREE.Scene(), 2000)
  desk.deliver(mesh)
  desk.flush(uploadPace.piece)
  let freed: string[] = []
  desk.courier.geometry.addEventListener('dispose', ({ target }) => {
    freed = Object.keys(target.attributes)
  })
  mesh.dispose()
  expect(freed.length).toBe(1)
  expect(desk.waiting).toBe(0)
  expect(Object.keys(desk.courier.geometry.attributes)).toEqual([])
})

test('a long queue hurries, and buffers made ahead wait until everything else has gone', () => {
  const { desk } = card()
  const [ahead, tile] = [100000, 200000].map(
    (length) => new THREE.BufferAttribute(new Float32Array(length), 1),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute]
  expect(desk.pace).toBe(uploadPace.driving)
  desk.bring(ahead)
  desk.hold([{ attribute: tile, from: 0, to: 200000 }])
  expect(desk.pace).toBe(1_200_000 * uploadPace.share)
  const { pace } = desk
  desk.flush(pace)
  expect(bytesIn(ahead)).toBe(0)
  expect(bytesIn(tile)).toBe(pace)
  desk.settle(ahead)
  expect(bytesIn(ahead)).toBe(400_000)
  expect(desk.waiting).toBe(800_000 - pace)
})

test('what others send in a frame, and the frame of an origin step, leave less for the queue', () => {
  const { desk } = card()
  const attribute = new THREE.BufferAttribute(new Float32Array(50_000), 1)
  desk.hold([{ attribute, from: 0, to: 50_000 }])
  desk.spend(60_000)
  desk.flush(100_000)
  expect(desk.waiting).toBe(160_000)
  const before = desk.waiting
  originSteps.value++
  try {
    desk.flush(100_000)
    expect(desk.waiting).toBe(before)
    desk.flush(before)
    expect(desk.waiting).toBe(0)
  } finally {
    originSteps.value--
  }
})

test('a frame is crowded from what others send until the queue has had its turn', () => {
  const { desk } = card()
  expect(desk.crowded).toBe(false)
  desk.spend(uploadPace.crowded + 1)
  expect(desk.crowded).toBe(true)
  desk.flush(uploadPace.driving)
  expect(desk.crowded).toBe(false)
  const deaf = new UploadDesk()
  deaf.spend(uploadPace.crowded * 2)
  expect(deaf.crowded).toBe(false)
})

test('what is released because it is shown counts against the same frame', () => {
  const { desk } = card()
  const [shown, tile] = [20_000, 50_000].map(
    (length) => new THREE.BufferAttribute(new Float32Array(length), 1),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute]
  const load = desk.hold([{ attribute: shown, from: 0, to: 20_000 }])
  desk.hold([{ attribute: tile, from: 0, to: 50_000 }])
  desk.release(load)
  expect(bytesIn(shown)).toBe(80_000)
  desk.flush(100_000)
  expect(bytesIn(tile)).toBe(20_000)
})

test('a long drive past many tiles leaves no buffer of theirs on the card', () => {
  const { desk } = card()
  const scene = new THREE.Scene()
  const alive = new Set<THREE.BufferAttribute>()
  const { courier } = desk
  let known = false
  const forget = () => {
    for (const attribute of Object.values(courier.geometry.attributes))
      alive.delete(attribute as THREE.BufferAttribute)
    courier.geometry.removeEventListener('dispose', forget)
    known = false
  }
  const draw = () => {
    if (!courier.visible) return
    if (!known) courier.geometry.addEventListener('dispose', forget)
    known = true
    for (const attribute of Object.values(courier.geometry.attributes)) {
      alive.add(attribute as THREE.BufferAttribute)
      ;(attribute as THREE.BufferAttribute).clearUpdateRanges()
    }
  }
  const tiles: THREE.InstancedMesh[][] = []
  let most = 0
  for (let frame = 0; frame < 600; frame++) {
    if (frame % 3 === 0) {
      const tile = Array.from({ length: 6 }, (_, at) => meshIn(scene, 3 + at))
      for (const mesh of tile) desk.deliver(mesh)
      tiles.push(tile)
      if (tiles.length > 8) for (const mesh of tiles.shift() ?? []) mesh.dispose()
    }
    desk.flush(uploadPace.driving)
    draw()
    if (frame > 60) most = Math.max(most, alive.size)
  }
  expect(most).toBeLessThanOrEqual(9 * 6)
  for (const mesh of tiles.flat()) mesh.dispose()
  for (let frame = 0; frame < 3; frame++) {
    desk.flush(uploadPace.driving)
    draw()
  }
  expect(alive.size).toBe(0)
  expect(courier.visible).toBe(false)
})
