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
