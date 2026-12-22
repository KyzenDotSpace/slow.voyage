import {
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { DrivingCallouts } from '../game/callouts'
import { nitroLayout } from '../game/nitro'
import { type LineReading, type RoadOffset, roadAheadLayout } from '../game/road-ahead'
import type { Settings } from '../game/world'
import { type TelemetryStore, useTelemetry } from '../telemetry'

const line = { left: 30, right: 350, base: 128, bend: 26, reach: 92, width: 470, height: 160 }
const middle = (line.left + line.right) / 2
const roadScale = line.reach / roadAheadLayout.reach
const turnX = line.right + line.bend
const turnY = line.base - line.bend
const corner = `A ${line.bend} ${line.bend} 0 0 0 ${turnX} ${turnY}`
const restart = line.left + (line.right - line.left) * nitroLayout.restart
const learnt = 'slow-voyage-boosted'

const roadPath = (road: readonly RoadOffset[]) =>
  `M ${line.right} ${line.base} ${corner} ${road
    .map(
      ({ right, forward }) =>
        `L ${(turnX + right * roadScale).toFixed(1)} ${(turnY - forward * roadScale).toFixed(1)}`,
    )
    .join(' ')}`

const words = { pass: 'Close', oncoming: 'Close', thread: 'Close', speed: 'Fast' } as const

function useWord(callouts: DrivingCallouts) {
  const { queue } = callouts
  const read = () => queue.current
  const callout = useSyncExternalStore(queue.subscribe, read, read)
  return callout && callout.kind in words ? words[callout.kind as keyof typeof words] : ''
}

function useBoostLesson(store: TelemetryStore) {
  const boosting = useTelemetry(store, (state) => state.boost && state.assistance !== 'full')
  const [known, setKnown] = useState(() => {
    try {
      return localStorage.getItem(learnt) === 'yes'
    } catch {
      return false
    }
  })
  useEffect(() => {
    if (!boosting || known) return
    setKnown(true)
    try {
      localStorage.setItem(learnt, 'yes')
    } catch {}
  }, [boosting, known])
  return known
}

export function DrivingDisplay({
  store,
  settings,
  callouts,
  read,
  touch,
}: {
  store: TelemetryStore
  settings: Settings
  callouts: DrivingCallouts
  read: () => LineReading | null
  touch: (key: 'throttle' | 'brake' | 'steer' | 'boost', value: number) => void
}) {
  const root = useRef<HTMLElement>(null)
  const charge = useRef<SVGPathElement>(null)
  const road = useRef<SVGPathElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const live = useRef(read)
  live.current = read
  const metric = settings.units === 'km'
  const speed = useTelemetry(store, (state) =>
    Math.round(Math.abs(state.speed) * (metric ? 3.6 : 2.23694)),
  )
  const gear = useTelemetry(store, (state) => state.gear)
  const auto = useTelemetry(store, (state) => state.assistance === 'full')
  const pad = useTelemetry(store, (state) => state.controller === 'connected')
  const signal = useTelemetry(store, (state) => (state.blink ? state.signal : 'off'))
  const word = useWord(callouts)
  const known = useBoostLesson(store)
  useLayoutEffect(() => {
    let frame = 0
    let beat = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const now = live.current()
      const node = root.current
      if (!now || !node) return
      const level = now.charge.toFixed(3)
      charge.current?.setAttribute('stroke-dasharray', `${level} 1`)
      button.current?.style.setProperty('--charge', level)
      const state = now.boosting ? 'burning' : now.ready ? 'ready' : 'spent'
      if (node.dataset.boost !== state) node.dataset.boost = state
      if (node.dataset.strained !== String(now.strained))
        node.dataset.strained = String(now.strained)
      node.style.setProperty('--flow', now.flow.toFixed(2))
      if (beat++ % 3 === 0) road.current?.setAttribute('d', roadPath(now.road()))
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [])
  const hint = !known && !auto ? `${pad ? 'RB' : 'Shift'} to boost` : ''
  const said = word || hint || (auto ? 'Autodrive' : '')
  const hold = (press: () => void, release: () => void) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      press()
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
  })
  return (
    <section ref={root} className="driving" aria-label="Driving display" data-boost="ready">
      <svg className="line" viewBox={`0 0 ${line.width} ${line.height}`}>
        <title>{`${speed} ${metric ? 'kilometres' : 'miles'} per hour`}</title>
        <defs>
          <linearGradient
            id="road-fade"
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
            y1={turnY}
            y2={turnY - line.reach}
          >
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path className="line-road" ref={road} d={roadPath([{ right: 0, forward: 0 }])} />
        <path className="line-track" d={`M ${line.left} ${line.base} H ${line.right}`} />
        <path className="line-restart" d={`M ${restart} ${line.base - 6} v 12`} />
        <path
          className="line-charge"
          ref={charge}
          pathLength={1}
          strokeDasharray="1 1"
          d={`M ${line.left} ${line.base} H ${line.right}`}
        />
        <path className="line-limit" d={`M ${line.right - 30} ${line.base} H ${line.right}`} />
        <text className="line-gear" x={line.left} y={line.base - 13}>
          {gear}
        </text>
        <text className="line-speed" x={middle} y={line.base - 13}>
          {speed}
        </text>
        {(signal === 'left' || signal === 'hazard') && (
          <path className="line-signal" d={`M ${middle - 96} 74 l -11 11 l 11 11`} />
        )}
        {(signal === 'right' || signal === 'hazard') && (
          <path className="line-signal" d={`M ${middle + 96} 74 l 11 11 l -11 11`} />
        )}
      </svg>
      <p className="line-word" role="status" data-hint={said === hint && hint !== ''} key={said}>
        {said}
      </p>
      <div className="touch-controls">
        <div className="touch-steer">
          {[
            { label: 'Steer left', value: 1, shape: 'M 16 5 L 7 16 L 16 27' },
            { label: 'Steer right', value: -1, shape: 'M 8 5 L 17 16 L 8 27' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              aria-label={item.label}
              {...hold(
                () => touch('steer', item.value),
                () => touch('steer', 0),
              )}
            >
              <svg viewBox="0 0 24 32" aria-hidden="true">
                <path d={item.shape} />
              </svg>
            </button>
          ))}
        </div>
        <div className="touch-pedals">
          <button
            ref={button}
            type="button"
            className="touch-boost"
            {...hold(
              () => {
                touch('throttle', 1)
                touch('boost', 1)
              },
              () => {
                touch('boost', 0)
                touch('throttle', 0)
              },
            )}
          >
            <i aria-hidden="true" />
            <span>Boost</span>
          </button>
          <button
            type="button"
            {...hold(
              () => touch('brake', 1),
              () => touch('brake', 0),
            )}
          >
            Brake
          </button>
          <button
            type="button"
            {...hold(
              () => touch('throttle', 1),
              () => touch('throttle', 0),
            )}
          >
            Go
          </button>
        </div>
      </div>
    </section>
  )
}
