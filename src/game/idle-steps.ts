import { idle } from './garage-prefetch'
import { type Pacing, warmthPace } from './mirror-warmup'
import type { Steps } from './steps'

const browserPacing: Pacing = { idle, now: () => performance.now() }

export async function idleSteps(
  steps: Steps<unknown>,
  going: () => boolean,
  pacing: Pacing = browserPacing,
) {
  for (;;) {
    await pacing.idle()
    if (!going()) return false
    const deadline = pacing.now() + warmthPace.slice / 2
    do if (steps.next().done) return true
    while (pacing.now() < deadline)
  }
}
