import * as THREE from 'three'
import { carFlags } from '../rooms/car-frame'
import { allArrived, expectArrival } from './arrivals'
import {
  Atmosphere,
  atmosphereProfile,
  bounceLevel,
  bounceTint,
  daylight,
  fieldBounce,
  fillColor,
  fogReach,
  lightBalance,
  lightSun,
  noonWeight,
  scatterAir,
  scatterFor,
  sunOffset,
} from './atmosphere'
import { DriveAudio } from './audio'
import { away, idleTime, untouched } from './away'
import { rockSnow } from './boulders'
import { Calipers } from './calipers'
import { type CameraFraming, DrivingCamera, roadShake } from './camera'
import { bodyFootprint, bodyFor, type CarBody, retireBody, withholdBodies } from './car-bodies'
import { fitLamps } from './car-lamps'
import { carPicture, carPictureIds, warmCarPicture } from './car-pictures'
import { Cast } from './cast'
import {
  type AerialAir,
  CinematicPipeline,
  cinemaLook,
  mistFor,
  type skyAir,
  thickenAir,
} from './cinema'
import { cloudShade, setCloudSky } from './cloud-shade'
import { coachworkFor, dressVehicle } from './coachwork'
import type { Trunk } from './collision'
import {
  contactPatch,
  contactShade,
  contactShadow,
  layShade,
  restingShade,
  shapeUnderside,
  tyreShade,
  tyreShadow,
} from './contact-shadow'
import {
  automaticTarget,
  mergeManualInput,
  neutralInput,
  releaseAssistance,
  resolveInput,
  SteeringHandover,
  steers,
} from './controls'
import { applyCoveredColours } from './covered-colour'
import { Crash, resetPlan, tipped, turnedAcross } from './crash'
import { SceneCrossfade } from './crossfade'
import { crossingSnow } from './crossing-build'
import { crossingLayout, shelterAt, underRoof } from './crossings'
import { hideDamage, showDamage } from './damage-cards'
import { crackLook, type GlintSource } from './damage-view'
import { skipDarkLamps } from './dark-lamps'
import { FenceDebris } from './debris'
import { canvasRatio, limitedHardware } from './device'
import { type CollisionSet, Director, sceneryField } from './director'
import { DiscGlow } from './disc-glow'
import { showMirror } from './door-glass'
import { nearFirst, rankScene } from './draw-order'
import { driverEye } from './driver-eye'
import { effectsLevel, RoadEffects } from './effects'
import { fitCar } from './engines'
import { layFallenSigns } from './fallen-signs'
import { developOnFilm, undevelop } from './film'
import {
  type Drawn,
  drawAlone,
  drawables,
  drawInto,
  introductions,
  type Turn,
  unveiled,
} from './first-draws'
import { lineFree, sharpenPictures } from './first-look'
import type { RoadUser } from './following'
import type { FriendCall } from './friend-sound'
import type { Friends } from './friends'
import { Frontier } from './frontier'
import {
  type ControllerLook,
  type ControllerStatus,
  GamepadControls,
  type PadScreen,
  screenAction,
} from './gamepad'
import {
  choiceKey,
  type GarageChoice,
  GaragePrefetch,
  type GarageStep,
  garagePace,
  garagePlan,
  idle,
  inputShape,
  stored,
} from './garage-prefetch'
import type { GarageJob, GarageStatus } from './garage-session'
import { keptClear } from './garages'
import { nightfall } from './gauges'
import { nightWeight } from './grade'
import {
  createGraphicsRenderer,
  displayCapped,
  frameStrained,
  GpuClock,
  graphicsBudget,
  PlainFrame,
  renderWait,
  snapToShadowTexels,
  softwareRelief,
  textureDetail,
} from './graphics'
import { dropLight, meltSeconds, wiperLayout } from './grime'
import { farMurk, farThin, farVeil, nearestSight } from './ground'
import { groundLayout } from './ground-grid'
import { GroundScatter } from './ground-scatter'
import { railLook } from './guard-rail'
import { beamBlocked, beamWanted } from './high-beam'
import { HoodGauge } from './hood'
import { hudCards } from './hud-cards'
import { idleSteps } from './idle-steps'
import {
  beamGloom,
  beamHaze,
  headBeam,
  headlightCookies,
  insideBeams,
  Lamps,
  lampDemand,
  lampWarm,
  lampWeather,
  noseDive,
} from './lamps'
import { landmarkLayout, landmarksBetween } from './landmarks'
import { fieldTone, landscapeProfiles } from './landscapes'
import { castKinds, Life } from './life'
import { noCallers, noFlyers } from './life-sound'
import { Minimap, rasterAim, roadGuide } from './minimap'
import { mapCorner } from './minimap-survey'
import { MirrorTrees } from './mirror-trees'
import {
  browserPacing,
  inSlices,
  type LinkingProgram,
  MirrorWarmup,
  type Pacing,
  reflectiveParts,
  sendInSlices,
} from './mirror-warmup'
import {
  arrivalPose,
  createVehicleModel,
  positionVehicle,
  type VehicleModel,
  vehicleArrival,
} from './model'
import { bikeLooks, bikeUrl } from './motorcycle'
import { MouseControls } from './mouse'
import { nextOrigin, originAlong, originLayout, originSteps, worldZ } from './origin'
import { finishPaint, paintFinish } from './paint'
import { CarPhysics, type Input, type Telemetry } from './physics'
import { Pilot } from './pilot'
import { Precipitation } from './precipitation'
import { ProgramKeeper } from './program-keeper'
import {
  holdPlan,
  type Level,
  probesOn,
  QualityHold,
  quantizedScale,
  rampScale,
} from './quality-hold'
import type { RaceRun } from './race-run'
import { bulky, carFrame, heft, reactionLayout } from './reactions'
import { hideUnlit, probeDetail, ReflectionProbe } from './reflection-probe'
import { roadCoordinates, roadLayout } from './road'
import { RoadClosure } from './road-closure'
import { rainFalling } from './road-film'
import { dryTarmac, moonGloss, nightFilm, tarmacRatio, tarmacTone, wetLook } from './road-surface'
import { AntilockRumble, ShuntRumble } from './rumble'
import { dispatchScout } from './scout-link'
import { SeatedDriver } from './seated'
import { prepareBatching } from './section-batch'
import { SendAhead } from './send-ahead'
import { fitShadowsToSurfaces } from './shadow-filter'
import { holdShadowMap, shadowLayer } from './shadow-layer'
import { readShadowsLean } from './shadow-receiver'
import { shadowTwins } from './shadow-twins'
import {
  coveredExposure,
  placeShelter,
  shelterLight,
  shelterLit,
  tunnelLamps,
  uncovered,
} from './shelter'
import { speedSmear } from './shutter'
import { SignalLamps } from './signal-lamps'
import { CrashHazards, type HeadlightMode, highBeam, type Side, Signals } from './signals'
import { SimulationClock } from './simulation-clock'
import { ScenicSky, skyUniforms } from './sky'
import { HorizonTracer, horizonOpening, skyCover, skyline, skyVisibility } from './skyline'
import { chooseTextures, slowLink } from './slow-link'
import { snowCover, snowLies } from './snow'
import { SoftwareAntialias } from './software-antialias'
import { specimens } from './specimens'
import { drawnParts, openDrive, SpareTime, sparePlan } from './start-order'
import { keepBumpsFinite } from './steady-bump'
import { brushKept, primedGround, Terrain, terrainColors } from './terrain'
import { shadeTerrain, terrainLightMap } from './terrain-light'
import { Traffic, trafficLayout } from './traffic'
import type { TrafficVoice } from './traffic-sound'
import { treePooling } from './tree-pool'
import { cockpitLooks } from './trim'
import { allTrimSteps, allTrimTextures } from './trim-textures'
import { TrunkIndex, trunkReach } from './trunk-index'
import { impression, SkidMarks, trackSurface, trailLayout } from './tyre-trail'
import type { UltraPipeline } from './ultra'
import { DeckCourse, deckAmount, deckLook, deckShown } from './valley-deck'
import { vehicleMetrics } from './vehicles'
import { Wake, type WakeSource, wakeDensity, wakeLayout, wakeStrength } from './wake'
import { Water } from './water'
import { restyles } from './wheel-styling'
import { WiperBlades, Wipers, wiperSpeeds } from './wipers'
import { garageParts, Workshop } from './workshop'
import {
  type AssistanceMode,
  angleDifference,
  type CameraMode,
  clamp,
  damp,
  defaults,
  type Settings,
  World,
} from './world'

const paintBudget = 30
const retireDelay = 90
const compileGrace = 1.5
const landGrace = 8
const linkPoll = 8

function texturesIn(root: THREE.Object3D, visibleOnly = false) {
  const textures = new Set<THREE.Texture>()
  const collect = (value: unknown) => {
    if (value instanceof THREE.Texture && !value.isRenderTargetTexture) textures.add(value)
  }
  const collectTextures = (object: THREE.Object3D) => {
    if (!(object instanceof THREE.Mesh)) return
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) collect(value)
      if (material instanceof THREE.ShaderMaterial)
        for (const uniform of Object.values(material.uniforms)) collect(uniform.value)
    }
  }
  if (visibleOnly) root.traverseVisible(collectTextures)
  else root.traverse(collectTextures)
  return textures
}

export const garageFraming = {
  narrow: 640,
  side: 190,
  busy: 0,
  lift: 0.22,
  low: 0.06,
  handover: 2,
}
export const garageLight = { fill: 9, spot: 5, height: 4.4, across: 15.4, along: 3.2 }
export const lightingPace = { step: 0.5, reflection: 6 }
export const stormFlash = { shortest: 5, longest: 14, strength: 9, decay: 7 }

export interface DriveState extends Telemetry {
  assistance: AssistanceMode
  paused: boolean
  fps: number
  controller: ControllerStatus
  mouseSteering: number
  roadDistance: number
  roadBearing: number
  photo: boolean
  garageNear: boolean
  garage: GarageStatus
  grime: number
  signal: 'off' | 'left' | 'right' | 'hazard'
  blink: boolean
  beam: HeadlightMode | 'high'
}
const quietRoad: readonly TrafficVoice[] = []
const quietFriends: readonly FriendCall[] = []
const noCars: readonly RoadUser[] = []
const noWakes: readonly WakeSource[] = []

export const tailSpill = {
  reach: 9,
  tail: 0.6,
  stop: 1.4,
  angle: 1.15,
  penumbra: 0.7,
  aim: 3,
  drop: 3,
  back: 0.12,
  lower: 0.1,
  wet: 1,
  streak: [5, 8] as const,
}

export const cabinLight = {
  color: 0xff9a4c,
  bay: 0xffe6c2,
  intensity: 0.13,
  ungraded: 0.4,
  reach: 1.6,
  angle: 1.2,
  below: 0.24,
  ahead: 0.3,
  toward: 0.6,
  drop: 0.12,
} as const

