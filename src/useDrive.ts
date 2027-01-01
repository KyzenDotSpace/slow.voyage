import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RoomControls } from './components/RoomSection'
import type { SettingsTab } from './components/SettingsPanel'
import { initial } from './drive-state'
import { calloutTick } from './game/callout-sound'
import { DrivingCallouts } from './game/callouts'
import { findCalmStart } from './game/calm-start'
import { bodyFootprint } from './game/car-bodies'
import { adjustCruiseSpeed } from './game/cruise'
import {
  markQualityChosen,
  playerChoseQuality,
  recallLevel,
  rememberLevel,
  StrainVisit,
  strainedTier,
} from './game/device-tier'
import { nextDriveMode } from './game/drive-modes'
import { RoadEngine } from './game/engine'
import { reachableSpeed } from './game/engines'
import type { GarageJob } from './game/garage-session'
import { hudCards } from './game/hud-cards'
import { nextJourney } from './game/journeys'
import { LifetimeStore, Odometer } from './game/odometer'
import { summonScout } from './game/scout-link'
import { loadSettings, nextCamera, rebuildsScene, storage } from './game/settings'
import { decodeSpot, encodeSpot } from './game/share'
import { meteredLink, slowLink, whenUnmetered } from './game/slow-link'
import { rosterKey, VehicleHistory, vehicleRoster } from './game/vehicle-roster'
import { defaults, type Settings } from './game/world'
import { settingsPanel } from './late-parts'
import { keepName, loadName, wasInRoom } from './rooms/driver-name'
import { newRoomCode, readRoomHash, roomHash } from './rooms/protocol'
import type { RoomSession, RoomView } from './rooms/room-session'
import { explainFailure, startWords } from './start-failure'
import { TelemetryStore } from './telemetry'

if (typeof document !== 'undefined') summonScout()

const cacheFill = { delay: 20000, patience: 30000 }

