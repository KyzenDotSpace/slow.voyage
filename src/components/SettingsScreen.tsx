import { useState } from 'react'
import type { ControllerStatus } from '../game/gamepad'
import type { AssistanceMode, Settings } from '../game/world'
import { Choice } from './Choice'
import { ControllerMapping } from './ControllerMapping'
import { useMenuInput } from './useMenuInput'

const sounds = { off: 0, quiet: 0.1, normal: 0.25, loud: 0.6 } as const
const mice = { slow: 0.7, normal: 1, fast: 1.5 } as const

function nearest<T extends string>(steps: Record<T, number>, value: number) {
  const names = Object.keys(steps) as T[]
  return names.reduce((best, name) =>
    Math.abs(steps[name] - value) < Math.abs(steps[best] - value) ? name : best,
  )
}

export function SettingsScreen({
  settings,
  apply,
  onQuality,
  assistance,
  onAssist,
  controller,
  mouse,
  onClose,
}: {
  settings: Settings
  apply: (changes: Partial<Settings>) => void
  onQuality: (quality: Settings['quality']) => void
  assistance: AssistanceMode
  onAssist: (mode: AssistanceMode) => void
  controller: ControllerStatus
  mouse: boolean
  onClose: () => void
}) {
  const [mapping, setMapping] = useState(false)
  const padded = controller === 'connected' || controller === 'unsupported'
  const back = () => (mapping ? setMapping(false) : onClose())
  useMenuInput({ back })
  return (
    <section className="screen settings-screen" aria-label="Settings">
      <button type="button" className="screen-back" onClick={back}>
        Back
      </button>
      {mapping ? (
        <div className="settings-mapping">
          <ControllerMapping
            mode={settings.controllerMode}
            bindings={settings.controllerBindings}
            onMode={(controllerMode) => apply({ controllerMode })}
            onBindings={(controllerBindings) => apply({ controllerBindings })}
          />
        </div>
      ) : (
        <div className="settings-rows">
          <Choice
            label="Sound"
            options={[
              { id: 'off', label: 'Off' },
              { id: 'quiet', label: 'Quiet' },
              { id: 'normal', label: 'Normal' },
              { id: 'loud', label: 'Loud' },
            ]}
            value={nearest(sounds, settings.volume)}
            onPick={(id) => apply({ volume: sounds[id] })}
          />
          <Choice
            label="Assistance"
            options={[
              { id: 'off', label: 'Off' },
              { id: 'steer', label: 'Steering' },
              { id: 'speed', label: 'Speed' },
              { id: 'full', label: 'Autodrive' },
            ]}
            value={assistance}
            onPick={onAssist}
          />
          <Choice
            label="Gearbox"
            options={[
              { id: 'automatic', label: 'Automatic' },
              { id: 'manual', label: 'Manual' },
            ]}
            value={settings.transmission}
            onPick={(transmission) => apply({ transmission })}
          />
          {!padded && mouse && (
            <Choice
              label="Mouse steering"
              options={[
                { id: 'off', label: 'Off' },
                { id: 'slow', label: 'Slow' },
                { id: 'normal', label: 'Normal' },
                { id: 'fast', label: 'Fast' },
              ]}
              value={settings.mouseEnabled ? nearest(mice, settings.mouseSensitivity) : 'off'}
              onPick={(id) =>
                apply(
                  id === 'off'
                    ? { mouseEnabled: false }
                    : { mouseEnabled: true, mouseSensitivity: mice[id] },
                )
              }
            />
          )}
          {padded && (
            <div className="choice">
              <span className="choice-label">Controller</span>
              <div className="choice-options">
                <button type="button" onClick={() => setMapping(true)}>
                  Change buttons
                </button>
              </div>
            </div>
          )}
          <Choice
            label="Camera motion"
            options={[
              { id: 'full', label: 'Full' },
              { id: 'calm', label: 'Calm' },
            ]}
            value={settings.motion}
            onPick={(motion) => apply({ motion })}
          />
          <Choice
            label="Driver’s seat"
            options={[
              { id: 'left', label: 'Left' },
              { id: 'right', label: 'Right' },
            ]}
            value={settings.rightHandDrive ? 'right' : 'left'}
            onPick={(id) => apply({ rightHandDrive: id === 'right' })}
          />
          <Choice
            label="Units"
            options={[
              { id: 'km', label: 'Kilometres' },
              { id: 'mi', label: 'Miles' },
            ]}
            value={settings.units}
            onPick={(units) => apply({ units })}
          />
          <Choice
            label="Graphics"
            options={[
              { id: 'low', label: 'Low' },
              { id: 'high', label: 'High' },
              { id: 'ultra', label: 'Ultra' },
            ]}
            value={settings.quality}
            onPick={onQuality}
          />
        </div>
      )}
    </section>
  )
}
