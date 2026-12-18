export type CardTone = 'info' | 'warning' | 'danger'
export type Wheel = 'fl' | 'fr' | 'rl' | 'rr'
export type CardIcon = 'wheels' | 'engine' | 'body' | 'lamp' | 'glass' | 'repair' | 'note'

export const cardActions = {
  repair: { key: 'R', verb: 'repair' },
} as const

export type CardAction = keyof typeof cardActions

export const actionHint = (action: CardAction, touch: boolean) =>
  `${touch ? 'Tap' : `Press ${cardActions[action].key}`} to ${cardActions[action].verb}`

export interface CardInput {
  id: string
  title: string
  hint?: string
  action?: CardAction
  tone?: CardTone
  icon?: CardIcon
  wheels?: readonly Wheel[]
  hold?: number
}

export interface Card extends Required<Omit<CardInput, 'hint' | 'wheels' | 'action'>> {
  hint: string
  action: CardAction | null
  wheels: readonly Wheel[]
  shown: number
  until: number
}

export const cardDeck = { most: 3, hold: 4200 }

export class CardDeck {
  cards: readonly Card[] = []
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private handlers = new Map<CardAction, () => void>()

  constructor(private now: () => number = () => performance.now()) {}

  push = (input: CardInput) => {
    const now = this.now()
    const hold = input.hold ?? cardDeck.hold
    const card: Card = {
      id: input.id,
      title: input.title,
      hint: input.hint ?? '',
      action: input.action ?? null,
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

  handle = (action: CardAction, handler: () => void) => {
    this.handlers.set(action, handler)
    this.refresh()
    return () => {
      if (this.handlers.get(action) !== handler) return
      this.handlers.delete(action)
      this.refresh()
    }
  }

  handles = (action: CardAction | null) => action !== null && this.handlers.has(action)

  run = (id: string) => {
    const card = this.cards.find((existing) => existing.id === id)
    const handler = card?.action ? this.handlers.get(card.action) : undefined
    if (!handler) return false
    handler()
    this.dismiss(id)
    return true
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private refresh() {
    this.cards = [...this.cards]
    this.emit()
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
