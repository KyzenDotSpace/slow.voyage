import { connect, createServer, type Socket } from 'node:net'

export async function looseLink(port: number, target: number) {
  const open = new Set<Socket>()
  const held: (() => void)[] = []
  let cut = false
  const server = createServer({ pauseOnConnect: true }, (near) => {
    const join = () => {
      const far = connect(target, 'localhost')
      for (const [one, other] of [
        [near, far],
        [far, near],
      ] as const) {
        open.add(one)
        one.on('error', () => other.destroy())
        one.on('close', () => {
          open.delete(one)
          other.destroy()
        })
        one.pipe(other)
      }
    }
    if (cut) held.push(join)
    else join()
  })
  await new Promise<void>((ready) => server.listen(port, 'localhost', ready))
  return {
    site: `http://localhost:${port}`,
    lose() {
      cut = true
      for (const socket of open) socket.destroy()
    },
    regain() {
      cut = false
      for (const join of held.splice(0)) join()
    },
    stall() {
      for (const socket of open) socket.pause()
    },
    flow() {
      for (const socket of open) socket.resume()
    },
    stop() {
      for (const socket of open) socket.destroy()
      server.close()
    },
  }
}
