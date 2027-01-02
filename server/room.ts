import { type Connection, Server, type WSMessage } from 'partyserver'
import { passFrame, readPassedFrame } from '../src/rooms/car-frame'
import { splitFrames } from '../src/rooms/hit-frame'
import {
  acceptedSizes,
  type Choices,
  editions,
  type FromRoom,
  type Player,
  type RaceOff,
  type RoomRules,
  reaches,
  roomClosings,
  roomLimits,
  sameRoad,
  type ToRoom,
  usualRules,
} from '../src/rooms/protocol'
import { type RacePlan, underway } from '../src/rooms/race'
import { clockSpan } from '../src/rooms/room-clock'
import {
  carriedOn,
  changeCar,
  courseOf,
  type LineUpRecord,
  lineUpRules,
  lineUpView,
  newLineUp,
  settleLineUp,
} from './line-up'
import { readMessage } from './messages'
import {
  addScores,
  finish,
  giveStart,
  gridOrder,
  leaveRace,
  newRace,
  type RaceRecord,
  raceView,
  readyFor,
  returnTo,
  type Scores,
  scoreView,
  settleRace,
  withdraw,
} from './race'

type Seat = Omit<Player, 'current' | 'edition'> & {
  since: number
  turn: number | null
  edition: number
  s: number | null
  pace: number
  at: number
}
type Link = Connection<Seat>

interface RoomRecord {
  world: Choices
  rules: RoomRules
  founder: string
  known: string[]
  removed: string[]
  turn: number
  lineUp: LineUpRecord | null
  race: RaceRecord | null
  scores: Scores
  last: string[]
}

interface Held {
  seat: Seat
  until: number
}

interface Pace {
  at: number
  count: number
}

export interface Env extends Cloudflare.Env {
  Room: DurableObjectNamespace<Room>
}

const seatOf = (link: Link) => link.state as Seat | null
const player = ({ seat, name, twin, look, turn, edition }: Seat): Player => ({
  seat,
  name,
  twin,
  look,
  current: turn !== null,
  edition,
})
const unseen = -1
const races = ({ edition }: Pick<Seat, 'edition'>) => reaches(edition, editions.races)

function withoutRaces(message: FromRoom): FromRoom | null {
  if (message.type === 'race') return null
  if (message.type === 'host') return { type: 'left', host: message.host, seat: 0 }
  if (!('lineUp' in message) || !message.lineUp?.grid) return message
  return message.type === 'lineUp' ? null : { ...message, lineUp: null }
}

function freeTwin(name: string, others: readonly Seat[]) {
  const taken = others.filter((other) => other.name === name).map(({ twin }) => twin)
  let twin = 0
  while (taken.includes(twin)) twin++
  return twin
}

const fresh: Pick<RoomRecord, 'turn' | 'lineUp' | 'race' | 'scores' | 'last'> = {
  turn: 0,
  lineUp: null,
  race: null,
  scores: {},
  last: [],
}

const holdsLong = (cars: readonly Seat[]) => cars.some(({ look }) => look.vehicle === 'bus')

export class Room extends Server<Env> {
  static override options = { hibernate: true }
  private paces = new WeakMap<Connection, Pace>()
  private record: RoomRecord | null = null
  private readonly held = new Map<string, Held>()

  override async onStart() {
    const record = await this.ctx.storage.get<RoomRecord>('room')
    const race = record?.race?.plan ? record.race : null
    this.record = record ? { ...fresh, ...record, race } : null
  }

  override async onConnect() {
    await this.ctx.storage.deleteAlarm()
  }

  override onMessage(link: Link, raw: WSMessage) {
    if (this.floods(link)) return link.close(roomClosings.flooding, 'Too many messages')
    this.settle()
    if (typeof raw !== 'string') return this.pass(link, raw)
    const message = readMessage(raw)
    if (message?.type === 'clock')
      return link.send(
        JSON.stringify({
          type: 'clock',
          asked: message.asked,
          room: Date.now() % clockSpan,
        } satisfies FromRoom),
      )
    if (message?.type === 'hello') return this.seat(link, message)
    const seat = seatOf(link)
    if (message && seat) this.answer(link, seat, message)
  }

  override async onClose(link: Link, code: number) {
    const { away, lost } = roomLimits.heldSeconds
    if (code !== roomClosings.left) this.hold(link, code === roomClosings.away ? away : lost)
    await this.vacate(link)
  }

