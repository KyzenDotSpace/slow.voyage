import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { drawAlone } from './first-draws'
import { ListedBatch } from './listed-batch'
import { SendAhead } from './send-ahead'
import { random } from './world'

interface Inner {
  _multiDrawStarts: Int32Array
  _multiDrawCounts: Int32Array
  _multiDrawCount: number
  _indirectTexture: THREE.DataTexture
  _matricesTexture: THREE.DataTexture
  _colorsTexture: THREE.DataTexture
}

const inside = (batch: THREE.BatchedMesh) => batch as unknown as Inner

function draws(batch: THREE.BatchedMesh, camera: THREE.Camera) {
  const before = batch.onBeforeRender as (...values: unknown[]) => void
  before.call(batch, {}, null, camera, batch.geometry, batch.material, null)
  const { _multiDrawStarts, _multiDrawCounts, _multiDrawCount, _indirectTexture } = inside(batch)
  const ids = _indirectTexture.image.data as Uint32Array
  return Array.from({ length: _multiDrawCount }, (_, at) => ({
    id: ids[at] as number,
    start: _multiDrawStarts[at] as number,
    count: _multiDrawCounts[at] as number,
  })).filter(({ count }) => count > 0)
}

function field(seed: number) {
  const roll = random(seed)
  const boxes = [1, 2, 3].map((size) => new THREE.BoxGeometry(size, size, size, size))
  const spots = Array.from({ length: 60 }, (_, index) => ({
    shape: index % 3,
    shown: roll() > 0.2,
    matrix: new THREE.Matrix4().makeTranslation(roll() * 90 - 45, roll() * 6, roll() * 180 - 90),
  }))
  const make = <Batch extends THREE.BatchedMesh>(batch: Batch) => {
    const shapes = boxes.map((box) => batch.addGeometry(box))
    for (const { shape, shown, matrix } of spots) {
      const id = batch.addInstance(shapes[shape] as number)
      batch.setMatrixAt(id, matrix)
      batch.setColorAt(id, new THREE.Vector4(shape, 0, 0, 1))
      batch.setVisibleAt(id, shown)
    }
    batch.position.set(3, 1, -20)
    batch.updateMatrixWorld()
    return batch
  }
  const material = new THREE.MeshBasicMaterial()
  return {
    roll,
    plain: make(new THREE.BatchedMesh(60, 600, 2000, material)),
    listed: make(new ListedBatch(60, 600, 2000, material)),
  }
}

function eyes(roll: () => number) {
  const main = new THREE.PerspectiveCamera(60, 1.7, 0.1, 400)
  main.position.set(roll() * 20 - 10, 3, roll() * 100 - 50)
  main.rotation.y = roll() * Math.PI * 2
  const sun = new THREE.OrthographicCamera(-30, 30, 30, -30, 1, 200)
  sun.position.set(roll() * 40, 60, roll() * 40)
  sun.lookAt(0, 0, -20)
  const mirror = new THREE.PerspectiveCamera(90, 1, 0.1, 100)
  mirror.position.copy(main.position)
  mirror.rotation.y = roll() * Math.PI * 2
  for (const camera of [main, sun, mirror]) camera.updateMatrixWorld()
  return { main, sun, mirror }
}

function desk() {
  const sent: THREE.Texture[] = []
  const ahead = new SendAhead({ initTexture: (texture: THREE.Texture) => void sent.push(texture) })
  const send = (camera: THREE.Camera, batches: ListedBatch[], shaded: THREE.Object3D[] = []) =>
    ahead.update(camera, { batches, textures: [], shaded })
  return { sent, ahead, send }
}

const byId = (a: { id: number }, b: { id: number }) => a.id - b.id

