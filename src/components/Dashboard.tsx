import { ArrowUp } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { modeTuning } from '../game/drive-modes'
import type { Landscape } from '../game/landscapes'
import { minimapLayout } from '../game/minimap'
import { placeAt } from '../game/places'
import { type Needle, stepNeedle, tachAngle, tachScale } from '../game/tachometer'
import type { Settings } from '../game/world'
import { type TelemetryStore, useTelemetry } from '../telemetry'

const speedScale = (units: Settings['units']) => (units === 'km' ? 3.6 : 2.23694)
const distanceScale = (units: Settings['units']) => (units === 'km' ? 1000 : 1609.344)

type Aids = Pick<Settings, 'antilock' | 'brakeDistribution' | 'tractionControl' | 'driveMode'>

function AidLamps({ store, aids }: { store: TelemetryStore; aids: Aids }) {
  const antilock = useTelemetry(store, (state) => state.antilock)
  const traction = useTelemetry(store, (state) => state.traction)
  const stability = useTelemetry(store, (state) => state.stability)
  const launch = useTelemetry(store, (state) => state.launch !== 'idle')
  const stalled = useTelemetry(store, (state) => state.stalled)
  const mode = modeTuning[aids.driveMode]
  const lamps = [
    {
      id: 'engine',
      label: 'ENGINE',
      active: stalled,
      off: false,
      steady: true,
      title: 'Engine stalled, press I to restart',
    },
    { id: 'launch', label: 'LAUNCH', active: launch, off: false, title: 'Launch control' },
    { id: 'abs', label: 'ABS', active: antilock, off: !aids.antilock, title: 'Antilock brakes' },
    {
      id: 'ebd',
      label: 'EBD',
      active: false,
      off: !aids.brakeDistribution,
      title: 'Brake force distribution',
    },
    {
      id: 'tcs',
      label: 'TCS',
      active: traction,
      off: !aids.tractionControl || mode.tractionHold === null,
      title: 'Traction control',
    },
    {
      id: 'esc',
      label: 'ESC',
      active: stability,
      off: mode.stability === null,
      title: 'Stability control',
    },
  ].filter((lamp) => lamp.active || lamp.off)
  if (!lamps.length) return null
  return (
    <span className="aid-lamps" aria-hidden="true">
      {lamps.map((lamp) => (
        <span
          key={lamp.id}
          className="aid-lamp"
          data-aid={lamp.id}
          data-state={lamp.off ? 'off' : 'steady' in lamp ? 'lit' : 'active'}
          title={'steady' in lamp ? lamp.title : `${lamp.title} ${lamp.off ? 'off' : 'working'}`}
        >
          {lamp.label}
          {lamp.off && <small>OFF</small>}
        </span>
      ))}
    </span>
  )
}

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
  const signal = useTelemetry(store, (state) => state.signal)
  const blink = useTelemetry(store, (state) => state.blink)
  const beam = useTelemetry(store, (state) => state.beam)
  const lit = (side: 'left' | 'right') =>
    blink && (signal === side || signal === 'hazard') ? 'on' : 'off'
  return (
    <>
      <span className="signal-lamp" data-side="left" data-state={lit('left')} aria-hidden="true" />
      <span
        className="signal-lamp"
        data-side="right"
        data-state={lit('right')}
        aria-hidden="true"
      />
      {(beam === 'low' || beam === 'high') && (
        <span
          className="beam-lamp"
          data-beam={beam}
          title={beam === 'high' ? 'Main beam' : 'Dipped beam'}
        >
          {beam === 'high' ? 'HIGH' : 'LOW'}
        </span>
      )}
      {beam === 'off' && (
        <span className="beam-lamp" data-beam="off">
          LIGHTS OFF
        </span>
      )}
    </>
  )
}

export function Gauge({
  store,
  units,
  manual,
  quiet,
  revs,
  redline,
  mode,
  aids,
  live,
  onNeutral,
}: {
  store: TelemetryStore
  units: Settings['units']
  manual: boolean
  quiet: boolean
  revs: boolean
  redline: number
  mode: string
  aids: Aids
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
  const boost = useTelemetry(store, (state) => state.boost)
  const nitro = useTelemetry(store, (state) => Math.round(state.nitro * 100))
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
        <span className="gauge-nitro" data-firing={boost} title="Boost charge">
          <span style={{ width: `${nitro}%` }} />
        </span>
      </div>
      <div className="gauge-foot">
        {!quiet && <SignalLamps store={store} />}
        <span className="gauge-mode">{mode}</span>
        <span className="gauge-lamps">
          {!quiet && boost && <span className="gauge-boost">BOOST</span>}
          {!quiet && <AidLamps store={store} aids={aids} />}
        </span>
      </div>
    </div>
  )
}

const shortDistance = (metres: number, units: Settings['units']) => {
  const value = metres / distanceScale(units)
  return `${value.toFixed(1)} ${units === 'km' ? 'km' : 'mi'}`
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
    Math.floor(state.distance / (distanceScale(units) / 10)),
  )
  const place = placeAt(seed, landscape, (travelled * distanceScale(units)) / 10)
  return (
    <section className="place" aria-label="Where you are">
      <span className="place-region">{place.region}</span>
      <span className="place-row">
        <span className="place-mark" aria-hidden="true" />
        <span className="place-name">{place.name}</span>
        <span className="place-ahead" title="Distance to the next place">
          {shortDistance(place.ahead, units)}
        </span>
      </span>
    </section>
  )
}

export function Trip({
  store,
  units,
  lifetime,
}: {
  store: TelemetryStore
  units: Settings['units']
  lifetime: number
}) {
  const tenths = useTelemetry(store, (state) =>
    Math.round((state.distance / distanceScale(units)) * 10),
  )
  const unit = units === 'km' ? 'km' : 'mi'
  return (
    <div className="trip">
      <span>
        <b>
          {(tenths / 10).toFixed(1)}
          <small> {unit}</small>
        </b>
        This drive
      </span>
      <span>
        <b>
          {Math.round(lifetime / distanceScale(units)).toLocaleString()}
          <small> {unit}</small>
        </b>
        All time
      </span>
    </div>
  )
}

export function RoadFinder({ store, units }: { store: TelemetryStore; units: Settings['units'] }) {
  const away = useTelemetry(store, (state) =>
    state.roadDistance > minimapLayout.guideDistance
      ? Math.round(state.roadDistance * (units === 'km' ? 1 : 3.28084))
      : 0,
  )
  if (!away) return null
  return (
    <div className="road-finder">
      ROAD {away} {units === 'km' ? 'm' : 'ft'}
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

export const turnBack = { from: 120, step: 10, turn: 15 }

export function TurnBack({ store, units }: { store: TelemetryStore; units: Settings['units'] }) {
  const away = useTelemetry(store, (state) =>
    state.roadDistance > turnBack.from
      ? Math.round((state.roadDistance * (units === 'km' ? 1 : 3.28084)) / turnBack.step) *
        turnBack.step
      : 0,
  )
  const bearing = useTelemetry(store, (state) =>
    Math.round((state.roadBearing * 180) / Math.PI / turnBack.turn),
  )
  if (!away) return null
  return (
    <div className="turn-back" role="status">
      <span style={{ transform: `rotate(${bearing * turnBack.turn}deg)` }}>
        <ArrowUp size={18} />
      </span>
      <b>Back to the road</b>
      <em>
        {away.toLocaleString()} {units === 'km' ? 'm' : 'ft'}
      </em>
    </div>
  )
}
