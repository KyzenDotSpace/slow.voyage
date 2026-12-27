import { afterEach, expect, jest, test } from 'bun:test'
import { CarDamage, type Chassis, type Impact } from './damage'
import { cardId, damageCard, hideDamage, showDamage } from './damage-cards'
import { CardDeck } from './hud-cards'

afterEach(() => {
  jest.useRealTimers()
})

const chassis: Chassis = {
  footprint: { front: 2.1, rear: 2, halfWidth: 0.85 },
  wheelbase: 2.7,
  track: 1.55,
  engineRear: false,
  wheels: 4,
}

const kerb = (speed: number): Impact => ({
  x: 0.8,
  s: 1.45,
  normalX: 1,
  normalS: 0.2,
  speed,
  material: 'rail',
})

function crashed() {
  const damage = new CarDamage()
  damage.configure(chassis)
  return damage
}

test('a leaking tyre card turns into a burst on the same card with the wheel lit', () => {
  const deck = new CardDeck()
  const damage = crashed()
  damage.strike(kerb(14))
  showDamage(damage.drain(), deck)
  const wheels = deck.cards.find((card) => card.id === cardId('wheels'))
  expect(wheels?.title).toBe('Front right tyre losing pressure')
  expect(wheels?.wheels).toContain('fr')
  expect(wheels?.action).toBe('repair')
  expect(wheels?.hold).toBe(damageCard.hold)
  damage.strike(kerb(30))
  showDamage(damage.drain(), deck)
  const burst = deck.cards.filter((card) => card.id === cardId('wheels'))
  expect(burst).toHaveLength(1)
  expect(burst[0]?.title).toBe('Front right tyre burst')
  expect(burst[0]?.tone).toBe('danger')
  deck.clear()
})

test('cards use the icon for what broke', () => {
  const deck = new CardDeck()
  const damage = crashed()
  damage.strike({ x: 0, s: 2.1, normalX: 0, normalS: 1, speed: 24, material: 'tree' })
  showDamage(damage.drain(), deck)
  const icons = deck.cards.map((card) => card.icon)
  expect(icons.length).toBeGreaterThan(0)
  for (const card of deck.cards) expect(card.id).toBe(cardId(card.icon as never))
  expect(icons.every((icon) => ['wheels', 'lamp', 'glass', 'engine', 'body'].includes(icon))).toBe(
    true,
  )
  deck.clear()
})

test('repair clears the damage cards without a card of its own', () => {
  const deck = new CardDeck()
  deck.push({ id: 'note', title: 'Link to this spot copied.' })
  const damage = crashed()
  damage.strike({ x: 0, s: 2.1, normalX: 0, normalS: 1, speed: 24, material: 'tree' })
  showDamage(damage.drain(), deck)
  hideDamage(deck)
  expect(deck.cards.map((card) => card.id)).toEqual(['note'])
  deck.clear()
})

test('a damage card fades after its hold and comes back for new damage', () => {
  jest.useFakeTimers()
  const deck = new CardDeck()
  const damage = crashed()
  damageCard.hold = 80
  damage.strike(kerb(14))
  showDamage(damage.drain(), deck)
  expect(deck.cards.map((card) => card.id)).toContain(cardId('wheels'))
  jest.advanceTimersByTime(140)
  expect(deck.cards).toEqual([])
  damage.strike(kerb(30))
  showDamage(damage.drain(), deck)
  expect(deck.cards.map((card) => card.title)).toContain('Front right tyre burst')
  damageCard.hold = 6000
  deck.clear()
})

test('tapping a damage card runs the registered repair', () => {
  const deck = new CardDeck()
  const damage = crashed()
  let repairs = 0
  const release = deck.handle('repair', () => {
    repairs++
    damage.repair()
    hideDamage(deck)
  })
  damage.strike(kerb(30))
  showDamage(damage.drain(), deck)
  expect(deck.handles('repair')).toBe(true)
  expect(deck.run(cardId('wheels'))).toBe(true)
  expect(repairs).toBe(1)
  expect(damage.damaged).toBe(false)
  expect(deck.cards).toEqual([])
  release()
  deck.clear()
})
