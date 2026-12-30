import PartySocket from 'partysocket'
import type { RoadEngine } from '../game/engine'
import { Friends, friendLayout } from '../game/friends'
import { LineUpGate } from '../game/line-up'
import { type Count, gridFront, RaceRun } from '../game/race-run'
import { decodeSettings } from '../game/settings'
import type { Settings } from '../game/world'
import { type CarState, readPassedFrame } from './car-frame'
import { driverKey } from './driver-name'
import { readHitFrame } from './hit-frame'
import {
  type Choices,
  edition,
  type FromRoom,
  type LineUp,
  type Player,
  type RoomRules,
  roomClosings,
  roomPath,
  sameRoad,
  type ToRoom,
  usualRules,
} from './protocol'
import {
  type Contender,
  leaderOf,
  type Race,
  type RaceLength,
  ranked,
  type Score,
  underway,
} from './race'
import { clockPace, RoomClock } from './room-clock'
import { journeyNews, waitingWords } from './room-words'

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
  twin: number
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
  twin: number
  host: boolean
  rules: RoomRules
  drivers: readonly Driver[]
  seat: number
  race: Race | null
  racing: boolean
  result: boolean
  leader: number | null
  count: Count | null
}

export interface BoardRow extends Contender {
  name: string
  twin: number
  color: string
  me: boolean
  away: boolean
}

export interface Board {
  rows: readonly BoardRow[]
  left: number | null
}

export interface RoomEvents {
  onView: (view: RoomView) => void
  onWorld: (world: Partial<Settings>) => void
  onNews: (words: string, hold: number) => void
  onEnd: (words: string) => void
  onCall: () => void
}

export interface Arrival {
  spot: number | null
}

