import type { CarState } from '../rooms/car-frame'
import { carry, FriendGuess } from './friend-guess'
import { angleDifference, type World } from './world'

export const paceLaw = {
  zones: [
    { within: 65, slack: 0.06, rest: 0.5 },
    { within: 200, slack: 1, rest: 0.5 },
    { within: 900, slack: 4, rest: 1 },
    { within: Number.POSITIVE_INFINITY, slack: 15, rest: 1.5 },
  ],
  still: 1,
  awaited: 0.2,
  hosting: 0.5,
  standing: 0.1,
  arm: 2,
  felt: 200,
  blow: { speed: 0.9, spin: 0.6 },
  heard: 90,
  revs: 1500,
  slip: 0.25,
  room: 72,
  spare: 8,
  urgent: { miss: 5, credit: 5 },
  grave: { miss: 2, speed: 4 },
  shaken: { speed: 2.5, lasts: 1, every: 0.05, miss: 0.5, reserve: 16 },
} as const

export interface Company {
  cars: number
  delay: number
}

const alone: Company = { cars: 1, delay: 0 }

type Zone = (typeof paceLaw.zones)[number]

const zoneAt = (nearest: number): Zone =>
  paceLaw.zones.find(({ within }) => nearest < within) ?? paceLaw.zones[3]

const jolt = (state: CarState, before: CarState) =>
  Math.hypot(state.speed - before.speed, state.lateralSpeed - before.lateralSpeed)

export class FriendPace {
  private readonly guess: FriendGuess
  private sent: CarState | null = null
  private before: CarState | null = null
  private credit: number = paceLaw.spare
  private unheard: number[] = []
  private hitAt = Number.NEGATIVE_INFINITY

  constructor(world: World | null) {
    this.guess = new FriendGuess(world)
  }

  announce() {
    this.sent = null
  }

  heard() {
    this.credit--
  }

  due(
    state: CarState,
    nearest: number,
    awaited = Number.POSITIVE_INFINITY,
    { cars, delay }: Company = alone,
  ) {
    const { before } = this
    this.before = state
    if (before && jolt(state, before) > paceLaw.shaken.speed) this.hitAt = state.time
    const paused = before ? Math.max(0, state.time - before.time) : Number.POSITIVE_INFINITY
    this.credit = Math.min(paceLaw.spare, this.credit + paused * paceLaw.room)
    this.guess.advance(before ? Math.min(paused, 1) : 0)
    this.unheard = this.unheard.filter((at) => at <= state.time && state.time - at < delay)
    const share = Math.max(1, (paceLaw.spare + paceLaw.room * delay) / cars)
    const left = share - this.unheard.length
    const scarce = left < 1 || this.credit < paceLaw.urgent.credit
    const shaken = state.time - this.hitAt <= paceLaw.shaken.lasts
    const reserve = shaken ? paceLaw.shaken.reserve : 0
    return (
      this.grave(state, before, nearest) ||
      (this.credit + reserve >= 1 &&
        ((shaken && this.adrift(state, nearest, delay)) ||
          (left > 0 && this.needed(state, before, nearest, awaited, scarce))))
    )
  }

  private grave(state: CarState, before: CarState | null, nearest: number) {
    if (!this.sent || !before) return true
    const { grave, felt } = paceLaw
    if (this.off(state) > Math.max(grave.miss, zoneAt(nearest).slack)) return true
    return nearest < felt && jolt(state, before) > grave.speed
  }

  private adrift(state: CarState, nearest: number, delay: number) {
    const { shaken, felt, urgent } = paceLaw
    if (!this.sent || nearest > felt) return false
    if (state.time - this.sent.time < shaken.every) return false
    const [real, told] = [{ ...state }, { ...this.guess.pose }]
    for (const pose of [real, told]) carry(pose, delay)
    const slack = shaken.miss * (this.credit < urgent.credit ? urgent.miss : 1)
    return Math.hypot(real.x - told.x, real.s - told.s) > slack
  }

  private off({ x, s, y }: CarState) {
    const { pose } = this.guess
    return Math.hypot(pose.x - x, pose.s - s, pose.y - y)
  }

  told(state: CarState) {
    this.sent = state
    this.credit--
    this.unheard.push(state.time)
    this.guess.set(state)
  }

  private needed(
    state: CarState,
    before: CarState | null,
    nearest: number,
    awaited: number,
    scarce: boolean,
  ) {
    const { sent } = this
    if (!sent || !before || state.flags !== sent.flags) return true
    const zone = zoneAt(nearest)
    const slack = zone.slack * (scarce ? paceLaw.urgent.miss : 1)
    const { still, standing, arm, felt, blow, heard, revs, slip } = paceLaw
    const { rest } = zone
    const age = state.time - sent.time
    const stands = Math.max(Math.abs(state.speed), Math.abs(sent.speed)) < standing
    const usual = stands ? Math.max(still, rest) : rest
    const wait = stands && awaited > paceLaw.awaited ? usual : Math.min(usual, awaited)
    if (age < 0 || age >= wait) return true
    const struck =
      jolt(state, before) > blow.speed || Math.abs(state.yawRate - before.yawRate) > blow.spin
    if (struck && nearest < felt) return true
    if (
      !scarce &&
      nearest < heard &&
      (Math.abs(state.rpm - sent.rpm) > revs || Math.abs(state.slip - sent.slip) > slip)
    )
      return true
    const miss =
      this.off(state) +
      Math.abs(angleDifference(this.guess.pose.yaw, state.yaw)) * Math.min(arm, 1 + slack)
    return miss > slack
  }
}
