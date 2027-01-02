import { type CarState, readPassedFrame, writeCarFrame } from '../src/rooms/car-frame'
import { readHitFrame, type Shock } from '../src/rooms/hit-frame'
import type { Choices, FromRoom, RoomRules } from '../src/rooms/protocol'

export type Heard =
  | FromRoom
  | { type: 'car'; seat: number; state: CarState }
  | { type: 'hit'; seat: number; shock: Shock }

export class Guest {
  readonly heard: Heard[] = []
  readonly closed: Promise<number>
  private constructor(readonly socket: WebSocket) {
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('message', ({ data }) => {
      if (typeof data === 'string') {
        this.heard.push(JSON.parse(data))
        return
      }
      const hit = readHitFrame(data as ArrayBuffer)
      if (hit) this.heard.push({ type: 'hit', ...hit })
      const passed = readPassedFrame(data as ArrayBuffer)
      if (passed) this.heard.push({ type: 'car', ...passed })
    })
    this.closed = new Promise((resolve) =>
      socket.addEventListener('close', (event) => resolve(event.code)),
    )
  }
  static site = ''
  static async knock(
    code: string,
    id: string,
    world: Choices = {},
    edition?: number,
    name = id,
    rules?: RoomRules,
  ) {
    const socket = new WebSocket(
      `${Guest.site.replace('http', 'ws')}/rooms/room/${code}?_pk=${id}`,
      {
        headers: { origin: Guest.site },
      } as never,
    )
    const guest = new Guest(socket)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve)
      socket.addEventListener('error', reject)
    })
    guest.say({ type: 'hello', world, name, look: { vehicle: 'touring' }, edition, rules })
    return guest
  }
  static async enter(code: string, id: string, world?: Choices, edition?: number, name?: string) {
    const guest = await Guest.knock(code, id, world, edition, name)
    return { guest, welcome: await guest.hear('welcome') }
  }
  say(message: object) {
    this.socket.send(JSON.stringify(message))
  }
  drive(x: number, s = 200) {
    this.socket.send(writeCarFrame(car(x, s)))
  }
  async hear<T extends Heard['type']>(type: T) {
    const deadline = Date.now() + 5000
    let late = false
    while (true) {
      const index = this.heard.findIndex((message) => message.type === type)
      if (index >= 0) return this.heard.splice(index, 1)[0] as Extract<Heard, { type: T }>
      if (late) throw new Error(`Never heard ${type}`)
      late = Date.now() >= deadline
      await Bun.sleep(5)
    }
  }
}

export const car = (x: number, s = 200): CarState => ({
  time: 1,
  x,
  s,
  y: 5,
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 0,
  accel: 0,
  lateralSpeed: 0,
  steering: 0,
  yawRate: 0,
  rpm: 0,
  slip: 0,
  flags: 0,
})
