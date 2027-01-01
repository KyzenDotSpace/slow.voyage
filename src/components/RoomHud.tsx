import { Crown } from 'lucide-react'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { Settings } from '../game/world'
import {
  clockWords,
  cupTable,
  cupWinners,
  leftWords,
  type Race,
  type Runner,
  shownRows,
} from '../rooms/race'
import type { Board, BoardRow, RoomView } from '../rooms/room-session'
import { gapWords } from '../rooms/room-words'
import Face from './Face'
import type { RoomControls } from './RoomSection'

const boardEvery = 250
const beside = 10
const goneColor = '#6b7270'

function rowWords(row: BoardRow, { left, timeLeft }: Board, units: Settings['units']) {
  if (row.time !== null) return clockWords(row.time)
  if (row.out !== null) return 'Out'
  if (row.me && timeLeft !== null) return `${leftWords(timeLeft)} left`
  if (row.me) return left === null ? '' : `${gapWords(left, units)} left`
  if (row.away) return 'Away'
  return Math.abs(row.ahead) < beside ? 'Beside' : gapWords(row.ahead, units)
}

function Standings({
  room,
  leader,
  units,
}: {
  room: RoomControls
  leader: number | null
  units: Settings['units']
}) {
  const [board, setBoard] = useState<Board | null>(room.board)
  const [folded, setFolded] = useState(false)
  const read = useRef(room.board)
  read.current = room.board
  useEffect(() => {
    const timer = setInterval(() => setBoard(read.current()), boardEvery)
    return () => clearInterval(timer)
  }, [])
  if (!board || (board.rows.length < 2 && !board.alone)) return null
  const { rows, alone } = board
  const mine = rows.findIndex((row) => row.me)
  return (
    <button
      type="button"
      className="standings"
      aria-expanded={!folded}
      aria-label={folded ? 'Show the standings' : 'Fold the standings'}
      onClick={() => setFolded(!folded)}
    >
      {folded && !alone ? (
        <span>{mine < 0 ? `${rows.length} racing` : `${mine + 1} of ${rows.length}`}</span>
      ) : (
        shownRows(rows.length, mine).map((index) => {
          const row = rows[index]
          if (!row) return null
          return (
            <span key={row.seat} className="standings-row" data-me={row.me}>
              {!alone && <small>{index + 1}</small>}
              <Face name={row.name} twin={row.twin} color={row.color} />
              <b>{row.name}</b>
              {row.seat === leader && <Crown />}
              <em>{rowWords(row, board, units)}</em>
            </span>
          )
        })
      )}
    </button>
  )
}

function resultWords(runner: Runner, race: Race, front: number | null, units: Settings['units']) {
  if (race.goal === 'knockout') return runner.out === null ? 'Last one left' : 'Out'
  if (race.goal === 'farthest') return front === null ? '' : gapWords(runner.s - front, units)
  return runner.time === null ? 'Not finished' : clockWords(runner.time)
}

function Result({
  race,
  room,
  view,
  color,
  units,
}: {
  race: Race
  room: RoomControls
  view: RoomView
  color: string
  units: Settings['units']
}) {
  const close = useRef(room.closeResult)
  close.current = room.closeResult
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      close.current()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [])
  const colorOf = (seat: number) =>
    seat === view.seat
      ? color
      : (view.drivers.find((driver) => driver.seat === seat)?.color ?? goneColor)
  const champions = cupWinners(race)
  const cup = race.races > 1
  const done = race.race >= race.races
  const table = cupTable(race)
  const near = shownRows(
    table.length,
    table.findIndex(({ seat }) => seat === view.seat),
  )
  const winners = champions.length ? champions : race.runners.filter((runner) => runner.place === 1)
  return (
    <section className="race-result" aria-label="Result of the race">
      <button type="button" className="race-places" onClick={room.closeResult}>
        <strong>
          {winners.length
            ? `${winners.map(({ name }) => name).join(' and ')} won${champions.length ? ' the cup' : ''}`
            : 'Nobody finished'}
          {cup && (
            <small>
              Race {race.race} of {race.races}
            </small>
          )}
        </strong>
        {table.map((runner, index) => (
          <span
            key={`${runner.seat} ${runner.name}`}
            data-me={runner.seat === view.seat}
            data-far={!near.includes(index)}
          >
            <small>{runner.place ?? ''}</small>
            <Face name={runner.name} twin={runner.twin} color={colorOf(runner.seat)} />
            <b>{runner.name}</b>
            <em>{resultWords(runner, race, view.front, units)}</em>
            {cup && <u>{runner.cup}</u>}
          </span>
        ))}
      </button>
      {view.host && view.drivers.length > 0 && (
        <button type="button" className="secondary-button" onClick={room.raceAgain}>
          {done ? 'Again' : 'Next race'}
        </button>
      )}
    </section>
  )
}

export default function RoomHud({
  room,
  view,
  units,
  color,
}: {
  room: RoomControls
  view: RoomView
  color: string
  units: Settings['units']
}) {
  const { race, count, result, leader } = view
  return (
    <>
      {!result && <Standings room={room} leader={leader} units={units} />}
      {count !== null && (
        <div className="callouts race-count" role="status">
          <p key={count} className="callout" style={{ '--hold': '1s' } as CSSProperties}>
            <b>{count || 'Go'}</b>
          </p>
        </div>
      )}
      {result && race && <Result race={race} room={room} view={view} color={color} units={units} />}
    </>
  )
}
