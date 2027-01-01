import { basename, delimiter } from 'node:path'

const pathWithNode = (process.env.PATH ?? '')
  .split(delimiter)
  .filter((folder) => !basename(folder).startsWith('bun-node'))
  .join(delimiter)

export async function roomServer(port: number, place: string, main: readonly string[] = []) {
  const site = `http://localhost:${port}`
  const server = Bun.spawn(
    [
      'bun',
      'run',
      'rooms',
      ...main,
      '--port',
      String(port),
      '--inspector-port',
      String(port + 1000),
      '--persist-to',
      `.review/tmp/${place}`,
    ],
    {
      env: { ...process.env, PATH: pathWithNode },
      stdout: 'ignore',
      stderr: 'inherit',
    },
  )
  const stop = async () => {
    server.kill('SIGINT')
    await server.exited
  }
  const deadline = Date.now() + 20000
  let last = 'nothing'
  while (Date.now() < deadline && server.exitCode === null) {
    const answer = await fetch(`${site}/rooms/room/nothing`).catch(() => null)
    if (answer?.status === 404) return { site, stop }
    if (answer) last = `${answer.status} ${await answer.text()}`
    await Bun.sleep(200)
  }
  await stop()
  throw new Error(`The room server did not start, last answer: ${last}`)
}
