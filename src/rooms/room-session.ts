import PartySocket from 'partysocket'
import type { RoadEngine } from '../game/engine'
import { Friends, friendLayout } from '../game/friends'
import { decodeSettings } from '../game/settings'
import type { Settings } from '../game/world'
import { type CarState, readPassedFrame } from './car-frame'
import { driverKey } from './driver-name'
import { readHitFrame } from './hit-frame'
import {
  type Choices,
  type FromRoom,
  type Player,
  type RoomRules,
  roomClosings,
  roomPath,
  type ToRoom,
  usualRules,
} from './protocol'
import { clockPace, RoomClock } from './room-clock'
import { journeyNews } from './room-words'

const worldFields = [
  'landscape',
  'seed',
  'roadMode',
  'roadWidth',
  'season',
  'daylight',
  'weather',
  'roadWear',
  'rocks',
] as const satisfies readonly (keyof Settings)[]
const lookFields = [
  'vehicle',
  'supercarModel',
  'bike',
  'bikeExhaust',
  'wheelStyle',
  'rimFinish',
  'engine',
  'engineView',
  'engineCar',
  'color',
  'rightHandDrive',
] as const satisfies readonly (keyof Settings)[]

function pick<K extends keyof Settings>(settings: Settings, fields: readonly K[]) {
  return Object.fromEntries(fields.map((field) => [field, settings[field]])) as Pick<Settings, K>
}

const same = (one: object, other: object) => JSON.stringify(one) === JSON.stringify(other)

export interface Driver {
  seat: number
  name: string
  color: string
  host: boolean
}

interface Friend extends Player {
  state: CarState | null
}

export interface RoomView {
  linked: boolean
  code: string
  name: string
  host: boolean
  rules: RoomRules
  drivers: readonly Driver[]
}

export interface RoomEvents {
  onView: (view: RoomView) => void
  onWorld: (world: Partial<Settings>) => void
  onNews: (words: string) => void
  onEnd: (words: string) => void
}

export interface Arrival {
  spot: number | null
}

const patience = { room: 6000, places: 1200 } as const

const endings: Partial<Record<number, string>> = {
  [roomClosings.full]: 'This room is full',
  [roomClosings.flooding]: 'The room closed the link',
  [roomClosings.removed]: 'The host removed you from the room',
  [roomClosings.closed]: 'This room takes no new drivers',
  [roomClosings.moved]: 'This drive moved to another tab',
}

export class RoomSession {
  readonly solo: Partial<Settings>
  readonly arrival: Promise<Arrival | null>
  private readonly socket: PartySocket
  private readonly players = new Map<number, Friend>()
  private readonly clock = new RoomClock()
  private asking: ReturnType<typeof setInterval> | undefined
  private friends: Friends | null = null
  private engine: RoadEngine | null = null
  private world: Pick<Settings, (typeof worldFields)[number]>
  private look: Pick<Settings, (typeof lookFields)[number]>
  private unanswered = 0
  private linked = false
  private seat = 0
  private host = 0
  private rules = usualRules
  private placing: ReturnType<typeof setTimeout> | undefined
  private arrive: (arrival: Arrival | null) => void = () => {}

