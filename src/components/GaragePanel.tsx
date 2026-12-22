import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { GarageJob, GarageStatus } from '../game/garage-session'
import {
  type Exhaust,
  exhaustNames,
  exhausts,
  paintSwatches,
  type RimFinish,
  rimFinishes,
  rimFinishLooks,
  rimFinishNames,
  type WheelStyle,
  wheelStyleNames,
  wheelStyles,
} from '../game/styling'
import { restyles } from '../game/wheel-styling'
import type { Settings } from '../game/world'

interface Props {
  settings: Settings
  status: GarageStatus
  grime: number
  onJob: (job: GarageJob) => void
  onLeave: () => void
  onSkip: () => void
}

const working: Record<GarageJob['kind'], string> = {
  wash: 'Washing',
  paint: 'Painting',
  wheels: 'Fitting wheels',
  exhaust: 'Fitting exhaust',
}

const spokeCounts: Record<Exclude<WheelStyle, 'factory'>, number> = {
  blade: 10,
  mesh: 20,
  turbine: 16,
  monoblock: 7,
}

function WheelGlyph({ style, finish }: { style: WheelStyle; finish: RimFinish }) {
  const tone = rimFinishLooks[finish].color
  const spokes =
    style === 'factory'
      ? []
      : Array.from({ length: spokeCounts[style] }, (_, index) => {
          const angle = (index / spokeCounts[style]) * Math.PI * 2
          const bend = style === 'turbine' ? 0.6 : style === 'mesh' ? (index % 2 ? 0.25 : -0.25) : 0
          const inner = 5
          const outer = 14
          return {
            x1: 20 + Math.cos(angle) * inner,
            y1: 20 + Math.sin(angle) * inner,
            x2: 20 + Math.cos(angle + bend) * outer,
            y2: 20 + Math.sin(angle + bend) * outer,
          }
        })
  return (
    <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
      <circle cx="20" cy="20" r="18.5" fill="#1d1f1f" />
      <circle cx="20" cy="20" r="14.5" fill="#2b2f31" stroke={tone} strokeWidth="1.6" />
      {style === 'factory' ? (
        <text x="20" y="23.5" textAnchor="middle" fontSize="9" fill={tone}>
          OEM
        </text>
      ) : (
        spokes.map((spoke) => (
          <line
            key={`${spoke.x1}-${spoke.y1}-${spoke.x2}`}
            {...spoke}
            stroke={tone}
            strokeWidth={style === 'monoblock' ? 4.2 : style === 'blade' ? 1.8 : 1.3}
            strokeLinecap="round"
          />
        ))
      )}
      <circle cx="20" cy="20" r="4" fill={tone} />
    </svg>
  )
}

export function GaragePanel({ settings, status, grime, onJob, onLeave, onSkip }: Props) {
  const [paint, setPaint] = useState(settings.color)
  const [style, setStyle] = useState<WheelStyle>(settings.wheelStyle)
  const [finish, setFinish] = useState<RimFinish>(settings.rimFinish)
  const [exhaust, setExhaust] = useState<Exhaust>(settings.exhaust)
  const busy = status.phase !== 'ready'
  const compact = busy || status.settling
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!compact && content.current) content.current.scrollTop = 0
  }, [compact])
  const wheelsAllowed = restyles(settings.vehicle)
  const heading = status.phase === 'working' && status.job ? working[status.job] : 'Garage'
  return (
    <aside
      className={`settings-panel garage-panel ${compact ? 'is-busy' : 'is-open'}`}
      aria-label="Garage"
    >
      <div className="panel-heading">
        <h2 aria-live="polite">{heading}</h2>
        {busy && (
          <button type="button" className="garage-skip" onClick={onSkip}>
            Skip
          </button>
        )}
      </div>
      <div className="garage-progress" aria-hidden={status.phase !== 'working'}>
        <span
          style={{
            width: `${Math.round((status.phase === 'working' ? status.progress : 0) * 100)}%`,
          }}
        />
      </div>
      <div className="panel-content" hidden={compact} ref={content}>
        <section className="setting-section">
          <h3>Dirt</h3>
          <div className="grime-meter" aria-hidden="true">
            <span style={{ width: `${Math.round(grime * 100)}%` }} />
          </div>
          <button
            type="button"
            className="garage-action"
            disabled={busy}
            onClick={() => onJob({ kind: 'wash' })}
          >
            Wash
          </button>
        </section>
        <section className="setting-section">
          <h3>Paint</h3>
          <div className="swatches garage-swatches">
            {paintSwatches.map((swatch) => (
              <button
                key={swatch.color}
                type="button"
                aria-label={`Paint ${swatch.name}`}
                title={swatch.name}
                aria-pressed={paint === swatch.color}
                className={paint === swatch.color ? 'selected' : ''}
                style={{ backgroundColor: swatch.color }}
                disabled={busy}
                onClick={() => setPaint(swatch.color)}
              >
                {paint === swatch.color && <Check size={13} />}
              </button>
            ))}
            <label className="custom-paint" title="Custom colour">
              <input
                type="color"
                value={paint}
                disabled={busy}
                aria-label="Custom colour"
                onChange={(event) => setPaint(event.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="garage-action"
            disabled={busy || paint.toLowerCase() === settings.color.toLowerCase()}
            onClick={() => onJob({ kind: 'paint', color: paint })}
          >
            Paint
          </button>
        </section>
        {wheelsAllowed && (
          <section className="setting-section">
            <h3>Wheels</h3>
            <div className="wheel-options">
              {wheelStyles.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={style === item ? 'selected' : ''}
                  aria-pressed={style === item}
                  disabled={busy}
                  onClick={() => setStyle(item)}
                >
                  <WheelGlyph style={item} finish={finish} />
                  <span>{wheelStyleNames[item]}</span>
                </button>
              ))}
            </div>
            <div className="segmented garage-finishes">
              {rimFinishes.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={finish === item ? 'selected' : ''}
                  aria-pressed={finish === item}
                  disabled={busy || style === 'factory'}
                  onClick={() => setFinish(item)}
                >
                  {rimFinishNames[item]}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="garage-action"
              disabled={
                busy ||
                (style === settings.wheelStyle &&
                  (style === 'factory' || finish === settings.rimFinish))
              }
              onClick={() => onJob({ kind: 'wheels', style, finish })}
            >
              Fit wheels
            </button>
          </section>
        )}
        <section className="setting-section">
          <h3>Exhaust</h3>
          <div className="segmented">
            {exhausts.map((item) => (
              <button
                key={item}
                type="button"
                className={exhaust === item ? 'selected' : ''}
                aria-pressed={exhaust === item}
                disabled={busy}
                onClick={() => setExhaust(item)}
              >
                {exhaustNames[item]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="garage-action"
            disabled={busy || exhaust === settings.exhaust}
            onClick={() => onJob({ kind: 'exhaust', exhaust })}
          >
            Fit exhaust
          </button>
        </section>
      </div>
      <div className="garage-footer" hidden={compact}>
        <button type="button" className="primary-button" disabled={busy} onClick={onLeave}>
          Drive out
        </button>
      </div>
    </aside>
  )
}