  override async onError(link: Link | unknown) {
    if (!link || typeof link !== 'object' || !('state' in link)) return
    this.hold(link as Link, roomLimits.heldSeconds.lost)
    await this.vacate(link as Link)
  }

  override async onAlarm() {
    if ([...this.getConnections()].length) return
    this.record = null
    await this.ctx.storage.deleteAll()
  }

  private pass(link: Link, raw: ArrayBuffer | ArrayBufferView) {
    const seat = seatOf(link)
    if (!seat) return
    if (seat.turn !== null && seat.turn !== this.record?.turn) return
    const frame =
      raw instanceof ArrayBuffer
        ? new Uint8Array(raw)
        : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
    const parts = splitFrames(frame)
    if (!parts || parts.hits.length > Math.max(...acceptedSizes)) return
    for (const part of parts.hits) {
      const target = this.seated().find((other) => seatOf(other)?.seat === part[0])
      if (!target || target === link) continue
      const hit = part.slice()
      hit[0] = seat.seat
      target.send(hit)
    }
    if (!parts.car) return
    const passed = passFrame(seat.seat, parts.car)
    const state = readPassedFrame(passed.buffer)?.state
    if (state) link.setState({ ...seat, ...courseOf(state, Date.now()) })
    this.send(passed, link)
  }

  private answer(link: Link, seat: Seat, message: ToRoom) {
    const { record } = this
    if (!record) return
    if (message.type === 'look') {
      const { name, look } = message
      const others = this.seated().flatMap((other) => (other === link ? [] : (seatOf(other) ?? [])))
      const twin = name === seat.name ? seat.twin : freeTwin(name, others)
      link.setState({ ...seat, name, twin, look })
      return this.tell(
        { type: 'look', seat: seat.seat, name, twin, look },
        seat.name === name ? link : undefined,
      )
    }
    if (message.type === 'ready') {
      if (message.turn !== record.turn) return
      link.setState({ ...seat, turn: message.turn })
      this.run((race) => readyFor(race, link.id))
      return this.arrange((lineUp) => changeCar(lineUp, link.id, { ready: true }))
    }
    if (message.type === 'finish')
      return this.run((race, now) => finish(race, link.id, message.time, now))
    const hosting = this.host() === seat.seat
    const racing = underway(record.race)
    if (message.type === 'world') {
      const allowed = !racing && (hosting || record.rules.journey === 'everyone')
      if (allowed) this.travel(record, message.world)
      const words = this.worldWords(seat.seat)
      return allowed ? this.tell(words) : this.write(link, words)
    }
    if (!hosting) return
    if (message.type === 'rules') {
      this.keep({ ...record, rules: message.rules })
      this.tell({ type: 'rules', rules: message.rules })
    }
    if (message.type === 'stop' && racing) this.run(() => null, 'stopped')
    if (message.type === 'race' && !racing) this.beginRace(record, seat, message.plan)
    if (message.type === 'again' && record.race && !racing) {
      const { plan, race } = record.race
      this.beginRace(record, seat, plan, race < plan.races ? record.race : null)
    }
    if (message.type === 'gather' && !racing) this.gather(record, link, seat)
    if (message.type === 'host') {
      const target = this.seated().find((other) => seatOf(other)?.seat === message.seat)
      if (!target) return
      this.keep({ ...record, founder: target.id })
      this.tell({ type: 'host', host: this.host() })
    }
    if (message.type === 'remove' && message.seat !== seat.seat) {
      const target = this.seated().find((other) => seatOf(other)?.seat === message.seat)
      if (!target) return
      this.keep({
        ...record,
        removed: [...record.removed, target.id].slice(-roomLimits.remembered),
      })
      target.setState(null)
      target.close(roomClosings.removed, 'Removed by the host')
      this.tell({ type: 'left', host: this.host(), seat: message.seat })
      this.run((race) => withdraw(race, target.id))
      this.arrange((lineUp) => changeCar(lineUp, target.id, { gone: true }))
    }
  }

  private worldWords(by: number): FromRoom {
    const { world = {}, turn = 0, lineUp = null } = this.record ?? {}
    return { type: 'world', by, world, turn, lineUp: lineUp && lineUpView(lineUp) }
  }

  private travel(record: RoomRecord, world: Choices) {
    if (sameRoad(world, record.world)) return this.keep({ ...record, world })
    const now = Date.now()
    for (const link of this.seated()) {
      const seat = seatOf(link)
      if (seat && seat.s !== null)
        link.setState({ ...seat, s: carriedOn({ ...seat, s: seat.s }, now), pace: 0 })
    }
    const cars = this.settled()
    const lineUp = newLineUp(cars, holdsLong(cars), now)
    this.keep({ ...record, world, turn: record.turn + 1, lineUp })
  }

