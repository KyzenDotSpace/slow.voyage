import { useState, useSyncExternalStore } from 'react'
import { useMenuInput } from './useMenuInput'

export const branches = ['Drive', 'Garage', 'Places', 'Settings'] as const
export type Branch = (typeof branches)[number]

interface Shape {
  road: string
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  hit: readonly [number, number, number, number]
}

interface Junction {
  width: number
  height: number
  shapes: Record<Branch, Shape>
}

const wide: Junction = {
  width: 1000,
  height: 640,
  shapes: {
    Drive: { road: 'M 500 640 V 130', x: 500, y: 100, anchor: 'middle', hit: [380, 30, 240, 190] },
    Garage: {
      road: 'M 500 640 V 470 C 500 390 450 350 370 350 H 130',
      x: 130,
      y: 326,
      anchor: 'start',
      hit: [110, 260, 330, 120],
    },
    Places: {
      road: 'M 500 640 V 400 C 500 320 550 280 630 280 H 870',
      x: 870,
      y: 256,
      anchor: 'end',
      hit: [560, 190, 330, 120],
    },
    Settings: {
      road: 'M 500 640 V 580 C 500 500 550 460 630 460 H 870',
      x: 870,
      y: 436,
      anchor: 'end',
      hit: [560, 370, 330, 120],
    },
  },
}

const tall: Junction = {
  width: 380,
  height: 720,
  shapes: {
    Drive: { road: 'M 190 720 V 170', x: 190, y: 146, anchor: 'middle', hit: [90, 90, 200, 130] },
    Garage: {
      road: 'M 190 720 V 490 C 190 430 160 400 110 400 H 14',
      x: 14,
      y: 382,
      anchor: 'start',
      hit: [0, 330, 170, 100],
    },
    Places: {
      road: 'M 190 720 V 410 C 190 350 220 320 270 320 H 366',
      x: 366,
      y: 302,
      anchor: 'end',
      hit: [210, 250, 170, 100],
    },
    Settings: {
      road: 'M 190 720 V 610 C 190 550 220 520 270 520 H 366',
      x: 366,
      y: 502,
      anchor: 'end',
      hit: [210, 450, 170, 100],
    },
  },
}

const upright = '(max-aspect-ratio: 1/1)'
const watch = (change: () => void) => {
  const query = matchMedia(upright)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

export function Fork({ onPick, onClose }: { onPick: (way: Branch) => void; onClose: () => void }) {
  const [way, setWay] = useState<Branch>('Drive')
  const portrait = useSyncExternalStore(
    watch,
    () => matchMedia(upright).matches,
    () => false,
  )
  const { width, height, shapes } = portrait ? tall : wide
  useMenuInput({
    up: () => setWay((from) => (from === 'Settings' ? 'Places' : 'Drive')),
    down: () => setWay((from) => (from === 'Drive' ? 'Places' : 'Settings')),
    left: () => setWay((from) => (from === 'Drive' || from === 'Garage' ? 'Garage' : 'Drive')),
    right: () => setWay((from) => (from === 'Garage' ? 'Drive' : 'Places')),
    confirm: () => onPick(way),
    back: onClose,
  })
  return (
    <section className="fork" aria-label="Paused">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMax meet">
        <title>Where to next</title>
        {branches.map((name) => (
          <path key={name} className="fork-road" d={shapes[name].road} />
        ))}
        <path key={way} className="fork-chosen" pathLength={1} d={shapes[way].road} />
        {branches.map((name) => {
          const { x, y, anchor, hit } = shapes[name]
          return (
            // biome-ignore lint/a11y/useSemanticElements: an SVG branch cannot be an HTML button
            <g
              key={name}
              role="button"
              tabIndex={0}
              aria-label={name}
              data-chosen={way === name}
              onPointerEnter={() => setWay(name)}
              onFocus={() => setWay(name)}
              onClick={() => onPick(name)}
              onKeyDown={(event) => event.key === ' ' && onPick(name)}
            >
              <rect x={hit[0]} y={hit[1]} width={hit[2]} height={hit[3]} />
              <text x={x} y={y} textAnchor={anchor}>
                {name}
              </text>
            </g>
          )
        })}
      </svg>
    </section>
  )
}
