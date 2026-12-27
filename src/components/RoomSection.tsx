import { FastForward, Link2, LogOut, UserMinus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Settings } from '../game/world'
import { cleanName } from '../rooms/driver-name'
import { journeyPickers, type RoomRules, roomLimits, roomSizes } from '../rooms/protocol'
import type { RoomView } from '../rooms/room-session'
import { standingWords } from '../rooms/room-words'
import { IconButton } from './IconButton'

export interface RoomControls {
  view: RoomView | null
  open: () => void
  invite: () => void
  rename: (name: string) => void
  leave: () => void
  standing: (seat: number) => { ahead: number; speed: number } | null
  catchUp: (seat: number) => void
  rule: (change: Partial<RoomRules>) => void
  remove: (seat: number) => void
}

const liveEvery = 500

function Standing({
  room,
  seat,
  units,
}: {
  room: RoomControls
  seat: number
  units: Settings['units']
}) {
  const [, look] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => look((turn) => turn + 1), liveEvery)
    return () => clearInterval(timer)
  }, [])
  const standing = room.standing(seat)
  return <small>{standing ? standingWords(standing.ahead, standing.speed, units) : 'Away'}</small>
}

function HostChoices({ rules, rule }: { rules: RoomRules; rule: RoomControls['rule'] }) {
  return (
    <>
      <h4>Most drivers</h4>
      <div className="segmented">
        {roomSizes.map((size) => (
          <button
            type="button"
            key={size}
            className={rules.size === size ? 'selected' : ''}
            aria-pressed={rules.size === size}
            onClick={() => rule({ size })}
          >
            {size}
          </button>
        ))}
      </div>
      <h4>Who picks the journey</h4>
      <div className="segmented">
        {journeyPickers.map((journey) => (
          <button
            type="button"
            key={journey}
            className={rules.journey === journey ? 'selected' : ''}
            aria-pressed={rules.journey === journey}
            onClick={() => rule({ journey })}
          >
            {journey === 'host' ? 'Only me' : 'Everyone'}
          </button>
        ))}
      </div>
      <label className="check-option">
        <input
          type="checkbox"
          checked={rules.open}
          onChange={(event) => rule({ open: event.target.checked })}
        />
        New drivers can join
      </label>
      <label className="check-option">
        <input
          type="checkbox"
          checked={rules.contact}
          onChange={(event) => rule({ contact: event.target.checked })}
        />
        Cars can crash into each other
      </label>
    </>
  )
}

export function RoomSection({ room, settings }: { room: RoomControls; settings: Settings }) {
  const { view } = room
  if (!view)
    return (
      <button type="button" className="secondary-button" onClick={room.open}>
        <Users size={15} /> Drive with friends
      </button>
    )
  return (
    <section className="setting-section room" aria-label="Drive with friends">
      <h3>
        Drive with friends{' '}
        <small>
          {view.drivers.length + 1} of {view.rules.size}
        </small>
      </h3>
      <ul className="room-drivers">
        <li>
          <i style={{ background: settings.color }} />
          <input
            key={view.name}
            aria-label="Your name"
            defaultValue={view.name}
            maxLength={roomLimits.name}
            autoComplete="off"
            spellCheck={false}
            onBlur={(event) => {
              const name = cleanName(event.currentTarget.value)
              if (name && name !== view.name) room.rename(name)
              else event.currentTarget.value = view.name
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
          <small>{!view.linked ? 'Connecting' : view.host ? 'You, host' : 'You'}</small>
        </li>
        {view.drivers.map((driver) => (
          <li key={driver.seat}>
            <i style={{ background: driver.color }} />
            <div>
              <span>{driver.name}</span>
              {driver.host && <small> Host</small>}
              <Standing room={room} seat={driver.seat} units={settings.units} />
            </div>
            <IconButton
              label={`Catch up with ${driver.name}`}
              onClick={() => room.catchUp(driver.seat)}
            >
              <FastForward />
            </IconButton>
            {view.host && (
              <IconButton label={`Remove ${driver.name}`} onClick={() => room.remove(driver.seat)}>
                <UserMinus />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {view.host ? (
        <HostChoices rules={view.rules} rule={room.rule} />
      ) : (
        view.rules.journey === 'host' && <p className="room-note">The host picks the journey.</p>
      )}
      <button type="button" className="secondary-button" onClick={room.invite}>
        <Link2 size={15} /> Copy invite link
      </button>
      <button type="button" className="secondary-button" onClick={room.leave}>
        <LogOut size={15} /> Leave the room
      </button>
    </section>
  )
}
