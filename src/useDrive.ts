import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SettingsTab } from './components/SettingsPanel'
import { calloutTick } from './game/callout-sound'
import { DrivingCallouts } from './game/callouts'
import { findCalmStart } from './game/calm-start'
import { bodyFootprint } from './game/car-bodies'
import { adjustCruiseSpeed } from './game/cruise'
import {
  lowerRememberedTier,
  markQualityChosen,
  playerChoseQuality,
  weakerTier,
} from './game/device-tier'
import { nextDriveMode } from './game/drive-modes'
import { type DriveState, RoadEngine } from './game/engine'
import { reachableSpeed } from './game/engines'
import type { GarageJob } from './game/garage-session'
import { hudCards } from './game/hud-cards'
import { nextJourney } from './game/journeys'
import { LifetimeStore, Odometer } from './game/odometer'
import { cameras, loadSettings, rebuildsScene, storage } from './game/settings'
import { decodeSpot, encodeSpot } from './game/share'
import { meteredLink, slowLink, whenUnmetered } from './game/slow-link'
import { rosterKey, VehicleHistory, vehicleRoster } from './game/vehicle-roster'
import { defaults, type Settings } from './game/world'
import { TelemetryStore } from './telemetry'

const offlineFill = { delay: 20000, patience: 30000 }

function ask(worker: ServiceWorker, message: object) {
  return new Promise<unknown>((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(false), offlineFill.patience)
    channel.port1.onmessage = (event) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(event.data)
    }
    worker.postMessage(message, [channel.port2])
  })
}

async function keepLoaded(worker: ServiceWorker) {
  const loaded = performance
    .getEntriesByType('resource')
    .map((entry) => new URL(entry.name))
    .filter((url) => url.origin === location.origin)
    .map((url) => url.pathname)
  return (await ask(worker, { keep: [...new Set(loaded)] })) === true
}

const initial: DriveState = {
  speed: 0,
  boost: false,
  nitro: 1,
  distance: 0,
  altitude: 0,
  steering: 0,
  slip: 0,
  offroad: false,
  gear: 'N',
  revs: 0,
  limited: false,
  stalled: false,
  impact: 0,
  antilock: false,
  traction: false,
  stability: false,
  launch: 'idle',
  signal: 'off',
  blink: false,
  beam: 'auto',
  assistance: 'off',
  paused: false,
  fps: 60,
  controller: 'none',
  mouseSteering: 0,
  roadDistance: 0,
  roadBearing: 0,
  photo: false,
  garageNear: false,
  garage: { phase: 'idle', job: null, progress: 0, step: '', done: '', settling: false },
  grime: 0,
}
const noteCard = 'note'

