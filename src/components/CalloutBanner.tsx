import { useSyncExternalStore } from 'react'
import type { CalloutQueue } from '../game/callouts'

export function CalloutBanner({ queue }: { queue: CalloutQueue }) {
  const read = () => queue.current
  const callout = useSyncExternalStore(queue.subscribe, read, read)
  return (
    <div className="callouts" role="status" aria-live="polite">
      {callout && (
        <p className="callout" data-kind={callout.kind} key={callout.id}>
          <b>{callout.word}</b>
          <span>
            {callout.points > 0 && `+${callout.points.toLocaleString()}`}
            {callout.chain > 1 && <i>×{callout.chain}</i>}
          </span>
        </p>
      )}
    </div>
  )
}
