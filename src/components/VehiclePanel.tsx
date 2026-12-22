import type { LucideIcon } from 'lucide-react'
import { CarFront, Check, ChevronDown, Motorbike, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { type BikeExhaust, bikeExhaustCatalog, exhaustsFor } from '../game/bike-exhausts'
import { bodyFor, bodyNamed, carSlug } from '../game/car-bodies'
import { supercarPicture } from '../game/car-pictures'
import { carName, type EngineFamily, engineCars, engineFamilies } from '../game/engine-catalog'
import { engineSounds } from '../game/engine-sound'
import { engineCatalog, horsepower, stockPower, swapEngines, swappable } from '../game/engines'
import { type BikeId, bikeIds, bikeName, bikes, royalEnfield } from '../game/motorcycles'
import { supercarModels, supercarTrims } from '../game/supercars'
import { bikeKey, classKey, supercarKey } from '../game/vehicle-roster'
import { vehicleNames } from '../game/vehicles'
import type { EngineId, Settings } from '../game/world'
import { CarPicture } from './CarPicture'
import { IconButton } from './IconButton'
import { colors, vehicles } from './options'
import { useMenuInput } from './useMenuInput'

export function VehiclePanel({
  settings,
  apply,
  onClose,
}: {
  settings: Settings
  apply: (changes: Partial<Settings>) => void
  onClose: () => void
}) {
  useMenuInput({ back: onClose })
  return (
    <aside className="settings-panel" aria-label="Garage">
      <div className="panel-heading">
        <h2>Garage</h2>
        <IconButton label="Close" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="panel-content">
        <CarChoice settings={settings} apply={apply} />
        <section className="setting-section">
          <div className="swatches">
            {colors.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Paint ${color}`}
                aria-pressed={settings.color === color}
                className={settings.color === color ? 'selected' : ''}
                style={{ backgroundColor: color }}
                onClick={() => apply({ color })}
              >
                {settings.color === color && <Check size={15} />}
              </button>
            ))}
          </div>
        </section>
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
            {!found && <p className="engine-empty">No match</p>}
          </div>
        </div>
      )}
    </div>
  )
}

const ownEngine = 'own'

type Wheels = 'two' | 'four'
const wheelTabs: { id: Wheels; label: string; icon: LucideIcon }[] = [
  { id: 'four', label: 'Cars', icon: CarFront },
  { id: 'two', label: 'Bikes', icon: Motorbike },
]
const bikeChoice = (id: BikeId, icon?: LucideIcon) => {
  const bike = bikes[id]
  return {
    key: bikeKey(id),
    picture: `bike-${id}`,
    icon,
    title: bike.maker === royalEnfield ? bike.name : bikeName(id),
    detail: `${horsepower(bike.power)} hp`,
    search: plain(`motorcycle bike ${bikeName(id)} ${bike.engine}`),
  }
}

function CarChoice({
  settings,
  apply,
}: {
  settings: Settings
  apply: (changes: Partial<Settings>) => void
}) {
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
      label: 'Other motorcycles',
      choices: bikeIds
        .filter((id) => bikes[id].maker !== royalEnfield)
        .map((id) => bikeChoice(id, motorcycleIcon)),
    },
  ]
  const carGroups: ChoiceGroup[] = [
    {
      label: '',
      choices: vehicles.flatMap((item): Choice[] =>
        item.id === 'motorcycle'
          ? []
          : item.id === 'supercar'
            ? supercarModels.map((model) => ({
                key: supercarKey(model),
                picture: supercarPicture(model),
                icon: item.icon,
                title: supercarTrims[model].name,
                detail: supercarTrims[model].engine,
                search: plain(
                  `supercar ${supercarTrims[model].name} ${supercarTrims[model].engine}`,
                ),
              }))
            : [
                {
                  key: classKey(item.id),
                  picture: item.id,
                  icon: item.icon,
                  title: vehicleNames[item.id],
                  search: plain(vehicleNames[item.id]),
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
          title: 'Original',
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
        search: plain(bikeExhaustCatalog[id].name),
      })),
    },
  ]
  const pickEngine = (key: string) =>
    apply({ engine: key === ownEngine ? native : (key as EngineId) })
  const swapped = swaps && engine !== native
  return (
    <section className="setting-section">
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
            placeholder="Original"
            onSelect={pickEngine}
          />
        )}
      </div>
    </section>
  )
}
