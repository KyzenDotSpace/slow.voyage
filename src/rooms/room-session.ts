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
  editions,
  type FromRoom,
  type LineUp,
  type Player,
  type RoomRules,
  reaches,
  roomClosings,
  roomPath,
  sameRoad,
  type ToRoom,
  usualRules,
} from './protocol'
import {
  type Contender,
  inTheRunning,
  leaderOf,
  type Race,
  type RacePlan,
  raceTimes,
  ranked,
  type Score,
  underway,
} from './race'
import { clockPace, RoomClock } from './room-clock'
import { RoomReturns, returnTimes } from './room-returns'
import {
  aloneEnding,
  journeyNews,
  offlineWords,
  raceNews,
  returnWords,
  waitingWords,
} from './room-words'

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
const carFields = [
  'vehicle',
  'supercarModel',
  'bike',
  'bikeExhaust',
  'wheelStyle',
  'rimFinish',
  'engine',
  'engineCar',
] as const satisfies readonly (typeof lookFields)[number][]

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
  alone: boolean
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
  front: number | null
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
  timeLeft: number | null
  alone: boolean
}

export interface RoomEvents {
  onView: (view: RoomView) => void
  onWorld: (world: Partial<Settings>) => void
  onCar: (car: Partial<Settings>) => void
  onNews: (words: string, hold: number) => void
  onEnd: (words: string) => void
  onCall: () => void
}

export interface Arrival {
  spot: number | null
}

const patience = { room: 6000, places: 1200, first: 5000, others: 2500, answer: 2000 } as const
const strayFor = { first: 12000, each: 3000 } as const
export const comebacks = { pauses: [1000, 4000, 10000], calm: 60000 } as const
const newsHold = { usual: 2800, race: 4500, change: 6000, offline: 6000 } as const
const resultHold = 15000
const linkWatch = { quiet: 2000, lost: 3000, hold: 2500, dead: 8000, alone: 300 } as const

const endings: Partial<Record<number, string>> = {
  [roomClosings.full]: 'This room is full',
  [roomClosings.flooding]: 'The room closed the link',
  [roomClosings.removed]: 'The host removed you from the room',
  [roomClosings.closed]: 'This room takes no new drivers',
  [roomClosings.moved]: 'This drive moved to another tab',
}

export class RoomSession {
  solo: Partial<Settings>
  own: Partial<Settings> | null = null
  readonly arrival: Promise<Arrival | null>
  private readonly socket: PartySocket
  private readonly returns: RoomReturns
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
  private placed = false
  private waited = false
  private astray = false
  private strayUntil = 0
  private readonly ahead = new Set<number>()
  private answered = () => {}
  private known = false
  private offline = false
  private offlineIn: ReturnType<typeof setTimeout> | undefined
  private untold: string | null = null
  private raced: { start: number; time: number | null } | null = null
  private late: Choices | null = null
  private spot: number | null = null
  private probing = false
  private spared = false
  private left = false
  private heardAt = 0
  private quietSince: number | null = null
  private lost = false
  private thrown = { times: 0, at: Number.NEGATIVE_INFINITY }
  private arrive: (arrival: Arrival | null) => void = () => {}

  constructor(
    readonly code: string,
    private name: string,
    private settings: Settings,
    private readonly events: RoomEvents,
    private readonly mine = false,
  ) {
    this.solo = pick(settings, [...worldFields, 'traffic'])
    this.world = pick(settings, worldFields)
    this.look = pick(settings, lookFields)
    this.arrival = new Promise((resolve) => {
      const timer = setTimeout(() => this.goOffline(), patience.room)
      this.answered = () => clearTimeout(timer)
      this.arrive = (arrival) => {
        clearTimeout(timer)
        resolve(arrival)
      }
    })
    this.returns = new RoomReturns({
      again: () => this.socket.reconnect(),
      silent: () => this.socket.close(roomClosings.quiet),
      hidden: () => this.hidden,
    })
    this.socket = new PartySocket({
      host: location.host,
      prefix: roomPath.prefix,
      party: roomPath.party,
      room: code,
      id: driverKey(code),
      maxEnqueuedMessages: 0,
      maxRetries: 0,
      connectionTimeout: returnTimes.connect,
    })
    this.socket.binaryType = 'arraybuffer'
    this.socket.addEventListener('open', () => {
      this.unanswered = this.askedUntil = 0
      this.returns.opened()
      this.say({
        type: 'hello',
        world: this.world,
        name: this.name,
        look: this.look,
        edition,
        rules: this.known ? this.rules : undefined,
      })
    })
    this.socket.addEventListener('message', (event) => {
      this.heardAgain()
      if (typeof event.data === 'string') this.hear(JSON.parse(event.data))
      else this.follow(event.data)
    })
    this.socket.addEventListener('close', ({ code }) => {
      this.returns.closed()
      this.unlink()
      if (this.left) return
      if (code === roomClosings.flooding && this.comeBack()) return
      const ending = endings[code]
      if (ending) return this.end(ending)
      if (code === roomClosings.refused) this.goOffline()
      else if (this.known && !this.offline)
        this.offlineIn ??= setTimeout(() => this.goOffline(), returnTimes.soonFor)
      this.returns.plan(code)
    })
  }

