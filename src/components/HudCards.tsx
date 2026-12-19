import { Car, Cog, Info, Lightbulb, TriangleAlert } from 'lucide-react'
import { type CSSProperties, useEffect, useState, useSyncExternalStore } from 'react'
import {
  type Callout,
  calloutRules,
  countedPoints,
  type DrivingCallouts,
  holdFor,
} from '../game/callouts'
import {
  actionHint,
  type CardDeck,
  type CardIcon,
  hudCards,
  stackCards,
  stackHint,
  type Wheel,
} from '../game/hud-cards'

const wheelSpots: Record<Wheel, readonly [number, number]> = {
  fl: [2.5, 5],
  fr: [17.5, 5],
  rl: [2.5, 18],
  rr: [17.5, 18],
}

function CarPlan({ wheels }: { wheels: readonly Wheel[] }) {
  return (
    <svg viewBox="0 0 24 28" className="hud-card-plan" aria-hidden="true">
      <rect className="hud-card-shell" x="6" y="1.5" width="12" height="25" rx="4.5" />
      <path className="hud-card-shell" d="M8.5 9.5 L15.5 9.5 L14.5 13 L9.5 13 Z" />
      {(Object.keys(wheelSpots) as Wheel[]).map((wheel) => {
        const [x, y] = wheelSpots[wheel]
        return (
          <rect
            key={wheel}
            className="hud-card-wheel"
            data-hit={wheels.includes(wheel)}
            x={x}
            y={y}
            width="4"
            height="6"
            rx="1.2"
          />
        )
      })}
    </svg>
  )
}

const icons: Record<Exclude<CardIcon, 'wheels'>, typeof Car> = {
  engine: Cog,
  body: Car,
  lamp: Lightbulb,
  glass: TriangleAlert,
  note: Info,
}

const coarse = '(pointer: coarse)'
const watchPointer = (change: () => void) => {
  const query = matchMedia(coarse)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
const touchPointer = () => matchMedia(coarse).matches

export function HudCards({ deck = hudCards }: { deck?: CardDeck }) {
  const cards = useSyncExternalStore(
    deck.subscribe,
    () => deck.cards,
    () => deck.cards,
  )
  const touch = useSyncExternalStore(watchPointer, touchPointer, () => false)
  return (
    <div className="hud-cards" role="status" aria-live="polite">
      {stackCards(cards).map(({ card, more }) => {
        const Icon = card.icon === 'wheels' ? null : icons[card.icon]
        const acts = deck.handles(card.action)
        const hint = stackHint(more, card.action ? actionHint(card.action, touch) : card.hint)
        const face = (
          <>
            <span className="hud-card-icon">
              {Icon ? <Icon /> : <CarPlan wheels={card.wheels} />}
            </span>
            <span className="hud-card-text">
              <b>{card.title}</b>
              {hint && <small>{hint}</small>}
            </span>
          </>
        )
        return acts ? (
          <button
            key={card.id}
            type="button"
            className="hud-card"
            data-tone={card.tone}
            data-icon={card.icon}
            data-action={card.action}
            data-more={more || undefined}
            data-leaving={card.leaving}
            onClick={() => deck.run(card.id)}
          >
            {face}
          </button>
        ) : (
          <div
            key={card.id}
            className="hud-card"
            data-tone={card.tone}
            data-icon={card.icon}
            data-leaving={card.leaving}
          >
            {face}
          </div>
        )
      })}
    </div>
  )
}

const stillness = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function useCountUp(target: number, duration: number) {
  const [value, setValue] = useState(() => (stillness() ? target : countedPoints(target, 0)))
  useEffect(() => {
    if (stillness() || target <= 0) {
      setValue(target)
      return
    }
    let frame = 0
    const start = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      setValue(countedPoints(target, progress))
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])
  return value
}

function CalloutWord({ callout }: { callout: Callout }) {
  const points = useCountUp(callout.points, callout.kind === 'bank' ? 750 : 320)
  return (
    <p
      className="callout"
      data-kind={callout.kind}
      data-tier={callout.tier}
      style={{ '--hold': `${holdFor(callout)}s` } as CSSProperties}
    >
      <b>{callout.word}</b>
      {callout.points > 0 && <span>+{points.toLocaleString()}</span>}
    </p>
  )
}

export function CalloutBanner({ callouts }: { callouts: DrivingCallouts }) {
  const { queue, view } = callouts
  const readCallout = () => queue.current
  const readChain = () => view.state
  const callout = useSyncExternalStore(queue.subscribe, readCallout, readCallout)
  const chain = useSyncExternalStore(view.subscribe, readChain, readChain)
  return (
    <div className="callouts" role="status" aria-live="polite">
      {callout && <CalloutWord key={callout.id} callout={callout} />}
      {chain.count > 1 && (
        <div className="callout-chain" aria-hidden="true">
          <i key={chain.count}>×{chain.count}</i>
          <b key={chain.mark} style={{ animationDuration: `${calloutRules.chain.calm}s` }} />
        </div>
      )}
    </div>
  )
}
