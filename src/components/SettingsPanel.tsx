import type { LucideIcon } from 'lucide-react'
import {
  AudioLines,
  Camera,
  CarFront,
  Check,
  ChevronDown,
  Link2,
  Motorbike,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { type BikeExhaust, bikeExhaustCatalog, exhaustsFor } from '../game/bike-exhausts'
import { brakeSpecs } from '../game/brakes'
import { bodyFor, bodyNamed, carSlug } from '../game/car-bodies'
import { supercarPicture } from '../game/car-pictures'
import { assistanceLabels } from '../game/controls'
import { cruiseLimits } from '../game/cruise'
import {
  carName,
  type EngineFamily,
  engineCars,
  engineFamilies,
  type SwapEngine,
} from '../game/engine-catalog'
import { engineSounds } from '../game/engine-sound'
import {
  engineCatalog,
  fitCar,
  horsepower,
  reachableSpeed,
  stockPower,
  swapEngines,
  swappable,
} from '../game/engines'
import type { ControllerStatus } from '../game/gamepad'
import { type BikeId, bikeIds, bikeName, bikes, royalEnfield } from '../game/motorcycles'
import { supercarModels, supercarTrims } from '../game/supercars'
import { bikeKey, classKey, supercarKey } from '../game/vehicle-roster'
import { vehicleNames } from '../game/vehicles'
import type { EngineId, Settings, Vehicle } from '../game/world'
import { CarPicture } from './CarPicture'
import { ControllerMapping } from './ControllerMapping'
import { IconButton } from './IconButton'
import {
  cameras,
  colors,
  daylight,
  driverAids,
  drivetrainNote,
  landscapes,
  life,
  qualities,
  roadModes,
  roadWear,
  roadWidths,
  seasons,
  steeringAssists,
  traffic,
  vehicles,
  weather,
} from './options'

export type SettingsTab = 'journey' | 'vehicle' | 'controls' | 'display'
interface Props {
  settings: Settings
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  apply: (changes: Partial<Settings>) => void
  tab: SettingsTab
  setTab: (tab: Props['tab']) => void
  offline: boolean
  controller: ControllerStatus
  onClose: () => void
  onNewJourney: () => void
  onShare: () => void
  onCapture: () => void
}
export function SettingsPanel({
  settings,
  update,
  apply,
  tab,
  setTab,
  offline,
  controller,
  onClose,
  onNewJourney,
  onShare,
  onCapture,
}: Props) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  const cruiseFactor = settings.units === 'km' ? 3.6 : 2.23694
  const cruiseReverse = settings.cruiseSpeed < 0
  const cruiseLimit = cruiseReverse ? cruiseLimits.reverse : reachableSpeed(settings)
  const cruiseShown = Math.min(Math.abs(settings.cruiseSpeed), cruiseLimit)
  const cruiseMost = cruiseReverse
    ? Math.floor(cruiseLimit * cruiseFactor)
    : Math.round(cruiseLimit * cruiseFactor)
  return (
    <aside className="settings-panel" aria-label="Drive settings">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">MAKE IT YOUR OWN</span>
          <h2>Your kind of nowhere.</h2>
        </div>
        <IconButton label="Close settings" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="panel-tabs" role="tablist" aria-label="Settings categories">
        {(['journey', 'vehicle', 'controls', 'display'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-controls="settings-content"
            aria-selected={tab === item}
            className={tab === item ? 'selected' : ''}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div
        key={tab}
        className="panel-content"
        id="settings-content"
        role="tabpanel"
        aria-label={`${tab} settings`}
      >
        {tab === 'journey' && (
          <>
            <section className="setting-section">
              <h3>Choose your scenery</h3>
              <div className="landscape-options">
                {landscapes.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`landscape-option ${settings.landscape === item.id ? 'selected' : ''}`}
                    onClick={() => update('landscape', item.id)}
                  >
                    <div className="landscape-preview" style={{ background: item.swatch }}>
                      <item.icon size={25} />
                    </div>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </span>
                    {settings.landscape === item.id && <Check size={15} />}
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <h3>The road</h3>
              <div className="segmented">
                {roadModes.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.roadMode === item.id ? 'selected' : ''}
                    aria-pressed={settings.roadMode === item.id}
                    onClick={() => update('roadMode', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>{roadModes.find((item) => item.id === settings.roadMode)?.description}</p>
            </section>
            <section className="setting-section">
              <h3>Road width</h3>
              <div className="segmented">
                {roadWidths.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.roadWidth === item.id ? 'selected' : ''}
                    aria-pressed={settings.roadWidth === item.id}
                    onClick={() => update('roadWidth', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>{roadWidths.find((item) => item.id === settings.roadWidth)?.description}</p>
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.rocks}
                  onChange={(event) => update('rocks', event.target.checked)}
                />
                Roadside rocks
              </label>
              <p>
                Stones and boulders lie beside the road and stop a car that hits them. Turn them off
                for open ground to drive across.
              </p>
            </section>
            <section className="setting-section">
              <h3>A change of season</h3>
              <div className="option-row">
                {seasons.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.season === item.id ? 'selected' : ''}
                    onClick={() => update('season', item.id)}
                  >
                    <item.icon size={20} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <h3>Chase the light</h3>
              <div className="option-row">
                {daylight.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.daylight === item.id ? 'selected' : ''}
                    onClick={() => update('daylight', item.id)}
                  >
                    <item.icon size={20} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <h3>Weather</h3>
              <div className="option-row weather-options">
                {weather.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={settings.weather === item.id ? 'selected' : ''}
                    aria-pressed={settings.weather === item.id}
                    onClick={() => update('weather', item.id)}
                  >
                    <item.icon size={20} />
                    <span>
                      {item.id === 'rain' && settings.season === 'winter' ? 'Snow' : item.label}
                    </span>
                  </button>
                ))}
              </div>
              <p>Q and E cycle scenery and weather. V changes your vehicle.</p>
            </section>
            <section className="setting-section">
              <h3>Roadside life</h3>
              <div className="segmented">
                {life.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.life === item.id ? 'selected' : ''}
                    aria-pressed={settings.life === item.id}
                    onClick={() => update('life', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>
                Walkers on the verge and herds grazing in the fields. They run from the horn and
                from a car heading their way, and fall if it reaches them.
              </p>
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.blood}
                  onChange={(event) => update('blood', event.target.checked)}
                />
                Show blood
              </label>
            </section>
            <section className="setting-section">
              <h3>Traffic</h3>
              <div className="segmented">
                {traffic.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.traffic === item.id ? 'selected' : ''}
                    aria-pressed={settings.traffic === item.id}
                    onClick={() => update('traffic', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>
                Other drivers share the road, easing off for bends and keeping their distance. A
                slow driver you sit behind pulls over to let you by.
              </p>
            </section>
            <section className="setting-section">
              <h3>Road surface</h3>
              <div className="segmented">
                {roadWear.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.roadWear === item.id ? 'selected' : ''}
                    aria-pressed={settings.roadWear === item.id}
                    onClick={() => update('roadWear', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>Dirt, repairs and puddles gather on older roads. Potholes jolt the suspension.</p>
            </section>
            <section className="setting-section">
              <h3>A new road</h3>
              <p>The same feeling, somewhere different.</p>
              <button type="button" className="secondary-button" onClick={onNewJourney}>
                <RotateCcw size={15} /> Generate a new journey
              </button>
              <button type="button" className="secondary-button" onClick={onShare}>
                <Link2 size={15} /> Copy a link to this spot
              </button>
            </section>
          </>
        )}
        {tab === 'vehicle' && (
          <>
            <CarChoice settings={settings} apply={apply} />
            <section className="setting-section">
              <h3>A little color</h3>
              <div className="swatches">
                {colors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Paint ${color}`}
                    aria-pressed={settings.color === color}
                    className={settings.color === color ? 'selected' : ''}
                    style={{ backgroundColor: color }}
                    onClick={() => update('color', color)}
                  >
                    {settings.color === color && <Check size={15} />}
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <label className="slider-label" htmlFor="power">
                Engine power <span>{settings.power.toFixed(1)}×</span>
              </label>
              <input
                id="power"
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={settings.power}
                onChange={(e) => update('power', Number(e.target.value))}
              />
              <label className="slider-label" htmlFor="grip">
                Tyre grip <span>{settings.grip.toFixed(1)}×</span>
              </label>
              <input
                id="grip"
                type="range"
                min="0.2"
                max="2"
                step="0.1"
                value={settings.grip}
                onChange={(e) => update('grip', Number(e.target.value))}
              />
              <p>Less grip, a little more adventure.</p>
            </section>
          </>
        )}
        {tab === 'controls' && (
          <>
            <section className="setting-section">
              <h3>Driving assistance</h3>
              <div className="segmented">
                {(['full', 'steer', 'speed'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={settings.autodriveMode === mode}
                    className={settings.autodriveMode === mode ? 'selected' : ''}
                    onClick={() => update('autodriveMode', mode)}
                  >
                    {assistanceLabels[mode]}
                  </button>
                ))}
              </div>
              <p>
                Autodrive uses the full road, boosts on straights and brakes for bends. Autosteer
                steers while you use the pedals. Autospeed holds your cruise speed while you steer.
              </p>
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.laneCruise}
                  onChange={(event) => update('laneCruise', event.target.checked)}
                />
                Lane cruise
              </label>
              <p>
                Stay in the {settings.rightHandDrive ? 'left' : 'right'} lane and limit Autodrive to
                your cruise speed.
              </p>
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.cinematicAutodrive}
                  onChange={(event) => update('cinematicAutodrive', event.target.checked)}
                />
                Cinematic camera
              </label>
              <p>
                While Autodrive steers, the camera cuts between roadside, tracking, aerial, bumper
                and orbit shots, and the dashboard hides until you move the mouse or tap.
              </p>
            </section>
            <section className="setting-section">
              <h3>Cruise direction</h3>
              <div className="segmented">
                <button
                  type="button"
                  aria-pressed={settings.cruiseSpeed > 0}
                  className={settings.cruiseSpeed > 0 ? 'selected' : ''}
                  onClick={() => update('cruiseSpeed', Math.max(1, Math.abs(settings.cruiseSpeed)))}
                >
                  Forward
                </button>
                <button
                  type="button"
                  aria-pressed={settings.cruiseSpeed === 0}
                  className={settings.cruiseSpeed === 0 ? 'selected' : ''}
                  onClick={() => update('cruiseSpeed', 0)}
                >
                  Stop
                </button>
                <button
                  type="button"
                  aria-pressed={cruiseReverse}
                  className={cruiseReverse ? 'selected' : ''}
                  onClick={() =>
                    update(
                      'cruiseSpeed',
                      -Math.min(cruiseLimits.reverse, Math.max(1, Math.abs(settings.cruiseSpeed))),
                    )
                  }
                >
                  Reverse
                </button>
              </div>
              <p>Choose a direction, or Stop to hold the vehicle with its brakes.</p>
              <label className="slider-label" htmlFor="cruise-speed">
                Cruise speed{' '}
                <span>
                  {cruiseReverse ? 'R · ' : ''}
                  {Math.round(cruiseShown * cruiseFactor)}{' '}
                  {settings.units === 'km' ? 'km/h' : 'mph'}
                </span>
              </label>
              <input
                id="cruise-speed"
                type="range"
                min="1"
                max={cruiseMost}
                step="1"
                disabled={settings.cruiseSpeed === 0}
                value={Math.max(1, Math.round(cruiseShown * cruiseFactor))}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  update(
                    'cruiseSpeed',
                    (cruiseReverse ? -1 : 1) *
                      (value >= cruiseMost ? cruiseLimit : value / cruiseFactor),
                  )
                }}
              />
              <p>
                Use + and - while driving, up to this vehicle's top speed. Decrease through Stop to
                select reverse. With lane cruise off, forward Autodrive aims for top speed.
              </p>
            </section>
            <section className="setting-section">
              <h3>Gearbox</h3>
              <div className="segmented">
                {(['automatic', 'manual'] as const).map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={settings.transmission === item ? 'selected' : ''}
                    aria-pressed={settings.transmission === item}
                    onClick={() => update('transmission', item)}
                  >
                    {item === 'automatic' ? 'Automatic' : 'Manual'}
                  </button>
                ))}
              </div>
              <p>
                Manual puts the gears on E (up) and Q (down), or the scenery buttons on a
                controller. Each gear pulls hardest in the upper half of its revs and stops at the
                limiter, a gear too tall for the speed lugs and shudders, and lifting off slows the
                car on the engine. Off the throttle you can shift freely. Holding the brake through
                a stop drops into reverse. Autodrive shifts for you.
              </p>
            </section>
            <section className="setting-section">
              <h3>Steering</h3>
              <div className="segmented">
                {steeringAssists.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.steeringAssist === item.id ? 'selected' : ''}
                    aria-pressed={settings.steeringAssist === item.id}
                    onClick={() => update('steeringAssist', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>
                {steeringAssists.find((item) => item.id === settings.steeringAssist)?.description}
              </p>
            </section>
            <section className="setting-section">
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.onePedal}
                  onChange={(event) => update('onePedal', event.target.checked)}
                />
                One-pedal driving
              </label>
              <p>
                Gently brake when you release the accelerator. Use S or the brake pedal to reverse.
              </p>
            </section>
            <section className="setting-section">
              <h3>Driver aids</h3>
              {driverAids.map((aid) => (
                <Fragment key={aid.id}>
                  <label className="check-option" data-aid={aid.id}>
                    <input
                      type="checkbox"
                      checked={settings[aid.id]}
                      onChange={(event) => update(aid.id, event.target.checked)}
                    />
                    {aid.label}
                  </label>
                  <p>{aid.description}</p>
                </Fragment>
              ))}
              <p>
                Stability control always stays on and flashes ESC while it works. It allows a bigger
                slide while wheels spin with traction control off, and cannot help while a wheel is
                locked.{' '}
                {drivetrainNote(
                  settings.vehicle,
                  fitCar(settings).metrics.drivetrain,
                  bodyFor(settings)?.name ?? null,
                )}
              </p>
            </section>
          </>
        )}
        {tab === 'controls' && (
          <section className="setting-section">
            <label className="check-option">
              <input
                type="checkbox"
                checked={settings.controllerEnabled}
                onChange={(event) => update('controllerEnabled', event.target.checked)}
              />
              Enable controller
            </label>
            <p role="status">
              {!settings.controllerEnabled
                ? 'Controller input is off.'
                : controller === 'connected'
                  ? settings.controllerMode === 'custom'
                    ? 'Custom bindings active. Release controls after changes.'
                    : 'Controller connected. Left stick steers; triggers accelerate and brake.'
                  : controller === 'unsupported'
                    ? settings.controllerMode === 'custom'
                      ? 'Bind controls below to use this device.'
                      : 'Choose Custom below to bind this device.'
                    : controller === 'unavailable'
                      ? 'Controller access is unavailable in this browser.'
                      : 'Connect a controller and press one of its buttons.'}
            </p>
            <label className="slider-label" htmlFor="controller-deadzone">
              Stick deadzone <span>{Math.round(settings.controllerDeadzone * 100)}%</span>
            </label>
            <input
              id="controller-deadzone"
              type="range"
              min="5"
              max="40"
              step="1"
              value={Math.round(settings.controllerDeadzone * 100)}
              onChange={(event) => update('controllerDeadzone', Number(event.target.value) / 100)}
            />
            <p>Increase the deadzone if your stick drifts when released.</p>
            <ControllerMapping
              mode={settings.controllerMode}
              bindings={settings.controllerBindings}
              onMode={(mode) => update('controllerMode', mode)}
              onBindings={(bindings) => update('controllerBindings', bindings)}
            />
          </section>
        )}
        {tab === 'controls' && (
          <section className="setting-section">
            <label className="check-option">
              <input
                type="checkbox"
                checked={settings.mouseEnabled}
                onChange={(event) => update('mouseEnabled', event.target.checked)}
              />
              Mouse driving
            </label>
            <p>
              Move left or right to steer. Hold left click to accelerate; right click to brake and
              reverse. Press M to toggle.
            </p>
            <label className="slider-label" htmlFor="mouse-sensitivity">
              Mouse sensitivity <span>{settings.mouseSensitivity.toFixed(1)}×</span>
            </label>
            <input
              id="mouse-sensitivity"
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={settings.mouseSensitivity}
              onChange={(event) => update('mouseSensitivity', Number(event.target.value))}
            />
            <p>Mouse driving takes priority over controller pedals and steering.</p>
          </section>
        )}
        {tab === 'display' && (
          <>
            <section className="setting-section">
              <h3>A different perspective</h3>
              <div className="segmented">
                {cameras.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={settings.camera === item ? 'selected' : ''}
                    onClick={() => update('camera', item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.rightHandDrive}
                  onChange={(event) => update('rightHandDrive', event.target.checked)}
                />
                Right-hand drive
              </label>
              <p>Sit on the right, as in India, the UK and Japan.</p>
            </section>
            <section className="setting-section">
              <h3>Camera motion</h3>
              <div className="segmented">
                {(['full', 'calm'] as const).map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={settings.motion === item ? 'selected' : ''}
                    aria-pressed={settings.motion === item}
                    onClick={() => update('motion', item)}
                  >
                    {item === 'full' ? 'Feel the road' : 'Keep it steady'}
                  </button>
                ))}
              </div>
              <p>
                The view leans into bends, dips under braking and trembles at speed. Steady turns
                that off, along with speed blur and drops on the lens.
              </p>
            </section>
            <section className="setting-section">
              <h3>Scenery detail</h3>
              <div className="segmented">
                {qualities.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={settings.quality === item.id ? 'selected' : ''}
                    aria-pressed={settings.quality === item.id}
                    onClick={() => update('quality', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p>
                Lower detail uses less battery and graphics power. Ultra adds richer light and
                shade, and steps back by itself if the drive stops being smooth.
              </p>
            </section>
            <section className="setting-section">
              <h3>Measure the journey</h3>
              <div className="segmented">
                {(['km', 'mi'] as const).map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={settings.units === item ? 'selected' : ''}
                    onClick={() => update('units', item)}
                  >
                    {item === 'km' ? 'Kilometers' : 'Miles'}
                  </button>
                ))}
              </div>
            </section>
            <section className="setting-section">
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.tachometer}
                  onChange={(event) => update('tachometer', event.target.checked)}
                />
                Show tachometer
              </label>
              <p>
                Trade the plain speedometer for a round dial with revs, gear and speed together,
                marked to the redline of your engine.
              </p>
            </section>
            <section className="setting-section">
              <label className="check-option">
                <input
                  type="checkbox"
                  checked={settings.callouts}
                  onChange={(event) => update('callouts', event.target.checked)}
                />
                Driving callouts
              </label>
              <p>
                A short word and a soft tick when you pass traffic close or fast, and a chain when
                you string several together without a touch.
              </p>
            </section>
            <section className="setting-section">
              <label className="slider-label" htmlFor="volume">
                <span>
                  <AudioLines size={15} /> Sounds of the road
                </span>
                <span>{Math.round(settings.volume * 100)}%</span>
              </label>
              <input
                id="volume"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={settings.volume}
                onChange={(e) => update('volume', Number(e.target.value))}
              />
            </section>
            <section className="setting-section">
              <button type="button" className="secondary-button" onClick={onCapture}>
                <Camera size={16} /> Capture the view
              </button>
            </section>
          </>
        )}
      </div>
      <div className="panel-footnote">
        <ShieldCheck size={15} />
        <span>
          {offline
            ? 'Your road is saved for offline adventures.'
            : 'No accounts. No finish lines. Just drive.'}
        </span>
      </div>
    </aside>
  )
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

interface Choice {
  key: string
  title: string
  picture?: string
  icon?: LucideIcon
  badge?: string
  detail?: string
  note?: string
  search: string
}
interface ChoiceGroup {
  label: string
  choices: Choice[]
}

function Dropdown({
  label,
  groups,
  selected,
  onSelect,
  disabled = false,
  placeholder,
  paint,
}: {
  label: string
  groups: ChoiceGroup[]
  selected: string | null
  onSelect: (key: string) => void
  paint?: string
  disabled?: boolean
  placeholder: string
}) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const holder = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const total = groups.reduce((sum, group) => sum + group.choices.length, 0)
  const searchable = total > 8
  const close = (refocus = true) => {
    setExpanded(false)
    setQuery('')
    if (refocus) trigger.current?.focus()
  }
  const closer = useRef(close)
  closer.current = close
  useEffect(() => {
    if (!expanded) return
    const frame = requestAnimationFrame(() => {
      holder.current?.scrollIntoView({ block: 'nearest' })
      const list = menu.current
      const picked = list?.querySelector<HTMLElement>('.engine-option.selected')
      if (list && picked) {
        const offset = picked.getBoundingClientRect().top - list.getBoundingClientRect().top
        list.scrollTop += offset - (list.clientHeight - picked.offsetHeight) / 2
      }
      if (search.current && matchMedia('(pointer: fine)').matches) search.current.focus()
      else (picked ?? list?.querySelector<HTMLElement>('.engine-option'))?.focus()
    })
    const options = () =>
      Array.from(menu.current?.querySelectorAll<HTMLElement>('.engine-option') ?? [])
    const away = (event: Event) => {
      if (holder.current && !holder.current.contains(event.target as Node)) closer.current(false)
    }
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !holder.current) return
      const focused = document.activeElement
      if (event.key === 'Escape') {
        event.preventDefault()
        if (search.current?.value) setQuery('')
        else closer.current()
        return
      }
      if (!holder.current.contains(focused)) return
      const list = options()
      const at = list.indexOf(focused as HTMLElement)
      const move = (index: number) => {
        event.preventDefault()
        list[Math.max(0, Math.min(list.length - 1, index))]?.focus()
      }
      if (event.key === 'ArrowDown') {
        if (at < 0) {
          const picked = list.findIndex((item) => item.classList.contains('selected'))
          move(search.current?.value || picked < 0 ? 0 : picked)
        } else move(at + 1)
      } else if (event.key === 'ArrowUp') {
        if (at === 0 && search.current) {
          event.preventDefault()
          search.current.focus()
        } else if (at > 0) move(at - 1)
      } else if (event.key === 'Home' && at >= 0) move(0)
      else if (event.key === 'End' && at >= 0) move(list.length - 1)
      else if (
        at >= 0 &&
        search.current &&
        event.key.length === 1 &&
        event.key !== ' ' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      )
        search.current.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', keys, true)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', keys, true)
    }
  }, [expanded])
  useEffect(() => {
    if (menu.current && query) menu.current.scrollTop = 0
  }, [query])
  const every = groups.flatMap((group) => group.choices)
  const current = every.find((choice) => choice.key === selected) ?? null
  const words = plain(query).split(/\s+/).filter(Boolean)
  const shown = groups
    .map((group) => ({
      ...group,
      choices: group.choices.filter((choice) =>
        words.every((word) => choice.search.includes(word)),
      ),
    }))
    .filter((group) => group.choices.length)
  const found = shown.reduce((sum, group) => sum + group.choices.length, 0)
  const choose = (key: string) => {
    onSelect(key)
    close()
  }
  const face = (choice: Choice) => (
    <>
      {paint && (choice.picture || choice.icon) && (
        <CarPicture id={choice.picture ?? ''} paint={paint} icon={choice.icon} />
      )}
      {choice.badge && <span className="engine-badge">{choice.badge}</span>}
      <span>
        <strong>{choice.title}</strong>
        {choice.detail && <small>{choice.detail}</small>}
        {choice.note && <small className="engine-note">{choice.note}</small>}
      </span>
    </>
  )
  return (
    <div className="engine-dropdown" ref={holder}>
      <span className="engine-label" id={`${id}-label`}>
        {label}
      </span>
      <button
        type="button"
        ref={trigger}
        className="landscape-option engine-option engine-current"
        aria-expanded={expanded}
        aria-controls={`${id}-menu`}
        aria-labelledby={`${id}-label ${id}-value`}
        disabled={disabled || total === 0}
        onClick={() => (expanded ? close() : setExpanded(true))}
      >
        <span id={`${id}-value`} className="engine-face">
          {current ? face(current) : <span className="engine-placeholder">{placeholder}</span>}
        </span>
        <ChevronDown size={16} className={expanded ? 'engine-chevron open' : 'engine-chevron'} />
      </button>
      {expanded && (
        <div className="engine-popover" id={`${id}-menu`}>
          {searchable && (
            <label className="engine-search">
              <Search size={14} />
              <input
                ref={search}
                type="search"
                value={query}
                placeholder={`Search ${label.toLowerCase()}s`}
                aria-label={`Search ${label.toLowerCase()}s`}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  const first = menu.current?.querySelector<HTMLElement>('.engine-option')
                  if (!first) return
                  event.preventDefault()
                  first.click()
                }}
              />
              <span className="engine-count" aria-live="polite">
                {found} {found === 1 ? 'match' : 'matches'}
              </span>
            </label>
          )}
          <div className={`engine-menu ${paint ? 'is-gallery' : ''}`} ref={menu}>
            {shown.map((group) => (
              <div key={group.label} className="engine-family">
                {group.label && <h4>{group.label}</h4>}
                <div className="engine-choices">
                  {group.choices.map((choice) => (
                    <button
                      type="button"
                      key={choice.key}
                      aria-pressed={choice.key === selected}
                      className={`landscape-option engine-option ${choice.key === selected ? 'selected' : ''}`}
                      onClick={() => choose(choice.key)}
                    >
                      {face(choice)}
                      {choice.key === selected && <Check size={15} />}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!found && <p className="engine-empty">Nothing matches "{query}".</p>}
          </div>
        </div>
      )}
    </div>
  )
}

const ownEngine = 'own'

export const vehicleBlurbs: Record<Vehicle, string> = {
  touring: 'A comfortable classic coupe',
  roadster: 'Open top, two seats, light on its feet',
  hatchback: 'Small, nimble and easy to drive',
  supercar: 'Low, wide and very fast',
  pickup: 'Rides high and shrugs off rough ground',
  motorcycle: 'Two wheels, leans into every bend',
  bus: 'Big, slow and relaxed',
}

type Wheels = 'two' | 'four'
const wheelTabs: { id: Wheels; label: string; icon: LucideIcon }[] = [
  { id: 'four', label: 'Four-wheelers', icon: CarFront },
  { id: 'two', label: 'Two-wheelers', icon: Motorbike },
]
const bikeChoice = (id: BikeId, icon?: LucideIcon) => {
  const bike = bikes[id]
  return {
    key: bikeKey(id),
    picture: `bike-${id}`,
    icon,
    title: bike.maker === royalEnfield ? bike.name : bikeName(id),
    detail: `${bike.engine}, ${horsepower(bike.power)} hp. ${bike.tagline}`,
    search: plain(`motorcycle bike ${bikeName(id)} ${bike.engine} ${bike.tagline}`),
  }
}

function CarChoice({ settings, apply }: Pick<Props, 'settings' | 'apply'>) {
  const vehicle = settings.vehicle
  const riding = vehicle === 'motorcycle'
  const [wheels, setWheels] = useState<Wheels>(riding ? 'two' : 'four')
  useEffect(() => setWheels(riding ? 'two' : 'four'), [riding])
  const body = bodyFor(settings)
  const chosenCar = body ? engineCars.find((car) => car.name === body.name) : undefined
  const swaps = swappable(vehicle)
  const native: EngineId = chosenCar ? chosenCar.id : 'stock'
  const engine = swaps ? settings.engine : 'stock'
  const power = (id: EngineId) =>
    id === 'stock' ? horsepower(stockPower[vehicle]) : horsepower(engineCatalog[id].power)
  const makers = [...new Set(engineCars.map((car) => car.maker))].sort((a, b) => a.localeCompare(b))
  const motorcycleIcon = vehicles.find((item) => item.id === 'motorcycle')?.icon
  const bikeGroups: ChoiceGroup[] = [
    {
      label: `${royalEnfield} motorcycles`,
      choices: bikeIds
        .filter((id) => bikes[id].maker === royalEnfield)
        .map((id) => bikeChoice(id, motorcycleIcon)),
    },
    {
      label: 'More motorcycles',
      choices: bikeIds
        .filter((id) => bikes[id].maker !== royalEnfield)
        .map((id) => bikeChoice(id, motorcycleIcon)),
    },
  ]
  const carGroups: ChoiceGroup[] = [
    {
      label: 'Easy picks',
      choices: vehicles.flatMap((item) =>
        item.id === 'motorcycle'
          ? []
          : item.id === 'supercar'
            ? supercarModels.map((model) => ({
                key: supercarKey(model),
                picture: supercarPicture(model),
                icon: item.icon,
                title: supercarTrims[model].name,
                detail: `${supercarTrims[model].engine}. ${supercarTrims[model].tagline}`,
                search: plain(
                  `supercar ${supercarTrims[model].name} ${supercarTrims[model].engine} ${supercarTrims[model].tagline}`,
                ),
              }))
            : [
                {
                  key: classKey(item.id),
                  picture: item.id,
                  icon: item.icon,
                  title: vehicleNames[item.id],
                  detail: vehicleBlurbs[item.id],
                  search: plain(`${vehicleNames[item.id]} ${vehicleBlurbs[item.id]}`),
                },
              ],
      ),
    },
    ...makers.map((maker) => ({
      label: maker,
      choices: engineCars
        .filter((car) => car.maker === maker)
        .map((car) => ({
          key: car.name,
          picture: carSlug(car.name),
          title: car.model,
          detail: `${horsepower(engineCatalog[car.id].power)} hp`,
          search: plain(`${car.name} ${engineCatalog[car.id].name}`),
        })),
    })),
  ]
  const pickCar = (key: string) => {
    const bike = bikeIds.find((id) => bikeKey(id) === key)
    if (bike)
      return apply({
        vehicle: 'motorcycle',
        bike,
        engine: 'stock',
        engineCar: '',
        color: bikes[bike].paint,
      })
    const supercar = supercarModels.find((model) => supercarKey(model) === key)
    if (supercar)
      return apply({
        vehicle: 'supercar',
        supercarModel: supercar,
        engine: 'stock',
        engineCar: '',
        color: supercarTrims[supercar].paint,
      })
    const plainVehicle = vehicles.find((item) => classKey(item.id) === key)
    if (plainVehicle) return apply({ vehicle: plainVehicle.id, engine: 'stock', engineCar: '' })
    const car = engineCars.find((each) => each.name === key)
    const chosen = car && bodyNamed(car.name)
    if (!car || !chosen) return
    apply({
      vehicle: chosen.chassis,
      engine: car.id,
      engineCar: car.name,
      engineView: 'car',
      ...(chosen.paint ? { color: chosen.paint } : {}),
    })
  }
  const engineGroups: ChoiceGroup[] = [
    {
      label: '',
      choices: [
        {
          key: ownEngine,
          title: 'Its own engine',
          detail: chosenCar
            ? `${engineCatalog[chosenCar.id].name} · ${power(chosenCar.id)} hp`
            : vehicle === 'motorcycle'
              ? `${bikes[settings.bike].engine} · ${horsepower(bikes[settings.bike].power)} hp`
              : `${engineSounds[vehicle].layout} · ${power('stock')} hp`,
          search: 'own original stock',
        },
      ],
    },
    ...(Object.keys(engineFamilies) as EngineFamily[]).map((family) => ({
      label: engineFamilies[family],
      choices: swapEngines
        .filter((id) => engineCatalog[id].family === family && id !== native)
        .map((id) => ({
          key: id,
          title: engineCatalog[id].name,
          detail: `${power(id)} hp`,
          search: plain(
            `${engineCatalog[id].name} ${engineCatalog[id].layout} ${engineCatalog[id].cars.map(carName).join(' ')}`,
          ),
        })),
    })),
  ]
  const bikeExhaustChoices = exhaustsFor(settings.bike)
  const fittedExhaust = bikeExhaustChoices.includes(settings.bikeExhaust)
    ? settings.bikeExhaust
    : 'stock'
  const exhaustGroups: ChoiceGroup[] = [
    {
      label: '',
      choices: bikeExhaustChoices.map((id) => ({
        key: id,
        title: bikeExhaustCatalog[id].name,
        detail: bikeExhaustCatalog[id].description,
        search: plain(`${bikeExhaustCatalog[id].name} ${bikeExhaustCatalog[id].description}`),
      })),
    },
  ]
  const pickEngine = (key: string) =>
    apply({ engine: key === ownEngine ? native : (key as EngineId) })
  const shownName =
    body?.name ?? (vehicle === 'motorcycle' ? bikeName(settings.bike) : vehicleNames[vehicle])
  const swapped = swaps && engine !== native
  const fitted = fitCar(settings)
  const speedUnit = settings.units === 'mi' ? 2.23694 : 3.6
  const figures = `Tops out near ${Math.round(reachableSpeed(settings) * speedUnit)} ${settings.units === 'mi' ? 'mph' : 'km/h'} · ${brakeSpecs[fitted.brakes].name.toLowerCase()}.`
  return (
    <section className="setting-section">
      <h3>Your ride</h3>
      <div className="segmented wheel-tabs" role="tablist" aria-label="Vehicle type">
        {wheelTabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            role="tab"
            aria-selected={wheels === tab.id}
            className={wheels === tab.id ? 'selected' : ''}
            onClick={() => setWheels(tab.id)}
          >
            <tab.icon size={15} /> {tab.label}
          </button>
        ))}
      </div>
      <div className="engine-pickers">
        <Dropdown
          label={wheels === 'two' ? 'Bike' : 'Car'}
          groups={wheels === 'two' ? bikeGroups : carGroups}
          selected={
            body
              ? body.name
              : vehicle === 'motorcycle'
                ? bikeKey(settings.bike)
                : vehicle === 'supercar'
                  ? supercarKey(settings.supercarModel)
                  : classKey(vehicle)
          }
          placeholder={wheels === 'two' ? 'Choose a bike' : 'Choose a car'}
          paint={settings.color}
          onSelect={pickCar}
        />
        {riding ? (
          <Dropdown
            label="Exhaust"
            groups={exhaustGroups}
            selected={fittedExhaust}
            placeholder="Stock"
            onSelect={(key) => apply({ bikeExhaust: key as BikeExhaust })}
          />
        ) : (
          <Dropdown
            label="Engine"
            groups={engineGroups}
            selected={swapped ? engine : ownEngine}
            disabled={!swaps}
            placeholder="Its own engine"
            onSelect={pickEngine}
          />
        )}
      </div>
      <p>
        {!swaps
          ? `The ${shownName} keeps its own ${bikes[settings.bike].engine}, breathing through the ${bikeExhaustCatalog[fittedExhaust].name.toLowerCase()} exhaust. ${bikes[settings.bike].tagline}`
          : swapped
            ? `${shownName} with a ${engineCatalog[engine as SwapEngine].name} swapped in. ${engineCatalog[engine as SwapEngine].feel}`
            : body
              ? `The ${body.name}, as it left the factory.`
              : `${vehicleBlurbs[vehicle]}. Pick a real car from the list to drive it instead.`}{' '}
        {figures} Press Z for neutral to rev it in place.
      </p>
    </section>
  )
}
