import { enterRoom } from './entrance'
import type { Env } from './room'

export { Room } from './room'

export default { fetch: enterRoom } satisfies ExportedHandler<Env>
