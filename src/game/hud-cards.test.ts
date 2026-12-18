import { expect, test } from 'bun:test'
import { actionHint, CardDeck, cardDeck } from './hud-cards'

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

test('a card with the same id replaces the one shown and moves to the top', () => {
  const deck = new CardDeck()
  deck.push({ id: 'tyre-fr', title: 'Front right losing pressure', hint: 'Press R to repair' })
  deck.push({ id: 'engine', title: 'Engine damage', icon: 'engine', tone: 'danger' })
  deck.push({ id: 'tyre-fr', title: 'Front right tyre burst', tone: 'danger', wheels: ['fr'] })
  expect(deck.cards.map((card) => card.id)).toEqual(['tyre-fr', 'engine'])
  expect(deck.cards[0]?.title).toBe('Front right tyre burst')
  expect(deck.cards[0]?.wheels).toEqual(['fr'])
  expect(deck.cards[1]).toMatchObject({ hint: '', icon: 'engine', tone: 'danger' })
  deck.clear()
})

test('only the newest cards stay on screen', () => {
  const deck = new CardDeck()
  for (let index = 0; index < cardDeck.most + 2; index++)
    deck.push({ id: `card-${index}`, title: `Card ${index}` })
  expect(deck.cards.map((card) => card.id)).toEqual(['card-4', 'card-3', 'card-2'])
  deck.clear()
  expect(deck.cards).toEqual([])
})

test('cards leave after their hold, and a lasting card stays until dismissed', async () => {
  const deck = new CardDeck()
  let changes = 0
  const stop = deck.subscribe(() => changes++)
  deck.push({ id: 'note', title: 'Sound muted.', hold: 20 })
  deck.push({ id: 'wheels', title: '2 tyres burst', hold: Number.POSITIVE_INFINITY })
  await settle(60)
  expect(deck.cards.map((card) => card.id)).toEqual(['wheels'])
  deck.dismiss('wheels')
  expect(deck.cards).toEqual([])
  expect(changes).toBe(4)
  stop()
})

test('pushing the same card again restarts its hold', async () => {
  const deck = new CardDeck()
  deck.push({ id: 'note', title: 'One', hold: 50 })
  await settle(30)
  deck.push({ id: 'note', title: 'Two', hold: 50 })
  await settle(35)
  expect(deck.cards.map((card) => card.title)).toEqual(['Two'])
  await settle(40)
  expect(deck.cards).toEqual([])
})

test('a repair card reads by input device and runs the action its owner registered', () => {
  const deck = new CardDeck()
  expect(actionHint('repair', false)).toBe('Press R to repair')
  expect(actionHint('repair', true)).toBe('Tap to repair')
  deck.push({ id: 'tyres', title: 'Two tyres burst', action: 'repair', hold: Infinity })
  expect(deck.handles('repair')).toBe(false)
  expect(deck.run('tyres')).toBe(false)
  let repairs = 0
  let changes = 0
  const stop = deck.subscribe(() => changes++)
  const release = deck.handle('repair', () => repairs++)
  expect(deck.handles('repair')).toBe(true)
  expect(changes).toBe(1)
  expect(deck.run('tyres')).toBe(true)
  expect(repairs).toBe(1)
  expect(deck.cards).toEqual([])
  release()
  expect(deck.handles('repair')).toBe(false)
  stop()
})
