import type { Settings } from '../game/world'
import { clockWords, type Race } from './race'

const measures = {
  km: { small: 1, smallUnit: 'm', large: 1000, largeUnit: 'km', pace: 3.6, paceUnit: 'km/h' },
  mi: {
    small: 0.9144,
    smallUnit: 'yd',
    large: 1609.344,
    largeUnit: 'mi',
    pace: 2.23694,
    paceUnit: 'mph',
  },
} as const
const smallest = { shown: 10, most: 1000 } as const

export function gapWords(metres: number, units: Settings['units']) {
  const measure = measures[units]
  const small = Math.round(Math.abs(metres) / measure.small / smallest.shown) * smallest.shown
  if (small < smallest.most) return `${small} ${measure.smallUnit}`
  return `${(Math.abs(metres) / measure.large).toFixed(1)} ${measure.largeUnit}`
}

export function standingWords(ahead: number, speed: number, units: Settings['units']) {
  const measure = measures[units]
  const pace = `${Math.round(Math.abs(speed) * measure.pace)} ${measure.paceUnit}`
  if (Math.abs(ahead) < smallest.shown) return `Beside you, ${pace}`
  return `${gapWords(ahead, units)} ${ahead > 0 ? 'ahead' : 'behind'}, ${pace}`
}

export function companyWords(names: readonly string[]) {
  const [first, ...others] = names
  if (!first) return null
  return others.length ? `Drive with ${first} and ${others.length} more` : `Drive with ${first}`
}

export function waitingWords(names: readonly string[]) {
  return `Waiting for ${names.length > 2 ? `${names.length} drivers` : names.join(' and ')}`
}

export function raceNews({
  goal,
  race,
  races,
  round,
}: Pick<Race, 'goal' | 'race' | 'races' | 'round'>) {
  const words =
    goal === 'knockout'
      ? `Knockout. Every ${round} s the last one is out`
      : goal === 'farthest'
        ? 'Who gets farthest in 3 minutes'
        : `A race over ${goal} km`
  return races > 1 ? `Race ${race} of ${races}. ${words}` : words
}

export function offlineWords(ending = 'You keep driving alone') {
  return `Friends are out of reach. ${ending}.`
}

export function aloneEnding(
  time: number | null,
  driven: number | null = null,
  units: Settings['units'] = 'km',
) {
  if (time !== null) return `You finished in ${clockWords(time)}`
  return driven === null ? 'The race is over' : `Time is up, you got ${gapWords(driven, units)} far`
}

export function returnWords(friends: boolean, moved: boolean) {
  if (moved)
    return friends ? 'Friends are back. This is their road now' : 'This is the road of the room now'
  return friends ? 'Friends are back' : null
}

const journeyWords: Partial<Record<keyof Settings, string>> = {
  landscape: 'scenery',
  season: 'season',
  daylight: 'time of day',
  weather: 'weather',
}

export function journeyNews(name: string, changed: readonly (keyof Settings)[]) {
  const words = changed.length === 1 && changed[0] ? journeyWords[changed[0]] : undefined
  return `${name} changed the ${words ?? 'journey'}`
}
