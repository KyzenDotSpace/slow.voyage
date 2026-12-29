import { describe, expect, test } from 'bun:test'
import {
  calmDrive,
  type DriveView,
  type IdleClock,
  IdlePointer,
  idleRest,
  restsOver,
} from './idle-pointer'

function fakeClock() {
  let now = 0
  let next = 0
  const timers = new Map<number, { at: number; run: () => void }>()
  const clock: IdleClock = {
    set: (run, ms) => {
      next += 1
      timers.set(next, { at: now + ms, run })
      return next
    },
    clear: (handle) => {
      timers.delete(handle as number)
    },
  }
  const advance = (ms: number) => {
    now += ms
    for (const [id, timer] of [...timers]) {
      if (timer.at > now) continue
      timers.delete(id)
      timer.run()
    }
  }
  return { clock, advance, pending: () => timers.size }
}

function watch() {
  const shown: boolean[] = []
  const time = fakeClock()
  const pointer = new IdlePointer((idle) => shown.push(idle), time.clock)
  return { pointer, shown, ...time }
}

const driving: DriveView = {
  started: true,
  panel: false,
  help: false,
  naming: false,
  paused: false,
  photo: false,
  garage: false,
  error: false,
}

describe('idle pointer', () => {
  test('rests about two seconds after the mouse stops', () => {
    expect(idleRest).toBe(2000)
    const { pointer, advance } = watch()
    pointer.settle(true)
    pointer.move(false)
    advance(idleRest - 1)
    expect(pointer.idle).toBe(false)
    advance(1)
    expect(pointer.idle).toBe(true)
  })

  test('starts hidden when the drive begins and wakes on the first move', () => {
    const { pointer, advance } = watch()
    pointer.settle(true, true)
    expect(pointer.idle).toBe(true)
    pointer.move(false)
    expect(pointer.idle).toBe(false)
    advance(idleRest)
    expect(pointer.idle).toBe(true)
  })

  test('every move restarts the rest', () => {
    const { pointer, advance } = watch()
    pointer.settle(true)
    for (let step = 0; step < 5; step += 1) {
      advance(idleRest - 200)
      pointer.move(false)
      expect(pointer.idle).toBe(false)
    }
    advance(idleRest)
    expect(pointer.idle).toBe(true)
  })

  test('a driving key hides it at once and other keys do not', () => {
    const { pointer, pending } = watch()
    pointer.settle(true)
    pointer.move(false)
    pointer.key('KeyM')
    pointer.key('Escape')
    expect(pointer.idle).toBe(false)
    pointer.key('KeyW')
    expect(pointer.idle).toBe(true)
    expect(pending()).toBe(0)
    pointer.move(false)
    pointer.key('ArrowLeft')
    expect(pointer.idle).toBe(true)
  })

  test('stays awake over an interactive control', () => {
    const { pointer, advance } = watch()
    pointer.settle(true)
    pointer.move(true)
    advance(idleRest * 5)
    pointer.key('KeyW')
    expect(pointer.idle).toBe(false)
    pointer.move(false)
    advance(idleRest)
    expect(pointer.idle).toBe(true)
  })

  test('an open panel keeps it awake and closing one gives a fresh rest', () => {
    const { pointer, advance } = watch()
    pointer.settle(true, true)
    pointer.settle(false)
    expect(pointer.idle).toBe(false)
    pointer.move(false)
    advance(idleRest * 5)
    pointer.key('Space')
    expect(pointer.idle).toBe(false)
    pointer.settle(true)
    expect(pointer.idle).toBe(false)
    advance(idleRest)
    expect(pointer.idle).toBe(true)
  })

  test('leaving the window shows it and it rests again after coming back', () => {
    const { pointer, advance, pending } = watch()
    pointer.settle(true)
    pointer.key('KeyW')
    expect(pointer.idle).toBe(true)
    pointer.leave()
    expect(pointer.idle).toBe(false)
    expect(pending()).toBe(0)
    advance(idleRest * 5)
    expect(pointer.idle).toBe(false)
    pointer.move(false)
    advance(idleRest)
    expect(pointer.idle).toBe(true)
  })

  test('a tap on a control does not keep it awake, a resting mouse does', () => {
    const control = { closest: () => ({}) as Element }
    const scenery = { closest: () => null }
    expect(restsOver('mouse', control)).toBe(true)
    expect(restsOver('touch', control)).toBe(false)
    expect(restsOver('pen', control)).toBe(false)
    expect(restsOver('mouse', scenery)).toBe(false)
    expect(restsOver('mouse', null)).toBe(false)
  })

  test('dispose cancels a pending rest', () => {
    const { pointer, advance, pending } = watch()
    pointer.settle(true)
    pointer.move(false)
    pointer.dispose()
    expect(pending()).toBe(0)
    advance(idleRest)
    expect(pointer.idle).toBe(false)
  })
})

describe('calm drive', () => {
  test('only a plain drive lets the pointer rest', () => {
    expect(calmDrive(driving)).toBe(true)
    expect(calmDrive({ ...driving, started: false })).toBe(false)
    for (const open of ['panel', 'help', 'naming', 'paused', 'photo', 'garage', 'error'] as const)
      expect(calmDrive({ ...driving, [open]: true })).toBe(false)
  })
})