  private get hidden() {
    return (this.engine?.canvas.ownerDocument ?? document).hidden
  }

  private unlink() {
    if (this.late) clearTimeout(this.placing)
    this.late = null
    if (!this.linked) return
    this.linked = false
    this.gate?.release()
    this.show()
  }

  private goOffline() {
    this.stopWaiting()
    if (this.offline || this.left) return
    this.offline = true
    this.lost = false
    this.arrive(null)
    const { racing, run, race } = this
    let ending: string | undefined
    if (racing && race && !this.racesAlone) {
      ending = aloneEnding(run?.own ?? null)
      this.leaveRace(race, run?.own ?? null)
    }
    for (const player of this.players.values()) player.state = null
    this.friends?.forget()
    this.keepCar()
    this.keepRace()
    this.show()
    const words = offlineWords(ending)
    if (this.hidden) this.untold = words
    else this.tellNews(words, newsHold.offline)
  }

  private lookAgain() {
    this.returns.hurry()
    if (this.untold) this.tellNews(this.untold, newsHold.offline)
    this.untold = null
  }

  private stopWaiting() {
    clearTimeout(this.offlineIn)
    this.offlineIn = undefined
  }

  private get racesAlone() {
    const { race, run } = this
    return (
      race?.phase === 'run' &&
      race.goal !== 'knockout' &&
      this.contends(this.seat) &&
      run !== null &&
      run.own === null
    )
  }

  private leaveRace(race: Race, time: number | null) {
    if (race.start === null) this.race = null
    else this.raced = { start: race.start, time }
  }

  private finishAlone(time: number | null) {
    const { race, run, engine } = this
    if (!race || !this.racing) return
    const driven =
      race.goal === 'farthest' && engine && run ? Math.max(0, engine.physics.s - run.front) : null
    this.leaveRace(race, time)
    this.show()
    this.tellNews(aloneEnding(time, driven, this.settings.units), newsHold.race)
    clearTimeout(this.closing)
    this.closing = setTimeout(() => {
      this.keepCar()
      this.keepRace()
      this.show()
    }, newsHold.race)
  }

  private watchRace() {
    const { race, run } = this
    if (!this.offline || !this.racing || !race || race.start === null) return
    const now = this.clock.seconds(performance.now())
    const most =
      typeof race.goal === 'number' ? raceTimes.wait + race.goal * raceTimes.perKilometre : null
    if (run?.timeLeft === 0 || (most !== null && now !== null && now - race.start > most))
      this.finishAlone(null)
  }

  private get apart() {
    return !this.linked || this.lost
  }

  attach(engine: RoadEngine) {
    this.there = -1
    this.friends?.dispose()
    this.friends = new Friends(engine, (at) => this.clock.seconds(at))
    this.keepContact()
    this.friends.onFrame = (frame) => {
      if (this.there !== this.turn || this.strays() || this.socket.readyState !== WebSocket.OPEN)
        return false
      this.socket.send(frame)
      return true
    }
    this.keepPace()
    this.friends.welcome([...this.players.values()].map((player) => this.dressed(player)))
    void this.drawFaces()
    this.friends.moved = this.turn > 0
    this.friends.hosts = () => this.host === this.seat
    this.friends.pushes = (seat) =>
      this.race?.phase !== 'run' || (this.contends(seat) && this.contends(this.seat))
    engine.friends = this.friends
    this.engine = engine
    engine.gate = this.gate = new LineUpGate(engine, {
      clock: (at) => this.clock.seconds(at),
      asking: () => this.linked && this.unanswered > 0 && performance.now() < this.askedUntil,
      settled: () =>
        this.linked &&
        !this.unanswered &&
        !this.late &&
        sameRoad(engine.settings, this.world) &&
        this.raceCarReady(engine.settings),
      ready: (turn) => this.arrived(turn),
    })
    this.gate.take(this.turn, this.seat, this.lineUp)
    engine.canvas.ownerDocument.addEventListener('visibilitychange', this.hide)
    this.hide()
    engine.minimap.friends = this.friends.marks
    this.keepRace()
    if (this.spot !== null) this.gate.fetch(this.spot)
    this.spot = null
    this.fetch()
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
    const { race, raced } = this
    return underway(race) && (raced === null || race?.start !== raced.start)
  }

