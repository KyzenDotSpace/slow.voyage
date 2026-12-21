export type CardTone = 'info' | 'warning' | 'danger'
export type Wheel = 'fl' | 'fr' | 'rl' | 'rr'
export type WheelPlan = 'car' | 'bike'
export type CardIcon = 'wheels' | 'engine' | 'body' | 'lamp' | 'glass' | 'note'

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
  plan?: WheelPlan
  hold?: number
}

export interface Card extends Required<Omit<CardInput, 'hint' | 'wheels' | 'action'>> {
  hint: string
  action: CardAction | null
  wheels: readonly Wheel[]
  shown: number
  until: number
  leaving: boolean
}

export const cardDeck = { most: 3, hold: 4200, fade: 600 }

export class CardDeck {
  cards: readonly Card[] = []
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private handlers = new Map<CardAction, () => void>()
  private taught = new Set<string>()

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
      plan: input.plan ?? 'car',
      hold,
      shown: this.cards.find((existing) => existing.id === input.id)?.shown ?? now,
      until: now + hold,
      leaving: false,
    }
    let passing = 0
    const kept: Card[] = []
    for (const entry of [card, ...this.cards.filter((existing) => existing.id !== card.id)]) {
      if (!entry.action && ++passing > cardDeck.most) this.forget(entry.id)
      else kept.push(entry)
    }
    this.cards = kept
    this.schedule(card)
    this.emit()
  }

  teach = (input: CardInput) => {
    if (this.taught.has(input.id)) return false
    this.taught.add(input.id)
    this.push(input)
    return true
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
    for (const done of this.cards.filter((existing) => existing.action === card?.action))
      this.dismiss(done.id)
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
    this.timers.set(
      card.id,
      setTimeout(
        () => {
          this.cards = this.cards.map((entry) =>
            entry.id === card.id ? { ...entry, leaving: true } : entry,
          )
          this.emit()
          this.timers.set(
            card.id,
            setTimeout(() => this.dismiss(card.id), Math.min(card.hold, cardDeck.fade)),
          )
        },
        Math.max(0, card.hold - cardDeck.fade),
      ),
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

export interface CardStack {
  card: Card
  more: number
}

export function stackCards(cards: readonly Card[], most = cardDeck.most): CardStack[] {
  const stacks: CardStack[] = []
  const byAction = new Map<CardAction, CardStack>()
  for (const card of cards) {
    const joined = card.action ? byAction.get(card.action) : undefined
    if (joined) {
      joined.more++
      continue
    }
    const stack = { card, more: 0 }
    if (card.action) byAction.set(card.action, stack)
    stacks.push(stack)
  }
  return stacks.slice(0, most)
}

export const stackHint = (more: number, hint: string) =>
  [more ? `+${more} more` : '', hint].filter(Boolean).join(' \u00b7 ')

export const hudCards = new CardDeck()