function ask(worker: ServiceWorker, message: object) {
  return new Promise<unknown>((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(false), cacheFill.patience)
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

const noteCard = 'note'
const catchUpGap = 14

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
  const [panel, showPanel] = useState(false)
  const panelWanted = useRef(false)
  const setPanel = useCallback((open: boolean) => {
    panelWanted.current = open
    if (open) void settingsPanel().then(() => showPanel(panelWanted.current))
    else showPanel(false)
  }, [])
  useEffect(() => {
    if (ready) void settingsPanel()
  }, [ready])
  const [help, setHelp] = useState(false)
  const [tab, setTab] = useState<SettingsTab>('journey')
  const [lifetime] = useState(() => new LifetimeStore())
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
  const room = useRef<RoomSession | null>(null)
  const [roomView, setRoomView] = useState<RoomView | null>(null)
  const [naming, setNaming] = useState<{
    joining: boolean
    answer: (name: string | null) => void
  } | null>(null)
  const [placed, setPlaced] = useState(false)
  const enteringRoom = useRef(false)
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
    room.current?.share(next)
    try {
      localStorage.setItem(
        'slow-voyage-settings',
        JSON.stringify({ ...next, ...room.current?.solo }),
      )
    } catch {}
  }
  const choose = (changes: Partial<Settings>) => {
    if (room.current?.leaves(changes)) {
      leaveRoom()
      announce('You left the room for another road')
    }
    const allowed = room.current?.permit(changes) ?? changes
    if (allowed !== changes)
      announce(room.current?.racing ? 'Not during a race' : 'Only the host picks the journey here')
    applySettings(allowed)
  }
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    if (key === 'quality') {
      markQualityChosen(storage())
      if (engine.current) engine.current.qualityChosen = true
    }
    choose({ [key]: value })
  }
  const cycleJourney = (direction: number) => {
    const next = nextJourney(settingsRef.current, direction)
    choose({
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
    if (entry) choose(entry.patch)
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
  const refuseAuto = () =>
    announce(
      room.current?.racing
        ? 'No autodrive during a race'
        : 'The host turned autodrive off in this room',
    )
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
    const instance = engine.current
    if (!instance) return
    const directing = instance.directing()
    applySettings(nextCamera(settingsRef.current.camera, directing))
    if (directing) announce('Cinematic autodrive off')
  }
  const toggleMouse = () => {
    const enabled = !settingsRef.current.mouseEnabled
    update('mouseEnabled', enabled)
    if (enabled) teach('mouse', 'Move the mouse to steer, click to accelerate')
    else hudCards.dismiss('teach-mouse')
  }
  const loudness = useRef(defaults.volume)
  const toggleMute = () => {
    const current = settingsRef.current.volume
    if (current) loudness.current = current
    const next = current ? 0 : loudness.current || defaults.volume
    update('volume', next)
    engine.current?.audio.start(next)
  }
  const answerCall = () => {
    const instance = engine.current
    if (!instance) return
    if (instance.paused) instance.setPaused(false)
    if (instance.photo) instance.setPhoto(false)
    if (!instance.started) start()
    setPanel(false)
    setHelp(false)
  }
  const enterGarage = () => {
    if (room.current?.racing) return announce('Not during a race')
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
  const savePhoto = () => {
    engine.current?.screenshot()
    announce('Photo saved')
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
  const askName = (joining: boolean) =>
    new Promise<string | null>((resolve) =>
      setNaming({
        joining,
        answer: (name) => {
          setNaming(null)
          if (name) keepName(name)
          resolve(name)
        },
      }),
    )
  const enterRoom = async (code: string, name: string, mine: boolean) => {
    const { RoomSession } = await import('./rooms/room-session')
    const session = new RoomSession(
      code,
      name,
      settingsRef.current,
      {
        onView: (view) => {
          if (room.current === session) setRoomView(view)
        },
        onWorld: (world) => handlers.current.applySettings(world),
        onCar: (car) => handlers.current.applySettings(car),
        onNews: announce,
        onCall: () => handlers.current.answerCall(),
        onEnd: (words) => {
          if (room.current !== session) return
          handlers.current.leaveRoom()
          announce(words)
        },
      },
      mine,
    )
    room.current = session
    history.replaceState(null, '', roomHash(code))
    return session
  }
  const leaveRoom = () => {
    if (readRoomHash(location.hash))
      history.replaceState(null, '', location.pathname + location.search)
    const session = room.current
    if (!session) return
    room.current = null
    if (engine.current) session.detach(engine.current)
    session.close()
    setRoomView(null)
    const { traffic } = session.solo
    handlers.current.applySettings({ ...(traffic && { traffic }), ...session.own })
  }
  const inviteFriends = () => {
    if (navigator.share && matchMedia('(pointer: coarse)').matches)
      void navigator.share({ title: 'Drive with me', url: location.href }).catch(() => {})
    else copyInvite()
  }
  const copyInvite = () =>
    void navigator.clipboard
      ?.writeText(location.href)
      .then(() => announce('Invite link copied. Send it to your friends', 5000))
      .catch(() => announce('The invite link is in your address bar'))
  const joinRoom = async (code: string, name: string, mine = false) => {
    enteringRoom.current = true
    const session = await enterRoom(code, name, mine).finally(() => {
      enteringRoom.current = false
    })
    const arrival = await session.arrival
    if (room.current !== session) return null
    if (arrival) handlers.current.applySettings({ traffic: 'off' })
    return { session, spot: arrival?.spot ?? null }
  }
  const acceptInvite = async (code: string) => {
    const name = (wasInRoom(code) && loadName()) || (await askName(true))
    if (name) return joinRoom(code, name)
    leaveRoom()
    return null
  }
  const openRoom = async (name: string) => {
    if (room.current || enteringRoom.current) return
    const code = newRoomCode()
    history.replaceState(null, '', roomHash(code))
    copyInvite()
    try {
      const joined = await joinRoom(code, name, true)
      if (joined && engine.current) joined.session.attach(engine.current)
    } catch {
      leaveRoom()
      announce('Rooms cannot be reached')
    }
  }
  const showFriends = () => {
    setTab('friends')
    setPanel(true)
  }
  const driveWithFriends = async () => {
    const name = await askName(false)
    if (!name) return
    start()
    showFriends()
    await openRoom(name)
  }
  const renameDriver = (name: string) => {
    keepName(name)
    room.current?.rename(name)
  }
  const catchUp = (seat: number) => {
    const instance = engine.current
    const standing = room.current?.standing(seat)
    if (!instance || !standing || room.current?.racing) return
    instance.travelTo(Math.max(0, instance.physics.s + standing.ahead - catchUpGap))
    setPanel(false)
  }
  const fullscreen = () => {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => announce('Fullscreen is unavailable'))
    else
      void document.documentElement
        .requestFullscreen()
        .catch(() => announce('Fullscreen is unavailable'))
  }
  const handlers = useRef({
    togglePhoto,
    fullscreen,
    savePhoto,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleAssistance,
    cycleDriveMode,
    teachStall,
    refuseAuto,
    adjustCruise,
    toggleMouse,
    toggleMute,
    cycleJourney,
    cycleVehicle,
    update,
    answerCall,
    enterGarage,
    leaveGarage,
    skipGarage,
    applySettings,
    acceptInvite,
    leaveRoom,
  })
  handlers.current = {
    togglePhoto,
    fullscreen,
    savePhoto,
    pause,
    toggleAuto,
    cycleCamera,
    toggleDirector,
    cycleAssistance,
    cycleDriveMode,
    teachStall,
    refuseAuto,
    adjustCruise,
    toggleMouse,
    toggleMute,
    cycleJourney,
    cycleVehicle,
    update,
    answerCall,
    enterGarage,
    leaveGarage,
    skipGarage,
    applySettings,
    acceptInvite,
    leaveRoom,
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
    for (const press of window.takeEarlyPresses?.() ?? []) {
      if (press === 'Open settings') setPanel(true)
      if (press === 'Driving controls') setHelp(true)
      if (press === 'Mute sound' && loaded.volume) handlers.current.toggleMute()
    }
    const code = readRoomHash(location.hash)
    if (!code) {
      setPlaced(true)
      return
    }
    let gone = false
    void Promise.resolve()
      .then(() => (gone ? null : handlers.current.acceptInvite(code)))
      .then((joined) => {
        if (joined && joined.spot !== null) startingDistance.current = joined.spot
      })
      .catch(() => {
        if (gone) return
        handlers.current.leaveRoom()
        announce('The room cannot be reached', 6000)
      })
      .finally(() => {
        if (!gone) setPlaced(true)
      })
    return () => {
      gone = true
      room.current?.close()
      room.current = null
    }
  }, [announce, setPanel])
  useEffect(() => {
    const follow = () => {
      const code = readRoomHash(location.hash)
      if (code && code !== room.current?.code) location.reload()
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    if (!canvas.current || !placed) return
    let rendered = false
    let shown = ''
    let left = false
    const explain = async (usual: string) => {
      const words = await explainFailure(usual)
      if (!left) setError(words)
    }
    setReady(false)
    const odometer = new Odometer(storage())
    lifetime.set(odometer.shown)
    const keepOdometer = () => odometer.keep()
    window.addEventListener('pagehide', keepOdometer)
    document.addEventListener('visibilitychange', keepOdometer)
    try {
      const instance = new RoadEngine(canvas.current, settingsRef.current, startingDistance.current)
      engine.current = instance
      if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_VOYAGE === 'yes') {
        Reflect.set(window, 'voyage', instance)
        Reflect.set(window, 'voyageCards', hudCards)
      }
      instance.travelTo(startingDistance.current)
      room.current?.attach(instance)
      instance.onProgress = (fraction, stage) => setLoading({ fraction, stage })
      instance.workshop.onCustomize = (changes) => handlers.current.applySettings(changes)
      instance.qualityChosen = playerChoseQuality(storage())
      instance.earlier = recallLevel(storage())
      instance.onLevel = (level) => rememberLevel(storage(), level)
      const visit = new StrainVisit(storage())
      instance.onQuality = (quality, lasting) => {
        handlers.current.applySettings({ quality })
        if (lasting && !instance.qualityChosen) visit.dropped(quality)
      }
      instance.onStrain = (driven) => {
        const { quality } = settingsRef.current
        return driven ? visit.strained(quality) : strainedTier(quality)
      }
      instance.onCalm = () => {
        if (!instance.qualityChosen) visit.calm()
      }
      instance.onError = () => void explain(startWords.road)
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
        if (action === 'fullscreen') handlers.current.fullscreen()
        if (action === 'autoMode') handlers.current.cycleAssistance()
        if (action === 'driveMode') handlers.current.cycleDriveMode()
        if (action === 'stalled') handlers.current.teachStall()
        if (action === 'manualOnly') handlers.current.refuseAuto()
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
        if (action === 'photoSave') handlers.current.savePhoto()
        if (action === 'garage') handlers.current.enterGarage()
        if (action === 'garageLeave') handlers.current.leaveGarage()
        if (action === 'garageSkip') handlers.current.skipGarage()
      }
    } catch {
      void explain(startWords.graphics)
    }
    return () => {
      left = true
      odometer.keep()
      window.removeEventListener('pagehide', keepOdometer)
      document.removeEventListener('visibilitychange', keepOdometer)
      engine.current?.dispose()
      engine.current = null
      hudCards.clear()
    }
  }, [telemetry.set, lifetime.set, placed])
  useEffect(() => {
    if (!ready) return
    let filling: ReturnType<typeof setTimeout> | undefined
    let waiting = () => {}
    const prefetch = () => engine.current?.openPrefetch()
    const fill = (worker: ServiceWorker, vehicles: boolean) => {
      clearTimeout(filling)
      filling = setTimeout(() => void ask(worker, { fill: true, vehicles }), cacheFill.delay)
    }
    const settle = async (worker: ServiceWorker | null) => {
      if (worker) await keepLoaded(worker)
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
    engine.current?.setControlsBlocked(panel || help || naming !== null)
  }, [panel, help, naming])
  useLayoutEffect(() => {
    if (!panel && engine.current?.paused) engine.current.setPaused(false)
  }, [panel])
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
        !instance.workshop.active &&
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
  const touch = (key: 'throttle' | 'brake' | 'steer' | 'boost', value: number) => {
    if (!engine.current) return
    engine.current.setTouch(key, value)
  }
  const horn = (held: boolean) => engine.current?.sound(held)
  const flash = (held: boolean) => engine.current?.flash(held)
  const roomControls: RoomControls = {
    view: roomView,
    joining: naming?.joining ?? false,
    open: (name) => {
      naming?.answer(null)
      keepName(name)
      void openRoom(name)
    },
    join: (code) => {
      location.hash = roomHash(code)
    },
    invite: inviteFriends,
    rename: renameDriver,
    leave: leaveRoom,
    standing: (seat) => room.current?.standing(seat) ?? null,
    catchUp,
    rule: (change) => room.current?.rule(change),
    remove: (seat) => room.current?.remove(seat),
    board: () => room.current?.board() ?? null,
    startRace: (plan) => room.current?.startRace(plan),
    raceAgain: () => room.current?.raceAgain(),
    stopRace: () => room.current?.stopRace(),
    gather: () => room.current?.gather(),
    handOver: (seat) => room.current?.handOver(seat),
    closeResult: () => room.current?.closeResult(),
  }
  return {
    room: roomControls,
    showFriends,
    driveWithFriends: () => void driveWithFriends(),
    naming,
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
    apply: choose,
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
  }
}
