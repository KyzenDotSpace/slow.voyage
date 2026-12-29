import { enterRoom } from '../../../server/entrance'
import type { Env } from '../../../server/room'

export const onRequest: PagesFunction<Env> = ({ request, env }) => enterRoom(request, env)
