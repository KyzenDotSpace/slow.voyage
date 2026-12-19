import type { DriveAudio } from './audio'

export class LaterAudio {
  private real: DriveAudio | null = null
  private loading: Promise<DriveAudio> | null = null
  private held = false
  private disposed = false

  constructor(
    private source: () => Promise<{ DriveAudio: new () => DriveAudio }> = () => import('./audio'),
  ) {}

  load() {
    this.loading ??= this.source().then(({ DriveAudio }) => {
      const real = new DriveAudio()
      real.hornHeld = this.held
      if (!this.disposed) this.real = real
      return real
    })
    return this.loading
  }

  private when(act: (real: DriveAudio) => void) {
    void this.load().then((real) => {
      if (!this.disposed) act(real)
    })
  }

  get loaded() {
    return this.real !== null
  }

  get hornHeld() {
    return this.held
  }

  set hornHeld(held: boolean) {
    this.held = held
    if (this.real) this.real.hornHeld = held
  }

  open() {
    this.when((real) => real.open())
  }

  prepare(volume: number) {
    this.when((real) => real.prepare(volume))
  }

  start(volume: number) {
    if (this.real) return this.real.start(volume)
    const context = typeof AudioContext === 'undefined' ? undefined : new AudioContext()
    void this.load().then((real) => {
      if (this.disposed) void context?.close()
      else real.start(volume, context)
    })
  }

  traffic(...args: Parameters<DriveAudio['traffic']>) {
    this.real?.traffic(...args)
  }

  wildlife(...args: Parameters<DriveAudio['wildlife']>) {
    this.real?.wildlife(...args)
  }

  backfire(...args: Parameters<DriveAudio['backfire']>) {
    this.real?.backfire(...args)
  }

  workshopHiss(...args: Parameters<DriveAudio['workshopHiss']>) {
    this.real?.workshopHiss(...args)
  }

  ratchet() {
    this.real?.ratchet()
  }

  stall() {
    this.real?.stall()
  }

  relay(...args: Parameters<DriveAudio['relay']>) {
    this.real?.relay(...args)
  }

  thunder(...args: Parameters<DriveAudio['thunder']>) {
    this.real?.thunder(...args)
  }

  cry(...args: Parameters<DriveAudio['cry']>) {
    this.real?.cry(...args)
  }

  brushed(...args: Parameters<DriveAudio['brushed']>) {
    this.real?.brushed(...args)
  }

  thud(...args: Parameters<DriveAudio['thud']>) {
    this.real?.thud(...args)
  }

  update(...args: Parameters<DriveAudio['update']>) {
    this.real?.update(...args)
  }

  get bus() {
    return this.real?.bus ?? null
  }

  get chime() {
    return this.real?.chime ?? null
  }

  dispose() {
    this.disposed = true
    this.real?.dispose()
    this.real = null
  }
}
