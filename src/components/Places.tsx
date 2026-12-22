import { type Landscape, landscapeIds, landscapeProfiles } from '../game/landscapes'
import type { Daylight, Settings } from '../game/world'
import { Choice } from './Choice'
import { useMenuInput } from './useMenuInput'

export const lights: readonly { id: Daylight; label: string }[] = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'day', label: 'Day' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
]

const straight = 'straight'
type Stop = Landscape | typeof straight

export const placeTitle = (settings: Pick<Settings, 'landscape' | 'roadMode'>) =>
  settings.roadMode === straight ? 'Endless Straight' : landscapeProfiles[settings.landscape].title

export function Places({
  settings,
  apply,
  onGo,
  onClose,
}: {
  settings: Settings
  apply: (changes: Partial<Settings>) => void
  onGo: () => void
  onClose: () => void
}) {
  useMenuInput({ back: onClose })
  const here: Stop = settings.roadMode === straight ? straight : settings.landscape
  const stops: readonly { id: Stop; label: string }[] = [
    ...landscapeIds.map((id) => ({ id, label: landscapeProfiles[id].title })),
    { id: straight, label: 'Endless Straight' },
  ]
  return (
    <section className="screen places" aria-label="Places">
      <button type="button" className="screen-back" onClick={onClose}>
        Back
      </button>
      <div className="stops">
        {stops.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === here}
            onClick={() => {
              apply(
                id === straight ? { roadMode: straight } : { landscape: id, roadMode: 'winding' },
              )
              onGo()
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Choice
        label="Light"
        options={lights}
        value={settings.daylight}
        onPick={(daylight) => apply({ daylight })}
      />
    </section>
  )
}