  constructor(
    readonly code: string,
    private name: string,
    private settings: Settings,
    private readonly events: RoomEvents,
  ) {
    this.solo = pick(settings, [...worldFields, 'traffic'])
    this.world = pick(settings, worldFields)
    this.look = pick(settings, lookFields)
    this.arrival = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), patience.room)
      this.arrive = (arrival) => {
        clearTimeout(timer)
        resolve(arrival)
      }
    })
    this.socket = new PartySocket({
      host: location.host,
      prefix: roomPath.prefix,
      party: roomPath.party,
      room: code,
      id: driverKey(code),
      maxEnqueuedMessages: 0,
    })
    this.socket.binaryType = 'arraybuffer'
    this.socket.addEventListener('open', () => {
      this.unanswered = 0
      this.say({ type: 'hello', world: this.world, name: this.name, look: this.look })
    })
    this.socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') this.hear(JSON.parse(event.data))
      else this.follow(event.data)
    })
    this.socket.addEventListener('close', (event) => {
      this.linked = false
      this.show()
      const ending = endings[event.code]
      if (ending) this.end(ending)
    })
  }

  attach(engine: RoadEngine) {
    this.friends?.dispose()
    this.friends = new Friends(engine, (at) => this.clock.seconds(at))
    this.friends.contact = this.rules.contact
    this.friends.onFrame = (frame) => {
      if (this.socket.readyState === WebSocket.OPEN) this.socket.send(frame)
    }
    this.friends.welcome([...this.players.values()].map((player) => this.dressed(player)))
    engine.friends = this.friends
    this.engine = engine
    engine.setManualOnly(!this.rules.autodrive)
    engine.minimap.friends = this.friends.marks
  }

  detach(engine: RoadEngine) {
    this.friends?.dispose()
    this.friends = null
    this.engine = null
    engine.setManualOnly(false)
    engine.friends = null
    engine.minimap.friends = []
  }

  get steers() {
    return this.rules.journey === 'everyone' || this.host === this.seat
  }

  permit(changes: Partial<Settings>) {
    if (this.steers) return changes
    const allowed = { ...changes }
    for (const field of worldFields)
      if (field in changes && changes[field] !== this.world[field]) delete allowed[field]
    return Object.keys(allowed).length === Object.keys(changes).length ? changes : allowed
  }

  rule(change: Partial<RoomRules>) {
    this.say({ type: 'rules', rules: { ...this.rules, ...change } })
  }

  remove(seat: number) {
    this.say({ type: 'remove', seat })
  }

  standing(seat: number) {
    return this.friends?.standing(seat) ?? null
  }

  rename(name: string) {
    this.name = name
    this.say({ type: 'look', name, look: this.look })
    this.show()
  }

  share(settings: Settings) {
    this.settings = settings
    const look = pick(settings, lookFields)
    if (!same(look, this.look)) {
      this.look = look
      this.say({ type: 'look', name: this.name, look })
      this.show()
    }
    const world = pick(settings, worldFields)
    if (same(world, this.world)) return
    this.world = world
    if (this.say({ type: 'world', world })) this.unanswered++
  }

  close() {
    clearTimeout(this.placing)
    clearInterval(this.asking)
    this.arrive(null)
    this.socket.close()
  }

  private end(words: string) {
    this.close()
    this.events.onEnd(words)
  }

  private say(message: ToRoom) {
    if (this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  private ask() {
    this.say({ type: 'clock', asked: performance.now() })
  }

  private keepTime() {
    clearInterval(this.asking)
    for (let turn = 0; turn < clockPace.burst; turn++)
      setTimeout(() => this.ask(), turn * clockPace.gap)
    this.asking = setInterval(() => {
      if (this.players.size) this.ask()
    }, clockPace.every)
  }

  private follow(data: ArrayBuffer) {
    const hit = readHitFrame(data)
    if (hit) return this.friends?.feel(hit.seat, hit.shock)
    const passed = readPassedFrame(data)
    const player = passed && this.players.get(passed.seat)
    if (!player) return
    player.state = passed.state
    this.friends?.receive(passed.seat, passed.state)
    if (this.placing && [...this.players.values()].every(({ state }) => state)) this.place()
  }

  private hear(message: FromRoom) {
    if (message.type === 'clock')
      return this.clock.hear(message.asked, message.room, performance.now())
    if (message.type === 'world') {
      if (message.by === this.seat) this.unanswered = Math.max(0, this.unanswered - 1)
      if (this.unanswered) return
      const changed = this.adopt(message.world)
      const player = this.players.get(message.by)
      if (player && changed.length) this.events.onNews(journeyNews(player.name, changed))
      return
    }
    if (message.type === 'welcome') this.welcome(message)
    if (message.type === 'joined') {
      const { player } = message
      const before = this.players.get(player.seat)
      this.host = message.host
      this.players.set(player.seat, { ...player, state: before?.state ?? null })
      this.redress(player)
      this.friends?.announce()
      if (!before) this.events.onNews(`${player.name} joined`)
    }
    if (message.type === 'look') {
      const player = this.players.get(message.seat)
      if (!player) return
      Object.assign(player, { name: message.name, look: message.look })
      this.redress(player)
    }
    if (message.type === 'rules') {
      this.obey(message.rules)
      if (this.host !== this.seat) this.events.onNews('The host changed the room')
    }
    if (message.type === 'left') {
      const player = this.players.get(message.seat)
      const hosted = this.host === this.seat
      this.host = message.host
      this.players.delete(message.seat)
      this.friends?.leave(message.seat)
      const handed = !hosted && this.host === this.seat ? '. You are the host now' : ''
      if (player) this.events.onNews(`${player.name} left${handed}`)
    }
    this.show()
  }

  private welcome({ seat, host, world, rules, players }: Extract<FromRoom, { type: 'welcome' }>) {
    this.linked = true
    this.keepTime()
    this.seat = seat
    this.host = host
    this.obey(rules)
    this.players.clear()
    for (const player of players) this.players.set(player.seat, { ...player, state: null })
    this.friends?.welcome([...this.players.values()].map((player) => this.dressed(player)))
    this.adopt(world)
    if (players.length) this.placing = setTimeout(() => this.place(), patience.places)
    else this.place()
  }

  private place() {
    clearTimeout(this.placing)
    this.placing = undefined
    const along = [...this.players.values()].flatMap(({ state }) => state?.s ?? [])
    this.arrive({
      spot: along.length ? Math.max(0, Math.min(...along) - friendLayout.gap) : null,
    })
  }

  private obey(rules: RoomRules) {
    this.rules = rules
    if (this.friends) this.friends.contact = rules.contact
    this.engine?.setManualOnly(!rules.autodrive)
  }

  private adopt(choices: Choices) {
    const world = pick(decodeSettings({ ...this.settings, ...choices }), worldFields)
    const changed = worldFields.filter((field) => world[field] !== this.world[field])
    if (!changed.length) return changed
    this.world = world
    this.events.onWorld(world)
    return changed
  }

  private dressed<P extends Player>(player: P) {
    const { quality } = this.settings
    return { ...player, look: { ...decodeSettings(player.look), quality } }
  }

  private redress(player: Player) {
    this.friends?.look(player.seat, player.name, this.dressed(player).look)
  }

  private show() {
    this.events.onView({
      linked: this.linked,
      code: this.code,
      name: this.name,
      host: this.host === this.seat,
      rules: this.rules,
      drivers: [...this.players.values()].map((player) => ({
        seat: player.seat,
        name: player.name,
        color: this.dressed(player).look.color,
        host: player.seat === this.host,
      })),
    })
  }
}
