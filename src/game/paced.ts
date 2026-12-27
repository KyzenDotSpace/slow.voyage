import { idle } from './garage-prefetch'
import { type Pacing, warmthPace } from './mirror-warmup'

const browserPacing: Pacing = { idle, now: () => performance.now() }

export async function paced<Result>(
  steps: Generator<unknown, Result>,
  pacing: Pacing = browserPacing,
) {
  for (;;) {
    await pacing.idle()
    const deadline = pacing.now() + warmthPace.slice
    let turn = steps.next()
    while (!turn.done && pacing.now() < deadline) turn = steps.next()
    if (turn.done) return turn.value
  }
}