  leaves(changes: Partial<Settings>) {
    if (!this.offline || this.racing || (this.mine && !this.known)) return false
    return !sameRoad({ ...this.settings, ...changes }, this.settings)
  }

  get steers() {
    if (this.racing) return false
    if (this.offline) return true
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

  startRace(plan: RacePlan) {
    this.say({ type: 'race', plan })
  }

  raceAgain() {
    this.say({ type: 'again' })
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

  private holdResult(race: Race) {
    const goesOn = () => race.race < race.races && this.players.size > 0 && !this.offline
    this.closing = setTimeout(
      () => (goesOn() ? this.holdResult(race) : this.closeResult()),
      resultHold,
    )
  }

  closeResult() {
    clearTimeout(this.closing)
    this.result = false
    this.keepCar()
    this.keepRace()
    this.show()
  }

  board(): Board {
    const { race, racing, seat, name, twin, look, apart } = this
    const everyone = [
      { seat, name, twin, color: look.color },
      ...(apart ? [] : [...this.players.values()]).map((player) => ({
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
          time: runner ? (runner.time ?? (apart && me ? (this.run?.own ?? null) : null)) : null,
          out: runner ? runner.out : null,
        },
      ]
    })
    const rows = ranked(cars, this.order)
    this.order = rows.map((row) => row.seat)
    const run = racing && this.contends(seat) ? this.run : null
    return {
      rows,
      left: run?.left ?? null,
      timeLeft: run?.timeLeft ?? null,
      alone: racing && apart,
    }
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
    if (!this.known) this.solo = pick(settings, [...worldFields, 'traffic'])
    const look = pick(settings, lookFields)
    if (!same(look, this.look)) {
      this.look = look
      this.say({ type: 'look', name: this.name, look })
      this.show()
    }
    const world = pick(settings, worldFields)
    if (this.late || same(world, this.world)) return
    const crosses = !sameRoad(world, this.world) && this.players.size > 0
    if (!sameRoad(world, this.world)) this.astray = false
    this.world = world
    if (!this.say({ type: 'world', world })) return
    this.unanswered++
    if (crosses) this.askedUntil = performance.now() + patience.answer
  }

  close() {
    this.left = true
    clearTimeout(this.placing)
    this.stopWaiting()
    clearInterval(this.asking)
    clearTimeout(this.closing)
    this.arrive(null)
    this.returns.end()
    this.socket.close()
  }

  private comeBack() {
    const now = performance.now()
    const times = now - this.thrown.at < comebacks.calm ? this.thrown.times : 0
    const pause = comebacks.pauses[times]
    if (pause === undefined) return false
    this.thrown = { times: times + 1, at: now }
    this.returns.returnIn(pause)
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
    let young: number = clockPace.young
    this.asking = setInterval(() => {
      const company = this.players.size > 0
      const due = ++turn % (company ? clockPace.rare : linkWatch.alone) === 0
      const drives = company && this.there === this.turn
      const soon = drives && young > 0 && --young % clockPace.soon === 0
      this.probing ||= due
      this.watchRace()
      if (this.spared) this.keepRace()
      if (this.watchLink() || due || soon || this.gate?.waiting) this.ask()
    }, clockPace.every)
  }

  private watchLink() {
    const now = performance.now()
    if (this.offline || now - this.heardAt < linkWatch.quiet) return false
    if (!this.players.size && !this.probing) return false
    this.quietSince ??= now
    if (this.linked && now - this.quietSince > linkWatch.dead) this.socket.close(roomClosings.quiet)
    if (!this.players.size || now - this.quietSince < linkWatch.lost) return true
    this.lost = true
    this.tellNews('Connection lost, reconnecting', linkWatch.hold)
    return true
  }

  private heardAgain() {
    this.heardAt = performance.now()
    this.quietSince = null
    this.probing = false
    if (!this.lost) return
    this.lost = false
    this.tellNews('Connection is back')
  }

  private follow(data: ArrayBuffer) {
    const hit = readHitFrame(data)
    if (hit) return this.friends?.feel(hit.seat, hit.shock)
    const passed = readPassedFrame(data)
    const player = passed && this.players.get(passed.seat)
    if (!player) return
    player.state = passed.state
    if (!this.late && !this.gate?.fetching) this.friends?.receive(passed.seat, passed.state)
    if (this.placing && (this.waited || this.leaders.every(({ state }) => state))) this.settle()
    this.fetch()
  }

  private hear(message: FromRoom) {
    if (message.type === 'clock')
      return this.clock.hear(message.asked, message.room, performance.now())
    if (message.type === 'lineUp') {
      const called = message.turn !== this.turn
      this.place(message.turn, message.lineUp)
      if (!called) return
      if (!message.lineUp.grid) this.keepCar()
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
      if (this.late) {
        this.late = message.world
        return
      }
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
      this.keepPace()
      this.friends?.tell()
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
      this.keepPace()
      this.ahead.delete(message.seat)
      if (this.placing && !this.ahead.size) this.settle()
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
      clearTimeout(this.closing)
      this.result = false
      if (lineUp?.cars.some(({ seat }) => seat === this.seat)) this.astray = false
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
    if (!this.engine?.canvas.ownerDocument.hidden) return this.lookAgain()
    if (this.there !== this.turn) this.say({ type: 'ready', turn: this.turn })
    else if (this.gate?.waiting) this.friends?.park()
  }

  private keepPace() {
    const everyone = [...this.players.values()]
    this.friends?.trust(everyone.every(({ edition }) => reaches(edition, editions.guesses)))
  }

  private contends(seat: number) {
    return (
      this.race?.runners.some((runner) => runner.seat === seat && inTheRunning(runner)) ?? false
    )
  }

  private follows({ race, scores, off }: Extract<FromRoom, { type: 'race' }>) {
    const before = underway(this.race)
    if (race && this.race && race.phase !== 'grid') this.tellOuts(this.race, race)
    const called = this.race?.phase === 'grid' ? this.race : null
    this.race = race
    this.scores = scores
    if (before && race?.phase === 'done') {
      this.result = true
      clearTimeout(this.closing)
      this.holdResult(race)
    }
    if (!before && race?.phase === 'grid') this.tellNews(raceNews(race), newsHold.race)
    if (called && race?.phase === 'run' && raceNews(called) !== raceNews(race))
      this.tellNews(raceNews(race), newsHold.race)
    if (off === 'stopped') this.tellNews('The host stopped the race')
    if (off === 'few') this.tellNews('The race is off, too few drivers')
    if (!this.result) this.keepCar()
    this.keepRace()
  }

  private tellOuts(before: Race, race: Race) {
    const out = race.runners.filter(
      (runner) =>
        runner.out !== null && before.runners.some(({ seat, out }) => seat === runner.seat && !out),
    )
    for (const { seat, name } of out)
      this.tellNews(seat === this.seat ? 'You are out' : `${name} is out`)
  }

  private get raceCar() {
    const { race } = this
    if (!race?.car || !this.racing) return null
    if (!race.runners.some(({ seat }) => seat === this.seat)) return null
    return pick(decodeSettings({ ...this.settings, ...race.car }), carFields)
  }

  private raceCarReady(settings: Settings) {
    if (this.lineUp?.grid && this.lineUp.start === null && !this.racing) return false
    const car = this.raceCar
    return !car || same(pick(settings, carFields), car)
  }

  private keepCar() {
    const car = this.raceCar
    if (car) {
      if (!this.own) {
        this.own = pick(this.settings, carFields)
        this.solo = { ...this.solo, ...this.own }
      }
      if (!same(pick(this.settings, carFields), car)) this.events.onCar(car)
      return
    }
    const { own } = this
    if (!own) return
    this.own = null
    this.solo = pick({ ...this.settings, ...this.solo }, [...worldFields, 'traffic'])
    this.events.onCar(own)
  }

  private keepRace() {
    const { engine, race } = this
    this.friends?.crown(leaderOf(this.scores))
    if (!engine) return
    const racing = this.contends(this.seat) && this.racing
    this.spared &&= engine.assistance !== 'off' && !underway(race)
    engine.setManualOnly((!this.rules.autodrive && !this.offline && !this.spared) || racing)
    if (!race || !(this.racing || this.result)) return this.endRun()
    if (this.there !== this.turn) return
    if (this.run) {
      this.run.race = race
      this.run.racing = racing
      return
    }
    this.run = new RaceRun(engine, race, racing, gridFront(engine.world, race.front), {
      clock: (at) => this.clock.seconds(at),
      finish: (time) => {
        if (this.offline) this.finishAlone(time)
        else this.say({ type: 'finish', time })
      },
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
    const shared = this.shared(world)
    const late = this.offline && (!this.placed || !sameRoad(shared, this.world))
    this.returns.greeted()
    this.stopWaiting()
    this.linked = this.known = true
    this.untold = null
    this.keepTime()
    this.seat = seat
    this.twin = twin
    this.host = host
    this.obey(rules)
    this.players.clear()
    for (const player of players) this.players.set(player.seat, { ...player, state: null })
    this.keepPace()
    this.friends?.welcome([...this.players.values()].map((player) => this.dressed(player)))
    void this.drawFaces()
    this.race = race ?? null
    this.scores = scores ?? []
    this.keepCar()
    this.gate?.greet()
    this.run?.greet()
    this.place(turn, lineUp)
    if (race?.phase === 'run' && race.start === this.raced?.start && this.raced.time !== null)
      this.say({ type: 'finish', time: this.raced.time })
    this.answered()
    clearTimeout(this.placing)
    if (late) {
      this.late = world
      this.there = -1
      this.placed = false
      this.ahead.clear()
    } else {
      this.adopt(world)
      this.comeOnline(false)
    }
    if (!this.placed) for (const { seat } of players) this.ahead.add(seat)
    if (!this.ahead.size) return this.settle()
    this.placing = setTimeout(() => {
      if (this.placed || this.along.length) this.settle()
      else {
        this.waited = true
        this.placing = setTimeout(() => this.settle(), patience.first - patience.places)
      }
    }, patience.places)
  }

  private get leaders() {
    return [...this.players.values()].filter(({ seat }) => this.ahead.has(seat))
  }

  private get along() {
    const seen = this.leaders.flatMap(({ state }) => state?.s ?? [])
    if (seen.length) return seen
    return this.lineUp?.start === null ? this.lineUp.cars.map(({ s }) => s) : []
  }

  private get behind() {
    const { along, leaders } = this
    const silent = leaders.filter(({ state }) => !state).length
    const gaps = silent < leaders.length ? silent + 1 : 1
    return along.length ? Math.min(...along) - gaps * friendLayout.gap : null
  }

  private fetch() {
    const { engine } = this
    if (!engine || !this.strays()) return
    const { behind } = this
    if (behind === null) return
    this.astray = false
    const busy = this.racing || this.gate?.waiting || engine.workshop.active
    if (!busy) engine.travelTo(behind)
    this.friends?.announce()
  }

  private strays() {
    this.astray &&=
      !this.engine?.driven && this.ahead.size > 0 && performance.now() < this.strayUntil
    return this.astray
  }

  private settle() {
    clearTimeout(this.placing)
    this.placing = undefined
    const mine =
      this.race?.phase === 'run' && this.race.runners.find(({ seat }) => seat === this.seat)
    const spot = mine ? mine.s : this.behind
    if (!this.placed && spot === null && this.ahead.size) {
      this.astray = true
      this.strayUntil = performance.now() + strayFor.first + strayFor.each * this.ahead.size
    }
    this.placed = true
    this.arrive({ spot })
    this.joinLate(spot)
  }

  private joinLate(spot: number | null) {
    const { late } = this
    if (!late) return
    this.late = null
    const moved = !sameRoad(this.shared(late), this.world)
    this.adopt(late)
    this.events.onWorld({ traffic: 'off' })
    this.comeOnline(moved)
    if (spot === null) return
    if (this.gate) this.gate.fetch(spot)
    else this.spot = spot
  }

  private comeOnline(moved: boolean) {
    if (!this.offline) return
    this.offline = false
    this.spared = true
    const words = returnWords(this.players.size > 0, moved)
    if (words) this.tellNews(words, moved ? newsHold.change : newsHold.usual)
    this.keepRace()
    this.show()
  }

  private obey(rules: RoomRules) {
    this.rules = rules
    this.keepContact()
    this.keepRace()
  }

  private shared(choices: Choices) {
    return pick(decodeSettings({ ...this.settings, ...choices }), worldFields)
  }

  private adopt(choices: Choices) {
    const world = this.shared(choices)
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
      alone: this.offline,
      code: this.code,
      name: this.name,
      twin: this.twin,
      host: this.host === this.seat,
      rules: this.rules,
      drivers: (this.offline ? [] : [...this.players.values()]).map((player) => ({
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
      front: this.run?.front ?? null,
    })
  }
}
