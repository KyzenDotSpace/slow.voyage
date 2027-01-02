import type { Race, RacePlan, Score } from './race'

export const roomLimits = {
  name: 16,
  text: 64,
  message: 2048,
  perSecond: 90,
  atOnce: 450,
  emptyMinutes: 60,
  heldSeconds: { away: 10, lost: 30 },
  remembered: 64,
} as const

export const roomClosings = {
  left: 1000,
  away: 1001,
  full: 4001,
  flooding: 4002,
  removed: 4003,
  closed: 4004,
  moved: 4005,
  quiet: 4006,
  refused: 4007,
} as const

export const roomPath = { party: 'room', prefix: 'rooms' } as const

const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
const codeLength = 8
export const roomCodePattern = new RegExp(`^[${letters}]{${codeLength}}$`)

export function newRoomCode(
  roll = () => crypto.getRandomValues(new Uint32Array(codeLength)) as Iterable<number>,
) {
  return Array.from(roll(), (value) => letters[value % letters.length]).join('')
}

export function roomHash(code: string) {
  return `#room-${code}`
}

export function readRoomHash(hash: string) {
  const code = /^#room-([a-z0-9]+)$/.exec(hash)?.[1]
  return code && roomCodePattern.test(code) ? code : null
}

export function readInvite(text: string) {
  const code = text.trim().toLowerCase().split('#room-').at(-1) ?? ''
  return roomCodePattern.test(code) ? code : null
}

export type Choice = string | number | boolean
export type Choices = Record<string, Choice>

export const roomSizes = [2, 4, 6, 8] as const
export const acceptedSizes = [...roomSizes, 10] as const
export const journeyPickers = ['everyone', 'host'] as const

export interface RoomRules {
  size: (typeof acceptedSizes)[number]
  journey: (typeof journeyPickers)[number]
  open: boolean
  contact: boolean
  autodrive: boolean
}

export const usualRules: RoomRules = {
  size: 6,
  journey: 'everyone',
  open: true,
  contact: true,
  autodrive: false,
}

export interface Player {
  seat: number
  name: string
  twin: number
  look: Choices
  current: boolean
  edition?: number
}

export const edition = 4
export const editions = { races: 3, guesses: 4 } as const

export const reaches = (edition: number | undefined, least: number) => (edition ?? 0) >= least
export const roadFields = ['landscape', 'seed', 'roadMode', 'roadWidth'] as const

type Road = Partial<Record<(typeof roadFields)[number], Choice>>

export function sameRoad(one: Road, other: Road) {
  return roadFields.every((field) => one[field] === other[field])
}

export interface LineUp {
  grid: boolean
  gap: number
  cars: { seat: number; s: number; ready: boolean }[]
  start: number | null
}

export type ToRoom =
  | {
      type: 'hello'
      world: Choices
      name: string
      look: Choices
      edition?: number
      rules?: RoomRules
    }
  | { type: 'world'; world: Choices }
  | { type: 'look'; name: string; look: Choices }
  | { type: 'rules'; rules: RoomRules }
  | { type: 'remove'; seat: number }
  | { type: 'clock'; asked: number }
  | { type: 'ready'; turn: number }
  | { type: 'race'; plan: RacePlan }
  | { type: 'again' }
  | { type: 'finish'; time: number }
  | { type: 'stop' }
  | { type: 'gather' }
  | { type: 'host'; seat: number }

export type RaceOff = 'stopped' | 'few'

export type FromRoom =
  | {
      type: 'welcome'
      seat: number
      twin: number
      host: number
      world: Choices
      rules: RoomRules
      players: Player[]
      turn: number
      lineUp: LineUp | null
      race: Race | null
      scores: Score[]
    }
  | { type: 'world'; by: number; world: Choices; turn: number; lineUp: LineUp | null }
  | { type: 'lineUp'; turn: number; lineUp: LineUp }
  | { type: 'race'; race: Race | null; scores: Score[]; off?: RaceOff }
  | { type: 'host'; host: number }
  | { type: 'joined'; host: number; player: Player }
  | { type: 'look'; seat: number; name: string; twin: number; look: Choices }
  | { type: 'rules'; rules: RoomRules }
  | { type: 'left'; host: number; seat: number }
  | { type: 'clock'; asked: number; room: number }
