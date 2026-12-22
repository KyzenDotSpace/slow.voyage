import { type CSSProperties, useEffect, useRef } from 'react'
import { DrivingDisplay } from './components/DrivingDisplay'
import { Fork } from './components/Fork'
import { GaragePanel } from './components/GaragePanel'
import { Help } from './components/Help'
import { HudCards } from './components/HudCards'
import { LoadingCover } from './components/LoadingCover'
import { Modal } from './components/Modal'
import { MouseBar } from './components/MouseBar'
import { lights, Places, placeTitle } from './components/Places'
import { SettingsScreen } from './components/SettingsScreen'
import { VehiclePanel } from './components/VehiclePanel'
import { bodyFor } from './game/car-bodies'
import { carPictureFor, warmCarPicture } from './game/car-pictures'
import { calmDrive, IdlePointer, interactiveControls } from './game/idle-pointer'
import { vehicleNames } from './game/vehicles'
import { useTelemetry } from './telemetry'
import { useDrive } from './useDrive'

export function Drive() {
  const {
    canvas,
    engine,
    settings,
    state,
    telemetry,
    callouts,
    started,
    ready,
    loading,
    screen,
    setScreen,
    help,
    setHelp,
    error,
    setError,
    update,
    apply,
    start,
    pause,
    togglePhoto,
    touch,
    enterGarage,
    leaveGarage,
    skipGarage,
    garageJob,
  } = useDrive()
  const garaged = state.garage.phase !== 'idle'
  const driving = started && !garaged && !screen && !help && !state.paused && !state.photo
  const strayed = useTelemetry(
    telemetry,
    (live) => live.roadDistance > 9 && Math.abs(live.speed) < 2 && live.assistance === 'off',
  )
  const nextLight = () => {
    const at = lights.findIndex((light) => light.id === settings.daylight)
    const next = lights[(at + 1) % lights.length]
    if (next) update('daylight', next.id)
  }
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const release = (event: MouseEvent) => {
      if (event.detail === 0 || !(event.target instanceof Element)) return
      const control = event.target.closest('button, a')
      if (control instanceof HTMLElement && !control.closest('.settings-panel, .screen, dialog'))
        control.blur()
    }
    document.addEventListener('click', release)
    return () => document.removeEventListener('click', release)
  }, [])
  useEffect(() => {
    const apply = () => {
      const node = root.current
      if (!node) return
      node.dataset.steering = telemetry.state.steering.toFixed(4)
      node.dataset.boost = String(telemetry.state.boost)
    }
    apply()
    return telemetry.subscribe(apply)
  }, [telemetry])
  const calm = calmDrive({
    started,
    panel: screen !== null,
    help,
    paused: state.paused,
    photo: state.photo,
    garage: garaged,
    error: Boolean(error),
  })
  const idlePointer = useRef<IdlePointer | null>(null)
  const firstCalm = useRef(true)
  useEffect(() => {
    const node = root.current
    if (!node || !started) return
    const page = document.documentElement
    const watcher = new IdlePointer((idle) => {
      node.dataset.idle = String(idle)
      if (idle) page.dataset.cursor = 'hidden'
      else delete page.dataset.cursor
    })
    idlePointer.current = watcher
    const move = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (event.pointerType !== 'mouse' && target?.closest('.touch-controls, .hud-cards')) return
      watcher.move(Boolean(target?.closest(interactiveControls)))
    }
    const key = (event: KeyboardEvent) => watcher.key(event.code)
    const leave = () => watcher.leave()
    const exit = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') watcher.leave()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', move)
    window.addEventListener('keydown', key)
    window.addEventListener('blur', leave)
    page.addEventListener('pointerleave', exit)
    return () => {
      watcher.dispose()
      idlePointer.current = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', leave)
      page.removeEventListener('pointerleave', exit)
      delete node.dataset.idle
      delete page.dataset.cursor
    }
  }, [started])
  useEffect(() => {
    const watcher = idlePointer.current
    if (!watcher) return
    watcher.settle(calm, calm && firstCalm.current)
    if (calm) firstCalm.current = false
  }, [calm])
  const shownPicture = carPictureFor(settings)
  useEffect(() => {
    if (started) void warmCarPicture(shownPicture)
  }, [started, shownPicture])
  return (
    <main
      ref={root}
      className={`drive ${started ? 'is-driving' : 'is-welcome'} ${screen ? 'panel-open' : ''} ${started && state.paused ? 'is-paused' : ''} ${state.photo ? 'is-photo' : ''} ${garaged ? 'is-garage' : ''}`}
      style={{ '--paint': settings.color } as CSSProperties}
      data-controller={state.controller}
      data-landscape={settings.landscape}
      data-season={settings.season}
      data-daylight={settings.daylight}
      data-weather={settings.weather}
      data-vehicle={settings.vehicle}
      data-camera={settings.camera}
      data-directing={
        started && state.assistance === 'full' && settings.cinematicAutodrive && !state.photo
      }
      data-garage={state.garage.phase}
      data-grime={state.grime.toFixed(3)}
    >
      <canvas
        ref={canvas}
        aria-label="Interactive 3D scenic driving game. Use W A S D or arrow keys to drive."
      />
      <div className="scene-shade" />
      {started && settings.mouseEnabled && !screen && !help && !state.paused && (
        <MouseBar store={telemetry} />
      )}
      {started && !state.paused && !state.photo && !garaged && (
        <button type="button" className="pause-button" aria-label="Pause" onClick={pause}>
          <i />
          <i />
        </button>
      )}
      {!started && (
        <>
          <LoadingCover fraction={loading.fraction} ready={ready} />
          <section
            className={`intro ${ready ? 'is-ready' : 'is-loading'}`}
            aria-label="slow.voyage"
          >
            <h1 className="wordmark">slow.voyage</h1>
            <div className="intro-line">
              <button type="button" disabled={!ready} onClick={() => setScreen('places')}>
                {placeTitle(settings)}
              </button>
              <button type="button" disabled={!ready} onClick={nextLight}>
                {lights.find((light) => light.id === settings.daylight)?.label ?? 'Day'}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!ready}
                aria-busy={!ready}
                onClick={() => start()}
              >
                Drive
              </button>
              <button type="button" disabled={!ready} onClick={() => setScreen('garage')}>
                {bodyFor(settings)?.name ?? vehicleNames[settings.vehicle]}
              </button>
            </div>
            {!ready && (
              <div
                className="visually-hidden"
                role="progressbar"
                aria-label="Loading"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(loading.fraction * 100)}
              />
            )}
          </section>
        </>
      )}
      {started && (
        <DrivingDisplay
          store={telemetry}
          settings={settings}
          callouts={callouts}
          read={() => engine.current?.line() ?? null}
          touch={touch}
        />
      )}
      {screen === 'garage' && (
        <VehiclePanel settings={settings} apply={apply} onClose={() => setScreen(null)} />
      )}
      {screen === 'places' && (
        <Places
          settings={settings}
          apply={apply}
          onGo={() => {
            setScreen(null)
            if (state.paused) pause()
          }}
          onClose={() => setScreen(null)}
        />
      )}
      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          apply={apply}
          onQuality={(quality) => update('quality', quality)}
          assistance={state.assistance}
          onAssist={(mode) => {
            if (mode !== 'off') update('autodriveMode', mode)
            engine.current?.setAssistance(mode)
          }}
          controller={state.controller}
          mouse={typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches}
          onClose={() => setScreen(null)}
        />
      )}
      {started && state.paused && !screen && (
        <Fork
          onClose={pause}
          onPick={(way) => {
            if (way === 'Drive') return pause()
            setScreen(way === 'Garage' ? 'garage' : way === 'Places' ? 'places' : 'settings')
          }}
        />
      )}
      {state.photo && (
        <>
          <div className="photo-frame" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="photo-hint" role="status">
            <button
              type="button"
              className="photo-shutter"
              onClick={() => engine.current?.screenshot()}
            >
              Save photo <kbd>Enter</kbd>
            </button>
            <button type="button" className="photo-back" onClick={togglePhoto}>
              Back to the road <kbd>Esc</kbd>
            </button>
          </div>
        </>
      )}
      {driving && state.garageNear && (
        <button type="button" className="road-prompt" onClick={enterGarage}>
          Pull in to the garage <kbd>O</kbd>
        </button>
      )}
      {driving && !state.garageNear && strayed && (
        <button type="button" className="road-prompt" onClick={() => engine.current?.reset()}>
          Back to the road <kbd>R</kbd>
        </button>
      )}
      {started && garaged && (
        <GaragePanel
          settings={settings}
          status={state.garage}
          grime={state.grime}
          onJob={garageJob}
          onLeave={leaveGarage}
          onSkip={skipGarage}
        />
      )}
      {help && <Help onClose={() => setHelp(false)} />}
      {error && (
        <Modal onClose={() => setError('')}>
          <section className="dialog" role="alert">
            <p>{error}</p>
            <button type="button" className="primary-button" onClick={() => location.reload()}>
              Try again
            </button>
          </section>
        </Modal>
      )}
      <HudCards />
    </main>
  )
}
