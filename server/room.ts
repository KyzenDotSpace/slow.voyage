import { type Connection, Server, type WSMessage } from 'partyserver'
import { carFrameBytes, passFrame } from '../src/rooms/car-frame'
import { hitFrameBytes } from '../src/rooms/hit-frame'
import {
  type Choices,
  type FromRoom,
  type Player,
  type RoomRules,
  roomClosings,
  roomLimits,
  type ToRoom,
  usualRules,
} from '../src/rooms/protocol'
import { clockSpan } from '../src/rooms/room-clock'
import { readMessage } from './messages'

type Seat = Player & { since: number }
type Link = Connection<Seat>

interface RoomRecord {
  world: Choices
  rules: RoomRules
  founder: string
  known: string[]
  removed: string[]
}

interface Pace {
  second: number
  count: number
}

export interface Env extends Cloudflare.Env {
  Room: DurableObjectNamespace<Room>
}

const seatOf = (link: Link) => link.state as Seat | null
const player = ({ seat, name, look }: Seat): Player => ({ seat, name, look })

export class Room extends Server<Env> {
  static override options = { hibernate: true }
  private paces = new WeakMap<Connection, Pace>()
  private record: RoomRecord | null = null

  override async onStart() {
    this.record = (await this.ctx.storage.get<RoomRecord>('room')) ?? null
  }

  override async onConnect() {
    await this.ctx.storage.deleteAlarm()
  }

  override onMessage(link: Link, raw: WSMessage) {
    if (this.floods(link)) return link.close(roomClosings.flooding, 'Too many messages')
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

  override async onClose(link: Link) {
    await this.vacate(link)
  }

  override async onError(link: Link | unknown) {
    if (link && typeof link === 'object' && 'state' in link) await this.vacate(link as Link)
  }

  override async onAlarm() {
    if ([...this.getConnections()].length) return
    this.record = null
    await this.ctx.storage.deleteAll()
  }

  private pass(link: Link, raw: ArrayBuffer | ArrayBufferView) {
    const seat = seatOf(link)
    if (!seat || (raw.byteLength !== carFrameBytes && raw.byteLength !== hitFrameBytes)) return
    const frame =
      raw instanceof ArrayBuffer
        ? new Uint8Array(raw)
        : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
    if (frame.byteLength === carFrameBytes) return this.send(passFrame(seat.seat, frame), link)
    const target = this.seated().find((other) => seatOf(other)?.seat === frame[0])
    if (!target || target === link) return
    const hit = frame.slice()
    hit[0] = seat.seat
    target.send(hit)
  }

  private answer(link: Link, seat: Seat, message: ToRoom) {
    const { record } = this
    if (!record) return
    if (message.type === 'look') {
      const { name, look } = message
      link.setState({ ...seat, name, look })
      return this.tell({ type: 'look', seat: seat.seat, name, look }, link)
    }
    const hosting = this.host() === seat.seat
    if (message.type === 'world') {
      if (!hosting && record.rules.journey === 'host')
        return link.send(
          JSON.stringify({ type: 'world', by: seat.seat, world: record.world } satisfies FromRoom),
        )
      this.keep({ ...record, world: message.world })
      return this.tell({ type: 'world', by: seat.seat, world: message.world })
    }
    if (!hosting) return
    if (message.type === 'rules') {
      this.keep({ ...record, rules: message.rules })
      this.tell({ type: 'rules', rules: message.rules })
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
    }
  }

  private seat(link: Link, { world, name, look }: Extract<ToRoom, { type: 'hello' }>) {
    if (seatOf(link)) return
    const { id } = link
    const { rules, known, removed, ...rest } = this.record ?? {
      world,
      rules: usualRules,
      founder: id,
      known: [],
      removed: [],
    }
    if (removed.includes(id)) return link.close(roomClosings.removed, 'Removed by the host')
    const seated = this.seated()
    const before = seated.find((other) => other.id === id)
    const others = seated.filter((other) => other.id !== id).flatMap((other) => seatOf(other) ?? [])
    if (others.length >= rules.size) return link.close(roomClosings.full, 'This room is full')
    if (!rules.open && !known.includes(id))
      return link.close(roomClosings.closed, 'This room is closed')
    const earlier = before && seatOf(before)
    before?.setState(null)
    before?.close(roomClosings.moved, 'Opened somewhere else')
    const taken = new Set(others.map((other) => other.seat))
    let free = 1
    while (taken.has(free)) free++
    const seat: Seat = {
      seat: earlier?.seat ?? free,
      since: earlier?.since ?? Date.now(),
      name,
      look,
    }
    link.setState(seat)
    const record: RoomRecord = {
      ...rest,
      rules,
      removed,
      known: [...known.filter((other) => other !== id), id].slice(-roomLimits.remembered),
    }
    this.keep(record)
    const host = this.host()
    const welcome: FromRoom = {
      type: 'welcome',
      seat: seat.seat,
      host,
      world: record.world,
      rules,
      players: others.map(player),
    }
    link.send(JSON.stringify(welcome))
    this.tell({ type: 'joined', host, player: player(seat) }, link)
  }

  private async vacate(link: Link) {
    const seat = seatOf(link)
    if (seat) {
      link.setState(null)
      this.tell({ type: 'left', host: this.host(), seat: seat.seat }, link)
    }
    if (![...this.getConnections()].some((other) => other !== link))
      await this.ctx.storage.setAlarm(Date.now() + roomLimits.emptyMinutes * 60000)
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
    this.send(JSON.stringify(message), except)
  }

  private send(message: string | Uint8Array, except?: Link) {
    for (const link of this.getConnections<Seat>())
      if (link !== except && seatOf(link)) link.send(message)
  }

  private floods(connection: Connection) {
    const second = Math.floor(Date.now() / 1000)
    const pace = this.paces.get(connection)
    if (pace?.second !== second) {
      this.paces.set(connection, { second, count: 1 })
      return false
    }
    return ++pace.count > roomLimits.perSecond
  }
}