export function useDrive() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<RoadEngine | null>(null)
  const minimap = useCallback((node: HTMLCanvasElement | null) => {
    engine.current?.minimap.attach(node)
  }, [])
  const [settings, setSettings] = useState<Settings>(defaults)
  const [state, setState] = useState(initial)
  const [telemetry] = useState(() => new TelemetryStore(initial))
  const [started, setStarted] = useState(false)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState({ fraction: 0, stage: 'stone' })
  const [panel, setPanel] = useState(false)
  const [help, setHelp] = useState(false)
  const [tab, setTab] = useState<SettingsTab>('journey')
  const [lifetime] = useState(() => new LifetimeStore())
  const [offline, setOffline] = useState(false)
  const [online, setOnline] = useState(true)
  const [error, setError] = useState('')
  const announce = useCallback((message: string, duration = 2800) => {
    hudCards.push({ id: noteCard, title: message, hold: duration })
  }, [])
  const teach = useCallback((lesson: string, message: string, duration = 4500) => {
    hudCards.teach({ id: `teach-${lesson}`, title: message, hold: duration })
  }, [])
  const settingsRef = useRef(settings)
  const rebuild = useRef<number | null>(null)
  const [callouts] = useState(() => new DrivingCallouts())
  const applySettings = (changes: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...changes }
    settingsRef.current = next
    const live = engine.current
    if (live && rebuildsScene(live.settings, next)) {
      if (rebuild.current === null)
        rebuild.current = requestAnimationFrame(() => {
          setTimeout(() => {
            rebuild.current = null
            engine.current?.setSettings(settingsRef.current)
          }, 0)
        })
    } else live?.setSettings(next)
    setSettings(next)
    try {
      localStorage.setItem('slow-voyage-settings', JSON.stringify(next))
    } catch {}
  }
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    if (key === 'quality') {
      markQualityChosen(storage())
      if (engine.current) engine.current.qualityChosen = true
    }
    applySettings({ [key]: value })
  }
  const cycleJourney = (direction: number) => {
    const next = nextJourney(settingsRef.current, direction)
    applySettings({
      landscape: next.landscape,
      season: next.season,
      daylight: next.daylight,
      weather: next.weather,
    })
  }
  const vehicleHistory = useRef(new VehicleHistory())
  const cycleVehicle = (direction: number) => {
    const history = vehicleHistory.current
    history.settle(rosterKey(settingsRef.current))
    const entry = direction < 0 ? history.back() : history.forward(vehicleRoster, Math.random())
    if (entry) applySettings(entry.patch)
  }
  const start = (auto = false) => {
    const instance = engine.current
    if (!instance) return
    instance.start(auto ? settingsRef.current.autodriveMode : 'off')
    setStarted(true)
    setPanel(false)
  }
  const pause = () => {
    if (!engine.current?.started) return
    engine.current.setPaused(!engine.current.paused)
  }
  const toggleAuto = () => {
    if (!engine.current) return
    if (!engine.current.started) start(true)
    else
      engine.current.setAssistance(
        engine.current.assistance === 'off' ? settingsRef.current.autodriveMode : 'off',
      )
  }
  const cycleAssistance = () => {
    const modes = ['full', 'steer', 'speed'] as const
    const next =
      modes[(modes.indexOf(settingsRef.current.autodriveMode) + 1) % modes.length] ?? 'full'
    update('autodriveMode', next)
  }
  const cycleDriveMode = () => update('driveMode', nextDriveMode(settingsRef.current.driveMode))
  const teachStall = () => teach('stall', 'Engine stalled. Press I to restart')
  const adjustCruise = (direction: number) => {
    const speed = adjustCruiseSpeed(
      settingsRef.current.cruiseSpeed,
      direction,
      settingsRef.current.units,
      reachableSpeed(settingsRef.current),
    )
    update('cruiseSpeed', speed)
  }
  const toggleDirector = () => {
    const next = !settingsRef.current.cinematicAutodrive
    update('cinematicAutodrive', next)
    const instance = engine.current
    if (next && instance?.started && instance.assistance !== 'full') instance.setAssistance('full')
    announce(next ? 'Cinematic autodrive on' : 'Cinematic autodrive off')
  }
  const cycleCamera = () => {
    if (!engine.current) return
    const next =
      cameras[(cameras.indexOf(engine.current.settings.camera) + 1) % cameras.length] ?? 'chase'
    update('camera', next)
  }
  const toggleMouse = () => {
    const enabled = !settingsRef.current.mouseEnabled
    update('mouseEnabled', enabled)
    if (enabled) teach('mouse', 'Move the mouse to steer, click to accelerate')
  }
  const loudness = useRef(defaults.volume)
  const toggleMute = () => {
    const current = settingsRef.current.volume
    if (current) loudness.current = current
    const next = current ? 0 : loudness.current || defaults.volume
    update('volume', next)
    engine.current?.audio.start(next)
  }
  const enterGarage = () => {
    if (engine.current?.enterGarage()) {
      setPanel(false)
      setHelp(false)
    }
  }
  const leaveGarage = () => {
    engine.current?.leaveGarage()
  }
  const skipGarage = () => {
    engine.current?.skipGarage()
  }
  const garageJob = (job: GarageJob) => {
    engine.current?.garageJob(job)
  }
  const togglePhoto = () => {
    const instance = engine.current
    if (!instance) return
    instance.setPhoto(!instance.photo)
    if (instance.photo) {
      setPanel(false)
      setHelp(false)
    }
  }
  const copyLink = () => {
    const instance = engine.current
    if (!instance) return
    const hash = encodeSpot({
      landscape: settingsRef.current.landscape,
      seed: settingsRef.current.seed,
      roadMode: settingsRef.current.roadMode,
      distance: instance.physics.s,
    })
    history.replaceState(null, '', hash)
    void navigator.clipboard
      ?.writeText(location.href)
      .then(() => announce('Link to this spot copied.'))
      .catch(() => announce('The link is in your address bar.'))
  }
  const handlers = useRef({
    togglePhoto,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleAssistance,
    cycleDriveMode,
    teachStall,
    adjustCruise,
    toggleMouse,
    toggleMute,
    cycleJourney,
    cycleVehicle,
    update,
    enterGarage,
    leaveGarage,
    skipGarage,
    applySettings,
  })
  handlers.current = {
    togglePhoto,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleAssistance,
    cycleDriveMode,
    teachStall,
    adjustCruise,
    toggleMouse,
    toggleMute,
    cycleJourney,
    cycleVehicle,
    update,
    enterGarage,
    leaveGarage,
    skipGarage,
    applySettings,
  }
  const startingDistance = useRef(0)
  useLayoutEffect(() => {
    const spot = decodeSpot(location.hash)
    const stored = loadSettings()
    const start = spot ?? findCalmStart(stored)
    startingDistance.current = start.distance
    const loaded = {
      ...stored,
      ...(spot && { landscape: spot.landscape, roadMode: spot.roadMode ?? 'winding' }),
      seed: start.seed,
    }
    setSettings(loaded)
    settingsRef.current = loaded
  }, [])
  useEffect(() => {
    if (!canvas.current) return
    let rendered = false
    let shown = ''
    setReady(false)
    const odometer = new Odometer(storage())
    lifetime.set(odometer.shown)
    const keepOdometer = () => odometer.keep()
    window.addEventListener('pagehide', keepOdometer)
    document.addEventListener('visibilitychange', keepOdometer)
    try {
      const instance = new RoadEngine(canvas.current, settingsRef.current)
      engine.current = instance
      if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_VOYAGE === 'yes') {
        Reflect.set(window, 'voyage', instance)
        Reflect.set(window, 'voyageCards', hudCards)
      }
      instance.travelTo(startingDistance.current)
      instance.onProgress = (fraction, stage) => setLoading({ fraction, stage })
      instance.workshop.onCustomize = (changes) => handlers.current.applySettings(changes)
      instance.qualityChosen = playerChoseQuality(storage())
      instance.onQuality = (quality) => {
        handlers.current.applySettings({ quality })
        if (!instance.qualityChosen) lowerRememberedTier(storage(), quality)
      }
      instance.onStrain = () => {
        if (!instance.qualityChosen)
          lowerRememberedTier(storage(), weakerTier(settingsRef.current.quality))
      }
      instance.onError = () =>
        setError('The renderer could not prepare the road. Reload to try again.')
      instance.onState = (state) => {
        if (!rendered) {
          rendered = true
          setReady(true)
        }
        telemetry.set(state)
        const steady = `${state.paused}/${state.photo}/${state.assistance}/${state.controller}/${state.garageNear}/${state.garage.phase}/${state.garage.job}/${state.garage.step}/${state.garage.done}/${state.garage.progress.toFixed(2)}/${state.grime.toFixed(2)}`
        if (steady !== shown) {
          shown = steady
          setState(state)
        }
        if (instance.started && odometer.record(state.distance)) lifetime.set(odometer.shown)
        if (instance.started) setStarted(true)
      }
      instance.onAction = (action) => {
        if (action === 'pause') handlers.current.pause()
        if (action === 'auto') handlers.current.toggleAuto()
        if (action === 'autoMode') handlers.current.cycleAssistance()
        if (action === 'driveMode') handlers.current.cycleDriveMode()
        if (action === 'stalled') handlers.current.teachStall()
        if (action === 'cruiseUp') handlers.current.adjustCruise(1)
        if (action === 'cruiseDown') handlers.current.adjustCruise(-1)
        if (action === 'camera') handlers.current.cycleCamera()
        if (action === 'director') handlers.current.toggleDirector()
        if (action === 'mouse') handlers.current.toggleMouse()
        if (action === 'mute') handlers.current.toggleMute()
        if (action === 'journeyNext') handlers.current.cycleJourney(1)
        if (action === 'journeyPrevious') handlers.current.cycleJourney(-1)
        if (action === 'vehicleNext') handlers.current.cycleVehicle(1)
        if (action === 'vehiclePrevious') handlers.current.cycleVehicle(-1)
        if (action === 'help') setHelp((current) => !current)
        if (action === 'photo') handlers.current.togglePhoto()
        if (action === 'garage') handlers.current.enterGarage()
        if (action === 'garageLeave') handlers.current.leaveGarage()
        if (action === 'garageSkip') handlers.current.skipGarage()
      }
    } catch {
      setError(
        'The road needs WebGL to render. Enable hardware acceleration in your browser, then reload to try again.',
      )
    }
    const connection = () => setOnline(navigator.onLine)
    connection()
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    return () => {
      odometer.keep()
      window.removeEventListener('pagehide', keepOdometer)
      document.removeEventListener('visibilitychange', keepOdometer)
      engine.current?.dispose()
      engine.current = null
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
      hudCards.clear()
    }
  }, [telemetry.set, lifetime.set])
  useEffect(() => {
    if (!ready) return
    let filling: ReturnType<typeof setTimeout> | undefined
    let waiting = () => {}
    const prefetch = () => engine.current?.openPrefetch()
    const fill = (worker: ServiceWorker, vehicles: boolean) => {
      clearTimeout(filling)
      filling = setTimeout(() => void ask(worker, { fill: true, vehicles }), offlineFill.delay)
    }
    const settle = async (worker: ServiceWorker | null) => {
      if (worker && (await keepLoaded(worker))) setOffline(true)
      prefetch()
      if (!worker) return
      const metered = meteredLink()
      if (!slowLink()) fill(worker, !metered)
      if (metered) waiting = whenUnmetered(() => fill(worker, true))
    }
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker
        .register('/sw.js')
        .then(async (registration) => {
          await navigator.serviceWorker.ready
          const worker = registration.installing ?? registration.waiting
          if (!worker) return settle(registration.active)
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') void settle(worker)
            if (worker.state === 'redundant') prefetch()
          })
        })
        .catch(prefetch)
    } else prefetch()
    return () => {
      clearTimeout(filling)
      waiting()
    }
  }, [ready])
  useEffect(() => {
    engine.current?.setControlsBlocked(panel || help)
  }, [panel, help])
  useEffect(() => {
    if (!started) return
    let frame = 0
    let last = performance.now()
    if (import.meta.env.DEV) Reflect.set(window, 'voyageCallouts', callouts)
    callouts.onCallout = (callout) => calloutTick(engine.current?.audio.chime ?? null, callout)
    const watch = (now: number) => {
      frame = requestAnimationFrame(watch)
      const dt = (now - last) / 1000
      last = now
      const instance = engine.current
      if (!instance) return
      const chosen = settingsRef.current
      const physics = instance.physics
      const manual =
        chosen.callouts &&
        instance.started &&
        !instance.paused &&
        !instance.photo &&
        !instance.workshop.session.active &&
        instance.assistance === 'off'
      const verge = physics.suspension.wheels.filter((wheel) => wheel.contact && !wheel.onRoad)
      callouts.update({
        dt,
        manual,
        player: {
          x: physics.x,
          s: physics.s,
          yaw: physics.yaw,
          speed: physics.speed,
          ...bodyFootprint(chosen),
        },
        cars: manual ? (instance.traffic?.nearby() ?? []) : [],
        contact: physics.impact > 0.15,
        offRoad: verge.length > 2,
      })
      if (!chosen.callouts) callouts.queue.clear()
    }
    frame = requestAnimationFrame(watch)
    return () => {
      cancelAnimationFrame(frame)
      callouts.onCallout = null
      callouts.reset(false)
      callouts.queue.clear()
    }
  }, [started, callouts])
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', settings.daylight === 'night' ? '#121a16' : '#73856d')
  }, [settings.daylight])
  const fullscreen = () => {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => announce('Fullscreen is unavailable'))
    else
      void document.documentElement
        .requestFullscreen()
        .catch(() => announce('Fullscreen is unavailable'))
  }
  const touch = (key: 'throttle' | 'brake' | 'steer' | 'boost', value: number) => {
    if (!engine.current) return
    engine.current.setTouch(key, value)
  }
  return {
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
    offline,
    online,
    error,
    setError,
    announce,
    update,
    apply: applySettings,
    start,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleVehicle,
    togglePhoto,
    toggleMute,
    copyLink,
    fullscreen,
    touch,
    enterGarage,
    leaveGarage,
    skipGarage,
    garageJob,
  }
}
