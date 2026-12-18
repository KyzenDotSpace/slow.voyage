import { clamp } from './world'

export const driveModes = ['comfort', 'sport', 'track'] as const
export type DriveMode = (typeof driveModes)[number]

export interface ModeTuning {
  label: string
  pedal: number
  jerk: number
  eagerness: number
  tractionHold: number | null
  stability: 'full' | 'sport' | null
  launch: boolean
}

export const modeTuning: Record<DriveMode, ModeTuning> = {
  comfort: {
    label: 'Comfort',
    pedal: 1,
    jerk: 1,
    eagerness: 0,
    tractionHold: 0.9,
    stability: 'full',
    launch: false,
  },
  sport: {
    label: 'Sport',
    pedal: 0.8,
    jerk: 1.6,
    eagerness: 0.6,
    tractionHold: 0.98,
    stability: 'sport',
    launch: true,
  },
  track: {
    label: 'Track',
    pedal: 0.7,
    jerk: 2.2,
    eagerness: 0.85,
    tractionHold: null,
    stability: null,
    launch: true,
  },
}

export function nextDriveMode(mode: DriveMode) {
  return driveModes[(driveModes.indexOf(mode) + 1) % driveModes.length] ?? 'comfort'
}

export function pedalMap(throttle: number, mode: DriveMode) {
  return clamp(throttle, 0, 1) ** modeTuning[mode].pedal
}

export function tractionAllowed(mode: DriveMode, enabled: boolean) {
  return enabled && modeTuning[mode].tractionHold !== null
}

export function stabilityAllowed(mode: DriveMode) {
  return modeTuning[mode].stability !== null
}

export const launchControl = {
  stopped: 0.5,
  pedal: 0.9,
  brake: 0.5,
  revs: 0.6,
  release: 0.1,
  lift: 0.5,
  done: 27,
  longest: 4,
  hold: 1,
}

export type LaunchPhase = 'idle' | 'armed' | 'launching'

export interface LaunchInput {
  throttle: number
  brake: number
}

export class LaunchControl {
  phase: LaunchPhase = 'idle'
  time = 0

  reset() {
    this.phase = 'idle'
    this.time = 0
  }

  update(mode: DriveMode, input: LaunchInput, speed: number, dt: number) {
    if (!modeTuning[mode].launch) {
      this.reset()
      return this.phase
    }
    const pinned = input.throttle >= launchControl.pedal
    if (this.phase === 'idle') {
      if (pinned && input.brake >= launchControl.brake && Math.abs(speed) < launchControl.stopped)
        this.phase = 'armed'
    } else if (this.phase === 'armed') {
      if (!pinned) this.reset()
      else if (input.brake < launchControl.release) {
        this.phase = 'launching'
        this.time = 0
      }
    } else {
      this.time += dt
      if (
        input.throttle < launchControl.lift ||
        input.brake >= launchControl.brake ||
        speed > launchControl.done ||
        this.time > launchControl.longest
      )
        this.reset()
    }
    return this.phase
  }
}
