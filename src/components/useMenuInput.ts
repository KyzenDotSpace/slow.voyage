import { useEffect, useRef } from 'react'

type Move = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'

const keys: Record<string, Move> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'confirm',
  Escape: 'back',
}
const buttons: readonly (readonly [number, Move])[] = [
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
  [0, 'confirm'],
  [1, 'back'],
]
const push = 0.6

export function useMenuInput(actions: Partial<Record<Move, () => void>>) {
  const live = useRef(actions)
  live.current = actions
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const act = keys[event.key] && live.current[keys[event.key] as Move]
      if (!act || event.target instanceof HTMLSelectElement) return
      if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      event.stopPropagation()
      act()
    }
    let frame = 0
    let held: Set<Move> | null = null
    const read = () => {
      frame = requestAnimationFrame(read)
      const pad = navigator.getGamepads?.().find((item) => item?.connected)
      if (!pad) return
      const down = new Set<Move>()
      for (const [index, move] of buttons) if (pad.buttons[index]?.pressed) down.add(move)
      const [x = 0, y = 0] = pad.axes
      if (x < -push) down.add('left')
      if (x > push) down.add('right')
      if (y < -push) down.add('up')
      if (y > push) down.add('down')
      if (held) for (const move of down) if (!held.has(move)) live.current[move]?.()
      held = down
    }
    frame = requestAnimationFrame(read)
    window.addEventListener('keydown', press, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', press, true)
    }
  }, [])
}
