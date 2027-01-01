import { routePartykitRequest } from 'partyserver'
import { roomClosings, roomCodePattern, roomPath } from '../src/rooms/protocol'
import type { Env, Room } from './room'

function sameSite(request: Request) {
  const origin = request.headers.get('origin')
  return (
    origin !== null &&
    URL.canParse(origin) &&
    new URL(origin).hostname === new URL(request.url).hostname
  )
}

const missing = () => new Response('Not found', { status: 404 })

const passes = (error: unknown) =>
  typeof error === 'object' && error !== null && Reflect.get(error, 'retryable') === true

function refuse() {
  const { 0: near, 1: far } = new WebSocketPair()
  far.accept()
  far.close(roomClosings.refused, 'Rooms are closed for now')
  return new Response(null, { status: 101, webSocket: near })
}

export async function enterRoom(request: Request, env: Env) {
  try {
    const answer = await routePartykitRequest<Env, Room>(request, env, {
      prefix: roomPath.prefix,
      onBeforeConnect: (request, lobby) => {
        if (!roomCodePattern.test(lobby.name)) return missing()
        if (!sameSite(request)) return new Response('Forbidden', { status: 403 })
      },
      onBeforeRequest: missing,
    })
    return answer ?? missing()
  } catch (error) {
    console.error('The room did not answer:', error)
    return passes(error) ? new Response('Try again', { status: 503 }) : refuse()
  }
}
