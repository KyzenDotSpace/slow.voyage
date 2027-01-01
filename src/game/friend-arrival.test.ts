import { afterAll, beforeAll, expect, mock, spyOn, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { CarState } from '../rooms/car-frame'
import { ranked } from '../rooms/race'
import { RoomSession } from '../rooms/room-session'
import { bodyFootprint } from './car-bodies'
import type { RoadEngine } from './engine'
import { Friends } from './friends'
import { defaults, type Settings, World } from './world'

mock.module('./sound-worklet.ts?worker&url', () => ({ default: 'worklet.js' }))
const { useDrive } = await import('../useDrive')

const realLoad = GLTFLoader.prototype.load
const hadDocument = 'document' in globalThis
const ahead = 30
const step = 1 / 60

const element = () => ({
  dataset: {},
  style: { setProperty() {} },
  classList: { add() {} },
  setAttribute() {},
  toggleAttribute() {},
  append() {},
  after() {},
  remove() {},
  getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
})

beforeAll(() => {
  if (!hadDocument) Reflect.set(globalThis, 'document', { createElement: element })
})

afterAll(() => {
  GLTFLoader.prototype.load = realLoad
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

type Arrival = { bring: () => void; lose: () => void }

function lateFiles() {
  const waiting: Arrival[] = []
  GLTFLoader.prototype.load = function (url, onLoad, _progress, onError) {
    waiting.push({
      bring: () => {
        const bytes = readFileSync(url)
        this.parse(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          '',
          onLoad,
          onError,
        )
      },
      lose: () => onError?.(new Error('lost')),
    })
  }
  return waiting
}

function meeting(vehicle: Settings['vehicle']) {
  const settings: Settings = { ...defaults, vehicle: 'touring' }
  const world = new World(settings)
  const start = 2000
  const road = world.road(start)
  const physics = { x: road.x, s: start, y: road.y, yaw: road.yaw, speed: 0 }
  const skies = new Map<THREE.Object3D, THREE.Texture | null>()
  const engine = {
    ...{ world, settings, physics, software: false, disposed: false, moving: false },
    canvas: { ...element(), clientWidth: 1600, clientHeight: 900, height: 900 },
    camera: new THREE.PerspectiveCamera(),
    scene: new THREE.Scene(),
    lamps: { level: 1 },
    skids: { trace() {} },
    effects: null,
    reflect: (group: THREE.Object3D, sky: THREE.Texture | null) => void skies.set(group, sky),
    shadedPaint: () => 1,
    coveredHaze: () => 0,
    compileAside: async () => {},
    compileShadows: async () => {},
    drawInSlices: async (): Promise<unknown> => true,
  }
  let now = 0
  const friends = new Friends(engine as unknown as RoadEngine, () => now)
  friends.look(1, 'Ben', { ...defaults, vehicle }, true)
  const there = world.road(start + ahead)
  const own = bodyFootprint(settings)
  const state = (): CarState => ({
    ...{ time: now, x: there.x, s: start + ahead, y: there.y, yaw: there.yaw },
    ...{ pitch: 0, roll: 0, speed: 0, accel: 0, lateralSpeed: 0, steering: 0, yawRate: 0 },
    ...{ rpm: 0, slip: 0, flags: 0 },
  })
  const wait = async (seconds: number) => {
    for (const end = now + seconds; now < end; now += step) {
      friends.receive(1, state())
      friends.frame(step, step, 0, now)
      friends.collide({ ...physics, lateralSpeed: 0, yawRate: 0 } as never, own, step, now)
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const seen = () => {
    let parts = 0
    friends.group.traverseVisible((part) => {
      if (part instanceof THREE.Mesh && part.castShadow) parts++
    })
    return parts > 0
  }
  const stopped = () => {
    const near = world.road(start + ahead - 3)
    const body = {
      ...{ x: near.x, s: start + ahead - 3, y: near.y, yaw: near.yaw },
      ...{ speed: 0, lateralSpeed: 0, yawRate: 0 },
    }
    const before = body.s
    friends.collide(body as never, own, step, now)
    return body.s !== before
  }
  const built = async () => {
    const { cars } = friends as unknown as { cars: Map<number, { model: object | null }> }
    for (let turn = 0; turn < 2000 && !cars.get(1)?.model; turn++)
      await new Promise((resolve) => setTimeout(resolve, 10))
  }
  return { friends, state, wait, seen, stopped, built, engine, skies }
}

test.each(['touring', 'hatchback', 'supercar'] as const)(
  'a %s whose file comes 5 s late is no wall until it is seen, and one from then on',
  async (vehicle) => {
    const files = lateFiles()
    const { friends, wait, seen, stopped, built } = meeting(vehicle)
    expect(files).toHaveLength(1)
    for (let second = 0; second < 5; second++) {
      await wait(1)
      expect(seen()).toBe(false)
      expect(stopped()).toBe(false)
    }
    files[0]?.bring()
    await built()
    await wait(0.1)
    expect(seen()).toBe(true)
    expect(stopped()).toBe(true)
    friends.dispose()
  },
)

test.each(['touring', 'hatchback', 'supercar'] as const)(
  'a %s whose file is lost is shown with its own body and is a wall from then on',
  async (vehicle) => {
    const files = lateFiles()
    const { friends, wait, seen, stopped, built } = meeting(vehicle)
    await wait(1)
    expect(stopped()).toBe(false)
    files[0]?.lose()
    await built()
    await wait(0.1)
    expect(seen()).toBe(true)
    expect(stopped()).toBe(true)
    friends.dispose()
  },
)

test('a car still being built when the land changes is shown under the new sky', async () => {
  const files = lateFiles()
  const { friends, wait, built, engine, skies } = meeting('touring')
  const [before, after] = [new THREE.Texture(), new THREE.Texture()]
  engine.scene.environment = before
  let draw = () => {}
  let drawing = false
  engine.drawInSlices = () =>
    new Promise((done) => {
      drawing = true
      draw = () => done(true)
    })
  files[0]?.bring()
  for (let turn = 0; turn < 2000 && !drawing; turn++) await wait(step)
  expect(drawing).toBe(true)
  expect([...skies.values()]).toEqual([before])
  engine.scene.environment = after
  friends.relight()
  draw()
  await built()
  expect([...skies.values()]).toEqual([after])
  friends.dispose()
})

test('a car whose file neither comes nor fails never becomes an unseen wall', async () => {
  lateFiles()
  const { friends, wait, seen, stopped } = meeting('touring')
  for (let second = 0; second < 30; second++) {
    await wait(1)
    expect(seen() || stopped()).toBe(false)
  }
  friends.dispose()
})

const moments = ['the first message', 'a way back', 'a long silence'] as const

const heardAfter = (moment: (typeof moments)[number]) => {
  lateFiles()
  const { friends, state, engine } = meeting('touring')
  const now = state()
  const elsewhere = { ...now, s: now.s + 5000, speed: 20 }
  if (moment === 'a way back') {
    friends.receive(1, elsewhere)
    friends.frame(step, step, 0, now.time)
    friends.forget()
    expect(friends.standing(1)).toBeNull()
  }
  if (moment === 'a long silence') {
    friends.receive(1, { ...elsewhere, time: now.time - 10 })
    friends.frame(step, step, 0, now.time)
  }
  friends.receive(1, now)
  return { friends, engine }
}

test.each(moments)('after %s the list has the right distance before the next picture', (moment) => {
  const { friends } = heardAfter(moment)
  const before = friends.standing(1)
  friends.frame(step, step, 0, 0)
  expect(before).toEqual({ ahead, speed: 0 })
  expect(friends.standing(1)).toEqual({ ahead, speed: 0 })
  friends.dispose()
})

test('a friend in front keeps first place in the race before the next picture', () => {
  const { friends } = heardAfter('the first message')
  const runner = { time: null, out: null }
  const rows = ranked(
    [
      { ...runner, seat: 0, ahead: 0 },
      { ...runner, seat: 1, ahead: friends.standing(1)?.ahead ?? Number.NEGATIVE_INFINITY },
    ],
    [1, 0],
  )
  expect(rows.map(({ seat }) => seat)).toEqual([1, 0])
  friends.dispose()
})

class SilentSocket extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readonly readyState = SilentSocket.CONNECTING
  send() {}
  close() {}
}

test.each(moments)(
  'after %s Catch up goes to the friend before the next picture',
  async (moment) => {
    const { friends, engine } = heardAfter(moment)
    const { WebSocket, location, history } = globalThis
    Object.assign(globalThis, {
      WebSocket: SilentSocket,
      location: new URL('http://localhost/'),
      history: { replaceState() {} },
    })
    let session: RoomSession | undefined
    const standing = spyOn(RoomSession.prototype, 'standing').mockImplementation(function (
      this: RoomSession,
      seat: number,
    ) {
      session = this
      return friends.standing(seat)
    })
    try {
      let drive: ReturnType<typeof useDrive> | undefined
      renderToString(
        createElement(() => {
          drive = useDrive()
          return null
        }),
      )
      if (!drive) throw new Error('The game did not start')
      const arrivals: number[] = []
      const { physics } = engine
      drive.engine.current = {
        physics,
        travelTo: (s: number) => void arrivals.push(s),
      } as unknown as RoadEngine
      drive.room.open('Ben')
      for (let turn = 0; turn < 200 && !drive.room.standing(1); turn++) await Bun.sleep(10)
      drive.room.catchUp(1)
      drive.engine.current = null
      expect(arrivals).toHaveLength(1)
      expect(arrivals[0]).toBeGreaterThan(physics.s)
      expect(arrivals[0]).toBeLessThan(physics.s + ahead)
    } finally {
      session?.close()
      standing.mockRestore()
      Object.assign(globalThis, { WebSocket, location, history })
      friends.dispose()
    }
  },
)
