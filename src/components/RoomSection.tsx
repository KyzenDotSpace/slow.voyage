import { FastForward, Link2, LogOut, UserCheck, UserMinus, Users } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { Settings } from '../game/world'
import { cleanName } from '../rooms/driver-name'
import {
  journeyPickers,
  type RoomRules,
  readInvite,
  roomLimits,
  roomSizes,
} from '../rooms/protocol'
import { cupSizes, type RacePlan, raceGoals } from '../rooms/race'
import type { Board, RoomView } from '../rooms/room-session'
import { standingWords } from '../rooms/room-words'
import type { FaceProps } from './Face'
import { IconButton } from './IconButton'
import { NameForm } from './NameForm'

export interface RoomControls {
  view: RoomView | null
  joining: boolean
  open: (name: string) => void
  join: (code: string) => void
  invite: () => void
  rename: (name: string) => void
  leave: () => void
  standing: (seat: number) => { ahead: number; speed: number } | null
  catchUp: (seat: number) => void
  rule: (change: Partial<RoomRules>) => void
  remove: (seat: number) => void
  board: () => Board | null
  startRace: (plan: RacePlan) => void
  raceAgain: () => void
  stopRace: () => void
  gather: () => void
  handOver: (seat: number) => void
  closeResult: () => void
}

const liveEvery = 500
const Face = lazy(() => import('./Face'))

function DriverFace(face: FaceProps) {
  return (
    <Suspense fallback={<i className="face" style={{ background: face.color }} />}>
      <Face {...face} />
    </Suspense>
  )
}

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

function standingOf({ alone, linked, host }: RoomView) {
  if (alone) return 'No connection'
  if (!linked) return 'Connecting'
  return host ? 'You, host' : 'You'
}

function RaceChoices({ room, racing }: { room: RoomControls; racing: boolean }) {
  const [plan, setPlan] = useState<RacePlan>({ goal: raceGoals[0], races: 1, sameCar: false })
  if (racing)
    return (
      <button type="button" className="secondary-button" onClick={room.stopRace}>
        Stop the race
      </button>
    )
  return (
    <>
      <h4>Race</h4>
      <div className="segmented">
        {raceGoals.map((goal) => (
          <button
            type="button"
            key={goal}
            className={plan.goal === goal ? 'selected' : ''}
            aria-pressed={plan.goal === goal}
            onClick={() => setPlan({ ...plan, goal })}
          >
            {typeof goal === 'number' ? `${goal} km` : goal}
          </button>
        ))}
      </div>
      <div className="room-race">
        <div className="segmented">
          {cupSizes.map((races) => (
            <button
              type="button"
              key={races}
              className={plan.races === races ? 'selected' : ''}
              aria-pressed={plan.races === races}
              onClick={() => setPlan({ ...plan, races })}
            >
              {races === 1 ? '1 race' : `Cup of ${races}`}
            </button>
          ))}
        </div>
        <button type="button" className="secondary-button" onClick={() => room.startRace(plan)}>
          Start
        </button>
      </div>
      <label className="check-option">
        <input
          type="checkbox"
          checked={plan.sameCar}
          onChange={(event) => setPlan({ ...plan, sameCar: event.target.checked })}
        />
        Everyone drives my car
      </label>
      <button type="button" className="secondary-button" onClick={room.gather}>
        Bring everyone to me
      </button>
    </>
  )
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
      <label className="check-option">
        <input
          type="checkbox"
          checked={rules.autodrive}
          onChange={(event) => rule({ autodrive: event.target.checked })}
        />
        Drivers can use autodrive
      </label>
    </>
  )
}

function JoinByCode({ join }: { join: RoomControls['join'] }) {
  const [text, setText] = useState('')
  const code = readInvite(text)
  return (
    <form
      className="setting-section"
      onSubmit={(event) => {
        event.preventDefault()
        if (code) join(code)
      }}
    >
      <h3>Have an invite?</h3>
      <div className="room-join">
        <input
          aria-label="Invite link or code"
          placeholder="Paste the link or type the code"
          value={text}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="secondary-button" disabled={!code}>
          Join
        </button>
      </div>
    </form>
  )
}

export function RoomSection({ room, settings }: { room: RoomControls; settings: Settings }) {
  const { view } = room
  if (!view)
    return (
      <>
        <section className="setting-section">
          <h3>Drive with friends</h3>
          <p>Whoever opens your link lands on the road right behind you.</p>
          <NameForm className="room-join" onName={room.open}>
            <button type="submit" className="secondary-button" disabled={room.joining}>
              <Users size={15} /> Invite friends
            </button>
          </NameForm>
        </section>
        <JoinByCode join={room.join} />
      </>
    )
  return (
    <section className="setting-section room" aria-label="Drive with friends">
      <h3>
        Drive with friends{' '}
        <small>
          {view.drivers.length + 1} of {view.rules.size}
        </small>
      </h3>
      <button type="button" className="secondary-button" onClick={room.invite}>
        <Link2 size={15} /> Send the invite link
      </button>
      <p>
        Or tell them the code <strong className="room-code">{view.code}</strong>
      </p>
      <ul className="room-drivers">
        <li>
          <DriverFace name={view.name} twin={view.twin} color={settings.color} />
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
          <small>{standingOf(view)}</small>
        </li>
        {view.drivers.map((driver) => (
          <li key={driver.seat}>
            <DriverFace name={driver.name} twin={driver.twin} color={driver.color} />
            <div>
              <span>{driver.name}</span>
              {driver.host && <small> Host</small>}
              <Standing room={room} seat={driver.seat} units={settings.units} />
            </div>
            {!view.racing && (
              <IconButton
                label={`Catch up with ${driver.name}`}
                onClick={() => room.catchUp(driver.seat)}
              >
                <FastForward />
              </IconButton>
            )}
            {view.host && (
              <IconButton
                label={`Make ${driver.name} the host`}
                onClick={() => room.handOver(driver.seat)}
              >
                <UserCheck />
              </IconButton>
            )}
            {view.host && (
              <IconButton label={`Remove ${driver.name}`} onClick={() => room.remove(driver.seat)}>
                <UserMinus />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {view.host ? (
        <>
          {view.drivers.length > 0 && <RaceChoices room={room} racing={view.racing} />}
          <HostChoices rules={view.rules} rule={room.rule} />
        </>
      ) : (
        <>
          {view.rules.journey === 'host' && !view.alone && <p>The host picks the journey.</p>}
          {!view.rules.autodrive && !view.alone && <p>Autodrive is off in this room.</p>}
        </>
      )}
      <button type="button" className="secondary-button" onClick={room.leave}>
        <LogOut size={15} /> Leave the room
      </button>
    </section>
  )
}