describe('listed batch', () => {
  test('every camera draws the same parts as a plain batch, the main view in the same order', () => {
    let drawn = 0
    for (let seed = 1; seed < 30; seed++) {
      const { roll, plain, listed } = field(seed)
      const { send } = desk()
      for (let step = 0; step < 6; step++) {
        const { main, sun, mirror } = eyes(roll)
        const id = Math.floor(roll() * 60)
        const size = 1 + roll() * 9
        const moved = new THREE.BoxGeometry(size, size, size).translate(roll() * 30, 0, roll() * 30)
        for (const batch of [plain, listed]) {
          batch.setVisibleAt(id, step % 2 === 0)
          batch.setGeometryIdAt((id + 7) % 60, step % 3)
          batch.setMatrixAt((id + 3) % 60, new THREE.Matrix4().makeTranslation(step, 0, -step * 9))
          batch.setGeometryAt(step % 3, moved)
          batch.deleteInstance((id + 11) % 60)
          batch.addInstance(step % 3)
        }
        send(main, [listed])
        for (const camera of [mirror, sun])
          expect(draws(listed, camera).sort(byId)).toEqual(draws(plain, camera).sort(byId))
        const view = draws(listed, main)
        expect(view).toEqual(draws(plain, main))
        drawn += view.length
      }
    }
    expect(drawn).toBeGreaterThan(1000)
  })

  test('no camera touches the lists again once they are sent', () => {
    const { roll, listed } = field(4)
    const { send, sent } = desk()
    for (let step = 0; step < 10; step++) {
      const { main, sun, mirror } = eyes(roll)
      send(main, [listed])
      const { _indirectTexture, _matricesTexture, _colorsTexture } = inside(listed)
      const held = [_indirectTexture, _matricesTexture, _colorsTexture].map((each) => each.version)
      for (const camera of [mirror, sun, main]) draws(listed, camera)
      expect(
        [_indirectTexture, _matricesTexture, _colorsTexture].map((each) => each.version),
      ).toEqual(held)
    }
    expect(sent.length).toBeGreaterThan(3)
  })

  test('nothing is sent for a view that stands still, and only what changed otherwise', () => {
    const { roll, listed } = field(9)
    const { send, sent } = desk()
    const { main } = eyes(roll)
    send(main, [listed])
    expect(sent.length).toBe(3)
    sent.length = 0
    const matrix = new THREE.Matrix4()
    const tone = new THREE.Vector4()
    for (let id = 0; id < 60; id++) {
      listed.setMatrixAt(id, listed.getMatrixAt(id, matrix).clone())
      listed.setColorAt(id, (listed.getColorAt(id, tone) as THREE.Vector4).clone())
      listed.setGeometryIdAt(id, listed.getGeometryIdAt(id))
    }
    send(main, [listed])
    expect(sent).toEqual([])
    listed.setColorAt(5, new THREE.Vector4(9, 8, 7, 6))
    send(main, [listed])
    expect(sent).toEqual([inside(listed)._colorsTexture])
    expect(listed.getColorAt(5, tone)).toEqual(new THREE.Vector4(9, 8, 7, 6))
  })

  test('a list of nothing but the first part is still sent, also after the batch grew', () => {
    const batch = new ListedBatch(4, 60, 60, new THREE.MeshBasicMaterial())
    const id = batch.addInstance(batch.addGeometry(new THREE.BoxGeometry()))
    batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(0, 0, -5))
    batch.setColorAt(id, new THREE.Vector4(1, 1, 1, 1))
    const sent = new Set<THREE.Texture>()
    const ahead = new SendAhead({ initTexture: (texture) => void sent.add(texture) })
    const camera = new THREE.PerspectiveCamera()
    for (const capacity of [4, 40]) {
      batch.setInstanceCount(capacity)
      sent.clear()
      ahead.update(camera, { batches: [batch], textures: [], shaded: [] })
      const { _indirectTexture, _matricesTexture, _colorsTexture } = inside(batch)
      expect([...sent]).toEqual([_indirectTexture, _matricesTexture, _colorsTexture])
      expect([...sent].every(({ version }) => version > 0)).toBe(true)
      expect(draws(batch, camera).length).toBe(1)
    }
  })

  test('a batch that is not shown sends nothing', () => {
    const { roll, listed } = field(2)
    const { send, sent } = desk()
    const group = new THREE.Group().add(listed)
    group.visible = false
    send(eyes(roll).main, [listed])
    expect(sent).toEqual([])
  })

  test('a view that was not announced still draws the right parts', () => {
    const { roll, plain, listed } = field(12)
    const { main, sun } = eyes(roll)
    expect(draws(listed, sun).sort(byId)).toEqual(draws(plain, sun).sort(byId))
    expect(draws(listed, main).sort(byId)).toEqual(draws(plain, main).sort(byId))
    const away = eyes(() => 0.9).main
    away.position.set(0, 0, 5000)
    away.rotation.y = Math.PI
    away.updateMatrixWorld()
    draws(listed, away)
    expect(inside(listed)._multiDrawCount).toBe(0)
  })

  test('lists that only shadows read go out before the shadows, once for each change', () => {
    const { ahead, send } = desk()
    const { main } = eyes(random(3))
    const make = (mask: number, count: number) => {
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(),
        new THREE.MeshBasicMaterial(),
        4,
      )
      mesh.layers.mask = mask
      mesh.count = count
      return mesh
    }
    const shade = make(2, 4)
    const shift = new THREE.InstancedBufferAttribute(new Float32Array(4), 1)
    shade.geometry.setAttribute('treeShift', shift)
    const group = new THREE.Group().add(shade, make(1, 4), make(2, 0))
    const carried = () => Object.values(ahead.courier.geometry.attributes)
    send(main, [], [group])
    expect(carried()).toEqual([shade.instanceMatrix, shift])
    expect(ahead.courier.visible).toBe(true)
    send(main, [], [group])
    expect(carried()).toEqual([])
    expect(ahead.courier.visible).toBe(false)
    shift.needsUpdate = true
    send(main, [], [group])
    expect(carried()).toEqual([shift])
    group.visible = false
    shift.needsUpdate = true
    send(main, [], [group])
    expect(carried()).toEqual([])
  })
})

test.each(['fresh', 'arranged'] as const)(
  'a %s batch behind the view is still drawn once when it is drawn alone',
  (state) => {
    const batch = field(5).listed
    const scene = new THREE.Scene()
    scene.add(batch)
    for (let id = 0; id < 60; id++) {
      batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(0, 0, 500 + id))
      batch.setVisibleAt(id, state === 'arranged' && id === 0)
    }
    const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 400)
    camera.updateMatrixWorld()
    if (state === 'arranged') batch.arrange(camera)
    expect(draws(batch, camera)).toEqual([])
    let alone: ReturnType<typeof draws> = []
    const renderer = {
      autoClear: true,
      shadowMap: { autoUpdate: true },
      render: () => {
        alone = draws(batch, camera)
      },
    }
    drawAlone(renderer as never, scene, camera, [batch])
    expect(alone.map(({ id }) => id)).toEqual([0])
    expect(batch.perObjectFrustumCulled).toBe(true)
    batch.arrange(camera)
    expect(draws(batch, camera)).toEqual([])
  },
)
