import * as THREE from 'three'
import { bodyFootprint } from '../src/game/car-bodies'
import type { RoadEngine } from '../src/game/engine'
import { type CrashCar, contactBetween } from '../src/game/friend-crash'
import type { Friends } from '../src/game/friends'
import { CarPhysics } from '../src/game/physics'
import { defaults, type Settings, World } from '../src/game/world'
import { carFlags } from '../src/rooms/car-frame'
import type { RoomSession, RoomView } from '../src/rooms/room-session'

const step = 1 / 120
const roadFields = ['landscape', 'seed', 'roadMode', 'roadWidth'] as const

export function borrowPage(site: string) {
  const plain = () => ({
    style: { setProperty() {} },
    dataset: {},
    setAttribute() {},
    toggleAttribute() {},
    append() {},
    remove() {},
  })
  const { WebSocket: Plain, location, document } = globalThis
  class FromSite extends Plain {
    constructor(url: string | URL, protocols?: string | string[]) {
      const given = typeof protocols === 'string' || Array.isArray(protocols)
      super(url, { headers: { origin: site }, ...(given && { protocols }) } as never)
    }
  }
  Object.assign(globalThis, {
    WebSocket: FromSite,
    location: new URL(site),
    document: {
      createElement(tag: string) {
        if (tag === 'canvas') throw new Error('No pictures here')
        return plain()
      },
    },
  })
  return () => Object.assign(globalThis, { WebSocket: Plain, location, document })
}

interface Gated {
  gate?: { open(seconds: number): number } | null
}

export class Page {
  settings: Settings
  physics: CarPhysics
  session: RoomSession | null = null
  view: RoomView | null = null
  drawn = true
  opened = 0
  hits = 0
  rebuilds = 0
  lane = 0
  pace = 20
  panel = false
  readonly document = Object.assign(new EventTarget(), { hidden: false })
  private overslept = false
  readonly news: string[] = []
  readonly endings: string[] = []
  private last = performance.now()
  private spare = 0
  private rebuilding: ReturnType<typeof setTimeout> | undefined
  private drawing: ReturnType<typeof setTimeout> | undefined
  readonly engine: RoadEngine & Gated

  constructor(
    readonly name: string,
    settings: Partial<Settings>,
    readonly slowness: number,
    s: number,
    lane: number,
  ) {
    this.settings = { ...defaults, traffic: 'off', ...settings }
    const world = new World({ ...this.settings })
    this.physics = new CarPhysics(world, s)
    this.lane = lane
    this.physics.reset(s, lane)
    const page = this
    this.engine = {
      world,
      physics: this.physics,
      software: true,
      disposed: false,
      started: true,
      rendered: true,
      paused: false,
      get moving() {
        return !page.panel
      },
      friends: null,
      gate: null,
      lamps: { level: 0 },
      camera: new THREE.PerspectiveCamera(),
      canvas: {
        ownerDocument: this.document,
        after() {},
        clientWidth: 800,
        clientHeight: 600,
        height: 600,
      },
      scene: new THREE.Scene(),
      minimap: { friends: [] },
      skids: { trace() {} },
      reflect() {},
      shadedPaint: () => 1,
      coveredHaze: () => 0,
      crossfade: { capture() {} },
      workshop: { active: false },
      setManualOnly() {},
      get settings() {
        return world.settings
      },
      get roadDrawn() {
        return page.drawn
      },
      travelTo: (s: number, offset = this.physics.drivingOffset) => this.physics.reset(s, offset),
    } as unknown as RoadEngine & Gated
  }

  get world() {
    return this.engine.world
  }

  get friends() {
    return this.engine.friends as Friends | null
  }

  apply(changes: Partial<Settings>) {
    const next = { ...this.settings, ...changes }
    this.settings = next
    this.session?.share(next)
    if (roadFields.every((field) => this.world.settings[field] === next[field])) {
      this.world.settings = { ...next }
      return
    }
    clearTimeout(this.rebuilding)
    clearTimeout(this.drawing)
    this.rebuilding = setTimeout(() => {
      if (this.document.hidden) {
        this.overslept = true
        return
      }
      const { speed, s, drivingOffset } = this.physics
      this.world.settings = { ...this.settings }
      this.physics.reset(s, drivingOffset)
      this.physics.speed = speed
      this.rebuilds++
      this.drawn = false
      this.drawing = setTimeout(() => {
        this.drawn = true
      }, this.slowness)
    }, 0)
  }

  hide(hidden: boolean) {
    this.document.hidden = hidden
    this.document.dispatchEvent(new Event('visibilitychange'))
    if (hidden || !this.overslept) return
    this.overslept = false
    this.apply({})
  }

  get truth(): CrashCar {
    const { x, s, yaw, speed, lateralSpeed, yawRate } = this.physics
    const { front, rear, halfWidth } = bodyFootprint(this.settings)
    const centre = (front - rear) / 2
    return {
      x: x - Math.sin(yaw) * centre,
      along: s + Math.cos(yaw) * centre,
      yaw,
      speed,
      lateralSpeed,
      yawRate,
      halfLength: (front + rear) / 2,
      halfWidth,
    }
  }

  get road() {
    return roadFields.map((field) => this.world.settings[field]).join('/')
  }

  inside(other: Page) {
    return this.road === other.road && contactBetween(this.truth, other.truth) !== null
  }

  touches(other: Page) {
    const seat = this.view?.drivers.find(({ name }) => name === other.name)?.seat
    const cars = Reflect.get(this.friends ?? {}, 'cars') as Map<number, { solid: boolean }>
    return seat !== undefined && cars.get(seat)?.solid === true
  }

  tick() {
    if (this.document.hidden) return
    const now = performance.now()
    const elapsed = Math.min(0.25, (now - this.last) / 1000)
    this.last = now
    const free = Math.min(elapsed, this.engine.gate?.open(now / 1000) ?? elapsed)
    if (!this.panel) this.spare += Math.max(0, free)
    const { physics, settings } = this
    while (this.spare >= step) {
      this.spare -= step
      physics.update(step, physics.autoInput(this.pace, this.lane), settings)
      const before = physics.hits
      this.friends?.collide(physics, bodyFootprint(settings), step, now / 1000)
      this.hits += physics.hits - before
    }
    this.friends?.frame(elapsed, elapsed, this.panel ? carFlags.held : 0, now / 1000, this.spare)
  }
}