  private settled() {
    return this.seated().flatMap((link) => {
      const seat = seatOf(link)
      return seat && seat.turn !== null && seat.s !== null
        ? [{ ...seat, id: link.id, s: seat.s }]
        : []
    })
  }

  private callUp(record: RoomRecord, lineUp: LineUpRecord, race = record.race) {
    const turn = record.turn + 1
    if (lineUp.grid)
      for (const link of this.seated()) {
        const seat = seatOf(link)
        if (seat && !races(seat) && seat.turn !== null) link.setState({ ...seat, turn })
      }
    this.keep({ ...record, turn, lineUp, race })
    this.tell({ type: 'lineUp', turn, lineUp: lineUpView(lineUp) })
  }

  private gather(record: RoomRecord, link: Link, { s: front }: Seat) {
    if (front === null) return
    const cars = this.settled()
    const row = cars.filter(({ id }) => id !== link.id)
    const gap = lineUpRules.gap.road[holdsLong(cars) ? 'long' : 'usual']
    const behind = row.map((car, index) => ({ ...car, s: front - (index + 1) * gap }))
    const mine = cars.filter(({ id }) => id === link.id)
    const lineUp = newLineUp([...mine, ...behind], holdsLong(cars), Date.now())
    if (lineUp) this.callUp(record, lineUp)
  }

  private beginRace(
    record: RoomRecord,
    host: Seat,
    plan: RacePlan,
    earlier: RaceRecord | null = null,
  ) {
    const { s: front, look } = host
    if (front === null) return
    const grid = gridOrder(this.settled().filter(races), record.last).map((car) => ({
      ...car,
      s: front,
    }))
    const long = holdsLong(plan.sameCar ? [host] : grid)
    const lineUp = newLineUp(grid, long, Date.now(), true)
    if (!lineUp) return
    this.callUp(record, lineUp, newRace(grid, plan, front, plan.sameCar ? look : null, earlier))
    this.tellRace()
  }

  private run(change: (race: RaceRecord, now: number) => RaceRecord | null, off?: RaceOff) {
    const { record } = this
    if (!record?.race) return
    const now = Date.now()
    const along = new Map(this.settled().map(({ id, s }) => [id, s]))
    const changed = change(record.race, now)
    const race = changed && settleRace(changed, now, (id) => along.get(id) ?? null)
    if (race === record.race) return
    const over = race?.phase === 'done' && record.race.phase !== 'done'
    this.keep({
      ...record,
      race,
      ...(over && {
        last: race.runners.map(({ id }) => id),
        scores: addScores(record.scores, race),
      }),
    })
    this.tellRace(race ? undefined : (off ?? 'few'))
  }

  private raceWords() {
    const { race = null, scores = {} } = this.record ?? {}
    const seats = this.seated().flatMap((link) => {
      const seat = seatOf(link)
      return seat ? [{ id: link.id, seat: seat.seat }] : []
    })
    return { race: race && raceView(race), scores: scoreView(scores, seats) }
  }

  private tellRace(off?: RaceOff) {
    this.tell({ type: 'race', ...this.raceWords(), off })
  }

  private settle() {
    const { record } = this
    if (record?.lineUp?.start === null) this.arrange((lineUp) => lineUp)
    if (record?.race?.phase === 'run') this.run((race) => race)
  }

  private arrange(change: (lineUp: LineUpRecord) => LineUpRecord) {
    const { record } = this
    if (!record?.lineUp) return
    const lineUp = settleLineUp(change(record.lineUp), Date.now())
    if (lineUp === record.lineUp) return
    this.keep({ ...record, lineUp })
    this.tell({ type: 'lineUp', turn: record.turn, lineUp: lineUpView(lineUp) })
    const { grid, start } = lineUp
    if (grid && start !== null) this.run((race) => giveStart(race, start))
  }

