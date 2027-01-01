import { createHash } from 'node:crypto'
import { type AddressInfo, connect, createServer, type Socket } from 'node:net'

export type Refusal = 429 | 500 | 503 | 'shut' | 'refused' | 'silent'

const guid = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const closings = { shut: 1011, refused: 4007 } as const

function shakeHands(head: string, code: number) {
  const key = /sec-websocket-key: *(\S+)/i.exec(head)?.[1] ?? ''
  const accept = createHash('sha1')
    .update(key + guid)
    .digest('base64')
  return Buffer.concat([
    Buffer.from(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    ),
    Buffer.from([0x88, 2, code >> 8, code & 255]),
  ])
}

export async function refusingLink(target: number) {
  const open = new Set<Socket>()
  const tries: { at: number; mode: Refusal | null }[] = []
  let mode: Refusal | null = null
  let renamed: readonly [string, string] | null = null
  let held: (() => void)[] | null = null
  const server = createServer((near) => {
    near.on('error', () => near.destroy())
    near.once('data', (data) => {
      const first = typeof data === 'string' ? Buffer.from(data) : data
      if (held) held.push(() => meet(near, first))
      else meet(near, first)
    })
  })
  const meet = (near: Socket, first: Buffer) => {
    let head = first
    const words = first.toString('latin1')
    const room = words.startsWith('GET /rooms/')
    if (room) {
      tries.push({ at: performance.now(), mode })
      open.add(near)
      near.on('close', () => open.delete(near))
      if (mode === 'silent') return near.resume()
      if (typeof mode === 'number') {
        near.end(`HTTP/1.1 ${mode} Refused\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
        return
      }
      if (mode) {
        near.write(shakeHands(words, closings[mode]))
        near.resume()
        near.once('data', () => near.end())
        return
      }
      if (renamed) head = Buffer.from(words.replace(renamed[0], renamed[1]), 'latin1')
    }
    const far = connect(target, 'localhost')
    far.on('error', () => near.destroy())
    far.on('close', () => near.destroy())
    near.on('close', () => far.destroy())
    far.write(head)
    if (room) open.add(far)
    far.on('close', () => open.delete(far))
    near.pipe(far)
    far.pipe(near)
  }
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
  const { port } = server.address() as AddressInfo
  const cut = () => {
    for (const socket of open) socket.destroy()
  }
  return {
    site: `http://localhost:${port}`,
    tries,
    cut,
    refuse(how: Refusal) {
      mode = how
    },
    accept() {
      mode = null
    },
    stall() {
      held = []
      for (const socket of open) socket.pause()
    },
    flow() {
      const waiting = held ?? []
      held = null
      for (const socket of open) socket.resume()
      for (const go of waiting) go()
    },
    rename(code: string, other: string) {
      renamed = [code, other]
    },
    stop() {
      cut()
      server.close()
    },
  }
}
