import { enterRoom } from '../../server/entrance'
import type { Env } from '../../server/room'

export { Room } from '../../server/room'

const closed = (passing: boolean) => ({
  idFromName: (name: string) => name,
  get: () => ({
    fetch: () =>
      Promise.reject(Object.assign(new Error('Over the daily limit'), { retryable: passing })),
  }),
})

export default {
  fetch(request, env) {
    const passing = new URL(request.url).searchParams.get('_pk') === 'passing'
    return enterRoom(request, { ...env, Room: closed(passing) as unknown as Env['Room'] })
  },
} satisfies ExportedHandler<Env>
