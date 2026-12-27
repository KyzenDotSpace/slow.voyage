import { afterEach, beforeEach, expect, jest, test } from 'bun:test'
import { actionHint, CardDeck, cardDeck, stackCards, stackHint } from './hud-cards'

const settle = (ms: number) => jest.advanceTimersByTime(ms)

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

test('a card with the same id replaces the one shown and moves to the top', () => {
  const deck = new CardDeck()
  deck.push({ id: 'tyre-fr', title: 'Front right tyre losing pressure', hint: 'Press R to repair' })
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

test('a card fades out over the end of its hold, then leaves', () => {
  const deck = new CardDeck()
  let changes = 0
  const stop = deck.subscribe(() => changes++)
  deck.push({ id: 'note', title: 'Link to this spot copied.', hold: cardDeck.fade + 100 })
  settle(50)
  expect(deck.cards[0]?.leaving).toBe(false)
  settle(150)
  expect(deck.cards[0]?.leaving).toBe(true)
  settle(cardDeck.fade)
  expect(deck.cards).toEqual([])
  expect(changes).toBe(3)
  stop()
})

test('a lesson is taught once per session, even after the deck clears', () => {
  const deck = new CardDeck()
  expect(deck.teach({ id: 'teach-stall', title: 'Engine stalled. Press I to restart' })).toBe(true)
  deck.clear()
  expect(deck.teach({ id: 'teach-stall', title: 'Engine stalled. Press I to restart' })).toBe(false)
  expect(deck.cards).toEqual([])
  expect(deck.teach({ id: 'teach-mouse', title: 'Move the mouse to steer' })).toBe(true)
  deck.clear()
})

test('pushing the same card again restarts its hold', () => {
  const deck = new CardDeck()
  deck.push({ id: 'note', title: 'One', hold: 50 })
  settle(30)
  deck.push({ id: 'note', title: 'Two', hold: 50 })
  settle(35)
  expect(deck.cards.map((card) => card.title)).toEqual(['Two'])
  settle(40)
  expect(deck.cards).toEqual([])
})

test('a repair card reads by input device and runs the action its owner registered', () => {
  const deck = new CardDeck()
  expect(actionHint('repair', false)).toBe('Press R to repair')
  expect(actionHint('repair', true)).toBe('Tap to repair')
  deck.push({ id: 'tyres', title: 'Two tyres burst', action: 'repair' })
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

test('action cards stack instead of being pushed out by a burst of notices', () => {
  const deck = new CardDeck()
  for (const part of ['body', 'wheels', 'lamp', 'glass', 'engine'])
    deck.push({ id: `damage-${part}`, title: part, action: 'repair' })
  for (let index = 0; index < cardDeck.most + 2; index++)
    deck.push({ id: `note-${index}`, title: `Note ${index}` })
  const ids = deck.cards.map((card) => card.id)
  for (const part of ['body', 'wheels', 'lamp', 'glass', 'engine'])
    expect(ids).toContain(`damage-${part}`)
  expect(ids.filter((id) => id.startsWith('note-'))).toEqual(['note-4', 'note-3', 'note-2'])
  deck.clear()
})

test('cards that share an action stack under the newest one with a count', () => {
  const deck = new CardDeck()
  deck.push({ id: 'damage-body', title: 'Heavy impact', action: 'repair' })
  deck.push({
    id: 'damage-wheels',
    title: 'Front right tyre burst',
    action: 'repair',
  })
  deck.push({ id: 'note', title: 'Bonnet camera' })
  deck.push({ id: 'damage-engine', title: 'Engine damaged', action: 'repair' })
  const stacks = stackCards(deck.cards)
  expect(stacks.map(({ card, more }) => [card.title, more])).toEqual([
    ['Engine damaged', 2],
    ['Bonnet camera', 0],
  ])
  expect(stackHint(2, 'Tap to repair')).toBe('+2 more \u00b7 Tap to repair')
  expect(stackHint(0, 'Tap to repair')).toBe('Tap to repair')
  expect(stackHint(0, '')).toBe('')
  deck.clear()
})

test('running a stacked action clears every card in the stack', () => {
  const deck = new CardDeck()
  let repairs = 0
  const release = deck.handle('repair', () => repairs++)
  deck.push({ id: 'damage-body', title: 'Heavy impact', action: 'repair' })
  deck.push({ id: 'damage-glass', title: 'Windscreen cracked', action: 'repair' })
  deck.push({ id: 'note', title: 'Bonnet camera' })
  expect(deck.run('damage-glass')).toBe(true)
  expect(repairs).toBe(1)
  expect(deck.cards.map((card) => card.id)).toEqual(['note'])
  release()
  deck.clear()
})
