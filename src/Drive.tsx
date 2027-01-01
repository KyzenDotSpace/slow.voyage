import {
  ArrowLeft,
  ArrowRight,
  Bus,
  Camera,
  Car,
  CarFront,
  CarTaxiFront,
  CircleHelp,
  Clapperboard,
  Expand,
  Lightbulb,
  Megaphone,
  Motorbike,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Route,
  Settings2,
  Truck,
  Users,
  Volume2,
  VolumeX,
  Warehouse,
  Zap,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { BoostButton, Gauge, MouseBar, PlaceCard, Trip } from './components/Dashboard'
import { GaragePanel } from './components/GaragePanel'
import { Help } from './components/Help'
import { CalloutBanner, HudCards } from './components/HudCards'
import { IconButton } from './components/IconButton'
import { LoadingCover } from './components/LoadingCover'
import { Modal } from './components/Modal'
import { NameForm } from './components/NameForm'
import { bodyFor } from './game/car-bodies'
import { carPictureFor, warmCarPicture } from './game/car-pictures'
import { assistanceLabels } from './game/controls'
import { fitCar } from './game/engines'
import { calmDrive, IdlePointer, restsOver } from './game/idle-pointer'
import { freshSeed } from './game/settings'
import { vehicleNames } from './game/vehicles'
import type { Vehicle } from './game/world'
import { settingsPanel } from './late-parts'
import { companyWords } from './rooms/room-words'
import { useDrive } from './useDrive'

const RoomHud = lazy(() => import('./components/RoomHud'))
const SettingsPanel = lazy(() =>
  settingsPanel().then(({ SettingsPanel }) => ({ default: SettingsPanel })),
)

const vehicleIcons: Record<Vehicle, typeof Car> = {
  touring: Car,
  roadster: CarFront,
  motorcycle: Motorbike,
  bus: Bus,
  pickup: Truck,
  hatchback: CarTaxiFront,
  supercar: Zap,
}

export function Drive() {
  const {
    canvas,
    minimap,
    engine,
    settings,
    state,
    telemetry,
    callouts,
    lifetime,
    started,
    ready,
    loading,
    panel,
    setPanel,
    help,
    setHelp,
    tab,
    setTab,
    error,
    setError,
    update,
    apply,
    start,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleVehicle,
    togglePhoto,
    savePhoto,
    toggleMute,
    copyLink,
    fullscreen,
    touch,
    horn,
    flash,
    enterGarage,
    leaveGarage,
    skipGarage,
    garageJob,
    room,
    showFriends,
    driveWithFriends,
    naming,
  } = useDrive()
  const cameBack = useRef(false)
  const turnBack = () => {
    cameBack.current = !naming?.joining
    naming?.answer(null)
  }
  const company = companyWords(room.view?.drivers.map((driver) => driver.name) ?? [])
  const garaged = state.garage.phase !== 'idle'
  const named = (mode: typeof state.assistance) =>
    mode === 'full' && settings.laneCruise ? 'Lane cruise' : assistanceLabels[mode]
  const autoLabel = named(state.assistance === 'off' ? settings.autodriveMode : state.assistance)
  const VehicleIcon = vehicleIcons[settings.vehicle]
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const release = (event: MouseEvent) => {
      if (event.detail === 0 || !(event.target instanceof Element)) return
      const control = event.target.closest('button, a')
      if (control instanceof HTMLElement && !control.closest('.settings-panel, dialog'))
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
    panel,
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
      watcher.move(restsOver(event.pointerType, target))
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
      className={`drive ${started ? 'is-driving' : 'is-welcome'} ${panel ? 'panel-open' : ''} ${state.paused ? 'is-paused' : ''} ${state.photo ? 'is-photo' : ''} ${garaged ? 'is-garage' : ''}`}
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
      {started && settings.mouseEnabled && !panel && !help && !state.paused && (
        <MouseBar store={telemetry} />
      )}
      <header className="topbar">
        {started ? (
          <nav className="hud-actions" aria-label="Drive controls">
            <div className="hud-rest">
              <div className="hud-tools">
                <IconButton
                  label={`${autoLabel} ${state.assistance !== 'off' ? 'on' : 'off'} (Y)`}
                  active={state.assistance !== 'off'}
                  onClick={toggleAuto}
                >
                  <Route />
                </IconButton>
                <IconButton label={`Change camera (${settings.camera})`} onClick={cycleCamera}>
                  <Camera />
                </IconButton>
                <IconButton
                  label={`Cinematic autodrive ${settings.cinematicAutodrive ? 'on' : 'off'} (J)`}
                  active={settings.cinematicAutodrive}
                  onClick={toggleDirector}
                >
                  <Clapperboard />
                </IconButton>
                <IconButton
                  label={`Switch vehicle (${bodyFor(settings)?.name ?? vehicleNames[settings.vehicle]})`}
                  onClick={() => cycleVehicle(1)}
                >
                  <VehicleIcon />
                </IconButton>
                <IconButton label="Reset car to road" onClick={() => engine.current?.reset()}>
                  <RotateCcw />
                </IconButton>
                <IconButton label="Fullscreen" onClick={fullscreen}>
                  <Expand />
                </IconButton>
                <IconButton
                  label="Drive with friends"
                  active={Boolean(room.view)}
                  onClick={showFriends}
                >
                  <Users />
                </IconButton>
                <IconButton label="Open settings" onClick={() => setPanel(true)}>
                  <Settings2 />
                </IconButton>
              </div>
              <IconButton
                label={settings.volume ? 'Mute sound' : 'Unmute sound'}
                onClick={toggleMute}
              >
                {settings.volume ? <Volume2 /> : <VolumeX />}
              </IconButton>
            </div>
            <IconButton label="Pause driving" onClick={pause}>
              <Pause />
            </IconButton>
          </nav>
        ) : (
          <div className="top-actions">
            <IconButton label="Driving controls" onClick={() => setHelp(true)}>
              <CircleHelp />
            </IconButton>
            <IconButton
              label={settings.volume ? 'Mute sound' : 'Unmute sound'}
              onClick={toggleMute}
            >
              {settings.volume ? <Volume2 /> : <VolumeX />}
            </IconButton>
            <IconButton label="Fullscreen" onClick={fullscreen}>
              <Expand />
            </IconButton>
            <IconButton label="Open settings" active={panel} onClick={() => setPanel(!panel)}>
              <Settings2 />
            </IconButton>
          </div>
        )}
      </header>
      {!started && (
        <>
          <LoadingCover fraction={loading.fraction} ready={ready} />
          <section
            className={`intro ${ready ? 'is-ready' : 'is-loading'}`}
            aria-label="Welcome to slow.voyage"
          >
            <h1 className="wordmark">slow.voyage</h1>
            {naming ? (
              <NameForm
                className="start-actions name-form"
                focused
                onName={naming.answer}
                onCancel={turnBack}
              >
                <button type="submit" className="primary-button">
                  {naming.joining ? 'Join the room' : 'Open a room'}
                </button>
                <button type="button" className="text-button" onClick={turnBack}>
                  {naming.joining ? 'Drive alone' : 'Back'}
                </button>
              </NameForm>
            ) : (
              <div className="start-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={!ready}
                  aria-busy={!ready}
                  onClick={() => start()}
                >
                  {ready ? (company ?? 'Start driving') : 'Preparing the road'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={!ready}
                  onClick={() => start(true)}
                >
                  Autodrive
                </button>
                {!room.view && (
                  <button
                    ref={(button) => {
                      if (cameBack.current) button?.focus()
                      cameBack.current = false
                    }}
                    type="button"
                    className="text-button"
                    disabled={!ready}
                    onClick={driveWithFriends}
                  >
                    Drive with friends
                  </button>
                )}
              </div>
            )}
            {!ready && (
              <div
                className="visually-hidden"
                role="progressbar"
                aria-label="Preparing the world"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(loading.fraction * 100)}
              />
            )}
          </section>
        </>
      )}
      {started && (
        <>
          <PlaceCard
            store={telemetry}
            units={settings.units}
            seed={settings.seed}
            landscape={settings.landscape}
          />
          <aside className="minimap" aria-label="Map of the road around you">
            <canvas ref={minimap} />
          </aside>
          <section className="telemetry" aria-label="Driving dashboard">
            <Gauge
              store={telemetry}
              units={settings.units}
              manual={settings.transmission === 'manual'}
              revs={settings.tachometer}
              redline={fitCar(settings).profile.redline}
              live={() => engine.current?.physics.revs() ?? null}
              onNeutral={() => engine.current?.toggleNeutral()}
            />
          </section>
          <div className="touch-controls">
            {room.view && (
              <div className="touch-signals">
                {[
                  { label: 'Horn', hold: horn, icon: Megaphone },
                  { label: 'Flash the headlights', hold: flash, icon: Lightbulb },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    aria-label={item.label}
                    onPointerDown={(event) => {
                      event.currentTarget.setPointerCapture(event.pointerId)
                      item.hold(true)
                    }}
                    onPointerUp={() => item.hold(false)}
                    onPointerCancel={() => item.hold(false)}
                    onLostPointerCapture={() => item.hold(false)}
                  >
                    <item.icon />
                  </button>
                ))}
              </div>
            )}
            <div>
              {[
                { label: 'Steer left', key: 'steer' as const, value: 1, icon: ArrowLeft },
                { label: 'Steer right', key: 'steer' as const, value: -1, icon: ArrowRight },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  aria-label={item.label}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId)
                    touch(item.key, item.value)
                  }}
                  onPointerUp={() => touch(item.key, 0)}
                  onPointerCancel={() => touch(item.key, 0)}
                  onLostPointerCapture={() => touch(item.key, 0)}
                >
                  <item.icon />
                </button>
              ))}
            </div>
            <div>
              {[
                { label: 'Brake', key: 'brake' as const, text: 'BRAKE' },
                { label: 'Accelerate', key: 'throttle' as const, text: 'GO' },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  aria-label={item.label}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId)
                    touch(item.key, 1)
                  }}
                  onPointerUp={() => touch(item.key, 0)}
                  onPointerCancel={() => touch(item.key, 0)}
                  onLostPointerCapture={() => touch(item.key, 0)}
                >
                  {item.text}
                </button>
              ))}
              <BoostButton store={telemetry} touch={touch} />
            </div>
          </div>
        </>
      )}
      {panel && (
        <Suspense>
          <SettingsPanel
            settings={settings}
            update={update}
            apply={apply}
            tab={tab}
            setTab={setTab}
            controller={state.controller}
            onClose={() => setPanel(false)}
            onNewJourney={() => {
              update('seed', freshSeed())
              engine.current?.reset()
            }}
            onShare={copyLink}
            onCapture={savePhoto}
            room={room}
          />
        </Suspense>
      )}
      {started && state.paused && !panel && (
        <Modal titleId="pause-title" onClose={pause} closeKey="KeyP" variant="is-menu">
          <section className="pause-dialog" aria-labelledby="pause-title">
            <h2 id="pause-title">Paused</h2>
            <nav className="pause-menu" aria-label="Paused">
              <button type="button" onClick={pause}>
                <Play size={18} /> Resume
              </button>
              {!garaged && (
                <button
                  type="button"
                  onClick={() => {
                    pause()
                    setPanel(true)
                  }}
                >
                  <Settings2 size={18} /> Settings
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  pause()
                  setHelp(true)
                }}
              >
                <CircleHelp size={18} /> Driving controls
              </button>
              {!garaged && (
                <button
                  type="button"
                  onClick={() => {
                    pause()
                    togglePhoto()
                  }}
                >
                  <Camera size={18} /> Photo mode
                </button>
              )}
            </nav>
            <Trip store={lifetime} units={settings.units} />
          </section>
        </Modal>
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
            <button type="button" className="photo-shutter" onClick={savePhoto}>
              Save photo
            </button>
            <button type="button" className="photo-back" onClick={togglePhoto}>
              Back to the road
            </button>
          </div>
        </>
      )}
      {started && state.garageNear && !garaged && !panel && !state.paused && !state.photo && (
        <button type="button" className="garage-prompt" onClick={enterGarage}>
          <Warehouse size={16} />
          Roadside garage
          <kbd>O</kbd>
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
      {help && !state.paused && <Help onClose={() => setHelp(false)} />}
      {error && (
        <Modal onClose={() => setError('')}>
          <section className="dialog" role="alert">
            <Mountain size={30} />
            <h2>A small detour.</h2>
            <p>{error}</p>
            <button type="button" className="primary-button" onClick={() => location.reload()}>
              Try again
            </button>
          </section>
        </Modal>
      )}
      {started && settings.callouts && <CalloutBanner callouts={callouts} />}
      {started &&
        room.view &&
        (room.view.drivers.length > 0 || room.view.racing || room.view.result) && (
          <Suspense>
            <RoomHud room={room} view={room.view} units={settings.units} color={settings.color} />
          </Suspense>
        )}
      <HudCards />
    </main>
  )
}
