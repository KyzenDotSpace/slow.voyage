import { expect, test } from 'bun:test'
import { CarDamage, type Chassis, type Impact } from './damage'
import { cardId, showDamage, showRepair } from './damage-cards'
import { CardDeck } from './hud-cards'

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
  expect(wheels?.title).toBe('Front right losing pressure')
  expect(wheels?.wheels).toContain('fr')
  expect(wheels?.action).toBe('repair')
  expect(wheels?.hold).toBe(Number.POSITIVE_INFINITY)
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

test('repair clears the damage cards and leaves a short repaired card', () => {
  const deck = new CardDeck()
  deck.push({ id: 'note', title: 'Manual driving' })
  const damage = crashed()
  damage.strike({ x: 0, s: 2.1, normalX: 0, normalS: 1, speed: 24, material: 'tree' })
  showDamage(damage.drain(), deck)
  showRepair(deck)
  expect(deck.cards.map((card) => card.id)).toContain('damage-repair')
  expect(deck.cards.some((card) => card.id.startsWith('damage-') && card.icon !== 'repair')).toBe(
    false,
  )
  expect(deck.cards.find((card) => card.id === 'damage-repair')?.hold).toBeLessThan(
    Number.POSITIVE_INFINITY,
  )
  deck.clear()
})

test('tapping a damage card runs the registered repair', () => {
  const deck = new CardDeck()
  const damage = crashed()
  let repairs = 0
  const release = deck.handle('repair', () => {
    repairs++
    damage.repair()
    showRepair(deck)
  })
  damage.strike(kerb(30))
  showDamage(damage.drain(), deck)
  expect(deck.handles('repair')).toBe(true)
  expect(deck.run(cardId('wheels'))).toBe(true)
  expect(repairs).toBe(1)
  expect(damage.damaged).toBe(false)
  expect(deck.cards.map((card) => card.id)).toEqual(['damage-repair'])
  release()
  deck.clear()
})