  private seat(link: Link, hello: Extract<ToRoom, { type: 'hello' }>) {
    const { world, name, look, edition } = hello
    if (seatOf(link)) return
    const { id } = link
    const { rules, known, removed, ...rest } = this.record ?? {
      world,
      rules: { ...(hello.rules ?? usualRules), open: true },
      founder: id,
      known: [],
      removed: [],
      ...fresh,
    }
    if (removed.includes(id)) return link.close(roomClosings.removed, 'Removed by the host')
    const seated = this.seated()
    const before = seated.find((other) => other.id === id)
    const others = seated.filter((other) => other.id !== id).flatMap((other) => seatOf(other) ?? [])
    const kept = this.awaited(id, others)
    if (others.length + kept.length >= rules.size)
      return link.close(roomClosings.full, 'This room is full')
    if (!rules.open && !known.includes(id))
      return link.close(roomClosings.closed, 'This room is closed')
    const earlier = (before && seatOf(before)) ?? this.held.get(id)?.seat
    this.held.delete(id)
    before?.setState(null)
    before?.close(roomClosings.moved, 'Opened somewhere else')
    const taken = new Set([...others, ...kept].map((other) => other.seat))
    let free = 1
    while (taken.has(free)) free++
    const seat: Seat = {
      seat: earlier?.seat ?? free,
      since: earlier?.since ?? Date.now(),
      turn: edition === undefined ? null : unseen,
      edition: edition ?? 0,
      s: null,
      pace: 0,
      at: 0,
      name,
      twin: earlier?.name === name ? earlier.twin : freeTwin(name, [...others, ...kept]),
      look,
    }
    link.setState(seat)
    const record: RoomRecord = {
      ...rest,
      rules,
      removed,
      known: [...known.filter((other) => other !== id), id].slice(-roomLimits.remembered),
      lineUp:
        rest.lineUp && changeCar(rest.lineUp, id, { seat: seat.seat, ready: false, gone: false }),
      race: rest.race && returnTo(rest.race, id, seat),
    }
    this.keep(record)
    const host = this.host()
    const welcome = {
      type: 'welcome',
      seat: seat.seat,
      twin: seat.twin,
      host,
      world: record.world,
      rules,
      players: others.map(player),
      turn: record.turn,
      lineUp: record.lineUp && lineUpView(record.lineUp),
      ...this.raceWords(),
    } satisfies FromRoom
    this.write(link, welcome)
    this.tell({ type: 'joined', host, player: player(seat) }, link)
    if (record.race) this.tellRace()
  }

  private async vacate(link: Link) {
    const seat = seatOf(link)
    if (seat) {
      link.setState(null)
      this.tell({ type: 'left', host: this.host(), seat: seat.seat }, link)
      this.run((race, now) => leaveRace(race, link.id, seat.s, now))
      this.arrange((lineUp) => changeCar(lineUp, link.id, { gone: true }))
    }
    if (![...this.getConnections()].some((other) => other !== link))
      await this.ctx.storage.setAlarm(Date.now() + roomLimits.emptyMinutes * 60000)
  }

  private hold(link: Link, seconds: number) {
    const seat = seatOf(link)
    if (seat) this.held.set(link.id, { seat, until: Date.now() + seconds * 1000 })
  }

  private awaited(id: string, seated: readonly Seat[]) {
    const now = Date.now()
    for (const [other, { until }] of this.held) if (until < now) this.held.delete(other)
    const taken = new Set(seated.map(({ seat }) => seat))
    return [...this.held].flatMap(([other, { seat }]) =>
      other === id || taken.has(seat.seat) ? [] : [seat],
    )
  }

  private keep(record: RoomRecord) {
    this.record = record
    void this.ctx.storage.put('room', record)
  }

  private seated() {
    return [...this.getConnections<Seat>()].filter(seatOf)
  }

  private host() {
    const seated = this.seated()
    const first =
      seated.find((link) => link.id === this.record?.founder) ??
      seated.sort((one, other) => (seatOf(one)?.since ?? 0) - (seatOf(other)?.since ?? 0))[0]
    return (first && seatOf(first)?.seat) ?? 0
  }

  private tell(message: FromRoom, except?: Link) {
    for (const link of this.seated()) if (link !== except) this.write(link, message)
  }

  private write(link: Link, message: FromRoom) {
    const seat = seatOf(link)
    const words = seat && !races(seat) ? withoutRaces(message) : message
    if (words) link.send(JSON.stringify(words))
  }

  private send(message: Uint8Array, except?: Link) {
    for (const link of this.getConnections<Seat>())
      if (link !== except && seatOf(link)) link.send(message)
  }

  private floods(link: Link) {
    const now = Date.now()
    const { at, count } = this.paces.get(link) ?? { at: now, count: 0 }
    const open = Math.max(0, count - ((now - at) / 1000) * roomLimits.perSecond) + 1
    this.paces.set(link, { at: now, count: open })
    return open > roomLimits.atOnce
  }
}