export class RoadEngine {
  renderer: THREE.WebGLRenderer
  antialiasing: SoftwareAntialias | null
  plain: PlainFrame
  cinema: CinematicPipeline | null = null
  ultra: UltraPipeline | null = null
  mirror: ReflectionProbe | null = null
  private mirrorHidden: THREE.Object3D[] = []
  mirrorTrees: MirrorTrees | null = null
  private tailHeld: number[] = []
  private signalLamps: SignalLamps
  private reflectPlants = (camera: THREE.PerspectiveCamera) => {
    this.terrain.boulders?.reflect(camera, originAlong())
    const { mirror } = this
    if (mirror) this.mirrorTrees?.aim(camera, mirror.target.width, mirror.introducing)
  }
  private eachLoosePlant = (visit: (plant: THREE.Object3D | null) => void) => {
    const { scenery, tiles, palmMaterial, boulders } = this.terrain
    for (const { item } of scenery.field.visible()) {
      visit(item.cards)
      visit(item.brush)
    }
    for (const tile of tiles.values())
      for (const plant of tile.children)
        if (plant instanceof THREE.Mesh && plant.material === palmMaterial) visit(plant)
    for (const stones of boulders?.group.children ?? []) if (stones.layers.mask === 1) visit(stones)
  }
  warmth: MirrorWarmup | null = null
  ultraKit: typeof import('./ultra') | null = null
  ultraPending: Promise<void> | null = null
  ultraLate = false
  quality = new QualityHold()
  gpuClock: GpuClock | null = null
  scaleShown = 1
  scaleApplied = 1
  shadowQuality: Settings['quality']
  automatic = false
  qualityChosen = false
  earlier: Level | null = null
  onLevel?: (level: Level) => void
  onStrain?: (driven: boolean) => Settings['quality']
  onCalm?: () => void
  handover = new SteeringHandover()
  pilot = new Pilot((Math.random() * 2 ** 31) | 0)
  private towed = 0
  private mended = 0
  redraw = false
  framePace = 1 / 60
  frameJitter = 0
  dayClock = 0
  lifeClock = 0
  life: Life | null = null
  cast: Cast | null = null
  traffic: Traffic | null = null
  friends: Friends | null = null
  gate: { waiting: boolean; open(seconds: number): number } | null = null
  race: RaceRun | null = null
  trafficFetched: Promise<unknown> | null = null
  trafficAsked = false
  private bodyArrived = () => {}
  private carArrived: Promise<void> = Promise.resolve()
  contact = contactShadow()
  seated = new SeatedDriver()
  wheelShade = tyreShadow(4)
  groundShare = 1
  groundField = new THREE.Color()
  groundLevel = 1
  mistAmount = 0
  aerial: AerialAir | null = null
  deck = { amount: 0, afterRain: 0, top: 0, floor: 0, swell: 0 }
  deckCourse = new DeckCourse()
  deckPose: ReturnType<World['road']> | undefined
  wheelMatrix = new THREE.Matrix4()
  effects: RoadEffects | null = null
  lamps: Lamps
  lampLevel = 0
  weatherLamps = 0
  lampDim = 0
  lampForced = false
  noon = 0
  day = 0
  white = 0
  night = 0
  exposureBase = 1
  cloudBase = 0
  shelter = { camera: 0, seen: 0, lamps: 0 }
  beamHaze = 0
  beamHazeDry = 0
  rainfall = 0
  snowfall = 0
  skids = new SkidMarks()
  discGlow = new DiscGlow()
  calipers = new Calipers()
  wake: Wake | null = null
  debris = new FenceDebris()
  horizon = new HorizonTracer()
  skyOpen = 1
  private skyWatch = Number.POSITIVE_INFINITY
  private canopyOver = 0
  wetRoad = false
  gloom = 0
  private travel = new THREE.Vector3()
  private skyTone = new THREE.Color()
  private lampFront = new THREE.Vector3()
  private lampBack = new THREE.Vector3()
  private lampSpread = 0
  photo = false
  private photoReturn: CameraFraming | null = null
  onProgress?: (fraction: number, stage: 'stone' | 'hills' | 'light') => void
  software = false
  retired: UltraPipeline | null = null
  shadowWarming: THREE.WebGLRenderTarget | null = null
  retiredFrames = 0
  compiling: Promise<unknown> | null = null
  onQuality?: (quality: Settings['quality'], lasting: boolean) => void
  private releaseRepair = () => {}
  crash = new Crash()
  crashHazards = new CrashHazards()
  rumble = new AntilockRumble()
  shuntRumble = new ShuntRumble()
  lightingAt = 0
  reflectionAt = Number.NEGATIVE_INFINITY
  dark = false
  lightning = { next: 6, flash: 0, base: 0 }
  cinemaBlocked = false
  private skyDensity = 0
  budgetReadout = {
    quality: 'high',
    target: holdPlan.slow * 1000,
    median: 0,
    scale: 1,
    steps: 0,
    phase: 'waiting',
    gpu: 0,
  }
  scene = Object.assign(new THREE.Scene(), { matrixWorldAutoUpdate: false })
  camera = new THREE.PerspectiveCamera(68, 1, nearestSight, 3600)
  settings: Settings
  world: World
  physics: CarPhysics
  private ahead: SendAhead
  frontier = new Frontier()
  closure: RoadClosure
  minimap: Minimap
  water: Water
  terrain: Terrain
  scatter: GroundScatter | null = null
  car: VehicleModel
  incoming: VehicleModel | null = null
  audio = new DriveAudio()
  atmosphere: Atmosphere
  precipitation: Precipitation
  sun = new THREE.DirectionalLight('#fff3d5', 2.5)
  ambient = new THREE.HemisphereLight('#dae9ec', '#9ba47c', 1.9)
  headlights: THREE.SpotLight[] = []
  signals = new Signals()
  wipers = new Wipers()
  wiperBlades = new WiperBlades()
  private stallsHeard = 0
  private dippedCookie: THREE.DataTexture | null = null
  private mainCookie: THREE.DataTexture | null = null
  spill = new THREE.SpotLight(cabinLight.bay, 0, 60, 0.4, 1, 0)
  tailGlow = [0, 1].map(
    () =>
      new THREE.SpotLight('#ff2812', 0, tailSpill.reach, tailSpill.angle, tailSpill.penumbra, 2),
  )
  lampGloom = 1
  cabinEye = driverEye('touring')
  sky: ScenicSky
  frame = 0
  arrival = vehicleArrival.duration
  sunHeight = 110
  started = false
  driven = false
  paused = false
  idle = 0
  assistance: AssistanceMode = 'off'
  private manualOnly = false
  controlsBlocked = false
  keys = new Set<string>()
  touch: Input = { ...neutralInput }
  controller = new GamepadControls()
  controllerInput: Input = { ...neutralInput }
  controllerLook: ControllerLook = { x: 0, y: 0, zoom: 0 }
  controllerStatus: ControllerStatus = 'none'
  mouse = new MouseControls()
  lookPointer: number | null = null
  lookButton = 0
  lastTime = 0
  simulation = new SimulationClock()
  held = { x: 0, y: 0, s: 0, yaw: 0, pitch: 0, roll: 0 }
  shown: CarPhysics | null = null
  driver = { x: 0, y: 0, s: 0, yaw: 0, speed: 0, halfWidth: 1, front: 2, rear: 2 }
  trafficDriver = { x: 0, s: 0, yaw: 0, speed: 0, halfWidth: 1, front: 2, rear: 2 }
  lifeAlarm = -10
  shiftQueue = 0
  neutral = false
  lastPace = 0
  workshop: Workshop
  private readonly limited = limitedHardware()
  bikeLooks: ReturnType<typeof bikeLooks> | null = null
  keeper: ProgramKeeper
  prefetch: GaragePrefetch<GarageStep> | null = null
  prefetchOpen = false
  private prefetchShown = -1
  private prefetchLook = ''
  private inputSteady = 0
  private inputHeld = ''
  cockpitLooks: ReturnType<typeof cockpitLooks> | null = null
  bayLit = false
  bayFill = new THREE.PointLight('#fff1dc', 0, 26, 1.1)
  handLook = new THREE.Vector3()
  handEye = new THREE.Vector3()
  mirrorCentre = new THREE.Vector3()
  chaseEye = new THREE.Vector3()
  blendLook = new THREE.Vector3()
  blendTurn = new THREE.Quaternion()
  chaseTurn = new THREE.Quaternion()
  departing = 1
  garageFov = 0
  garageCuts = 0
  viewShift = { x: 0, y: 0 }
  sunReach = new THREE.Vector3()
  sunToward = new THREE.Vector3()
  lastTelemetry = 0
  view = new DrivingCamera(this.camera)
  readonly director = new Director()
  private directed: { world: World; set: CollisionSet } | null = null
  hood = new HoodGauge()
  disposed = false
  crossfade: SceneCrossfade
  rendered = false
  frameRate = 60
  onState?: (state: DriveState) => void
  onError?: () => void
  onAction?: (
    action:
      | 'pause'
      | 'auto'
      | 'fullscreen'
      | 'camera'
      | 'help'
      | 'autoMode'
      | 'stalled'
      | 'driveMode'
      | 'manualOnly'
      | 'cruiseUp'
      | 'cruiseDown'
      | 'mouse'
      | 'mute'
      | 'journeyNext'
      | 'journeyPrevious'
      | 'vehicleNext'
      | 'vehiclePrevious'
      | 'photo'
      | 'photoSave'
      | 'garage'
      | 'garageLeave'
      | 'garageSkip'
      | 'director',
  ) => void
  resize = () => {
    this.redraw = true
    this.viewShift.x = this.viewShift.y = -1
    const width = Math.max(1, window.innerWidth)
    const height = Math.max(1, window.innerHeight)
    const budget = graphicsBudget(this.renderer, this.settings.quality)
    const ratio = this.pixelRatio(budget)
    this.renderer.setDrawingBufferSize(width, height, ratio)
    this.fitFloor(budget)
    this.canvas.style.width = `${width}px`
    this.canvas.style.height = `${height}px`
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
  keyDown = (event: KeyboardEvent) => {
    if (!this.rendered) return
    if (this.workshop.active) {
      if (this.controlsBlocked && event.code !== 'Escape') return
      if (['Escape', 'KeyO'].includes(event.code) && !event.repeat) {
        event.preventDefault()
        this.onAction?.('garageLeave')
      }
      if (['Space', 'Enter'].includes(event.code) && this.workshop.session?.busy) {
        if (event.target instanceof HTMLElement && event.target.closest('.garage-skip')) return
        event.preventDefault()
        if (!event.repeat) this.onAction?.('garageSkip')
      }
      return
    }
    if (this.photo) {
      if (['Escape', 'KeyT'].includes(event.code)) this.onAction?.('photo')
      const pressing = event.target instanceof HTMLButtonElement
      if (['Enter', 'Space'].includes(event.code) && !pressing) this.onAction?.('photoSave')
      if (event.code === 'Escape' || (['Space', 'Enter'].includes(event.code) && !pressing))
        event.preventDefault()
      return
    }
    if (this.controlsBlocked || document.querySelector('dialog[open]')) return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (
      event.target instanceof HTMLElement &&
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)
    )
      return
    if (event.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(event.code)) {
      const handbrake =
        event.code === 'Space' &&
        this.started &&
        !event.target.closest('.settings-panel, dialog, .touch-controls')
      if (!handbrake) return
      event.target.blur()
    }
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Escape', 'Slash'].includes(
        event.code,
      )
    )
      event.preventDefault()
    if (event.repeat) return
    this.keys.add(event.code)
    if (!this.started && ['KeyW', 'ArrowUp'].includes(event.code)) this.start()
    if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(event.code)) this.manualOverride('speed')
    if (['ShiftLeft', 'ShiftRight'].includes(event.code) && this.manualInput().throttle > 0)
      this.manualOverride('speed')
    if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(event.code))
      this.manualOverride('steer')
    if (event.code === 'Space') this.manualOverride('all')
    if (event.code === 'KeyY') this.onAction?.('auto')
    if (event.code === 'KeyF') this.onAction?.('fullscreen')
    if (event.code === 'KeyG') this.onAction?.('autoMode')
    if (event.code === 'KeyN') this.onAction?.('driveMode')
    if (event.code === 'KeyM') this.onAction?.('mute')
    if (event.code === 'KeyU') this.onAction?.('mouse')
    if (event.code === 'KeyZ') this.toggleNeutral()
    if (event.code === 'KeyQ' && !this.shiftBy(-1)) this.onAction?.('journeyPrevious')
    if (event.code === 'KeyE' && !this.shiftBy(1)) this.onAction?.('journeyNext')
    if (event.code === 'KeyV') this.onAction?.(event.shiftKey ? 'vehiclePrevious' : 'vehicleNext')
    if (['Equal', 'NumpadAdd'].includes(event.code)) this.onAction?.('cruiseUp')
    if (['Minus', 'NumpadSubtract'].includes(event.code)) this.onAction?.('cruiseDown')
    if (event.code === 'KeyP' || event.code === 'Escape') this.onAction?.('pause')
    if (event.code === 'KeyC') this.onAction?.('camera')
    if (event.code === 'KeyJ') this.onAction?.('director')
    if (event.code === 'KeyH') this.onAction?.('help')
    if (event.code === 'KeyR') this.reset()
    if (event.code === 'KeyT' && this.started) this.onAction?.('photo')
    if (event.code === 'KeyO' && this.started) this.onAction?.('garage')
    if (event.code === 'KeyB') this.audio.hornHeld = this.started
    if (event.code === 'KeyX') this.view.rear = this.started
    if (event.code === 'Comma' && this.started) this.signals.signal(1)
    if (event.code === 'Period' && this.started) this.signals.signal(-1)
    if (event.code === 'Slash' && this.started) this.signals.toggleHazards()
    if (event.code === 'KeyK') this.signals.flashing = this.started
    if (event.code === 'KeyI' && !event.repeat && this.stickDriven()) this.physics.gearbox.crank()
    if (event.code === 'KeyL' && this.started) this.signals.cycleHeadlights()
  }
  keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code)
    if (event.code === 'KeyB') this.audio.hornHeld = false
    if (event.code === 'KeyX') this.view.rear = false
    if (event.code === 'KeyK') this.signals.flashing = false
  }
  blur = () => {
    this.keys.clear()
    this.touch = { ...neutralInput }
    this.controllerInput = { ...neutralInput }
    this.controllerLook = { x: 0, y: 0, zoom: 0 }
    this.physics.boosting = false
    this.audio.hornHeld = false
    this.view.rear = false
    this.signals.flashing = false
    this.controller.suspend()
    this.mouse.reset()
    this.physics.steeringControl.releaseInput()
    this.cancelLook()
  }
  rest() {
    this.idle = 0
    if (this.started && !this.paused && !this.photo) this.setPaused(true)
  }
  leave = () => {
    this.blur()
    this.rest()
  }
  visibility = () => {
    this.lastTime = 0
    this.simulation.reset()
    this.quality.pause(holdPlan.warmup)
    if (document.hidden) this.leave()
  }
  pointerMove = (event: PointerEvent) => {
    if (this.controlsBlocked || this.paused) return
    if (this.settings.mouseEnabled && event.pointerType === 'mouse') {
      this.mouse.setButtons(event.buttons)
      if (this.lookPointer === null && (event.buttons & 4) !== 0) this.beginLook(event, 4)
    }
    if (this.lookPointer === event.pointerId) {
      if (event.pointerType === 'mouse' && (event.buttons & this.lookButton) === 0) {
        this.cancelLook()
        return
      }
      const area = this.canvas.getBoundingClientRect()
      this.view.moveDrag(event.pointerId, event.clientX, event.clientY, area.width, area.height)
      event.preventDefault()
      return
    }
    if (
      !this.settings.mouseEnabled ||
      this.controlsBlocked ||
      this.paused ||
      event.pointerType !== 'mouse'
    )
      return
    const area = this.canvas.getBoundingClientRect()
    if (this.mouse.move(event.clientX - area.left, area.width, this.settings.mouseSensitivity))
      this.manualOverride('steer')
  }
  pointerDown = (event: PointerEvent) => {
    if (this.controlsBlocked || this.paused || !this.rendered) return
    if (
      this.started &&
      (event.pointerType !== 'mouse' ||
        event.button === 1 ||
        (!this.settings.mouseEnabled && [0, 2].includes(event.button))) &&
      this.beginLook(event, event.button === 1 ? 4 : event.button === 2 ? 2 : 1)
    ) {
      event.preventDefault()
      return
    }
    if (
      !this.settings.mouseEnabled ||
      this.controlsBlocked ||
      this.paused ||
      event.pointerType !== 'mouse' ||
      ![0, 2].includes(event.button)
    )
      return
    this.pointerMove(event)
    this.mouse.setButtons(event.buttons)
    this.canvas.setPointerCapture(event.pointerId)
    if (!this.started) this.start()
    this.manualOverride('speed')
    event.preventDefault()
  }
  pointerUp = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') this.mouse.setButtons(event.buttons)
    if (this.lookPointer === event.pointerId) this.cancelLook()
  }
  beginLook = (event: PointerEvent, button: number) => {
    if (
      !this.started ||
      !this.view.beginDrag(event.pointerId, event.clientX, event.clientY, this.viewMode())
    )
      return false
    this.lookPointer = event.pointerId
    this.lookButton = button
    this.canvas.setPointerCapture(event.pointerId)
    return true
  }
  cancelLook = () => {
    const pointer = this.lookPointer
    this.lookPointer = null
    this.lookButton = 0
    this.view.cancelDrag()
    if (pointer !== null && !this.mouse.buttons && this.canvas.hasPointerCapture(pointer))
      this.canvas.releasePointerCapture(pointer)
  }
  pointerCancel = () => {
    this.mouse.reset()
    this.cancelLook()
  }
  pointerLeave = () => {
    if (!this.mouse.buttons) this.mouse.reset()
  }
  contextMenu = (event: Event) => {
    if (this.started && !this.controlsBlocked) event.preventDefault()
  }
  viewMode(): CameraMode {
    if (this.photo || this.crash.spill.active) return 'chase'
    if (!this.started) return 'cinematic'
    return this.directing() ? 'director' : this.settings.camera
  }
  directorSet() {
    if (this.directed?.world !== this.world) {
      this.directed = {
        world: this.world,
        set: {
          trunks: (s, x) => this.physics.trunks(s, x),
          fences: (s, out, reach) => this.physics.fences(s, out, reach),
          traffic: () => this.physics.traffic(),
          scenery: sceneryField(this.world),
        },
      }
    }
    return this.directed.set
  }
  directing() {
    return this.started && this.assistance === 'full' && this.settings.cinematicAutodrive
  }
  cameraWheel = (event: WheelEvent) => {
    if (!this.started || this.controlsBlocked || this.paused) return
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1
    if (this.view.scroll(event.deltaY * scale, this.viewMode())) event.preventDefault()
  }
  cameraCenter = () => {
    if (this.started && !this.controlsBlocked && !this.settings.mouseEnabled) this.view.center()
  }
  constructor(
    public canvas: HTMLCanvasElement,
    settings: Settings = defaults,
    from?: number,
  ) {
    this.settings = { ...settings }
    const scout = dispatchScout()
    chooseTextures(this.settings.quality)
    this.world = new World(this.settings)
    this.physics = new CarPhysics(this.world, from)
    if (this.physics.drivingOffset) this.physics.reset(this.physics.s, this.physics.drivingOffset)
    this.physics.wall = this.frontier.restart(this.physics.s)
    this.closure = new RoadClosure(this.world)
    this.scene.add(this.closure.group)
    this.minimap = new Minimap(this.world)
    this.crossfade = new SceneCrossfade(canvas)
    fitShadowsToSurfaces()
    readShadowsLean()
    shadeTerrain()
    skipDarkLamps()
    keepBumpsFinite()
    applyCoveredColours()
    developOnFilm()
    scatterAir()
    this.renderer = createGraphicsRenderer(canvas)
    const budget = graphicsBudget(this.renderer, this.settings.quality)
    textureDetail.anisotropy = budget.anisotropy
    this.antialiasing = budget.software ? new SoftwareAntialias() : null
    this.software = budget.software
    this.plain = new PlainFrame(this.renderer, !budget.software && !this.limited)
    this.shadowQuality = this.settings.quality
    this.quality.reset(budget.software ? holdPlan.softwareSlow : holdPlan.slow)
    this.quality.ladder = budget.software ? softwareRelief.scales : null
    if (!budget.software) {
      const { x, s, wall } = this.physics
      const { base, light } = terrainColors(this.settings)
      const plan = primedGround(budget.detail, x, s, wall)
      const map = mapCorner(rasterAim(this.physics, null))
      scout?.send(this.settings, { ...plan, map }, base, light)
    }
    if (!budget.software)
      this.gpuClock = new GpuClock(this.renderer.getContext() as WebGL2RenderingContext)
    withholdBodies(budget.software)
    this.renderer.debug.checkShaderErrors = !import.meta.env.PROD
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.CustomToneMapping
    this.renderer.toneMappingExposure = 1.1
    this.scene.fog = new THREE.FogExp2('#d3ddd2', 0.00095)
    this.scene.add(this.ambient, this.sun, this.sun.target)
    this.ahead = new SendAhead(this.renderer)
    this.scene.add(this.ahead.courier)
    this.sun.castShadow = true
    this.sun.shadow.camera.layers.enable(shadowLayer)
    this.camera.layers.enable(treePooling.viewLayer)
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 350
    this.configureShadows(budget)
    this.sky = new ScenicSky(budget.software)
    this.scene.add(this.sky)
    this.water = new Water(this.scene, (x, s) => this.world.height(x, s))
    this.terrain = new Terrain(this.scene, this.world, budget.detail, budget.software, this.limited)
    rankScene(this.terrain, this.water.mesh.material, this.sky.material)
    this.renderer.setOpaqueSort(nearFirst)
    this.terrain.wallAt = () => this.physics.wall
    if (budget.software) scout?.dispose()
    else this.terrain.scout = scout
    if (!budget.software) {
      this.scatter = new GroundScatter(
        this.world,
        {
          sampler: (s) => this.terrain.samplerAt(s),
          shade: (x, s) => this.terrain.shadeAt(x, s),
          kept: (x, s) => keptClear(this.world, x, s),
        },
        this.terrain.grassMaterial.fieldUniforms.fieldFrost,
      )
      this.scatter.use(landscapeProfiles[this.settings.landscape].scatter)
      this.scatter.group.visible = budget.detail === 'high'
      this.scene.add(this.scatter.group)
    }
    if (!budget.software) {
      this.life = new Life(this.world)
      this.cast = new Cast()
      this.cast.warm = (actor) => {
        void this.compileAside(actor).then(() => this.drawInSlices(actor, true, false))
        void this.compileShadows(actor)
      }
      this.life.stage = this.cast
      const canopy = this.terrain
      this.life.shadeAt = (x, s) => canopy.shadeAt(x, s)
      this.scene.add(this.life.group, this.cast.group)
      this.traffic = new Traffic(this.world)
      this.traffic.holdOncoming()
      this.scene.add(this.traffic.group)
    }
    const terrain = this.terrain
    const life = this.life
    const traffic = this.traffic
    const garages = () => this.workshop?.sites
    if (life) {
      const index = new TrunkIndex(trunkReach.life)
      const close: Trunk[] = []
      life.solids = (s, x) => {
        close.length = 0
        terrain.trunksAround(s, x, index, close)
        if (traffic) for (const trunk of traffic.parkedNear(s)) close.push(trunk)
        return close
      }
    }
    this.physics.trunks = function* (s, x) {
      yield* terrain.trunksNear(s, x)
      const sites = garages()
      if (sites) yield* sites.trunksNear(s)
      if (life) yield* life.obstacles(s)
      if (traffic) yield* traffic.parkedNear(s)
    }
    this.pilot.lists = (s, x, rows, loose) => {
      const tile = Math.floor(s / groundLayout.tileLength)
      for (let id = tile - 1; id <= tile + 1; id++) {
        const trunks = terrain.solidsOf(id)
        if (trunks) rows.push(trunks)
      }
      for (const trunk of terrain.groveTrunks(s, x)) loose.push(trunk)
      const sites = garages()
      if (sites) for (const trunk of sites.trunksNear(s)) loose.push(trunk)
      if (life) for (const trunk of life.obstacles(s)) loose.push(trunk)
      if (traffic) for (const trunk of traffic.parkedNear(s)) loose.push(trunk)
    }
    const carIndex = new TrunkIndex(trunkReach.car)
    const carTrunks: Trunk[] = []
    this.physics.close = (s, x) => {
      carTrunks.length = 0
      terrain.trunksAround(s, x, carIndex, carTrunks)
      const sites = garages()
      if (sites) for (const trunk of sites.trunksNear(s)) carTrunks.push(trunk)
      if (life) for (const trunk of life.obstacles(s)) carTrunks.push(trunk)
      if (traffic) for (const trunk of traffic.parkedNear(s)) carTrunks.push(trunk)
      return carTrunks
    }
    this.physics.fences = (s, out, reach) => terrain.fencesNear(s, out, reach)
    this.physics.leader = () => {
      const footprint = bodyFootprint(this.settings)
      const car = traffic?.leaderFor(this.physics, footprint) ?? null
      const friend = this.friends?.leaderFor(this.physics, footprint) ?? null
      return car && friend ? (car.gap < friend.gap ? car : friend) : (car ?? friend)
    }
    this.physics.traffic = () => {
      const cars = traffic?.nearby() ?? noCars
      const friends = this.friends?.roadUsers() ?? noCars
      return friends.length ? [...cars, ...friends] : cars
    }
    this.atmosphere = new Atmosphere(this.renderer, budget.software)
    this.precipitation = new Precipitation(this.scene, budget.software)
    this.workshop = new Workshop(
      this.scene,
      this.world,
      this.physics,
      this.audio,
      () => this.car,
      () => this.settings,
    )
    if (!this.limited || budget.software) this.bikeLooks = bikeLooks(this.workshop.grime)
    this.keeper = new ProgramKeeper(this.renderer.properties)
    this.car = createVehicleModel(this.settings, budget.software, !budget.software)
    this.workshop.outfit(this.car)
    this.crash.fit(this.settings)
    const noise = this.terrain.grassMaterial.fieldUniforms.fieldNoiseMap
    this.lamps = new Lamps()
    this.signalLamps = new SignalLamps()
    this.carArrived = expectArrival(new Promise<void>((resolve) => (this.bodyArrived = resolve)))
    const dressed = () => {
      this.bodyArrived()
      this.workshop.dressed(this.car)
      this.shadeUnderside(this.car)
      this.configureHeadlights()
      this.applyLighting()
    }
    const missing = (body: CarBody) => {
      this.bodyArrived()
      this.bodyMissing(body)
    }
    const awaiting = !budget.software && dressVehicle(this.car, this.settings, dressed, missing)
    if (!awaiting) {
      this.bodyArrived()
      this.workshop.dressed(this.car)
    }
    finishPaint(this.car.body, this.settings.color)
    if (!awaiting) this.shadeUnderside(this.car)
    this.contact.add(this.wheelShade)
    this.scene.add(
      this.car.group,
      this.contact,
      this.bayFill,
      this.debris.mesh,
      this.crash.debris.group,
      this.crash.cubes.group,
      this.crash.spill.group,
    )
    this.canvas.dataset.vehicleShown = this.settings.vehicle
    this.canvas.dataset.bodyShown = bodyFor(this.settings)?.id ?? ''
    if (!budget.software) {
      this.wake = new Wake(noise)
      this.effects = new RoadEffects(noise)
      this.scene.add(this.effects.particles.mesh, this.skids.mesh, this.wake.group)
    }
    this.configureHeadlights()
    this.applyLighting()
    this.configureCinema(budget)
    this.resize()
    window.addEventListener('resize', this.resize)
    window.addEventListener('keydown', this.keyDown)
    this.releaseRepair = hudCards.handle('repair', () => this.reset())
    window.addEventListener('keyup', this.keyUp)
    window.addEventListener('blur', this.leave)
    document.addEventListener('visibilitychange', this.visibility)
    canvas.addEventListener('pointermove', this.pointerMove)
    canvas.addEventListener('pointerdown', this.pointerDown)
    canvas.addEventListener('pointerup', this.pointerUp)
    canvas.addEventListener('pointercancel', this.pointerCancel)
    canvas.addEventListener('pointerleave', this.pointerLeave)
    canvas.addEventListener('contextmenu', this.contextMenu)
    canvas.addEventListener('wheel', this.cameraWheel, { passive: false })
    canvas.addEventListener('dblclick', this.cameraCenter)
    canvas.addEventListener('lostpointercapture', this.pointerCancel)
    void this.prepare().catch(() => {
      if (!this.disposed) this.onError?.()
    })
  }
  async prepare() {
    this.canvas.style.visibility = 'hidden'
    this.onProgress?.(0.04, 'stone')
    await Promise.resolve()
    if (this.disposed) return
    const p = this.physics
    this.follow(p.s)
    const pictures = Promise.all([
      this.terrain.grassMaterial.rock.ready,
      this.terrain.foliage.ready,
      allArrived(),
    ])
    const models = Promise.all([this.terrain.boulders?.ready, this.carArrived])
    const laid = this.paint(models)
    const ahead = models.then(() => this.warmAhead(laid))
    const [warming] = await Promise.all([ahead, laid, pictures])
    if (this.disposed) return warming.dispose()
    warming.group.position.set(p.x, p.y, -p.s)
    this.fetchTraffic()
    await this.linkPrograms()
    const shore = this.terrain.scout?.takeShore(this.settings)
    if (shore) this.water.shore?.adopt(shore)
    const road = this.terrain.scout?.takeRoad(this.settings)
    if (road) this.terrain.roadSurface.window.adopt(road)
    const map = this.terrain.scout?.takeMap(this.settings)
    if (map) this.minimap.adopt(map)
    this.terrain.scout?.dispose()
    this.terrain.scout = null
    if (this.disposed) return warming.dispose()
    this.workshop.raiseSites(p.s)
    this.car.group.position.set(p.x, p.y, -p.s)
    this.camera.position.set(p.x, p.y + 5, -p.s + 12)
    this.camera.lookAt(p.x, p.y + 1, -p.s)
    this.sky.position.copy(this.camera.position)
    this.water.update(p.x, p.s, 0)
    this.precipitation.update(this.camera, this.canvas.height, 0, this.travel)
    this.sun.position.set(p.x + sunOffset.x, p.y + this.sunHeight, -p.s + sunOffset.z)
    this.sun.target.position.set(p.x, p.y, -p.s - 15)
    this.precipitation.rain.visible = this.precipitation.snow.visible = true
    const pipeline = this.ultra ?? this.cinema
    if (pipeline) {
      pipeline.resize()
      this.renderer.setRenderTarget(pipeline.scene)
    }
    this.onProgress?.(0.9, 'light')
    const glowing = this.discGlow.warm(this.car.wheels, p.suspension.wheels)
    const opened = await openDrive({
      compile: async () => {
        const parts = drawnParts(this.scene, this.hiddenCabin())
        const compiled = this.renderer.compileAsync(parts, this.camera, this.scene)
        this.renderer.setRenderTarget(null)
        await compiled
      },
      plant: async () => {
        this.terrain.update(p.s, 0, p.s, p.x)
        this.scatter?.update(p.x, p.s, true)
      },
      settle: async () => {
        await this.settleGraphics()
        this.readyPrograms(true)
      },
      gone: () => this.disposed,
      draw: () => {
        this.onProgress?.(1, 'light')
        if (!this.software) {
          this.drawScene()
          this.mirrorScene(true)
          const shown = drawnParts(this.car.group, this.hiddenCabin())
          unveiled(this.car.group, () => this.drawFirst(drawables(shown)))
        }
        glowing()
        warming.group.removeFromParent()
        if (!this.software) this.renderer.getContext().finish()
        this.precipitation.setAppearance(
          this.settings,
          atmosphereProfile(this.settings, this.dayClock),
        )
        this.ultraLate = !this.ultra && this.ultraPending !== null
        if (!this.ultraLate) this.judgeUltra()
        this.askAhead()
      },
      open: () => {
        this.frame = requestAnimationFrame(this.render)
      },
    })
    if (!opened) return warming.dispose()
    if (this.warmth)
      void this.warmth.settled
        .then(() => this.drawInSlices(warming.group, false))
        .then(() => this.warmLowered(warming.group))
        .finally(warming.dispose)
    else warming.dispose()
    void this.introduceCabin()
    if (!this.software)
      this.workshop.sites.warm = (garage, wanted) => this.warmGarage(garage, wanted)
    void this.warmBikes().then(() => this.warmCabins())
    void sharpenPictures(this.renderer, () => this.disposed)
    void garageParts().then(() => {
      if (!this.started) void this.setUpGarage()
    })
    this.startPrefetch()
    const waiting = () => !this.disposed && !this.started
    void idle()
      .then(() => waiting() && this.audio.open())
      .then(idle)
      .then(() => waiting() && this.audio.prepare(this.settings.volume))
  }
  hiddenCabin() {
    if (this.settings.camera === 'cockpit') return null
    return this.car.group.getObjectByName('cockpit') ?? null
  }
  async warmGarage(garage: THREE.Object3D, wanted: () => boolean) {
    const going = () => !this.disposed && wanted()
    const draw = () => introductions.add(this.firstDraws(garage, true, false), going)
    await Promise.all([this.compileAside(garage).then(draw), this.compileShadows(garage, going)])
  }
  async introduceCabin() {
    const cabin = this.hiddenCabin()
    if (!cabin || this.software) return
    await this.linkPrograms()
    if (await this.readyInSlices()) await this.drawInSlices(cabin, true, false)
  }
  askAhead() {
    if (this.software) return
    const target = this.renderer.getRenderTarget()
    const scene = (this.ultra ?? this.cinema)?.scene ?? null
    if (this.mirror) this.askMirror(this.mirror)
    this.renderer.setRenderTarget(scene)
    const cabin = this.hiddenCabin()
    if (cabin) this.renderer.compile(drawnParts(cabin), this.camera, this.scene)
    if (this.wantsTraffic() && this.traffic) {
      const cars = specimens([this.traffic.specimen()])
      this.renderer.compile(cars.group, this.camera, this.scene)
      cars.dispose()
    }
    this.renderer.setRenderTarget(target)
  }
  askMirror(mirror: ReflectionProbe) {
    this.prepareMirror(mirror)
    for (const [material, group] of reflectiveParts(this.car.group))
      this.compileMirrored(material, group, mirror.glossy)
  }
  sceneSpecimens(parts = this.landSpecimens()) {
    const p = this.physics
    shelterLit(this.calipers.material)
    const warming = specimens([...parts, { material: this.calipers.material }])
    warming.group.position.set(p.x, p.y, -p.s)
    this.scene.add(warming.group)
    return warming
  }
  landSpecimens() {
    return [
      ...this.terrain.specimens(),
      ...(this.terrain.boulders?.specimens() ?? []),
      ...this.sectionSpecimens(),
    ]
  }
  async warmAhead(laid: Promise<unknown>) {
    await Promise.race([this.ultraPending, laid])
    const warming = this.sceneSpecimens()
    if (this.disposed || this.software) return warming
    const pipeline = this.ultra ?? this.cinema
    pipeline?.resize()
    this.renderer.setRenderTarget(pipeline?.scene ?? null)
    this.renderer.compile(drawnParts(this.scene, this.hiddenCabin()), this.camera, this.scene)
    this.ultra?.ask()
    this.cinema?.ask()
    this.renderer.setRenderTarget(null)
    this.renderer.getContext().flush()
    return warming
  }
  async linkPrograms() {
    const waiting = new Set((this.renderer.info.programs ?? []) as unknown as LinkingProgram[])
    while (waiting.size && !this.disposed) {
      const held = new Set<unknown>(this.renderer.info.programs)
      for (const program of waiting)
        if (!held.has(program) || program.isReady()) waiting.delete(program)
      if (waiting.size) await new Promise((resolve) => setTimeout(resolve, linkPoll))
    }
  }
  readyPrograms(all = false) {
    if (this.disposed) return
    for (const program of (this.renderer.info.programs ?? []) as unknown as LinkingProgram[])
      if (all || program.isReady()) program.getUniforms()
  }
  readyInSlices(pacing: Pacing = browserPacing, going = () => !this.disposed) {
    const held = () => (this.renderer.info.programs ?? []) as unknown as LinkingProgram[]
    const jobs = [...held()].map((program) => () => {
      if (held().includes(program) && program.isReady()) program.getUniforms()
    })
    return inSlices(jobs, going, pacing)
  }
  sectionSpecimens() {
    const { fallMaterial, crossingMaterial, crossingGlow } = this.terrain
    for (const material of [fallMaterial, crossingMaterial, crossingGlow]) prepareBatching(material)
    return [
      { material: fallMaterial, batched: true },
      { material: crossingGlow, batched: true },
      { material: crossingMaterial, shadowed: true, batched: true },
    ]
  }
  warmMirror(mirror: ReflectionProbe) {
    this.warmth = new MirrorWarmup({
      prepare: () => this.prepareMirror(mirror),
      parts: () =>
        [...reflectiveParts(this.car.group)].map(
          ([material, group]) =>
            () =>
              this.compileMirrored(material, group, mirror.glossy),
        ),
    })
  }
  prepareMirror(mirror: ReflectionProbe) {
    const target = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(mirror.target)
    this.atmosphere.generator.compileCubemapShader()
    this.renderer.setRenderTarget(target)
  }
  compileMirrored(
    material: THREE.MeshStandardMaterial,
    group: THREE.Object3D,
    live: THREE.Texture,
  ): LinkingProgram[] {
    const target = this.renderer.getRenderTarget()
    const { envMap } = material
    this.renderer.setRenderTarget((this.ultra ?? this.cinema)?.scene ?? null)
    material.envMap = live
    try {
      this.renderer.compile(group, this.camera, this.scene)
    } finally {
      material.envMap = envMap
      this.renderer.setRenderTarget(target)
    }
    const record = this.renderer.properties.get(material) as {
      programs?: Map<string, LinkingProgram>
    }
    return [...(record.programs?.values() ?? [])]
  }
  spare = new SpareTime()
  still = this.spare.pacing()
  falling = this.spare.pacing(
    () => !this.ultra && !this.qualityChosen && this.quality.strain >= garagePace.strain,
  )
  async warmLowered(group: THREE.Object3D) {
    const jobs = [...group.children].map((part) => () => {
      if (!this.lowered()) return
      const target = this.renderer.getRenderTarget()
      this.renderer.setRenderTarget(null)
      this.renderer.compile(part, this.camera, this.scene)
      this.renderer.setRenderTarget(target)
    })
    if (await inSlices(jobs, () => this.lowered(), this.falling))
      await this.readyInSlices(this.falling)
  }
  turnMirror(seconds: number) {
    const { mirror, warmth } = this
    if (!mirror || !warmth) return
    const turning = warmth.turning
    warmth.frame(seconds, mirror.ready)
    if (turning) this.reflect(this.car.group, this.scene.environment)
  }
  get liveMirror() {
    return this.mirror && this.warmth?.showing && this.settings.quality !== 'low'
      ? this.mirror.glossy
      : null
  }
  judgeUltra() {
    if (this.ultra) this.cinema?.warm()
    if (this.qualityChosen || this.software || !(this.ultra ?? this.cinema)) return
    this.showScale(this.quality.floor)
    const probed = this.probe()
    this.showScale(this.scaleApplied)
    this.quality.open(this, probed)
    this.onLevel?.(this.level)
  }
  drawFirst(parts: readonly Drawn[]) {
    const pipeline = this.ultra ?? this.cinema
    if (!pipeline || this.disposed) return
    drawInto(pipeline.scene, this.renderer, () =>
      drawAlone(this.renderer, this.scene, this.camera, parts),
    )
  }
  firstDraws(group: THREE.Object3D, main: boolean, mirrored: boolean) {
    const showing = (run: () => void) => () => {
      const loose = !group.parent
      if (loose) this.scene.add(group)
      unveiled(group, run)
      if (loose) group.removeFromParent()
    }
    return drawables(group).flatMap((part) => [
      ...(main ? [showing(() => this.drawFirst([part]))] : []),
      ...(mirrored && this.mirror
        ? [showing(() => this.mirror?.introduce(this.renderer, this.scene, [part]))]
        : []),
    ])
  }
  drawInSlices(
    group: THREE.Object3D,
    main = true,
    mirrored = true,
    turn: Turn = 'calm',
    going = () => !this.disposed,
  ) {
    const jobs = this.firstDraws(group, main, mirrored)
    return introductions.add(jobs, going, turn)
  }
  async drawWhileStill(group: THREE.Object3D, mirrored: boolean) {
    for (const job of this.firstDraws(group, true, mirrored)) {
      await this.still.idle()
      if (!(await introductions.add([job], () => !this.disposed))) return
    }
  }
  compileAside(group: THREE.Object3D, plain = false) {
    const target = this.renderer.getRenderTarget()
    const pipeline = plain ? null : (this.ultra ?? this.cinema)
    this.renderer.setRenderTarget(pipeline ? pipeline.scene : null)
    const compiled = this.renderer.compileAsync(group, this.camera, this.scene)
    this.renderer.setRenderTarget(target)
    return compiled.then(() => this.readyInSlices())
  }
  compileShadows(object: THREE.Object3D, going = () => !this.disposed) {
    const target = this.renderer.getRenderTarget()
    this.shadowWarming ??= new THREE.WebGLRenderTarget(1, 1)
    this.renderer.setRenderTarget(this.shadowWarming)
    const fog = this.scene.fog
    this.scene.fog = null
    const twins = shadowTwins(object)
    const compiled = this.renderer.compileAsync(twins, this.camera, this.scene)
    this.scene.fog = fog
    this.renderer.setRenderTarget(target)
    return compiled.then(async () => {
      if ((await this.readyInSlices()) && going()) this.drawShadows(twins)
    })
  }
  drawShadows(twins: THREE.Object3D) {
    const { shadowWarming, scene } = this
    if (!shadowWarming || this.disposed) return
    const fog = scene.fog
    scene.fog = null
    scene.add(twins)
    drawInto(shadowWarming, this.renderer, () =>
      drawAlone(this.renderer, scene, this.camera, drawables(twins)),
    )
    twins.removeFromParent()
    scene.fog = fog
  }
  async compileInSlices(
    group: THREE.Object3D,
    plain = false,
    pacing: Pacing = this.still,
    going = () => !this.disposed,
  ) {
    const jobs = [...group.children].map((part) => () => {
      const target = this.renderer.getRenderTarget()
      this.renderer.setRenderTarget(plain ? null : ((this.ultra ?? this.cinema)?.scene ?? null))
      this.renderer.compile(part, this.camera, this.scene)
      this.renderer.setRenderTarget(target)
    })
    if (!(await inSlices(jobs, going, pacing))) return
    await this.linkPrograms()
    await this.readyInSlices(pacing, going)
  }
  async warmBikes() {
    if (!this.bikeLooks) return
    const warming = specimens(this.bikeLooks.specimens())
    try {
      await this.compileInSlices(warming.group)
      await this.drawWhileStill(warming.group, false)
      if (this.lowered()) await this.compileInSlices(warming.group, true)
    } finally {
      warming.dispose()
    }
  }
  async warmCabins() {
    if (!this.limited || this.software) {
      if (!(await idleSteps(allTrimSteps(), () => !this.disposed, this.still))) return
      this.cockpitLooks ??= cockpitLooks(this.workshop.grime)
    }
    const warming = specimens([
      ...(this.limited && !this.software ? [] : this.workshop.specimens()),
      ...(this.cockpitLooks?.specimens() ?? []),
    ])
    try {
      await this.compileInSlices(warming.group)
      await this.uploadInSlices([
        ...texturesIn(warming.group),
        ...(this.cockpitLooks ? allTrimTextures() : []),
      ])
      await this.drawWhileStill(warming.group, true)
    } finally {
      warming.dispose()
    }
  }
  uploadInSlices(textures: Iterable<THREE.Texture>) {
    return sendInSlices(
      textures,
      (texture) => this.renderer.initTexture(texture),
      () => !this.disposed,
      this.still,
    )
  }
  lowered() {
    return !this.disposed && this.settings.quality !== 'low' && (this.ultra ?? this.cinema) !== null
  }
  openPrefetch() {
    this.prefetchOpen = true
  }
  lookKey() {
    const pipeline = this.ultra
      ? 'ultra'
      : this.cinema
        ? this.cinemaBlocked
          ? 'bare'
          : 'cinema'
        : 'plain'
    return `${this.settings.quality}|${pipeline}`
  }
  startPrefetch() {
    this.prefetch?.stop()
    this.prefetch = null
    this.prefetchLook = this.lookKey()
    delete this.canvas.dataset.garagePrefetch
    if (this.software || this.limited || this.settings.quality === 'low' || slowLink()) return
    this.prefetchShown = -1
    this.prefetch = new GaragePrefetch(garagePlan(this.settings, carPictureIds()), (step) =>
      step.kind === 'picture' ? this.warmPicture(step.picture) : this.warmVehicle(step.choice),
    )
  }
  async warmPicture(id: string) {
    const picture = carPicture(id)
    if (!picture) return true
    if (!(await stored(picture.base)) || !(await stored(picture.mask))) return false
    await warmCarPicture(id)
    return true
  }
  async warmVehicle(choice: GarageChoice) {
    const settings = { ...this.settings, ...choice }
    if (this.disposed || choiceKey(settings) === choiceKey(this.settings)) return
    if (settings.engineCar && !bodyFor(settings)) return
    const url =
      settings.vehicle === 'motorcycle' ? bikeUrl(settings.bike) : coachworkFor(settings)?.url
    if (url && !(await stored(url))) return false
    await this.steadyHands()
    if (this.disposed) return
    const model = createVehicleModel(settings)
    try {
      this.workshop.outfit(model)
      const dressed = await new Promise<boolean>((resolve) => {
        if (
          !dressVehicle(
            model,
            settings,
            () => resolve(true),
            () => resolve(false),
          )
        )
          resolve(true)
      })
      if (!dressed || this.disposed) return
      await this.steadyHands()
      if (this.disposed) return
      const exhaust = this.readyVehicle(model, settings)
      try {
        await this.compileAside(model.group)
        if (this.lowered()) {
          this.reflect(model.group, this.scene.environment, null)
          await this.compileAside(model.group, true)
        }
      } finally {
        exhaust.dispose()
      }
      if (!this.disposed) this.keeper.hold(model.group)
    } finally {
      model.dispose()
    }
  }
  readyVehicle(model: VehicleModel, settings: Settings) {
    this.workshop.finish(model, settings)
    this.crash.view.patch(model)
    this.reflect(model.group, this.scene.environment)
    const exhaust = specimens(
      settings.vehicle === 'supercar' ? this.workshop.exhaustSpecimens() : [],
    )
    model.group.add(exhaust.group)
    return exhaust
  }
  async compileIncoming(model: VehicleModel) {
    if (this.software || !this.rendered) return
    const exhaust = this.readyVehicle(model, this.settings)
    try {
      const going = () => !this.disposed && this.incoming === model
      await this.compileInSlices(model.group, false, browserPacing, going)
    } finally {
      exhaust.group.removeFromParent()
      exhaust.dispose()
    }
  }
  async steadyHands() {
    do await idle()
    while (!this.disposed && this.inputSteady < garagePace.steady)
  }
  bodyMissing = (body: CarBody) => {
    retireBody(body.id)
    this.swapVehicle()
  }
  settleGraphics() {
    const textures = texturesIn(this.scene, this.limited && !this.software)
    const steps = [
      ...(this.renderer.info.programs ?? []).map((program) => () => program.getUniforms()),
      ...[...textures].map((texture) => () => this.renderer.initTexture(texture)),
    ]
    return new Promise<void>((resolve) => {
      const channel = new MessageChannel()
      const settle = () => {
        const deadline = performance.now() + paintBudget
        while (steps.length && performance.now() < deadline) steps.shift()?.()
        if (steps.length && !this.disposed) return channel.port2.postMessage(null)
        channel.port1.close()
        resolve()
      }
      channel.port1.onmessage = settle
      settle()
    })
  }
  paint(models: Promise<unknown>) {
    return new Promise<void>((resolve) => {
      const channel = new MessageChannel()
      const again = () => channel.port2.postMessage(null)
      let modelled = false
      const arrived = models.then(() => {
        modelled = true
      })
      const stroke = () => {
        if (this.disposed) {
          channel.port1.close()
          return resolve()
        }
        const painted = this.software
          ? 1
          : this.terrain.prime(this.physics.s, paintBudget, this.physics.x, modelled)
        this.onProgress?.(0.1 + painted * 0.78, 'hills')
        if (painted < 1) return again()
        if (!modelled) return void arrived.then(again)
        channel.port1.close()
        resolve()
      }
      channel.port1.onmessage = stroke
      stroke()
    })
  }
  start(wanted: AssistanceMode = 'off') {
    const assistance = this.permitted(wanted)
    this.started = true
    this.traffic?.holdOncoming(trafficLayout.quietStart)
    this.physics.chillTyres(this.settings)
    this.assistance = assistance
    this.pilot.reset()
    this.paused = false
    this.fitFloor(graphicsBudget(this.renderer, this.settings.quality))
    this.quality.begin()
    this.audio.start(this.settings.volume)
    this.physics.distance = 0
    if (assistance === 'off' || assistance === 'steer') this.physics.speed = 0
    this.emitState()
  }
  get moving() {
    return (
      !this.paused &&
      !this.photo &&
      !document.hidden &&
      !this.workshop.active &&
      (!this.controlsBlocked || !this.started || this.assistance === 'full')
    )
  }
  async setUpGarage() {
    const sprays = await this.workshop.load(() => this.disposed)
    if (sprays && !this.software) await this.compileAside(sprays)
  }
  private permitted(mode: AssistanceMode) {
    if (mode === 'off' || !this.manualOnly) return mode
    this.onAction?.('manualOnly')
    return 'off'
  }
  setManualOnly(manualOnly: boolean) {
    this.manualOnly = manualOnly
    if (this.started && this.assistance !== 'off') this.setAssistance(this.assistance)
  }
  setAssistance(wanted: AssistanceMode) {
    const mode = this.permitted(wanted)
    if (!this.started && mode !== 'off') this.start(mode)
    else {
      if (steers(this.assistance) && !steers(mode)) this.handover.begin()
      else if (steers(mode)) this.handover.cancel()
      if (mode !== this.assistance) this.pilot.reset()
      this.assistance = mode
      this.emitState()
    }
  }
  manualOverride(axis: 'steer' | 'speed' | 'all') {
    const next = releaseAssistance(this.assistance, axis)
    if (next !== this.assistance) this.setAssistance(next)
  }
  setPaused(paused: boolean) {
    if (!this.started) return
    if (this.paused && !paused) this.quality.pause(1)
    this.paused = paused
    this.blur()
    this.emitState()
  }
  setControlsBlocked(blocked: boolean) {
    this.redraw = true
    this.controlsBlocked = blocked
    if (blocked) this.blur()
  }
  sound(held: boolean) {
    this.audio.hornHeld = held && this.started
  }
  flash(held: boolean) {
    this.signals.flashing = held && this.started
  }
  setTouch(key: 'throttle' | 'brake' | 'steer' | 'boost', value: number) {
    if (this.controlsBlocked) return
    if (key === 'boost') this.touch.boost = value > 0
    else this.touch[key] = value
    if (key === 'steer') this.touch.steeringSource = value ? 'digital' : null
    if (value) this.manualOverride(key === 'steer' ? 'steer' : 'speed')
  }
  emitState() {
    if (!this.rendered) return
    const found = this.minimap.found
    const { x, s } = this.physics
    const guide = roadGuide(this.world, this.physics)
    if (this.started)
      for (const landmark of landmarksBetween(
        this.world,
        s - landmarkLayout.found,
        s + landmarkLayout.found,
      )) {
        if (found.has(landmark.id)) continue
        if (Math.hypot(landmark.x - x, landmark.s - s) > landmarkLayout.found) continue
        found.add(landmark.id)
      }
    this.onState?.({
      ...this.physics.telemetry(),
      roadDistance: guide.distance,
      roadBearing: guide.angle,
      photo: this.photo,
      assistance: this.assistance,
      paused: this.paused,
      fps: this.frameRate,
      controller: this.controllerStatus,
      mouseSteering: this.mouse.steer,
      garageNear: this.started && this.workshop.near,
      garage: this.workshop.status(),
      grime: this.workshop.grimeLevel,
      signal: this.signals.hazards
        ? 'hazard'
        : this.signals.side > 0
          ? 'left'
          : this.signals.side < 0
            ? 'right'
            : 'off',
      blink: this.signals.active && this.signals.lit,
      beam: this.signals.beam(this.lampLevel).high > 0.5 ? 'high' : this.signals.headlights,
    })
  }
  setPhoto(photo: boolean) {
    if (!this.started || this.paused || photo === this.photo) return
    if (photo) this.photoReturn = this.view.framing()
    else if (this.photoReturn) this.view.restore(this.photoReturn)
    this.photo = photo
    this.blur()
    this.emitState()
  }
  follow(s: number) {
    if (this.workshop.active) return
    const origin = nextOrigin(originAlong(), s)
    const shift = origin - originAlong()
    if (!shift) return
    originSteps.value = origin / originLayout.step
    this.scene.position.z = origin
    this.scene.updateMatrix()
    this.scene.matrixWorld.copy(this.scene.matrix)
    this.effects?.particles.rebase(shift)
    this.skids.rebase(shift)
    this.ultra?.shutter.rebase(shift)
    this.cinema?.shutter.rebase(shift)
  }
  get roadDrawn() {
    const { tiles, rebuilding } = this.terrain
    const here = Math.floor(this.physics.s / groundLayout.tileLength)
    return (
      this.rendered &&
      (!this.software || !rebuilding) &&
      [here, here + 1].every((tile) => tiles.has(tile))
    )
  }
  travelTo(s: number, offset = this.physics.drivingOffset) {
    this.physics.reset(s, offset)
    this.physics.wall = this.frontier.restart(s)
    this.view.center()
    this.view.snap()
  }
  enterGarage() {
    if (!this.started || this.paused || this.photo) return false
    this.camera.getWorldDirection(this.handLook).multiplyScalar(12).add(this.camera.position)
    if (!this.workshop.session) {
      if (this.workshop.near) void this.setUpGarage().then(() => this.onAction?.('garage'))
      return false
    }
    const entered = this.workshop.enter(this.camera.position, this.handLook)
    if (entered) {
      this.blur()
      this.emitState()
    }
    return entered
  }
  garageJob(job: GarageJob) {
    const chosen = this.workshop.choose(job)
    this.emitState()
    return chosen
  }
  leaveGarage() {
    const leaving = this.workshop.leave()
    this.emitState()
    return leaving
  }
  skipGarage() {
    const skipped = this.workshop.skip()
    this.emitState()
    return skipped
  }
  private debrisGround = { height: (x: number, s: number) => this.world.restingHeight(x, s) }
  private crackEye = new THREE.Vector3()
  private glints: GlintSource[] = Array.from({ length: crackLook.lights }, () => ({
    position: new THREE.Vector3(),
    level: 0,
  }))

  private shineCracks() {
    if (this.crash.damage.screen.stars.length === 0) return
    const eye = this.camera.getWorldPosition(this.crackEye)
    const [sun, ...beams] = this.glints
    if (!sun) return
    sun.position
      .subVectors(this.sun.position, this.sun.target.position)
      .normalize()
      .multiplyScalar(crackLook.far)
      .add(eye)
    sun.level = crackLook.sun * clamp(this.sun.intensity / daylight.sun, 0, 1)
    const traffic = this.traffic
    for (const [index, glint] of beams.entries()) {
      const beam = traffic?.beams[index]
      if (!traffic || !beam || beam.level <= 0) {
        glint.level = 0
        continue
      }
      glint.position.copy(beam.position).applyMatrix4(traffic.group.matrixWorld)
      const apart = glint.position.distanceTo(eye)
      const facing = clamp(
        -beam.aim.dot(this.crackWay.subVectors(glint.position, eye).divideScalar(apart || 1)),
        0,
        1,
      )
      glint.level =
        (crackLook.beam * beam.level * facing * facing) / (1 + (apart / crackLook.beamReach) ** 2)
    }
    this.crash.view.shine(eye, this.glints)
    this.crash.view.uniforms.crackBeam.value =
      crackLook.inside.beam * clamp(this.lampLevel, 0, 1) * this.lampGloom
  }

  private crackWay = new THREE.Vector3()

  frameAround(garaged: boolean, dt = 0) {
    const width = window.innerWidth
    const height = window.innerHeight
    const wide = width > garageFraming.narrow
    const open =
      garaged && this.workshop.session?.phase === 'ready' && !this.workshop.status().settling
    const aside = garaged ? (wide ? (open ? garageFraming.side : garageFraming.busy) : 0) : 0
    const above = garaged && !wide ? height * (open ? garageFraming.lift : garageFraming.low) : 0
    const first = this.viewShift.x < 0
    const shift = first || dt <= 0 ? aside : damp(this.viewShift.x, aside, 3, dt)
    const lift = first || dt <= 0 ? above : damp(this.viewShift.y, above, 3, dt)
    const settled = Math.abs(shift - aside) < 0.5 && Math.abs(lift - above) < 0.5
    const nextX = settled ? aside : shift
    const nextY = settled ? above : lift
    if (nextX === this.viewShift.x && nextY === this.viewShift.y) return
    this.viewShift.x = nextX
    this.viewShift.y = nextY
    if (nextX || nextY) this.camera.setViewOffset(width, height, nextX, nextY, width, height)
    else this.camera.clearViewOffset()
  }
  lightCabin(level: number) {
    const { spill, cabinEye: eye } = this
    const height = eye.y - cabinLight.below
    spill.position.set(eye.x, height, eye.z - cabinLight.ahead)
    spill.target.position.set(eye.x, height - cabinLight.drop, spill.position.z - cabinLight.toward)
    spill.color.setHex(cabinLight.color)
    spill.angle = cabinLight.angle
    spill.penumbra = 1
    spill.decay = 2
    spill.distance = cabinLight.reach
    spill.intensity =
      cabinLight.intensity * level * (this.ultra || this.cinema ? 1 : cabinLight.ungraded)
  }
  lightBay(level: number) {
    const inside = level > 0.01
    this.bayFill.intensity = garageLight.fill * level
    if (inside) {
      const site = this.workshop.session?.site
      if (site) {
        this.bayFill.position.set(
          this.workshop.session?.garage?.side === -1 ? -garageLight.across : garageLight.across,
          garageLight.height,
          garageLight.along,
        )
        site.localToWorld(this.bayFill.position)
        this.bayFill.position.z -= originAlong()
      }
      this.spill.position.set(0, 3.4, 0.4)
      this.spill.target.position.set(0, 0, 0)
      this.spill.angle = 1.05
      this.spill.penumbra = 0.8
      this.spill.distance = 9
      this.spill.intensity = garageLight.spot * level
      const technician = this.workshop.session?.crew.find((member) => member.tool === 'lamp')
      if (technician?.ready) {
        technician.toolTip(this.spill.position)
        this.car.group.worldToLocal(this.spill.position)
        this.spill.target.position.set(0, 0.14, (this.workshop.outlets[0]?.[2] ?? 2.17) - 0.52)
        this.spill.angle = 0.88
        this.spill.intensity = 1.8 * level
      }
    }
    if (inside === this.bayLit) return
    this.bayLit = inside
    if (inside) {
      this.spill.color.setHex(cabinLight.bay)
      this.spill.decay = 0
    } else {
      this.spill.angle = 0.4
      this.spill.penumbra = 1
      this.spill.distance = 60
      this.configureHeadlights()
    }
  }
  reset() {
    if (this.workshop.active || this.gate?.waiting) return
    const plan = resetPlan({
      damaged: this.crash.damaged,
      offRoad: this.physics.offroad,
      tipped: tipped(this.physics),
      turned: turnedAcross(this.physics, this.world.road(this.physics.s).yaw),
    })
    if (plan.recover) {
      this.neutral = false
      this.handover.cancel()
      this.mouse.reset()
      this.signals.reset()
      this.physics.reset(this.physics.s, this.physics.drivingOffset)
      this.view.center()
      this.view.snap()
    }
    if (plan.repair && this.crash.repair()) hideDamage()
    this.crash.apply(this.physics)
  }
  setSettings(settings: Settings) {
    const budget = graphicsBudget(this.renderer, settings.quality)
    const roadChange =
      settings.landscape !== this.settings.landscape ||
      settings.seed !== this.settings.seed ||
      settings.roadMode !== this.settings.roadMode ||
      settings.roadWidth !== this.settings.roadWidth
    const refresh =
      roadChange ||
      settings.season !== this.settings.season ||
      settings.units !== this.settings.units ||
      settings.rocks !== this.settings.rocks
    const vehicleChange =
      settings.vehicle !== this.settings.vehicle ||
      settings.rightHandDrive !== this.settings.rightHandDrive ||
      bodyFor(settings) !== bodyFor(this.settings) ||
      (settings.vehicle === 'supercar' && settings.supercarModel !== this.settings.supercarModel) ||
      (settings.vehicle === 'motorcycle' && settings.bike !== this.settings.bike)
    const wheelChange =
      settings.wheelStyle !== this.settings.wheelStyle ||
      settings.rimFinish !== this.settings.rimFinish
    const groundChange =
      settings.landscape !== this.settings.landscape ||
      settings.season !== this.settings.season ||
      snowLies(settings) !== snowLies(this.settings)
    const landChange = settings.landscape !== this.settings.landscape
    const assistanceChange = settings.autodriveMode !== this.settings.autodriveMode
    if (roadChange || vehicleChange || settings.laneCruise !== this.settings.laneCruise)
      this.pilot.reset()
    const mouseChange = settings.mouseEnabled !== this.settings.mouseEnabled
    const cameraChange = settings.camera !== this.settings.camera
    const environmentChange =
      refresh ||
      settings.daylight !== this.settings.daylight ||
      settings.weather !== this.settings.weather
    const chosenQuality = settings.quality !== this.settings.quality && !this.automatic
    this.redraw = true
    if ((environmentChange || chosenQuality) && this.rendered) this.crossfade.capture()
    this.quality.pause(2)
    if (chosenQuality) {
      this.scaleShown = this.scaleApplied = 1
      this.cinemaBlocked = false
      this.shadowQuality = settings.quality
      this.quality.reset()
    } else if (environmentChange || cameraChange) this.quality.rejudge()
    if (environmentChange) this.minimap.invalidate()
    this.cast?.expect(castKinds(settings))
    this.settings = { ...settings }
    this.world.settings = this.settings
    if (roadChange) this.world.film.reset(this.settings)
    else this.world.film.advance(this.settings, 0)
    if (roadChange) this.minimap.found.clear()
    if (roadChange || groundChange || vehicleChange) {
      this.skids.clear()
      this.terrain.roadSurface.paths.clear()
    }
    if (roadChange) this.workshop.refresh()
    if (groundChange && !vehicleChange) this.workshop.matchVehicle()
    if (roadChange) {
      const speed = this.physics.speed
      this.physics.reset(this.physics.s, this.physics.drivingOffset)
      this.physics.speed = speed
      this.physics.speed = this.pilot.carry(this.physics)
      this.physics.wall = this.frontier.restart(this.physics.s)
      this.closure.invalidate()
      this.view.snap()
    }
    if (mouseChange || cameraChange) {
      this.mouse.reset()
      this.physics.steeringControl.releaseInput()
      this.cancelLook()
    }
    let renewed = false
    if (roadChange) this.terrain.dropSolids()
    else if (refresh) this.terrain.keepSolids(this.physics.s, this.physics.x)
    if (refresh || (budget.detail === 'high' && this.terrain.quality === 'low'))
      renewed = this.terrain.refresh(this.settings, budget.detail)
    else if (budget.detail !== this.terrain.quality) this.terrain.setDetail(budget.detail)
    this.dressGround(refresh, budget.detail)
    if (refresh && this.rendered) void this.terrain.open.far.warm((far) => this.compileAside(far))
    this.minimap.drawEvery = budget.detail === 'low' ? 3 : 2
    if (roadChange) this.water.shore?.reset()
    if (vehicleChange) this.swapVehicle()
    finishPaint((this.incoming ?? this.car).body, settings.color)
    if (wheelChange && !vehicleChange) this.workshop.restyle()
    this.configureCinema(budget)
    this.applyRenderScale(budget)
    this.configureShadows(graphicsBudget(this.renderer, this.shadowQuality))
    this.applyLighting()
    if (assistanceChange && this.assistance !== 'off') this.setAssistance(settings.autodriveMode)
    if (landChange && this.rendered) void this.warmLand()
    else if (renewed && this.rendered) void this.warmLand(this.terrain.groundSpecimens())
    else if (chosenQuality && this.rendered) this.precompile()
  }
  async warmLand(parts?: ReturnType<RoadEngine['landSpecimens']>) {
    if (this.software) return
    await this.compiling
    if (this.disposed) return
    const warming = this.sceneSpecimens(parts)
    this.precompile(true)
    await this.compiling
    warming.group.removeFromParent()
    await this.warmLowered(warming.group)
    warming.dispose()
  }
  dressGround(refresh: boolean, detail: 'high' | 'low') {
    const scatter = this.scatter
    if (!scatter) return
    const compiled = scatter.material !== null
    if (refresh) scatter.use(landscapeProfiles[this.settings.landscape].scatter)
    scatter.group.visible = detail === 'high'
    if (compiled || !scatter.material || !this.rendered) return
    scatter.held = true
    void this.compileAside(scatter.group)
      .catch(() => {})
      .finally(() => {
        scatter.held = false
      })
  }
  swapVehicle() {
    if (this.disposed) return
    const settings = this.settings
    this.incoming?.dispose()
    if (this.workshop.active) this.workshop.refresh()
    const next = createVehicleModel(settings, this.software)
    this.workshop.outfit(next)
    this.incoming = next
    const ready = async () => {
      if (this.disposed || this.incoming !== next) return
      await this.compileIncoming(next).catch(() => {})
      if (this.disposed || this.incoming !== next) return
      this.incoming = null
      this.workshop.dressed(next)
      this.mountVehicle(next)
    }
    const dressing = !this.software && dressVehicle(next, settings, ready, this.bodyMissing)
    if (!dressing) ready()
    this.physics.suspension.configure(settings.vehicle, bodyFor(settings))
    this.crash.fit(settings)
    this.physics.suspension.reset(this.physics)
    finishPaint(next.body, settings.color)
  }
  pixelRatio(budget: ReturnType<typeof graphicsBudget>) {
    const base = canvasRatio(
      budget.pixelRatio,
      window.innerWidth,
      window.innerHeight,
      this.limited,
      this.renderer.capabilities.maxTextureSize,
    )
    return budget.cinematic ? base : base * this.scaleApplied
  }
  applyRenderScale(budget: ReturnType<typeof graphicsBudget>) {
    const ratio = this.pixelRatio(budget)
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio)
    this.showScale(this.scaleApplied)
  }
  private showScale(scale: number) {
    if (this.cinema) this.cinema.scale = scale
    this.ultra?.tune(scale)
  }
  private fitFloor(budget: ReturnType<typeof graphicsBudget>) {
    this.quality.fit(this.level, this.qualityChosen, budget.pixelRatio)
  }
  configureCinema(budget: ReturnType<typeof graphicsBudget>) {
    const probeSize = budget.ultra ? probeDetail.ultra : probeDetail.size
    if (this.mirror && (!budget.cinematic || this.mirror.target.width !== probeSize)) {
      this.warmth?.drop()
      this.warmth = null
      this.water.reflect(null)
      this.reflect(this.car.group, this.scene.environment, null)
      if (this.incoming) this.reflect(this.incoming.group, this.scene.environment, null)
      this.mirror.dispose()
      this.mirror = null
      this.mirrorTrees?.dispose()
      this.mirrorTrees = null
    }
    if (budget.cinematic && !this.mirror) {
      this.mirrorTrees = new MirrorTrees(this.terrain.trees, this.eachLoosePlant)
      this.mirror = new ReflectionProbe(this.renderer, probeSize, this.detachMirror)
      for (const face of this.mirror.rig.children) face.layers.enable(treePooling.mirrorLayer)
      this.warmMirror(this.mirror)
    }
    if (budget.ultra && !this.ultra && this.ultraKit) {
      this.ultra =
        this.retired ?? new this.ultraKit.UltraPipeline(this.renderer, this.scene, this.camera)
      this.retired = null
    }
    if (budget.ultra && !this.ultraKit)
      this.ultraPending ??= import('./ultra')
        .then((kit) => {
          this.ultraKit = kit
          if (this.disposed) return
          const budget = graphicsBudget(this.renderer, this.settings.quality)
          if (this.ultraLate && budget.ultra) this.crossfade.capture()
          this.configureCinema(budget)
          if (this.rendered && budget.ultra) this.precompile()
          if (!this.ultraLate || !this.ultra) return
          this.ultraLate = false
          this.judgeUltra()
        })
        .catch(() => {})
        .finally(() => {
          this.ultraPending = null
        })
    if (!budget.ultra && this.ultra) {
      this.retired = this.ultra
      this.retiredFrames = retireDelay
      this.ultra = null
    }
    this.ultra?.tune(this.scaleApplied)
    this.fitFloor(budget)
    if (this.ultra) this.cinema?.rest()
    const cinematic = budget.cinematic
    if (cinematic && !this.cinema) this.cinema = new CinematicPipeline(this.renderer)
    if (this.cinema) this.cinema.bare = this.cinemaBlocked
    if (!cinematic && this.cinema) {
      this.cinema.dispose()
      this.cinema = null
    }
    const level = effectsLevel(budget.software, this.settings.quality, budget.ultra)
    this.effects?.setLevel(level)
    this.lamps.setLevel(level)
    const solid = this.sky.material.uniforms.solid
    if (solid) solid.value = this.cinema || this.ultra ? 0 : 1
    if (this.cinema || this.ultra) this.plain.rest()
    this.terrain.coverEdges(!!(this.cinema || this.ultra))
  }
  probe() {
    const context = this.renderer.getContext()
    const pixel = new Uint8Array(4)
    const best = { total: Number.POSITIVE_INFINITY, waited: 0, frames: 0 }
    const opened = performance.now()
    while (probesOn(best.frames, performance.now() - opened, best.total)) {
      const before = performance.now()
      best.frames++
      this.drawScene()
      const drawn = performance.now()
      this.renderer.setRenderTarget(null)
      context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel)
      const ended = performance.now()
      if ((ended - before) / 1000 >= best.total) continue
      best.total = (ended - before) / 1000
      best.waited = (ended - drawn) / 1000
    }
    return best
  }
  easeQuality(quality: Settings['quality'], lasting = true) {
    this.automatic = true
    try {
      this.setSettings({ ...this.settings, quality })
    } finally {
      this.automatic = false
    }
    this.onQuality?.(quality, lasting)
    if (quality === 'low' && this.rendered) void this.warmLand()
    else this.precompile()
  }
  get level(): Level {
    if (this.ultra) return 'ultra'
    if (!this.cinema) return 'low'
    return this.cinemaBlocked ? 'plain' : 'high'
  }
  strained(driven: boolean) {
    const quality = this.onStrain?.(driven) ?? this.settings.quality
    return quality === this.settings.quality ? null : quality
  }
  show(level: Level, lasting: boolean) {
    if (this.rendered) this.crossfade.capture()
    if (level === 'plain') {
      this.cinemaBlocked = true
      this.configureCinema(graphicsBudget(this.renderer, this.settings.quality))
      this.precompile()
    } else this.easeQuality(level, lasting)
    this.onLevel?.(level)
  }
  easeScale(seconds: number) {
    if (this.scaleShown === this.quality.scale) return
    this.scaleShown = this.software
      ? this.quality.scale
      : rampScale(this.scaleShown, this.quality.scale, seconds)
    const applied = this.software ? this.scaleShown : quantizedScale(this.scaleShown)
    if (applied === this.scaleApplied) return
    this.scaleApplied = applied
    this.applyRenderScale(graphicsBudget(this.renderer, this.settings.quality))
  }
  precompile(land = false) {
    if (this.software || this.compiling) return
    const pipeline = this.ultra ?? (this.cinema && !this.cinemaBlocked ? this.cinema : null)
    const previous = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(pipeline?.scene ?? null)
    const compiled = this.renderer.compileAsync(drawnParts(this.scene), this.camera, this.scene)
    this.renderer.setRenderTarget(previous)
    const patience = new Promise((done) =>
      setTimeout(done, (land ? landGrace : compileGrace) * 1000),
    )
    const ready = land
      ? compiled.then(() => this.linkPrograms()).then(() => this.readyPrograms())
      : compiled
    const compiling = Promise.race([ready, patience]).catch(() => {})
    this.compiling = compiling
    compiling.then(() => {
      if (this.compiling === compiling) this.compiling = null
    })
  }
  frameBudget() {
    const { quality } = this
    this.budgetReadout.quality = this.ultra ? 'ultra' : this.cinema ? 'high' : 'low'
    this.budgetReadout.median = quality.median * 1000
    this.budgetReadout.scale = this.scaleApplied
    this.budgetReadout.steps = quality.steps
    this.budgetReadout.phase = quality.phase
    this.budgetReadout.gpu = quality.gpu * 1000
    return this.budgetReadout
  }
  configureShadows(budget: ReturnType<typeof graphicsBudget>) {
    const shadow = this.sun.shadow
    const radius = budget.shadowSpan / 2
    if (shadow.camera.right !== radius) {
      shadow.camera.left = shadow.camera.bottom = -radius
      shadow.camera.right = shadow.camera.top = radius
      shadow.camera.updateProjectionMatrix()
    }
    shadow.radius = budget.shadowRadius
    shadow.bias = budget.shadowBias
    shadow.normalBias = budget.shadowNormalBias
    if (shadow.mapSize.x !== budget.shadowSize) {
      shadow.mapSize.set(budget.shadowSize, budget.shadowSize)
      shadow.map?.dispose()
      shadow.map = null
    }
  }
  mountVehicle(next: VehicleModel) {
    this.canvas.dataset.vehicleShown = this.settings.vehicle
    this.canvas.dataset.bodyShown = bodyFor(this.settings)?.id ?? ''
    this.quality.pause(2)
    this.scene.remove(this.car.group)
    this.seated.detach()
    if (!this.limited || this.software) this.keeper.hold(this.car.group)
    this.car.dispose()
    this.car = next
    this.scene.add(next.group)
    this.bodyArrived()
    this.warmth?.carChanged()
    this.shadeUnderside(next)
    this.configureHeadlights()
    this.reflect(next.group, this.scene.environment)
    this.arrival = this.software && this.controlsBlocked ? vehicleArrival.duration : 0
  }
  shadeUnderside(model: VehicleModel) {
    const map = this.contact.material.map
    if (!(map instanceof THREE.DataTexture)) return
    const skip = new Set<THREE.Object3D>(model.wheels.map((spin) => spin.parent ?? spin))
    skip.add(model.firstPerson)
    shapeUnderside(
      map,
      model.group,
      model.exterior ?? model.group,
      skip,
      bodyFootprint(this.settings),
    )
  }
  reflect(group: THREE.Object3D, environment: THREE.Texture | null, live = this.liveMirror) {
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        shelterLit(material)
        if (material.userData.sky === true) {
          if (material instanceof THREE.MeshStandardMaterial)
            showMirror(material, live, environment, this.lampDim)
        } else if (material instanceof THREE.MeshPhysicalMaterial) {
          material.envMap = environment
          const base: number = material.userData.envBase ?? material.envMapIntensity
          material.userData.envBase = base
          material.envMapIntensity = base * this.atmosphere.level
        }
      }
    })
  }
  configureHeadlights() {
    if (!this.headlights.length)
      this.headlights = Array.from(
        { length: 2 },
        () =>
          new THREE.SpotLight(
            '#fff3df',
            0,
            headBeam.reach,
            headBeam.angle,
            headBeam.penumbra,
            headBeam.decay,
          ),
      )
    for (const light of this.headlights) light.shadow.camera.near = headBeam.near
    const kerb = this.settings.rightHandDrive ? -1 : 1
    if (this.dippedCookie?.userData.kerb !== kerb) {
      const { dipped: cookie, main } = headlightCookies(kerb)
      cookie.userData.kerb = kerb
      this.dippedCookie?.dispose()
      this.dippedCookie = cookie
      this.mainCookie?.dispose()
      this.mainCookie = main
      for (const light of this.headlights) light.map = cookie
    }
    for (const [index, light] of this.headlights.entries()) {
      const position = this.car.headlightPositions[index] ??
        this.car.headlightPositions[0] ?? [0, 0, 0]
      light.position.set(position[0], position[1], position[2] - headBeam.lead)
      light.target.position.set(
        position[0] * headBeam.toeOut,
        position[1],
        position[2] - headBeam.aim,
      )
      this.car.group.add(light, light.target)
    }
    const nose = this.car.headlightPositions[0] ?? [0, 0.6, -2]
    const reach = bodyFootprint(this.settings)
    this.spill.position.set(0, 1.5, nose[2] + 1)
    this.spill.target.position.set(0, -1.2, nose[2] - 24)
    this.car.group.add(this.spill, this.spill.target)
    this.cabinEye = driverEye(
      this.settings.vehicle,
      this.settings.bike,
      this.settings.rightHandDrive,
    )
    for (const light of this.tailGlow) this.car.group.add(light, light.target)
    this.terrain.roadSurface.glintFrom(this.tailGlow)
    this.terrain.roadSurface.beamSource = () =>
      this.friends?.roadLights(this.traffic) ?? this.traffic
    const tails = fitLamps(this.car, this.settings, this.lamps, this.signalLamps)
    for (const [index, light] of this.tailGlow.entries()) {
      const spot = tails[index] ?? tails[0]
      if (spot) light.position.set(spot[0], spot[1] - tailSpill.lower, spot[2] + tailSpill.back)
      else light.position.set(0, 0.72, reach.rear)
      light.target.position.set(
        light.position.x,
        light.position.y - tailSpill.drop,
        light.position.z + tailSpill.aim,
      )
    }
    this.crash.attach(this.car, this.settings)
    this.lampFront.set(0, nose[1], nose[2] - 0.3)
    this.lampBack.set(0, tails[0]?.[1] ?? 0.8, (tails[0]?.[2] ?? reach.rear) + 0.3)
    this.lampSpread = Math.abs(tails[0]?.[0] ?? 0)
    this.car.group.add(this.lamps.group, this.wiperBlades.group)
  }
  applyLighting(drifting = false) {
    const profile = atmosphereProfile(this.settings, this.dayClock)
    this.lampDim = profile.dim
    this.water.setAppearance(this.settings, profile)
    this.sunHeight = profile.sunHeight
    this.aerial = profile
    this.mistAmount = mistFor(profile.mist, this.settings.landscape)
    this.deck.amount = profile.deck
    this.deck.afterRain = profile.deckRain
    this.deck.top = profile.deckTop
    this.deck.floor = profile.deckFloor
    this.deck.swell = profile.deckSwell
    if (!drifting || this.dayClock - this.reflectionAt >= lightingPace.reflection) {
      this.reflectionAt = this.dayClock
      const environment = this.atmosphere.setAppearance(this.settings, profile)
      this.scene.environment = environment
      this.scene.environmentIntensity = lightBalance.environment * this.atmosphere.level
      this.reflect(this.car.group, environment)
      this.friends?.relight()
      this.terrain.roadMaterial.envMap = environment
      this.terrain.railMaterial.envMap = environment
    }
    this.precipitation.setAppearance(this.settings, profile)
    const night = profile.night > 0.5
    this.dark = night
    this.wetRoad = profile.wet
    const falling = profile.downpour > 0.5 ? 1 : wiperLayout.drizzle
    this.rainfall = profile.wet ? falling : 0
    this.snowfall = profile.snow ? falling : 0
    this.workshop.grime.light.value = clamp(profile.ambient / dropLight.full, 0, 1)
    this.wake?.setLight(
      clamp(
        (profile.sunlight / daylight.sun) * 0.55 + (profile.ambient / daylight.sky) * 0.45,
        0.08,
        1,
      ) ** 1.4,
    )
    if (this.effects) {
      this.effects.setScene(this.settings)
      const light = this.effects.particles.light
      light.sunDirection.value.set(sunOffset.x, profile.sunHeight, sunOffset.z).normalize()
      light.sunColor.value.set(profile.sun).multiplyScalar(profile.sunlight / Math.PI)
      light.skyColor.value
        .copy(fillColor(this.skyTone, profile.skyFill))
        .multiplyScalar(profile.fill / Math.PI + 0.02)
      light.groundColor.value.copy(light.skyColor.value).multiplyScalar(0.55)
      const haze = light.hazeColor.value.set(profile.horizon)
      haze
        .lerp(this.skyTone.setScalar((haze.r + haze.g + haze.b) / 3), 0.5)
        .multiplyScalar(1.5)
        .addScalar(0.06)
    }
    this.lampGloom = beamGloom(profile.sunlight, profile.ambient, night)
    this.beamHaze =
      beamHaze(profile.fog, profile.wet || profile.snow, night, profile.shroud) * this.lampGloom
    this.beamHazeDry = beamHaze(profile.fog, false, night, profile.shroud) * this.lampGloom
    this.terrain.setNight(night)
    this.terrain.lightGround(profile.dim)
    setCloudSky(this.settings.weather, profile)
    this.terrain.light.setSun(profile.sunHeight)
    this.cloudBase = cloudShade.value[0] ?? 0
    this.minimap.dim = clamp(0.3 + (profile.ambient / daylight.sky) * 0.7, 0.5, 1)
    this.lightning.base = profile.fill
    this.sky.setAppearance(profile)
    if (this.scene.fog instanceof THREE.FogExp2) {
      undevelop(this.scene.fog.color.set(profile.horizon), profile.exposure)
      this.skyDensity = profile.fog
      this.scene.fog.density = Math.max(this.skyDensity, this.terrain.fogFloor)
      this.closure.setLight(this.scene.fog.color, night, this.terrain.quality === 'low')
    }
    lightSun(this.sun, profile)
    this.terrain.farShadows?.light(profile)
    this.ambient.intensity = profile.fill
    fillColor(this.ambient.color, profile.skyFill)
    this.terrain.boulders?.tint(fieldTone(this.settings, 'rock', '#8c877a'))
    this.terrain.boulders?.dress(this.settings.season)
    const glow = Math.max(
      profile.night ? 0.38 : 0.2,
      clamp(profile.ambient / daylight.sky, 0.06, 1) * (profile.night ? 0.5 : 1),
    )
    skyline.horizon.value.set(profile.horizon).multiplyScalar(glow * 0.9)
    skyline.zenith.value.set(profile.sky).multiplyScalar(glow * 0.8)
    skyline.ground.value.set('#3b4034').multiplyScalar(glow)
    skyline.cloud.value.set(profile.cloudColor).multiplyScalar(glow)
    skyline.clouds.value = profile.clouds
    this.groundField.set(fieldBounce(this.settings))
    this.groundLevel = bounceLevel(profile)
    bounceTint(this.ambient.groundColor, this.groundField, this.groundShare, this.groundLevel)
    this.exposureBase = profile.exposure
    this.renderer.toneMappingExposure = profile.exposure * coveredExposure(this.shelter.seen)
    const snow = snowCover(this.settings)
    this.terrain.grassMaterial.fieldUniforms.fieldFrost.value = snow
    this.terrain.grassMaterial.fieldUniforms.fieldVeil.value =
      farVeil[this.settings.weather] * (1 - clamp(profile.night, 0, 1))
    this.terrain.grassMaterial.fieldUniforms.fieldThin.value =
      farThin[this.settings.weather] * (1 - clamp(profile.night, 0, 1))
    this.terrain.grassMaterial.fieldUniforms.fieldMurk.value = farMurk[this.settings.weather]
    this.terrain.grassMaterial.fieldUniforms.fieldNight.value = clamp(profile.night, 0, 1)
    this.terrain.roadSurface.uniforms.roadSnow.value = snow
    this.terrain.roadSurface.uniforms.roadGlossKept.value = night && !profile.wet ? moonGloss : 1
    this.terrain.roadSurface.uniforms.roadFilmGain.value = nightFilm(profile.dim)
    crossingSnow.value = snow
    rockSnow.value = snow
    this.terrain.soak(this.world.film.look)
    this.noon = noonWeight(profile)
    const tarmac = dryTarmac(this.terrain.roadMaterial.color, this.settings.landscape, this.noon)
    if (profile.wet) {
      tarmacRatio(this.tarmacDrying, tarmac)
      tarmac.set(tarmacTone.wet)
    }
    this.terrain.roadSurface.setCondition(
      this.settings.roadWear,
      this.world.film.level,
      profile.wet,
      fieldTone(this.settings, 'soil', '#7d6a4f', '#b9bcb8'),
      this.skyTone.set(profile.horizon).multiplyScalar(clamp(profile.ambient / 2.6, 0.12, 1) * 0.9),
      fieldTone(this.settings, 'gravel', '#a9a99b', '#b4bab8'),
      profile.wet ? this.tarmacDrying : null,
    )
    this.terrain.roadMaterial.envMapIntensity =
      (profile.wet ? wetLook.envWet : 0.2) * this.atmosphere.level
    this.terrain.railMaterial.envMapIntensity = railLook.reflection * this.atmosphere.level
    this.weatherLamps = lampDemand(profile, this.settings.weather)
    nightfall.value = profile.dim
    this.lampForced = lampWeather(profile, this.settings.weather)
    this.gloom = profile.gloom
    this.day = 1 - clamp(profile.dim, 0, 1)
    this.white = profile.white
    this.night = nightWeight(profile.dim)
    if (!this.started) this.lampLevel = Math.max(this.weatherLamps, this.shelter.lamps > 0 ? 1 : 0)
    this.aimHeadlights(
      this.signals.beam(this.lampLevel).high,
      this.signals.beam(this.lampLevel).level,
    )
  }
  private tarmacDrying = new THREE.Color()
  private lampAt = new THREE.Vector3()
  private lampAim = new THREE.Vector3()
  private lampBeside = new THREE.Vector3()
  lightRain() {
    const [left, right] = this.headlights
    if (!left || (!this.precipitation.rain.visible && !this.precipitation.snow.visible)) {
      this.precipitation.light(this.lampAt, this.lampAim, 0)
      return
    }
    left.getWorldPosition(this.lampAt)
    if (right) this.lampAt.add(right.getWorldPosition(this.lampBeside)).multiplyScalar(0.5)
    left.target.getWorldPosition(this.lampAim).sub(left.getWorldPosition(this.lampBeside))
    this.precipitation.light(this.lampAt, this.lampAim, left.intensity / headBeam.intensity)
  }
  aimHeadlights(high: number, level: number) {
    const cookie = high > 0.5 ? this.mainCookie : this.dippedCookie
    const { wheels, metrics } = this.physics.suspension
    const raise = noseDive(wheels, metrics.wheelbase) * (headBeam.aim - headBeam.lead)
    for (const [index, light] of this.headlights.entries()) {
      light.target.position.y = light.position.y + raise
      light.intensity =
        index < this.car.headlightPositions.length
          ? headBeam.intensity * level * (1 + (highBeam.intensity - 1) * high)
          : 0
      light.distance = headBeam.reach * (1 + (highBeam.reach - 1) * high)
      if (cookie && light.map !== cookie) light.map = cookie
    }
  }
  advanceSky(dt: number) {
    this.dayClock += dt
    const film = this.world.film
    if (!film.settled) {
      film.advance(this.settings, dt)
      this.terrain.soak(film.look)
      this.terrain.roadSurface.uniforms.roadPuddleLevel.value = film.level
    }
    if (
      this.settings.daylight === 'cycle' &&
      this.dayClock - this.lightingAt >= lightingPace.step
    ) {
      this.lightingAt = this.dayClock
      this.applyLighting(true)
    }
    const flash = this.lightning
    if (this.settings.weather !== 'storm') {
      flash.flash = 0
      return
    }
    flash.next -= dt
    if (flash.next <= 0) {
      flash.next = stormFlash.shortest + Math.random() * (stormFlash.longest - stormFlash.shortest)
      flash.flash = 1
      this.audio.thunder(0.4 + Math.random() * 1.8)
    }
    flash.flash = Math.max(0, flash.flash - dt * stormFlash.decay * (0.4 + Math.random()))
    this.ambient.intensity = flash.base * (1 + flash.flash * stormFlash.strength)
  }
  private carFlags(braking: boolean, lamps: boolean, high: boolean, away: boolean) {
    const { hazards, side } = this.signals
    const { gear, neutral } = this.physics.gearbox
    const states: Record<keyof typeof carFlags, boolean> = {
      braking,
      lamps,
      away,
      high: lamps && high,
      left: hazards || side > 0,
      right: hazards || side < 0,
      horn: this.audio.hornHeld && this.started && !this.paused,
      boost: this.physics.boosting,
      reverse: gear < 0 && !neutral,
      held: this.controlsBlocked && !this.moving,
    }
    return (Object.keys(carFlags) as (keyof typeof carFlags)[]).reduce(
      (flags, name) => flags | (states[name] ? carFlags[name] : 0),
      0,
    )
  }
  coveredHaze() {
    return this.beamHaze + (this.beamHazeDry - this.beamHaze) * this.physics.shelter
  }
  shelterFrame(dt: number) {
    const world = this.world
    const eye = this.camera.position
    const s = -eye.z
    placeShelter(world, s)
    const roofed = underRoof(world, s) && eye.y - world.road(s).y < crossingLayout.tunnel.crown
    const camera = roofed ? shelterAt(world, s, roadCoordinates(world, eye.x, s).distance) : 0
    const shelter = this.shelter
    shelter.camera = camera
    shelter.seen = dt ? damp(shelter.seen, camera, shelterLight.adapt, dt) : camera
    this.renderer.toneMappingExposure = this.exposureBase * coveredExposure(shelter.seen)
    cloudShade.value[0] = this.cloudBase * uncovered(camera)
    shelter.lamps = tunnelLamps(shelter.lamps, this.physics.shelter, dt)
    this.lampLevel = lampWarm(
      this.lampLevel,
      Math.max(this.weatherLamps, shelter.lamps > 0 ? 1 : 0),
      dt,
    )
    this.dipForTraffic(dt)
    if (this.terrain.birds) this.terrain.birds.covered = camera > 0.5
  }
  private dipForTraffic(dt: number) {
    const p = this.physics
    const frame = roadCoordinates(this.world, p.x, p.s)
    const own = {
      s: frame.s,
      direction: (Math.cos(p.yaw - frame.road.yaw) * p.speed >= 0 ? 1 : -1) as 1 | -1,
    }
    const cars = this.traffic && this.settings.traffic !== 'off' ? this.traffic.cars : []
    this.signals.mainBeam.update(
      beamWanted(this.lampDim, this.lampLevel, p.speed, beamBlocked(own, cars)),
      dt,
    )
  }
  trailTyres(dt: number, seconds: number) {
    const p = this.physics
    const speed = Math.abs(p.speed)
    const active = this.started && !this.paused && !this.photo
    const road = this.terrain.roadSurface
    const snow = road.uniforms.roadSnow.value > 0.15
    const pressing =
      active && !this.workshop.active && (snow || this.world.film.here > 0) && p.shelter < 1
    road.uniforms.roadPathCenter.value = -worldZ(p.s)
    if (pressing) road.paths.advance(p.s, dt, snow)
    this.skids.age(active ? dt : 0)
    let spray = 0
    for (const [index, wheel] of p.suspension.wheels.entries()) {
      const width = p.suspension.tread(wheel.front)
      if (pressing) {
        const contact =
          wheel.contact &&
          wheel.onRoad &&
          wheel.load > 0 &&
          speed > 0.2 &&
          wheel.shelter <= trailLayout.sheltered
        const pressure = contact
          ? Math.min(1, Math.sqrt(wheel.load / 3800)) * Math.min(1, speed / (snow ? 1 : 8))
          : 0
        road.paths.trace(
          index,
          wheel.s,
          pressure ? roadCoordinates(this.world, wheel.x, wheel.s).distance : 0,
          width,
          this.world.roadway.halfWidth,
          pressure,
        )
      }
      if (this.wake && !wheel.front) {
        const level =
          active && wheel.contact
            ? wakeStrength(
                p.speed,
                this.world.film.waterHere,
                wheel.onRoad,
                wheel.puddle,
                rainFalling(this.settings.weather),
              ) *
              (1 - wheel.shelter)
            : 0
        this.wake.place(
          spray++,
          wheel.x,
          wheel.ground + 0.02,
          -wheel.s,
          p.yaw + (p.speed < 0 ? Math.PI : 0),
          level,
          seconds,
          dt,
          wakeDensity(p.speed),
          this.effects?.particles.light.tailLevel.value ?? 0,
        )
      }
      const surface = trackSurface({
        onRoad: wheel.onRoad,
        snow,
        sand: wheel.sand,
        damp: this.world.film.dampHere,
        verge:
          Math.abs(roadCoordinates(this.world, wheel.x, wheel.s).distance) <
          this.world.roadway.halfWidth + roadLayout.verge,
      })
      const work =
        Math.abs(p.yawRate * p.speed) /
        (9.81 * Math.max(0.05, p.drivingGrip(wheel.onRoad, wheel.sand)))
      const alpha =
        active && !p.wading
          ? impression(
              wheel,
              surface,
              speed,
              this.world.film.here > 0.32,
              work,
              p.antilockPhase !== undefined,
            )
          : 0
      this.skids.trace(
        index,
        alpha > 0.005,
        wheel.x,
        wheel.ground + 0.008,
        worldZ(wheel.s),
        width,
        surface,
        alpha,
        wheel.slopeX,
        wheel.slopeS,
      )
    }
    if (this.effects && active && !this.workshop.active)
      this.workshop.vapour.emit(
        this.effects.particles,
        this.workshop.outlets,
        this.car.group,
        this.settings,
        p.gearbox.rpm,
        p.gearbox.load,
        p.speed,
        seconds,
        dt,
      )
    this.effects?.update(p, this.world, active, seconds, dt, this.workshop.dirt.tyres)
    this.effects?.chimneys(this.world, p.s, seconds, this.paused || this.photo ? 0 : dt)
    this.wake?.hide(spray, wakeLayout.wheels)
    if (this.wake)
      this.wake.follow(
        this.traffic && this.settings.traffic !== 'off' && !this.workshop.active
          ? this.traffic.cars
          : (this.friends?.wakes ?? noWakes),
        p.x,
        p.s,
        this.world.film.water,
        rainFalling(this.settings.weather),
        seconds,
        this.paused || this.photo ? 0 : dt,
      )
  }
  breakFences(dt: number, seconds: number) {
    const damage = this.world.fences
    const debris = this.debris
    debris.sync(this.world.course)
    this.crash.debris.sync(this.world.course)
    this.crash.cubes.sync(this.world.course)
    const pending = damage.pending
    if (pending.length) {
      this.terrain.refreshFences(pending.map((event) => event.s))
      for (const event of pending) debris.spawn(event, this.effects?.particles, seconds)
      pending.length = 0
    }
    if (damage.signs.size) layFallenSigns(this.terrain, damage.signs.values())
    debris.update(
      this.paused || this.photo ? 0 : dt,
      this.debrisGround,
      this.crash.contact(this.physics),
    )
  }
  stickDriven() {
    return (
      this.started &&
      this.settings.transmission === 'manual' &&
      this.assistance !== 'full' &&
      this.assistance !== 'speed'
    )
  }
  toggleNeutral() {
    if (!this.started || this.paused || this.photo) return false
    this.neutral = !this.neutral
    if (this.neutral) this.manualOverride('speed')
    this.shiftQueue = 0
    this.emitState()
    return true
  }
  shiftBy(direction: number) {
    if (!this.stickDriven() || this.paused || this.photo) return false
    if (this.neutral) {
      this.neutral = false
      this.shiftQueue = 0
      return true
    }
    this.shiftQueue = clamp(this.shiftQueue + direction, -3, 3)
    return true
  }
  manualInput(): Input {
    if (this.controlsBlocked) return { ...neutralInput }
    const has = (...codes: string[]) => codes.some((c) => this.keys.has(c))
    return mergeManualInput(
      {
        ...neutralInput,
        throttle: has('KeyW', 'ArrowUp') ? 1 : 0,
        boost: has('ShiftLeft', 'ShiftRight'),
        brake: has('KeyS', 'ArrowDown') ? 1 : 0,
        steer: (has('KeyA', 'ArrowLeft') ? 1 : 0) - (has('KeyD', 'ArrowRight') ? 1 : 0),
        steeringSource: has('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight') ? 'digital' : null,
        handbrake: has('Space'),
      },
      this.touch,
      this.controllerInput,
      this.settings.mouseEnabled ? this.mouse.input() : null,
    )
  }
  padScreen(): PadScreen | null {
    if (this.paused) return 'pause'
    if (this.photo) return 'photo'
    return this.workshop.active ? 'garage' : null
  }
  pollController() {
    this.controllerInput = { ...neutralInput }
    this.controllerLook = { x: 0, y: 0, zoom: 0 }
    if (!this.settings.controllerEnabled) {
      this.controllerStatus = 'none'
      this.controller.suspend()
      return
    }
    try {
      if (!navigator.getGamepads) {
        this.controllerStatus = 'unavailable'
        return
      }
      const blocked = this.controlsBlocked || document.hidden || !document.hasFocus()
      if (blocked) this.controller.suspend()
      const pads = navigator.getGamepads()
      const frame = this.controller.read(
        pads,
        this.settings.controllerDeadzone,
        this.settings.controllerMode === 'custom' ? this.settings.controllerBindings : null,
      )
      this.controllerStatus = frame.status
      if (blocked) return
      if (frame.status === 'connected' && !this.paused) {
        this.rumble.update(pads, this.physics.antilockPhase, this.physics.speed)
        this.shuntRumble.update(pads, this.physics.driveline)
      }
      if (!this.paused) this.controllerLook = frame.look
      const screen = this.padScreen()
      if (screen) {
        for (const action of frame.actions) {
          const offered = screenAction(screen, action)
          if (offered) this.onAction?.(offered)
          else if (action === 'cameraCenter' && screen === 'photo') this.view.center()
        }
        return
      }
      this.controllerInput = frame.input
      if (!this.settings.mouseEnabled) {
        if (frame.steerActive) this.manualOverride('steer')
        if (frame.pedalsActive) this.manualOverride('speed')
        if (frame.handbrakeActive) this.manualOverride('all')
      }
      for (const action of frame.actions) {
        if (action === 'start') {
          if (!this.started) this.start()
        } else if (action === 'reset') this.reset()
        else if (action === 'cameraCenter') this.view.center()
        else if (action === 'neutral') this.toggleNeutral()
        else if (action === 'journeyNext' && this.shiftBy(1)) continue
        else if (action === 'journeyPrevious' && this.shiftBy(-1)) continue
        else this.onAction?.(action)
      }
      if (!this.started && frame.pedalsActive && !this.settings.mouseEnabled) this.start()
    } catch {
      this.controllerStatus = 'unavailable'
    }
  }
  render = (time: number) => {
    if (this.disposed) return
    this.frame = requestAnimationFrame(this.render)
    const settled = this.arrival >= vehicleArrival.duration && this.incoming === null
    if (
      this.software &&
      this.controlsBlocked &&
      this.started &&
      settled &&
      this.rendered &&
      !this.redraw &&
      !this.gate?.waiting &&
      !this.terrain.rebuilding &&
      !this.workshop.active &&
      !this.photo &&
      this.assistance === 'off' &&
      Math.abs(this.physics.speed) < 0.01
    ) {
      this.lastTime = time
      if (!this.terrain.foliage.stale && !this.compiling) this.crossfade.rendered()
      return
    }
    const wait = renderWait(this.paused, this.software && this.controlsBlocked && settled)
    this.terrain.unhurried = wait > 0 && !this.paused
    if (wait > 0 && !this.photo && !this.redraw && this.rendered && time - this.lastTime < wait)
      return
    try {
      this.advance(time)
    } catch (error) {
      queueMicrotask(() => {
        throw error
      })
    }
    if (!this.compiling) this.drawScene()
    if (!this.terrain.foliage.stale && !this.compiling) this.crossfade.rendered()
    if (!this.rendered) {
      this.canvas.style.visibility = ''
      void lineFree().then(() => this.cast?.expect(castKinds(this.settings)))
    }
    this.rendered = true
    this.requestTraffic()
    if (!this.lastTelemetry || time - this.lastTelemetry > 100) {
      this.emitState()
      this.lastTelemetry = time
    }
  }
  private advance(time: number) {
    this.redraw = false
    const elapsed = this.lastTime ? (time - this.lastTime) / 1000 : 1 / 60
    const dt = Math.min(elapsed, 0.05)
    this.frameRate = Math.round(1 / Math.max(elapsed, 0.001))
    this.framePace += (elapsed - this.framePace) * 0.05
    this.frameJitter += (Math.abs(elapsed - this.framePace) - this.frameJitter) * 0.05
    const strained = frameStrained(elapsed, this.framePace, this.frameJitter)
    const running = !this.paused && !this.photo
    const driving = this.started && running && !this.workshop.active
    this.spare.frame(elapsed, driving && Math.abs(this.physics.speed) > sparePlan.speed)
    const changing = this.terrain.rebuilding || this.crossfade.active || this.incoming !== null
    const warming = this.warmth?.busy ?? false
    const busy = changing || warming || (this.prefetch?.working ?? false)
    if (!this.prefetch?.working && this.lookKey() !== this.prefetchLook) this.startPrefetch()
    if (this.prefetch) {
      const arriving = this.arrival < vehicleArrival.duration
      const calm = !running || this.quality.strain < garagePace.strain
      this.prefetch.frame(
        elapsed,
        this.prefetchOpen &&
          !changing &&
          !warming &&
          !arriving &&
          calm &&
          !document.hidden &&
          (!running || !strained),
        this.inputSteady >= garagePace.steady &&
          this.started &&
          (!running || Math.abs(this.physics.speed) < garagePace.still),
      )
      if (this.prefetch.done !== this.prefetchShown) {
        this.prefetchShown = this.prefetch.done
        this.canvas.dataset.garagePrefetch = this.prefetch.progress
      }
    }
    if (this.workshop.active) this.quality.pause(holdPlan.garage)
    const verdict = this.quality.step(
      elapsed,
      busy || !running || !this.started || document.hidden,
      displayCapped(this.framePace, this.frameJitter),
      this.gpuClock?.read(),
      Math.abs(this.physics.speed),
    )
    this.quality.answer(verdict, this)
    if (verdict === 'raise' || verdict === 'calm') this.onCalm?.()
    this.easeScale(dt)
    if (this.retired && this.retiredFrames > 0 && --this.retiredFrames === 0) this.retired.rest()
    this.lastTime = time
    this.pollController()
    const controls = this.manualInput()
    const held = inputShape(controls)
    this.inputSteady = held === this.inputHeld ? this.inputSteady + elapsed : 0
    this.inputHeld = held
    this.driven ||=
      this.started &&
      (this.assistance !== 'off' ||
        controls.throttle > 0 ||
        controls.brake > 0 ||
        controls.steeringSource === 'digital')
    let input = controls
    let simulated = 0
    const free = Math.min(elapsed, this.gate?.open(time / 1000) ?? elapsed)
    if (this.moving) {
      simulated =
        this.simulation.step *
        this.simulation.advance(free, (step) => {
          const body = this.physics
          const held = this.held
          held.x = body.x
          held.y = body.y
          held.s = body.s
          held.yaw = body.yaw
          held.pitch = body.pitch
          held.roll = body.roll
          const automatic =
            this.started && this.assistance === 'full' && this.settings.cruiseSpeed > 0
              ? this.pilot.drive(body, step)
              : this.physics.autoInput(
                  this.started
                    ? automaticTarget(
                        this.assistance,
                        this.settings.cruiseSpeed,
                        this.settings.vehicle,
                        this.settings.engine,
                      )
                    : 10,
                  body.drivingOffset,
                )
          const manual = this.manualInput()
          input = !this.started
            ? automatic
            : resolveInput(
                steers(this.assistance)
                  ? manual
                  : this.handover.blend(manual, automatic, this.physics.speed, step),
                automatic,
                this.assistance,
                this.settings.onePedal,
              )
          if (this.assistance === 'full' || this.assistance === 'speed') this.neutral = false
          if (this.stickDriven()) {
            input = { ...input, manual: true, shift: Math.sign(this.shiftQueue) }
            this.shiftQueue -= Math.sign(this.shiftQueue)
          } else this.shiftQueue = 0
          if (this.neutral && this.started) input = { ...input, neutral: true }
          if (this.crash.spill.active)
            input = {
              ...input,
              throttle: 0,
              boost: false,
              brake: this.physics.speed > 0.3 ? 1 : 0,
              steer: 0,
              regenBrake: 0,
              neutral: true,
            }
          this.physics.update(step, input, this.settings)
          this.traffic?.collide(this.physics, bodyFootprint(this.settings))
          this.friends?.collide(this.physics, bodyFootprint(this.settings), step, time / 1000)
          this.race?.step(body, bodyFootprint(this.settings).front, step)
          this.crash.sense(this.physics, step, this.started)
          body.wall = this.frontier.reach(body.s)
        })
      if (this.pilot.rescues !== this.towed) {
        this.towed = this.pilot.rescues
        this.view.center()
        this.view.snap()
      }
      if (this.pilot.repairs !== this.mended) {
        this.mended = this.pilot.repairs
        if (this.crash.repair()) hideDamage()
        this.crash.apply(this.physics)
      }
    }
    this.idle = idleTime(
      this.idle,
      Math.min(elapsed, 0.25),
      this.started &&
        !this.paused &&
        !this.photo &&
        !this.controlsBlocked &&
        !this.workshop.active &&
        this.assistance !== 'full' &&
        untouched(controls),
    )
    if (this.idle > away.idle) this.rest()
    if (this.started && !this.paused && !this.photo && !document.hidden) this.advanceSky(dt)
    if (this.cinema && !this.ultra && this.scene.fog instanceof THREE.FogExp2)
      this.scene.fog.density = this.skyDensity
    const p = this.present()
    this.follow(p.s)
    this.water.update(p.x, p.s, time / 1000)
    positionVehicle(
      this.car,
      p,
      this.settings.vehicle,
      dt,
      p.forwardLoad,
      p.sideLoad,
      p.suspension.metrics,
    )
    this.trailTyres(dt, time / 1000)
    this.breakFences(dt, time / 1000)
    const footprint = bodyFootprint(this.settings)
    const grounded = p.suspension.wheels.filter((wheel) => wheel.contact).length
    const paved = p.suspension.wheels.filter((wheel) => wheel.onRoad).length
    this.groundShare = damp(
      this.groundShare,
      paved / Math.max(1, p.suspension.wheels.length),
      2,
      dt,
    )
    bounceTint(this.ambient.groundColor, this.groundField, this.groundShare, this.groundLevel)
    const outline = this.contact.geometry.getAttribute('position')
    const patch = contactPatch(
      this.world,
      p,
      footprint,
      outline.array as Float32Array,
      p.suspension.footing(p),
    )
    this.contact.position.z = -p.s
    let count = 0
    for (const wheel of p.suspension.wheels) {
      if (!wheel.contact || wheel.load <= 0) continue
      const tire = p.suspension.dimensions(wheel.front)
      const width = p.suspension.tread(wheel.front)
      const radius = tire?.radius ?? p.suspension.metrics.wheelRadius
      layShade(
        this.wheelMatrix,
        {
          x: wheel.x,
          s: wheel.s,
          y: wheel.ground - restingShade.lift + 0.012,
          slopeX: wheel.slopeX,
          slopeS: wheel.slopeS,
          yaw: p.yaw + wheel.steering,
        },
        width * tyreShade.width,
        radius * tyreShade.length,
        p.s,
      )
      this.wheelShade.setMatrixAt(count++, this.wheelMatrix)
    }
    this.wheelShade.count = count
    this.wheelShade.instanceMatrix.needsUpdate = true
    outline.needsUpdate = true
    this.contact.material.opacity =
      (contactShade.opacity * patch.strength * grounded) / Math.max(1, p.suspension.wheels.length)
    const settling = this.arrival < vehicleArrival.duration
    this.arrival += Math.min(elapsed, 0.25)
    if (settling) {
      const pose = arrivalPose(this.arrival)
      this.car.group.position.y += pose.lift
      this.car.group.scale.setScalar(pose.scale)
    }
    const braking = input.brake > 0 || input.regenBrake > 0
    const slip = Math.atan2(p.lateralSpeed, Math.max(0.5, Math.abs(p.speed)))
    this.signals.requestHazards(
      'crash',
      this.crashHazards.update(
        this.crash.hazards,
        p.speed,
        this.assistance === 'full' || this.assistance === 'speed',
        Math.min(elapsed, 0.25),
      ),
    )
    const relay = this.signals.update(
      {
        yawRate: p.yawRate,
        speed: p.speed,
        drift: slip,
        bend: -(this.world.road(p.s + 5).dx - this.world.road(p.s - 5).dx) / 10,
      },
      -roadCoordinates(this.world, p.x, p.s).distance,
      this.assistance === 'full' ? (-this.pilot.overtake.indicator as Side) : null,
      this.paused || this.photo || !this.started ? 0 : dt,
    )
    if (relay) this.audio.relay(relay === 'on')
    const box = p.gearbox
    if (box.stalls !== this.stallsHeard) {
      this.stallsHeard = box.stalls
      this.audio.stall()
      this.onAction?.('stalled')
    }
    const beam = this.signals.beam(this.lampLevel)
    const lamps = beam.level
    this.aimHeadlights(beam.high, lamps)
    this.car.update(
      p.suspension.wheels,
      braking,
      lamps > 0.05,
      p.speed,
      p.gearbox.rpm,
      p.gearbox.shown(p.speed),
      dt,
    )
    const wrecked = this.crash.frame(
      p,
      time / 1000,
      this.paused || this.photo ? 0 : dt,
      this.effects?.particles ?? null,
      this.audio.bus,
      this.paused || this.photo || !this.started || this.workshop.active,
      this.debrisGround,
    )
    if (this.crash.spill.ready && !this.paused && !this.photo) this.reset()
    const notices = this.crash.drain()
    if (notices.length) showDamage(notices)
    this.discGlow.update(
      this.car.wheels,
      p.suspension.wheels,
      p.brakeHeat,
      this.settings.vehicle,
      () => fitCar(this.settings).brakes,
    )
    this.calipers.update(
      this.car.wheels,
      p.suspension.wheels,
      !this.software && restyles(this.settings.vehicle),
      () => fitCar(this.settings).brakes,
      this.settings,
    )
    const garaged = this.workshop.update(
      this.paused ? 0 : Math.min(elapsed, 0.25),
      p.s,
      clamp(lamps, 0, 1),
      this.car,
      (x, z, yaw, speed) => {
        const physics = this.physics
        physics.reset(-z)
        physics.x = x
        physics.yaw = yaw
        physics.speed = speed
        physics.gearbox.gear = 1
        physics.suspension.reset(physics)
        this.neutral = false
        this.held.x = x
        this.held.s = -z
        this.held.yaw = yaw
        this.held.y = physics.y
        this.handEye.copy(this.camera.position)
        const { session } = this.workshop
        if (session) this.handLook.copy(session.look)
        this.handLook.z -= originAlong()
        this.departing = 0
        this.view.center()
        this.view.snap()
      },
    )
    const bay = garaged ? this.workshop.session : null
    this.workshop.drive(
      this.paused || this.photo ? 0 : dt,
      input,
      this.started && !this.paused && !this.photo && !garaged,
    )
    const beams = (this.headlights[0]?.intensity ?? 0) / (headBeam.intensity * 1.4)
    const headsLit = (wrecked.heads[0] + wrecked.heads[1]) / 2
    const tailsLit = (wrecked.tails[0] + wrecked.tails[1]) / 2
    for (const [index, light] of this.headlights.entries())
      light.intensity *= wrecked.heads[index] ?? 1
    this.spill.intensity = 0
    const stop = this.car.brakeGlow ?? (braking ? 1 : 0)
    const wetness = this.terrain.roadWetness.value
    const spillWet = 1 + tailSpill.wet * wetness
    const [streakDay, streakNight] = tailSpill.streak
    this.terrain.roadSurface.streakGain =
      (1 + (streakDay + (streakNight - streakDay) * this.lampDim ** 3) * wetness) / spillWet
    for (const [index, light] of this.tailGlow.entries())
      light.intensity =
        beams *
        (tailSpill.tail + tailSpill.stop * stop) *
        (wrecked.tails[index] ?? 1) *
        (this.shelter.lamps > 0 ? 1 : this.lampGloom) ** 2 *
        spillWet
    this.lightBay(bay?.light ?? 0)
    if (!garaged && this.viewMode() === 'cockpit') this.lightCabin(this.night * clamp(lamps, 0, 1))
    this.contact.visible = !garaged
    const tail = lamps * 0.4 + stop * (0.5 + lamps * 0.1)
    this.lamps.update(
      lamps * (1 + (highBeam.glow - 1) * beam.high),
      tail,
      this.coveredHaze(),
      p.y,
      this.canvas.height,
      !insideBeams.includes(this.viewMode()) || this.photo,
      this.signals.blinkers,
      beam.high,
    )
    this.lamps.damage(wrecked.heads, wrecked.tails)
    this.signalLamps.update(
      this.signals.blinkers,
      p.gearbox.gear < 0 && !p.gearbox.neutral,
      wrecked.heads,
      wrecked.tails,
      dt,
    )
    const retro = this.terrain.roadSurface.marking.lamp
    retro.origin.value.copy(this.lampFront).applyMatrix4(this.car.group.matrixWorld)
    retro.aim.value.set(0, 0, -1).transformDirection(this.car.group.matrixWorld)
    retro.rise.value.set(0, 1, 0).transformDirection(this.car.group.matrixWorld)
    retro.high.value = beam.high
    retro.level.value = garaged
      ? 0
      : this.headlights.reduce((sum, light) => sum + light.intensity, 0)
    if (this.effects) {
      const light = this.effects.particles.light
      const group = this.car.group
      light.lampOrigin.value.copy(this.lampFront).applyMatrix4(group.matrixWorld)
      light.lampAim.value.set(0, -0.05, -1).transformDirection(group.matrixWorld)
      light.lampLevel.value = lamps * 3 * headsLit
      light.tailOrigin.value.copy(this.lampBack).applyMatrix4(group.matrixWorld)
      light.tailAcross.value
        .set(1, 0, 0)
        .transformDirection(group.matrixWorld)
        .multiplyScalar(this.lampSpread)
      light.tailLevel.value = tail * 1.6 * tailsLit
    }
    const cameraMode = this.viewMode()
    this.car.setExteriorVisible(cameraMode !== 'cockpit' || garaged)
    this.car.setRiderVisible?.(cameraMode !== 'bonnet' || garaged)
    this.wiperBlades.group.visible =
      !garaged &&
      this.settings.vehicle !== 'motorcycle' &&
      (cameraMode === 'cockpit' || cameraMode === 'bonnet')
    this.seated.update(
      this.car.group,
      this.settings,
      !this.software && !garaged && cameraMode !== 'cockpit' && cameraMode !== 'bonnet',
      p.steering,
      braking,
      dt,
    )
    this.horizon.trace((x: number, s: number) => this.world.height(x, s), p.x, p.y, p.s)
    this.skyWatch += Math.min(elapsed, 0.25)
    if (this.skyWatch >= skyCover.every) {
      this.skyWatch = 0
      this.canopyOver = this.terrain.shadeAt(p.x, p.s)
    }
    this.skyOpen = damp(
      this.skyOpen,
      skyVisibility(horizonOpening(), this.canopyOver) * uncovered(this.physics.shelter),
      skyCover.ease,
      Math.min(elapsed, 0.25),
    )
    if (this.rendered) this.turnMirror(time / 1000)
    this.car.body.envMapIntensity = this.shadedPaint(
      cameraMode === 'cockpit' ? paintFinish.bonnet : paintFinish.chase,
    )
    skyline.strength.value = 0.38 * this.skyOpen
    this.view.motion = this.settings.motion === 'calm' ? 0 : 1
    this.view.controllerLook(this.controllerLook, cameraMode, dt)
    this.view.impact = p.impact
    this.view.roughness = roadShake.wear[this.settings.roadWear]
    this.view.frozen = this.paused || this.photo
    const handing = !garaged && this.departing < 1
    if (handing) {
      this.camera.position.copy(this.chaseEye)
      this.camera.quaternion.copy(this.chaseTurn)
    }
    this.view.mount = this.car.group
    if (cameraMode === 'bonnet') this.view.hood = this.hood.measure(this.car, this.settings.vehicle)
    if (cameraMode === 'director')
      this.director.frame(
        p,
        this.world,
        this.directorSet(),
        this.pilot.overtake.phase,
        bodyFootprint(this.settings),
        this.camera.aspect,
        this.paused ? 0 : dt,
        this.dark,
      )
    else this.director.reset()
    this.view.director = this.director
    this.view.update(p, this.world, cameraMode, dt)
    if (bay) {
      const along = originAlong()
      this.camera.position.copy(bay.camera)
      this.camera.position.z -= along
      this.camera.lookAt(this.blendLook.copy(bay.look).setZ(bay.look.z - along))
      if (bay.cuts !== this.garageCuts) this.garageFov = bay.fov
      this.garageCuts = bay.cuts
      this.garageFov = damp(this.garageFov || this.camera.fov, bay.fov, 6, dt)
      this.camera.fov = this.garageFov
      this.camera.updateProjectionMatrix()
    } else {
      this.garageFov = 0
      if (handing) {
        this.chaseEye.copy(this.camera.position)
        this.chaseTurn.copy(this.camera.quaternion)
        this.departing = Math.min(1, this.departing + dt / garageFraming.handover)
        const mix = this.departing * this.departing * (3 - 2 * this.departing)
        this.camera.position.lerpVectors(this.handEye, this.chaseEye, mix)
        this.camera.lookAt(this.blendLook.lerpVectors(this.handLook, this.view.target, mix))
        this.blendTurn.copy(this.camera.quaternion)
        this.camera.quaternion.slerpQuaternions(this.blendTurn, this.chaseTurn, mix)
      }
    }
    this.frameAround(garaged, dt)
    this.shineCracks()
    if (!this.paused && !this.photo) this.lifeClock += dt
    if (this.life) {
      const driver = this.driver
      driver.x = p.x
      driver.y = p.y
      driver.s = p.s
      driver.yaw = p.yaw
      driver.speed = Math.abs(this.lastPace) > Math.abs(p.speed) ? this.lastPace : p.speed
      this.lastPace = p.speed
      driver.halfWidth = footprint.halfWidth
      driver.front = footprint.front
      driver.rear = footprint.rear
      this.life.wall = this.physics.wall
      this.life.update(
        this.settings,
        driver,
        this.lifeClock,
        !this.dark,
        this.settings.weather !== 'storm',
        this.audio.hornHeld && this.started && !this.paused,
      )
      for (const knock of this.life.knocks) {
        const weight = heft[knock.kind]
        if (!bulky(knock.kind)) this.physics.speed *= 1 - weight * 0.6
        else {
          const kept = Math.abs(driver.speed) * Math.max(0.2, 1 - weight * reactionLayout.carry)
          if (Math.abs(this.physics.speed) < kept)
            this.physics.speed = kept * (Math.sign(driver.speed) || 1)
        }
        this.physics.impact = Math.max(this.physics.impact, Math.min(1, 0.3 + weight * 1.6))
        this.audio.thud(knock.distance, Math.min(1, weight * 3))
        if (knock.kind === 'person')
          this.audio.cry(
            knock.voice,
            true,
            knock.distance,
            0,
            carFrame(driver, knock.x, knock.s),
            driver.speed,
          )
        this.lifeAlarm = this.lifeClock
      }
      for (const soft of this.terrain.brush(driver)) {
        this.physics.speed *= brushKept(soft, vehicleMetrics[this.settings.vehicle].mass)
        this.physics.impact = Math.max(this.physics.impact, soft.kind === 'post' ? 0.25 : 0.18)
        this.audio.brushed(soft.kind === 'post')
      }
      const panicked = this.lifeClock - this.lifeAlarm < 0.6
      for (const [index, startled] of this.life.startled.slice(0, 4).entries())
        this.audio.cry(
          startled.voice,
          panicked,
          startled.distance,
          0.12 + index * (0.14 + Math.random() * 0.2),
          carFrame(driver, startled.x, startled.s),
          driver.speed,
        )
    }
    this.driveTraffic(p, footprint, garaged, simulated)
    this.friends?.frame(
      dt,
      elapsed,
      this.carFlags(braking, lamps > 0.05, beam.high > 0.5, garaged),
      time / 1000,
      this.simulation.accumulator,
    )
    this.race?.frame(time / 1000, this.simulation.accumulator)
    this.travel.set(-Math.sin(p.yaw) * p.speed, 0, -Math.cos(p.yaw) * p.speed)
    this.shelterFrame(this.paused || this.photo ? 0 : dt)
    this.precipitation.cover(garaged)
    this.precipitation.update(this.camera, this.canvas.height, time / 1000, this.travel, this.world)
    this.lightRain()
    const grime = this.workshop.grime
    const open = 1 - p.shelter
    const falling = this.rainfall * open
    const flurry = this.snowfall * open
    const filmless = this.workshop.active || this.settings.quality === 'low'
    grime.rain.value = filmless ? 0 : falling
    grime.snow.value = filmless ? 0 : flurry
    grime.thaw.value =
      (grime.thaw.value + (this.paused || this.photo ? 0 : dt) / meltSeconds(p.speed)) % 1
    const wipers = this.wipers
    wipers.update(falling + flurry * wiperSpeeds.snow, p.speed, this.paused || this.photo ? 0 : dt)
    grime.wipe.value.set(
      wipers.at,
      wipers.rising ? 1 : 0,
      Math.min(wipers.age, wiperLayout.settled),
      wipers.rate,
    )
    this.workshop.seat(this.car.firstPerson.visible)
    this.wiperBlades.fit(grime.screen.value, grime.screenHalf.value)
    this.wiperBlades.sweep(wipers.angle)
    grime.blades.value = (this.wiperBlades.group.visible ? 1 : 0) + (this.behindGlass() ? 1 : 0)
    const drawn = (this.ultra ?? this.cinema)?.scene
    this.lamps.soften(this.renderer, drawn)
    this.friends?.soften(this.renderer, drawn)
    if (this.effects) {
      const light = this.effects.particles.light
      light.drift.value.copy(this.travel)
      light.pixel.value = this.precipitation.pixel.value
      this.effects.particles.soften(this.renderer, drawn)
    }
    this.terrain.purse.reflecting =
      !!this.warmth?.drawing &&
      this.settings.quality !== 'low' &&
      !!this.mirror?.due(this.mirrorCadence())
    this.terrain.update(p.s, time / 1000, -this.camera.position.z, p.x)
    this.scatter?.update(p.x, p.s)
    this.sky.position.copy(this.camera.position)
    skyUniforms.skyTime.value = time / 1000
    this.aimSun(p.x, p.y, -p.s - 15)
    this.audio.update(
      p,
      input,
      this.settings,
      this.paused || this.photo || !this.started,
      dt,
      this.dayClock,
      this.viewMode(),
    )
    const passing = this.friends?.voices.length ? this.friends.voices : this.traffic?.voices
    this.audio.traffic(this.paused || this.photo || garaged ? quietRoad : (passing ?? quietRoad))
    this.audio.friends(
      this.paused || this.photo || garaged ? quietFriends : (this.friends?.calls ?? quietFriends),
    )
    this.audio.wildlife(
      p,
      this.paused || this.photo || garaged || !this.started,
      this.life?.placed ?? noCallers,
      this.terrain.birds?.airborne ?? noFlyers,
    )
    this.closure.update(this.physics.wall, p, time / 1000)
    this.minimap.wall = this.physics.wall
    if (this.started) this.minimap.update(p)
    if (this.compiling) this.car.group.updateMatrixWorld()
    else this.car.group.updateWorldMatrix(false, false)
    this.workshop.frame(this.car)
  }
  behindGlass() {
    return (
      (this.ultra ?? this.cinema) !== null &&
      this.viewMode() === 'cockpit' &&
      this.settings.vehicle !== 'motorcycle' &&
      !this.workshop.active
    )
  }
  shadedPaint(finish: number) {
    return finish * this.atmosphere.level * (1 - skyCover.dim * (1 - this.skyOpen))
  }
  driveTraffic(
    p: CarPhysics,
    footprint: { halfWidth: number; front: number; rear: number },
    garaged: boolean,
    dt: number,
  ) {
    const traffic = this.traffic
    if (!traffic) return
    const driver = this.trafficDriver
    driver.x = p.x
    driver.s = p.s
    driver.yaw = p.yaw
    driver.speed = p.speed
    driver.halfWidth = footprint.halfWidth
    driver.front = footprint.front
    driver.rear = footprint.rear
    traffic.update(
      {
        dt: this.paused || this.photo ? 0 : dt,
        clock: this.dayClock,
        player: driver,
        eye: this.camera.position,
        wall: this.physics.wall,
        dim: this.lampDim,
        forced: this.lampForced,
        haze: this.coveredHaze(),
        fog: this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0,
        height: this.canvas.height,
        wet: this.world.film.look > 0.3,
      },
      !garaged && !this.workshop.active,
    )
  }
  wantsTraffic() {
    return this.settings.traffic !== 'off' || this.settings.life !== 'none'
  }
  fetchTraffic() {
    if (!this.wantsTraffic()) return null
    const { traffic } = this
    if (this.trafficFetched || !traffic) return this.trafficFetched
    const fetched = lineFree().then(() => traffic.load())
    fetched.catch(() => {})
    this.trafficFetched = fetched
    return fetched
  }
  requestTraffic() {
    const { traffic } = this
    if (!traffic || this.trafficAsked) return
    const fetched = this.fetchTraffic()
    if (!fetched) return
    this.trafficAsked = true
    void fetched
      .then(() => {
        if (this.disposed) return
        const group = traffic.group
        group.visible = true
        const compiled = this.compileAside(group)
        const shaded = this.compileShadows(group)
        group.visible = false
        return Promise.all([compiled, shaded])
          .then(() => this.drawInSlices(group, true, true, 'urgent'))
          .then(() => {
            if (!this.disposed) traffic.reveal()
          })
      })
      .catch(() => {})
  }
  aimSun(x: number, y: number, z: number) {
    const reach = this.sunReach.set(sunOffset.x, this.sunHeight, sunOffset.z + 15)
    const toward = this.sunToward.copy(reach).normalize()
    const shadow = this.sun.shadow
    const texel = (shadow.camera.right - shadow.camera.left) / shadow.mapSize.x
    z += 15 - Math.min(15, shadow.camera.right * 0.32)
    const centre = snapToShadowTexels(this.sun.target.position.set(x, y, z), toward, texel)
    this.sun.position.copy(centre).add(reach)
    this.terrain.farShadows?.aim(this.sun)
  }
  present() {
    const body = this.physics
    const held = this.held
    this.shown ??= Object.create(body) as CarPhysics
    const shown = this.shown
    if (Object.getPrototypeOf(shown) !== body) Object.setPrototypeOf(shown, body)
    const jumped = Math.abs(body.s - held.s) > 4 || Math.abs(body.x - held.x) > 4
    const blend = jumped ? 1 : clamp(this.simulation.accumulator / this.simulation.step, 0, 1)
    shown.x = held.x + (body.x - held.x) * blend
    shown.y = held.y + (body.y - held.y) * blend
    shown.s = held.s + (body.s - held.s) * blend
    shown.yaw = held.yaw + angleDifference(body.yaw, held.yaw) * blend
    shown.pitch = held.pitch + (body.pitch - held.pitch) * blend
    shown.roll = held.roll + angleDifference(body.roll, held.roll) * blend
    return shown
  }
  private mirrorCadence() {
    return this.cinemaBlocked
      ? probeDetail.frames * 3
      : probeDetail.frames + 2 * Math.round((1 - this.quality.scale) / holdPlan.step)
  }
  private detachMirror = () => {
    this.water.reflect(null)
    this.terrain.roadSurface.reflect(null)
  }
  mirrorScene(opening = false) {
    const { mirror, warmth } = this
    this.detachMirror()
    if (!mirror || !warmth || this.software || this.settings.quality === 'low') return
    if (!opening && !warmth.drawing) return
    const hidden = this.mirrorHidden
    hidden.length = 0
    hideUnlit(hidden, this.car.group)
    this.terrain.grassCover(hidden)
    if (this.terrain.farShadows) hidden.push(this.terrain.farShadows.group)
    if (this.scatter) hidden.push(this.scatter.group)
    const plants = this.terrain.boulders
    if (plants) {
      hidden.push(plants.pictured)
      plants.mirrored.visible = true
    }
    const trees = mirror.due(this.mirrorCadence()) ? this.mirrorTrees : null
    if (trees) {
      trees.gather(hidden)
      trees.group.visible = true
    }
    if (this.incoming) hideUnlit(hidden, this.incoming.group)
    if (this.effects) hidden.push(this.effects.particles.mesh)
    hidden.push(this.crash.cubes.group)
    if (this.friends?.unmirrored.size) hidden.push(...this.friends.unmirrored)
    if (this.life) hidden.push(this.life.group)
    if (this.cast) hidden.push(this.cast.group)
    const centre = this.mirrorCentre.copy(this.car.group.position)
    centre.z += originAlong()
    for (const [index, light] of this.tailGlow.entries()) {
      this.tailHeld[index] = light.intensity
      light.intensity = 0
    }
    if (opening) mirror.meetAll(this.renderer, this.scene, hidden, this.reflectPlants)
    else
      mirror.update(
        this.renderer,
        this.scene,
        centre,
        hidden,
        this.mirrorCadence(),
        this.reflectPlants,
      )
    for (const [index, light] of this.tailGlow.entries())
      light.intensity = this.tailHeld[index] ?? 0
    if (plants) plants.mirrored.visible = false
    if (trees) trees.group.visible = false
    if (warmth.showing) {
      this.water.reflect(mirror.texture, mirror.target.width, warmth.share)
      this.terrain.roadSurface.reflect(mirror.texture, mirror.centre, warmth.share)
    }
  }
  private sendAhead() {
    const { sections, roadSurface, boulders, trees } = this.terrain
    const cars = this.traffic?.batch
    this.ahead.update(this.camera, {
      batches: cars ? [...sections.drawn, cars] : sections.drawn,
      textures: [
        roadSurface.condition,
        roadSurface.paths.texture,
        this.water.shore?.texture,
        terrainLightMap.value,
      ],
      shaded: [boulders?.group, trees.group, ...(this.cast?.crowded ?? [])],
    })
    this.cast?.send(this.renderer)
  }
  layDeck(air: ReturnType<typeof skyAir>) {
    const { amount, afterRain, top, floor, swell } = this.deck
    const strength = deckAmount(amount, afterRain, this.world.film.wetness)
    if (strength <= 0 || this.workshop.active) {
      air.deck.set(0, 0, 0, 0)
      return
    }
    const { deckCourse, world } = this
    const { s } = this.physics
    deckCourse.lay(world, s, top, floor, air.course.elements, air.line.elements)
    this.deckPose = world.road(s, this.deckPose)
    air.deck.set(
      deckCourse.first,
      strength * deckShown(this.deckPose.y, top),
      swell,
      skyUniforms.skyTime.value * deckLook.drift,
    )
  }
  drawScene() {
    this.terrain.boulders?.sort(this.camera, this.sun, this.car.group.position)
    this.cast?.cull(this.camera, this.sun)
    this.terrain.thin(this.camera)
    this.terrain.orderMeadow(this.camera)
    const eye = this.camera.position.z
    this.camera.position.z = eye + originAlong()
    const fog = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0
    this.terrain.trees.update(this.camera, this.sun, fogReach(fog))
    this.scene.updateMatrixWorld()
    this.sendAhead()
    this.mirrorScene()
    holdShadowMap(this.sun.shadow)
    const pipeline = this.ultra ?? this.cinema
    if (pipeline) {
      const air = pipeline.air
      air.sunDirection.copy(this.sun.position).sub(this.sun.target.position).normalize()
      air.sunColor
        .copy(this.sun.color)
        .multiplyScalar(this.sun.intensity * 0.14 * uncovered(this.shelter.camera))
      air.veil = skyUniforms.skyVeil.value
      air.clouds = skyUniforms.skyClouds.value
      air.noon = this.noon
      air.day = this.day
      air.white = this.white
      air.night = this.night * (1 - clamp(this.bayFill.intensity / garageLight.fill, 0, 1))
      air.mist = this.mistAmount
      if (this.aerial) thickenAir(air, this.aerial)
      this.layDeck(air)
      air.aloft = this.terrain.grassMaterial.fieldUniforms.fieldVeil.value
      air.thin = this.terrain.grassMaterial.fieldUniforms.fieldThin.value
      air.shadow = this.sun.castShadow ? this.sun.shadow : null
      this.closure.mistPlane(air.closure)
      if (this.scene.fog instanceof THREE.FogExp2) {
        air.hazeColor.copy(this.scene.fog.color)
        air.skylight = this.ambient.intensity * lightBalance.fillLevel
        scatterFor(this.scene.fog.density, air.scatter)
      }
      const footprint = bodyFootprint(this.settings)
      pipeline.shutter.track(
        this.car.group,
        originAlong(),
        footprint.halfWidth,
        footprint.front,
        footprint.rear,
        this.settings.vehicle === 'bus' ? 3 : 2,
        this.physics.suspension,
      )
      pipeline.rush =
        this.started && this.view.motion && !this.photo && !this.paused && !this.workshop.active
          ? clamp(
              cinemaLook.shutterOpen / Math.max(0.008, Math.min(this.framePace, holdPlan.blurPace)),
              0.12,
              0.7,
            )
          : 0
      pipeline.rushEdge = speedSmear(this.physics.speed, pipeline.rush)
      const { grime } = this.workshop
      if (this.behindGlass())
        pipeline.pane.fit(
          this.camera,
          this.car.group.matrixWorld,
          grime.screen.value,
          grime.screenHalf.value,
          grime.wipe.value,
          grime.rain.value,
        )
      else pipeline.pane.clear()
      air.gloom = this.gloom
      pipeline.lensRain =
        this.wetRoad && this.view.motion && !this.workshop.active
          ? (1 - this.shelter.camera) *
            (this.viewMode() === 'cockpit'
              ? 1
              : this.viewMode() === 'bonnet' || this.viewMode() === 'door'
                ? 0.7
                : 0.35)
          : 0
      pipeline.lensTime = this.dayClock
      this.gpuClock?.begin()
      this.closure.veil(false)
      pipeline.render(this.scene, this.camera)
      this.closure.veil(true)
      this.gpuClock?.end()
    } else {
      this.gpuClock?.begin()
      this.plain.render(this.scene, this.camera)
      this.gpuClock?.end()
    }
    this.camera.position.z = eye
    this.antialiasing?.render(this.renderer)
  }
  screenshot() {
    const link = document.createElement('a')
    link.download = 'slow-voyage.png'
    link.href = this.canvas.toDataURL('image/png')
    link.click()
  }
  dispose() {
    this.disposed = true
    this.spare.close()
    this.bodyArrived()
    this.prefetch?.stop()
    originSteps.value = 0
    cancelAnimationFrame(this.frame)
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('keydown', this.keyDown)
    this.releaseRepair()
    window.removeEventListener('keyup', this.keyUp)
    window.removeEventListener('blur', this.leave)
    document.removeEventListener('visibilitychange', this.visibility)
    this.canvas.removeEventListener('pointermove', this.pointerMove)
    this.canvas.removeEventListener('pointerdown', this.pointerDown)
    this.canvas.removeEventListener('pointerup', this.pointerUp)
    this.canvas.removeEventListener('pointercancel', this.pointerCancel)
    this.canvas.removeEventListener('pointerleave', this.pointerLeave)
    this.canvas.removeEventListener('contextmenu', this.contextMenu)
    this.canvas.removeEventListener('wheel', this.cameraWheel)
    this.canvas.removeEventListener('dblclick', this.cameraCenter)
    this.canvas.removeEventListener('lostpointercapture', this.pointerCancel)
    this.scatter?.dispose()
    this.terrain.dispose()
    this.closure.dispose()
    this.water.dispose()
    this.precipitation.dispose()
    this.life?.dispose()
    this.traffic?.dispose()
    this.friends?.dispose()
    this.race?.dispose()
    this.cast?.dispose()
    this.atmosphere.dispose()
    this.seated.dispose()
    this.car.dispose()
    this.incoming?.dispose()
    this.bikeLooks?.dispose()
    this.cockpitLooks?.dispose()
    this.effects?.dispose()
    this.workshop.dispose()
    this.lamps.dispose()
    this.signalLamps.dispose()
    this.wiperBlades.dispose()
    this.wake?.dispose()
    this.debris.dispose()
    this.crash.debris.dispose()
    this.crash.cubes.dispose()
    this.skids.dispose()
    this.discGlow.dispose()
    this.calipers.dispose()
    this.contact.geometry.dispose()
    this.wheelShade.geometry.dispose()
    this.wheelShade.material.dispose()
    this.wheelShade.dispose()
    this.contact.material.map?.dispose()
    this.contact.material.dispose()
    for (const light of this.headlights) light.dispose()
    this.dippedCookie?.dispose()
    this.mainCookie?.dispose()
    this.spill.dispose()
    for (const light of this.tailGlow) light.dispose()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.sun.shadow.dispose()
    this.audio.dispose()
    this.antialiasing?.dispose()
    this.plain.dispose()
    this.cinema?.dispose()
    this.warmth?.drop()
    this.mirrorTrees?.dispose()
    this.mirror?.dispose()
    this.ultra?.dispose()
    this.retired?.dispose()
    this.shadowWarming?.dispose()
    this.gpuClock?.dispose()
    this.crossfade.dispose()
    this.renderer.dispose()
  }
}
