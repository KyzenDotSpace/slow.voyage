import { Car, Cog, Info, Lightbulb, TriangleAlert, Wrench } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { type CardDeck, type CardIcon, hudCards, type Wheel } from '../game/hud-cards'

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
  repair: Wrench,
  note: Info,
}

export function HudCards({ deck = hudCards }: { deck?: CardDeck }) {
  const cards = useSyncExternalStore(
    deck.subscribe,
    () => deck.cards,
    () => deck.cards,
  )
  return (
    <div className="hud-cards" role="status" aria-live="polite">
      {cards.map((card) => {
        const Icon = card.icon === 'wheels' ? null : icons[card.icon]
        return (
          <div key={card.id} className="hud-card" data-tone={card.tone} data-icon={card.icon}>
            <span className="hud-card-icon">
              {Icon ? <Icon /> : <CarPlan wheels={card.wheels} />}
            </span>
            <span className="hud-card-text">
              <b>{card.title}</b>
              {card.hint && <small>{card.hint}</small>}
            </span>
          </div>
        )
      })}
    </div>
  )
}
