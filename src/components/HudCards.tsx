import { Car, Cog, Info, Lightbulb, TriangleAlert } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import {
  actionHint,
  type CardDeck,
  type CardIcon,
  hudCards,
  stackCards,
  stackHint,
  type Wheel,
  type WheelPlan,
} from '../game/hud-cards'

const wheelSpots: Record<Wheel, readonly [number, number]> = {
  fl: [2.5, 5],
  fr: [17.5, 5],
  rl: [2.5, 18],
  rr: [17.5, 18],
}

const bikeSpots: Partial<Record<Wheel, readonly [number, number]>> = {
  fl: [10, 1.5],
  rl: [10, 20.5],
}

function WheelPlanIcon({ wheels, plan }: { wheels: readonly Wheel[]; plan: WheelPlan }) {
  const spots = plan === 'bike' ? bikeSpots : wheelSpots
  return (
    <svg viewBox="0 0 24 28" className="hud-card-plan" data-plan={plan} aria-hidden="true">
      {plan === 'bike' ? (
        <>
          <rect className="hud-card-shell" x="10.25" y="8" width="3.5" height="12" rx="1.75" />
          <path className="hud-card-shell" d="M6.5 8.5 L17.5 8.5" />
        </>
      ) : (
        <>
          <rect className="hud-card-shell" x="6" y="1.5" width="12" height="25" rx="4.5" />
          <path className="hud-card-shell" d="M8.5 9.5 L15.5 9.5 L14.5 13 L9.5 13 Z" />
        </>
      )}
      {(Object.keys(spots) as Wheel[]).map((wheel) => {
        const [x, y] = spots[wheel] ?? [0, 0]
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
              {Icon ? <Icon /> : <WheelPlanIcon wheels={card.wheels} plan={card.plan} />}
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
