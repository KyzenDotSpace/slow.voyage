import { type CSSProperties, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { DriveState } from '../game/engine'
import type { Landscape } from '../game/landscapes'
import { type LifetimeStore, odometerFigure, unitLength } from '../game/odometer'
import { placeAt } from '../game/places'
import { type Needle, stepNeedle, tachAngle, tachScale } from '../game/tachometer'
import type { Settings } from '../game/world'
import { type TelemetryStore, useTelemetry } from '../telemetry'

const speedScale = (units: Settings['units']) => (units === 'km' ? 3.6 : 2.23694)

const gauge = { size: 200, center: 100, rim: 92, sweep: 89 }
const onGauge = (angle: number, radius: number) => {
  const turn = (angle * Math.PI) / 180
  return [gauge.center + radius * Math.sin(turn), gauge.center - radius * Math.cos(turn)] as const
}
const gaugeArc = (from: number, to: number, radius: number) => {
  const [x0, y0] = onGauge(from, radius)
  const [x1, y1] = onGauge(to, radius)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

const boostArc = (() => {
  const [x0, y0] = onGauge(218, gauge.rim)
  const [x1, y1] = onGauge(142, gauge.rim)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${gauge.rim} ${gauge.rim} 0 0 0 ${x1.toFixed(2)} ${y1.toFixed(2)}`
})()

const boostCharge = (state: DriveState) => Math.round(state.nitro * 100) / 100

function BoostMeter({ store }: { store: TelemetryStore }) {
  const charge = useTelemetry(store, boostCharge)
  const boosting = useTelemetry(store, (state) => state.boost)
  return (
    <g className="gauge-boost" data-boosting={boosting}>
      <path className="gauge-boost-track" d={boostArc} />
      <path
        className="gauge-boost-charge"
        pathLength={1}
        strokeDasharray={`${charge} 1`}
        d={boostArc}
      />
      <text x={gauge.center} y={gauge.center + gauge.rim - 14}>
        BOOST
      </text>
    </g>
  )
}

export function BoostButton({
  store,
  touch,
}: {
  store: TelemetryStore
  touch: (key: 'boost', value: number) => void
}) {
  const charge = useTelemetry(store, boostCharge)
  const release = () => touch('boost', 0)
  return (
    <button
      type="button"
      className="touch-boost"
      aria-label="Boost"
      style={{ '--charge': charge } as CSSProperties}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        touch('boost', 1)
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      BOOST
    </button>
  )
}

function GaugeFace({ redline }: { redline: number }) {
  const scale = tachScale(redline)
  const at = (value: number) => tachAngle(value, scale.max)
  const halves = scale.max <= 4000
  return (
    <g className="gauge-face">
      <path className="gauge-rim" d={gaugeArc(at(0), at(scale.max), gauge.rim)} />
      <path className="gauge-red" d={gaugeArc(at(scale.redline), at(scale.max), gauge.rim - 2)} />
      {scale.ticks.map((value) => {
        const labelled = scale.labels.includes(value)
        const major = labelled || halves || value % 1000 === 0
        const [x0, y0] = onGauge(at(value), gauge.rim)
        const [x1, y1] = onGauge(at(value), gauge.rim - (labelled ? 9 : major ? 6 : 4))
        return (
          <line
            key={value}
            className={labelled ? 'gauge-tick major' : 'gauge-tick'}
            data-red={value > scale.redline}
            x1={x0}
            y1={y0}
            x2={x1}
            y2={y1}
          />
        )
      })}
      {scale.labels.map((value) => {
        const [x, y] = onGauge(at(value), gauge.rim - 21)
        return (
          <text key={value} className="gauge-label" data-red={value > scale.redline} x={x} y={y}>
            {value / 1000}
          </text>
        )
      })}
    </g>
  )
}

function SignalLamps({ store }: { store: TelemetryStore }) {
  const lit = useTelemetry(store, (state) =>
    state.blink && state.signal !== 'off' ? state.signal : 'off',
  )
  return (
    <>
      {(lit === 'left' || lit === 'hazard') && (
        <span className="signal-lamp" data-side="left" aria-hidden="true" />
      )}
      {(lit === 'right' || lit === 'hazard') && (
        <span className="signal-lamp" data-side="right" aria-hidden="true" />
      )}
    </>
  )
}

export function Gauge({
  store,
  units,
  manual,
  revs,
  redline,
  live,
  onNeutral,
}: {
  store: TelemetryStore
  units: Settings['units']
  manual: boolean
  revs: boolean
  redline: number
  live: () => number | null
  onNeutral: () => void
}) {
  const max = tachScale(redline).max
  const face = useMemo(() => <GaugeFace redline={redline} />, [redline])
  const pointer = useRef<SVGGElement>(null)
  const sweep = useRef<SVGPathElement>(null)
  const reading = useRef({ redline, max, live })
  reading.current = { redline, max, live }
  useLayoutEffect(() => {
    const hand = pointer.current
    const trail = sweep.current
    if (!hand || !trail) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const target = () => {
      const { redline, max, live } = reading.current
      return ((live() ?? store.state.revs) * redline) / max
    }
    let state: Needle = { position: target(), velocity: 0 }
    let shown = ''
    const draw = () => {
      const angle = tachAngle(state.position * reading.current.max, reading.current.max)
      const transform = `rotate(${angle.toFixed(2)} ${gauge.center} ${gauge.center})`
      if (transform === shown) return
      shown = transform
      hand.setAttribute('transform', transform)
      trail.style.strokeDashoffset = (1 - state.position).toFixed(4)
    }
    draw()
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      state = stepNeedle(state, target(), dt, calm.matches)
      draw()
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [store])
  const speed = useTelemetry(store, (state) =>
    Math.round(Math.abs(state.speed) * speedScale(units)),
  )
  const gear = useTelemetry(store, (state) => state.gear)
  const strain = useTelemetry(store, (state) =>
    (manual || state.gear === 'N') && state.revs > 0.9
      ? state.limited
        ? 'limit'
        : 'shift'
      : 'calm',
  )
  return (
    <div className="gauge" data-strain={strain} data-revs={revs}>
      <svg viewBox={`0 0 ${gauge.size} ${gauge.size}`} aria-hidden="true">
        {face}
        <path
          ref={sweep}
          className="gauge-sweep"
          pathLength={1}
          d={gaugeArc(tachAngle(0, max), tachAngle(max, max), gauge.sweep)}
        />
        <g ref={pointer} className="gauge-pointer">
          <line
            x1={gauge.center}
            y1={gauge.center - gauge.rim + 13}
            x2={gauge.center}
            y2={gauge.center - gauge.rim - 4}
          />
        </g>
        <BoostMeter store={store} />
      </svg>
      <div className="gauge-readout">
        <button
          type="button"
          className="gauge-gear"
          aria-label={gear === 'N' ? 'Neutral. Select to engage a gear' : 'Shift into neutral'}
          title="Neutral (Z)"
          onClick={onNeutral}
        >
          {gear}
        </button>
        <span className="gauge-speed">{speed}</span>
        <span className="gauge-unit">{units === 'km' ? 'km/h' : 'mph'}</span>
      </div>
      <SignalLamps store={store} />
    </div>
  )
}

export function PlaceCard({
  store,
  units,
  seed,
  landscape,
}: {
  store: TelemetryStore
  units: Settings['units']
  seed: number
  landscape: Landscape
}) {
  const travelled = useTelemetry(store, (state) =>
    Math.floor(state.distance / (unitLength(units) / 10)),
  )
  const place = placeAt(seed, landscape, (travelled * unitLength(units)) / 10)
  return (
    <section className="place" aria-label="Where you are">
      <span className="place-region">{place.region}</span>
      <span className="place-row">
        <span className="place-mark" aria-hidden="true" />
        <span className="place-name">{place.name}</span>
      </span>
    </section>
  )
}

function useLifetime(store: LifetimeStore, units: Settings['units']) {
  const read = () => odometerFigure(store.meters, units)
  return useSyncExternalStore(store.subscribe, read, read)
}

export function TotalDistance({
  store,
  units,
}: {
  store: LifetimeStore
  units: Settings['units']
}) {
  const figure = useLifetime(store, units)
  const unit = units === 'km' ? 'km' : 'mi'
  return (
    <p className="odometer">
      <span className="visually-hidden">Total distance </span>
      {figure}
      <small> {unit}</small>
    </p>
  )
}

export function Trip({ store, units }: { store: LifetimeStore; units: Settings['units'] }) {
  const figure = useLifetime(store, units)
  return (
    <div className="trip">
      <span>
        <b>
          {figure}
          <small> {units === 'km' ? 'km' : 'mi'}</small>
        </b>
        All time
      </span>
    </div>
  )
}

export function MouseBar({ store }: { store: TelemetryStore }) {
  const steer = useTelemetry(store, (state) => state.mouseSteering.toFixed(2))
  return (
    <div className="mouse-steering" data-mouse-steer={steer} aria-hidden="true">
      <div className="mouse-track">
        <i style={{ left: `${50 - Number(steer) * 50}%` }} />
      </div>
    </div>
  )
}
