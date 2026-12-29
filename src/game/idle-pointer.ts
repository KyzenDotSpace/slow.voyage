export const idleRest = 2000

export const drivingKeys: ReadonlySet<string> = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
])

export const interactiveControls =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="slider"]'

export const restsOver = (pointer: string, target: Pick<Element, 'closest'> | null) =>
  pointer === 'mouse' && Boolean(target?.closest(interactiveControls))

export type IdleClock = {
  set: (run: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const realClock: IdleClock = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export class IdlePointer {
  idle = false
  private calm = false
  private over = false
  private timer: unknown

  constructor(
    private readonly show: (idle: boolean) => void,
    private readonly clock: IdleClock = realClock,
    private readonly rest = idleRest,
  ) {}

  settle(calm: boolean, fresh = false) {
    this.calm = calm
    this.stop()
    if (!calm) return this.mark(false)
    if (fresh && !this.over) return this.mark(true)
    this.move(this.over)
  }

  move(overControl: boolean) {
    this.over = overControl
    this.stop()
    this.mark(false)
    if (this.calm && !overControl) this.timer = this.clock.set(() => this.expire(), this.rest)
  }

  key(code: string) {
    if (!drivingKeys.has(code) || !this.calm || this.over) return
    this.stop()
    this.mark(true)
  }

  leave() {
    this.over = false
    this.stop()
    this.mark(false)
  }

  dispose() {
    this.calm = false
    this.stop()
  }

  private expire() {
    this.timer = undefined
    if (this.calm && !this.over) this.mark(true)
  }

  private stop() {
    if (this.timer === undefined) return
    this.clock.clear(this.timer)
    this.timer = undefined
  }

  private mark(idle: boolean) {
    this.idle = idle
    this.show(idle)
  }
}

export type DriveView = {
  started: boolean
  panel: boolean
  help: boolean
  naming: boolean
  paused: boolean
  photo: boolean
  garage: boolean
  error: boolean
}

export function calmDrive(view: DriveView) {
  return (
    view.started &&
    !view.panel &&
    !view.help &&
    !view.naming &&
    !view.paused &&
    !view.photo &&
    !view.garage &&
    !view.error
  )
}
