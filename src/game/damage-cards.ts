import type { DamageCard, DamageNotice } from './damage'
import { type CardDeck, hudCards } from './hud-cards'

const damageCards: readonly DamageCard[] = ['wheels', 'lamp', 'glass', 'engine', 'body']

export const damageCard = { hold: 6000 }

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
      plan: notice.plan,
      hold: damageCard.hold,
    })
}

export function hideDamage(deck: CardDeck = hudCards) {
  for (const card of damageCards) deck.dismiss(cardId(card))
}
