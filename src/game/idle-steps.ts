import { browserPacing, type Pacing, warmthPace } from './mirror-warmup'
import type { Steps } from './steps'

export async function idleSteps(
  steps: Steps<unknown>,
  going: () => boolean,
  pacing: Pacing = browserPacing,
) {
  for (;;) {
    await pacing.idle()
    if (!going()) return false
    const deadline = pacing.now() + (pacing.slice?.() ?? warmthPace.slice) / 2
    do if (steps.next().done) return true
    while (pacing.now() < deadline)
  }
}
