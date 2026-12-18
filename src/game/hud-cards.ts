export type CardTone = 'info' | 'warning' | 'danger'
export type Wheel = 'fl' | 'fr' | 'rl' | 'rr'
export type CardIcon = 'wheels' | 'engine' | 'body' | 'lamp' | 'glass' | 'repair' | 'note'

export interface CardInput {
  id: string
  title: string
  hint?: string
  tone?: CardTone
  icon?: CardIcon
  wheels?: readonly Wheel[]
  hold?: number
}

export interface Card extends Required<Omit<CardInput, 'hint' | 'wheels'>> {
  hint: string
  wheels: readonly Wheel[]
  shown: number
  until: number
}

export const cardDeck = { most: 3, hold: 4200 }

export class CardDeck {
  cards: readonly Card[] = []
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(private now: () => number = () => performance.now()) {}

  push = (input: CardInput) => {
    const now = this.now()
    const hold = input.hold ?? cardDeck.hold
    const card: Card = {
      id: input.id,
      title: input.title,
      hint: input.hint ?? '',
      tone: input.tone ?? 'info',
      icon: input.icon ?? 'note',
      wheels: input.wheels ?? [],
      hold,
      shown: this.cards.find((existing) => existing.id === input.id)?.shown ?? now,
      until: now + hold,
    }
    const rest = this.cards.filter((existing) => existing.id !== card.id)
    const kept = [card, ...rest].slice(0, cardDeck.most)
    for (const dropped of rest.slice(cardDeck.most - 1)) this.forget(dropped.id)
    this.cards = kept
    this.schedule(card)
    this.emit()
  }

  dismiss = (id: string) => {
    if (!this.cards.some((card) => card.id === id)) return
    this.forget(id)
    this.cards = this.cards.filter((card) => card.id !== id)
    this.emit()
  }

  clear = () => {
    for (const id of this.timers.keys()) this.forget(id)
    if (!this.cards.length) return
    this.cards = []
    this.emit()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private schedule(card: Card) {
    this.forget(card.id)
    if (!Number.isFinite(card.hold)) return
    this.timers.set(
      card.id,
      setTimeout(() => this.dismiss(card.id), card.hold),
    )
  }

  private forget(id: string) {
    const timer = this.timers.get(id)
    if (timer) clearTimeout(timer)
    this.timers.delete(id)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}

export const hudCards = new CardDeck()