const patience = { room: 6000, places: 1200, others: 2500, answer: 2000 } as const
export const comebacks = { pauses: [1000, 4000, 10000], calm: 60000 } as const
const newsHold = { usual: 2800, change: 6000 } as const
const resultHold = 15000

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
  private askedUntil = 0
  private there = -1
  private linked = false
  private seat = 0
  private twin = 0
  private host = 0
  private rules = usualRules
  private turn = 0
  private lineUp: LineUp | null = null
  private gate: LineUpGate | null = null
  private race: Race | null = null
  private scores: readonly Score[] = []
  private run: RaceRun | null = null
  private result = false
  private closing: ReturnType<typeof setTimeout> | undefined
  private count: Count | null = null
  private order: readonly number[] = []
  private placing: ReturnType<typeof setTimeout> | undefined
  private returning: ReturnType<typeof setTimeout> | undefined
  private left = false
  private thrown = { times: 0, at: Number.NEGATIVE_INFINITY }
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
      shouldReconnectOnClose: ({ code }) => code !== roomClosings.flooding,
    })
    this.socket.binaryType = 'arraybuffer'
    this.socket.addEventListener('open', () => {
      this.unanswered = this.askedUntil = 0
      this.say({ type: 'hello', world: this.world, name: this.name, look: this.look, edition })
    })
    this.socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') this.hear(JSON.parse(event.data))
      else this.follow(event.data)
    })
    this.socket.addEventListener('close', (event) => {
      this.linked = false
      this.gate?.release()
      this.show()
      if (this.left) return
      if (event.code === roomClosings.flooding && this.comeBack()) return
      const ending = endings[event.code]
      if (ending) this.end(ending)
    })
  }

  attach(engine: RoadEngine) {
    this.there = -1
    this.friends?.dispose()
    this.friends = new Friends(engine, (at) => this.clock.seconds(at))
    this.keepContact()
    this.friends.onFrame = (frame) => {
      if (this.there === this.turn && this.socket.readyState === WebSocket.OPEN)
        this.socket.send(frame)
    }
    this.friends.welcome([...this.players.values()].map((player) => this.dressed(player)))
    void this.drawFaces()
    this.friends.moved = this.turn > 0
    this.friends.pushes = (seat) =>
      this.race?.phase !== 'run' || (this.contends(seat) && this.contends(this.seat))
    engine.friends = this.friends
    this.engine = engine
    engine.gate = this.gate = new LineUpGate(engine, {
      clock: (at) => this.clock.seconds(at),
      asking: () => this.linked && this.unanswered > 0 && performance.now() < this.askedUntil,
      settled: () => this.linked && !this.unanswered && sameRoad(engine.settings, this.world),
      ready: (turn) => this.arrived(turn),
    })
    this.gate.take(this.turn, this.seat, this.lineUp)
    engine.canvas.ownerDocument.addEventListener('visibilitychange', this.hide)
    this.hide()
    engine.minimap.friends = this.friends.marks
    this.keepRace()
  }

  detach(engine: RoadEngine) {
    this.friends?.dispose()
    this.friends = null
    this.engine = null
    engine.canvas.ownerDocument.removeEventListener('visibilitychange', this.hide)
    this.gate?.release()
    this.gate = null
    this.endRun()
    engine.setManualOnly(false)
    engine.friends = null
    engine.gate = null
    engine.minimap.friends = []
  }

  get racing() {
    return underway(this.race)
  }

  get steers() {
    if (this.racing) return false
    return this.rules.journey === 'everyone' || this.host === this.seat
  }

  permit(changes: Partial<Settings>) {
    const allowed = { ...changes }
    if (!this.steers)
      for (const field of worldFields)
        if (field in changes && changes[field] !== this.world[field]) delete allowed[field]
    if (this.racing && this.contends(this.seat))
      for (const field of lookFields)
        if (field !== 'color' && field in changes && changes[field] !== this.look[field])
          delete allowed[field]
    return Object.keys(allowed).length === Object.keys(changes).length ? changes : allowed
  }

  rule(change: Partial<RoomRules>) {
    this.say({ type: 'rules', rules: { ...this.rules, ...change } })
  }

  remove(seat: number) {
    this.say({ type: 'remove', seat })
  }

  startRace(length: RaceLength) {
    this.say({ type: 'race', length })
  }

  stopRace() {
    this.say({ type: 'stop' })
  }

  gather() {
    this.say({ type: 'gather' })
  }

  handOver(seat: number) {
    this.say({ type: 'host', seat })
  }

  closeResult() {
    clearTimeout(this.closing)
    this.result = false
    this.keepRace()
    this.show()
  }

  board(): Board {
    const { race, racing, seat, name, twin, look } = this
    const everyone = [
      { seat, name, twin, color: look.color },
      ...[...this.players.values()].map((player) => ({
        seat: player.seat,
        name: player.name,
        twin: player.twin,
        color: this.dressed(player).look.color,
      })),
    ]
    const cars = everyone.flatMap((driver): BoardRow[] => {
      const runner = racing && race?.runners.find((other) => other.seat === driver.seat)
      const me = driver.seat === seat
      const ahead = me ? 0 : this.friends?.standing(driver.seat)?.ahead
      if (racing ? !runner : ahead === undefined) return []
      return [
        {
          ...driver,
          me,
          away: ahead === undefined,
          ahead: ahead ?? Number.NEGATIVE_INFINITY,
          time: runner ? runner.time : null,
        },
      ]
    })
    const rows = ranked(cars, this.order)
    this.order = rows.map((row) => row.seat)
    return { rows, left: racing && this.contends(seat) ? (this.run?.left ?? null) : null }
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
    const crosses = !sameRoad(world, this.world) && this.players.size > 0
    this.world = world
    if (!this.say({ type: 'world', world })) return
    this.unanswered++
    if (crosses) this.askedUntil = performance.now() + patience.answer
  }

  close() {
    this.left = true
    clearTimeout(this.placing)
    clearTimeout(this.returning)
    clearInterval(this.asking)
    clearTimeout(this.closing)
    this.arrive(null)
    this.socket.close()
  }

  private comeBack() {
    const now = performance.now()
    const times = now - this.thrown.at < comebacks.calm ? this.thrown.times : 0
    const pause = comebacks.pauses[times]
    if (pause === undefined) return false
    this.thrown = { times: times + 1, at: now }
    this.returning = setTimeout(() => this.socket.reconnect(), pause)
    return true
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
    let turn = 0
    this.asking = setInterval(() => {
      const due = ++turn % clockPace.rare === 0 && this.players.size
      if (due || this.gate?.waiting) this.ask()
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
    if (this.placing && [...this.players.values()].every(({ state }) => state)) this.settle()
  }

  private hear(message: FromRoom) {
    if (message.type === 'clock')
      return this.clock.hear(message.asked, message.room, performance.now())
    if (message.type === 'lineUp') {
      const called = message.turn !== this.turn
      this.place(message.turn, message.lineUp)
      if (!called) return
      this.events.onCall()
      const host = this.players.get(this.host)?.name
      if (!message.lineUp.grid)
        this.tellNews(host ? `${host} brings everyone together` : 'Bringing everyone to you')
      return
    }
    if (message.type === 'race') this.follows(message)
    if (message.type === 'host') {
      const handed = this.host !== this.seat && message.host === this.seat
      this.host = message.host
      if (handed) this.tellNews('You are the host now')
    }
    if (message.type === 'world') {
      const moved = message.turn !== this.turn
      this.place(message.turn, message.lineUp)
      if (message.by === this.seat) this.unanswered = Math.max(0, this.unanswered - 1)
      if (this.unanswered) return
      const changed = this.adopt(message.world)
      const player = this.players.get(message.by)
      if (player && changed.length)
        this.tellNews(
          journeyNews(player.name, changed),
          moved && message.lineUp ? newsHold.change : newsHold.usual,
        )
      if (moved && message.lineUp && message.by === this.seat)
        this.tellNews('Changing the road for everyone', newsHold.change)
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
      if (!before) this.tellNews(`${player.name} joined`)
    }
    if (message.type === 'look') {
      if (message.seat === this.seat) this.twin = message.twin
      const player = this.players.get(message.seat)
      if (!player) return this.show()
      Object.assign(player, { name: message.name, twin: message.twin, look: message.look })
      this.redress(player)
    }
    if (message.type === 'rules') {
      this.obey(message.rules)
      if (this.host !== this.seat) this.tellNews('The host changed the room')
    }
    if (message.type === 'left') {
      const player = this.players.get(message.seat)
      const hosted = this.host === this.seat
      this.host = message.host
      this.players.delete(message.seat)
      this.friends?.leave(message.seat)
      const handed = !hosted && this.host === this.seat ? '. You are the host now' : ''
      if (player) this.tellNews(`${player.name} left${handed}`)
    }
    this.show()
  }

  private tellNews(words: string, hold: number = newsHold.usual) {
    this.events.onNews(words, hold)
  }

  private place(turn: number, lineUp: LineUp | null) {
    this.lineUp = lineUp
    if (turn !== this.turn) {
      this.turn = turn
      if (this.result) this.closeResult()
      for (const player of this.players.values()) player.state = null
      this.friends?.forget()
      this.keepContact()
      this.hide()
    }
    this.gate?.take(turn, this.seat, lineUp)
  }

  private keepContact() {
    if (this.friends) this.friends.contact = this.rules.contact && this.there === this.turn
  }

  private readonly hide = () => {
    if (!this.engine?.canvas.ownerDocument.hidden) return
    if (this.there !== this.turn) this.say({ type: 'ready', turn: this.turn })
    else if (this.gate?.waiting) this.friends?.park()
  }

  private contends(seat: number) {
    return (
      this.race?.runners.some((runner) => runner.seat === seat && runner.time === null) ?? false
    )
  }

  private follows({ race, scores, off }: Extract<FromRoom, { type: 'race' }>) {
    const before = this.racing
    this.race = race
    this.scores = scores
    if (before && race?.phase === 'done') {
      this.result = true
      clearTimeout(this.closing)
      this.closing = setTimeout(() => this.closeResult(), resultHold)
    }
    if (!before && race?.phase === 'grid') this.tellNews(`A race over ${race.length} km`)
    if (off === 'stopped') this.tellNews('The host stopped the race')
    if (off === 'few') this.tellNews('The race is off, too few drivers')
    this.keepRace()
  }

  private keepRace() {
    const { engine, race } = this
    this.friends?.crown(leaderOf(this.scores))
    if (!engine) return
    const racing = this.contends(this.seat) && this.racing
    engine.setManualOnly(!this.rules.autodrive || racing)
    if (!race || !(this.racing || this.result)) return this.endRun()
    if (this.there !== this.turn) return
    if (this.run) {
      this.run.race = race
      this.run.racing = racing
      return
    }
    this.run = new RaceRun(engine, race, racing, gridFront(engine.world, race.front), {
      clock: (at) => this.clock.seconds(at),
      finish: (time) => this.say({ type: 'finish', time }),
      count: (count) => {
        this.count = count
        this.show()
      },
    })
    engine.race = this.run
  }

  private endRun() {
    this.run?.dispose()
    if (this.engine) this.engine.race = null
    this.run = null
    this.count = null
  }

  private arrived(turn: number) {
    if (this.there !== turn) this.endRun()
    this.there = turn
    this.keepContact()
    this.keepRace()
    this.say({ type: 'ready', turn })
    this.friends?.announce()
    if (this.lineUp?.start !== null) return
    setTimeout(() => {
      const { lineUp } = this
      if (this.turn !== turn || lineUp?.start !== null) return
      const late = lineUp.cars.filter((car) => !car.ready)
      const names = late.flatMap(({ seat }) => this.players.get(seat)?.name ?? [])
      if (names.length) this.tellNews(waitingWords(names), newsHold.change)
    }, patience.others)
  }

  private welcome(message: Extract<FromRoom, { type: 'welcome' }>) {
    const { seat, twin, host, world, rules, players, turn, lineUp, race, scores } = message
    this.linked = true
    this.keepTime()
    this.seat = seat
    this.twin = twin
    this.host = host
    this.obey(rules)
    this.players.clear()
    for (const player of players) this.players.set(player.seat, { ...player, state: null })
    this.friends?.welcome([...this.players.values()].map((player) => this.dressed(player)))
    void this.drawFaces()
    this.race = race ?? null
    this.scores = scores ?? []
    this.gate?.greet()
    this.run?.greet()
    this.place(turn, lineUp)
    this.adopt(world)
    if (players.length) this.placing = setTimeout(() => this.settle(), patience.places)
    else this.settle()
  }

  private settle() {
    clearTimeout(this.placing)
    this.placing = undefined
    const seen = [...this.players.values()].flatMap(({ state }) => state?.s ?? [])
    const pending = this.lineUp?.start === null ? this.lineUp.cars.map(({ s }) => s) : []
    const along = seen.length ? seen : pending
    const mine =
      this.race?.phase === 'run' && this.race.runners.find(({ seat }) => seat === this.seat)
    this.arrive({
      spot: mine
        ? mine.s
        : along.length
          ? Math.max(0, Math.min(...along) - friendLayout.gap)
          : null,
    })
  }

  private obey(rules: RoomRules) {
    this.rules = rules
    this.keepContact()
    this.keepRace()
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
    this.friends?.look(player.seat, player.name, this.dressed(player).look, player.current)
    void this.drawFaces()
  }

  private async drawFaces() {
    const { avatarFor } = await import('./avatar')
    for (const player of this.players.values())
      this.friends?.face(
        player.seat,
        avatarFor(player.name, player.twin, this.dressed(player).look.color, 'round'),
      )
  }

  private show() {
    this.events.onView({
      linked: this.linked,
      code: this.code,
      name: this.name,
      twin: this.twin,
      host: this.host === this.seat,
      rules: this.rules,
      drivers: [...this.players.values()].map((player) => ({
        seat: player.seat,
        name: player.name,
        twin: player.twin,
        color: this.dressed(player).look.color,
        host: player.seat === this.host,
      })),
      seat: this.seat,
      race: this.race,
      racing: this.racing,
      result: this.result,
      leader: leaderOf(this.scores),
      count: this.count,
    })
  }
}
