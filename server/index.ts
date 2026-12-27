import { routePartykitRequest } from 'partyserver'
import { roomCodePattern, roomPath } from '../src/rooms/protocol'
import type { Env, Room } from './room'

export { Room } from './room'

function sameSite(request: Request) {
  const origin = request.headers.get('origin')
  return (
    origin !== null &&
    URL.canParse(origin) &&
    new URL(origin).hostname === new URL(request.url).hostname
  )
}

const missing = () => new Response('Not found', { status: 404 })

export default {
  async fetch(request, env) {
    const answer = await routePartykitRequest<Env, Room>(request, env, {
      prefix: roomPath.prefix,
      onBeforeConnect: (request, lobby) => {
        if (!roomCodePattern.test(lobby.name)) return missing()
        if (!sameSite(request)) return new Response('Forbidden', { status: 403 })
      },
      onBeforeRequest: missing,
    })
    return answer ?? missing()
  },
} satisfies ExportedHandler<Env>
