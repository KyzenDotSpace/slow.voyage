import type { DamageCard, DamageNotice } from './damage'
import { type CardDeck, hudCards } from './hud-cards'

const damageCards: readonly DamageCard[] = ['wheels', 'lamp', 'glass', 'engine', 'body']

export const cardId = (card: DamageCard) => `damage-${card}`

export function showDamage(notices: readonly DamageNotice[], deck: CardDeck = hudCards) {
  for (const notice of notices)
    deck.push({
      id: cardId(notice.card),
      title: notice.title,
      action: 'repair',
      tone: notice.tone,
      icon: notice.card,
      wheels: notice.wheels,
      hold: Number.POSITIVE_INFINITY,
    })
}

export function showRepair(deck: CardDeck = hudCards) {
  for (const card of damageCards) deck.dismiss(cardId(card))
  deck.push({ id: 'damage-repair', title: 'Car repaired', tone: 'info', icon: 'repair' })
}
