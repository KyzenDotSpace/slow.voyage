import { expect, test } from 'bun:test'
import type { DriveAudio } from './audio'
import { LaterAudio } from './audio-later'

function fake() {
  const calls: string[] = []
  class Fake {
    hornHeld = false
    open() {
      calls.push('open')
    }
    start(volume: number) {
      calls.push(`start ${volume} horn ${this.hornHeld}`)
    }
    stall() {
      calls.push('stall')
    }
    dispose() {
      calls.push('dispose')
    }
    get bus() {
      return { context: 'rig' }
    }
  }
  let release = () => {}
  const arrived = new Promise<void>((resolve) => {
    release = resolve
  })
  const audio = new LaterAudio(async () => {
    await arrived
    return { DriveAudio: Fake as unknown as new () => DriveAudio }
  })
  return { audio, calls, release }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('sounds asked for before the audio code arrives are skipped, as before the rig existed', async () => {
  const { audio, calls, release } = fake()
  audio.stall()
  expect(audio.bus).toBeNull()
  expect(audio.loaded).toBe(false)
  audio.open()
  release()
  await settle()
  expect(audio.loaded).toBe(true)
  audio.stall()
  expect(calls).toEqual(['open', 'stall'])
  expect(audio.bus as unknown).toEqual({ context: 'rig' })
})

test('pressing Start before the audio code arrives still starts the sound with the horn state kept', async () => {
  const { audio, calls, release } = fake()
  audio.hornHeld = true
  audio.start(0.7)
  expect(calls).toEqual([])
  release()
  await settle()
  expect(calls).toEqual(['start 0.7 horn true'])
  audio.start(0.5)
  expect(calls.at(-1)).toBe('start 0.5 horn true')
})

test('a drive that ends before the audio code arrives never starts it', async () => {
  const { audio, calls, release } = fake()
  audio.start(1)
  audio.dispose()
  release()
  await settle()
  expect(calls).toEqual([])
  expect(audio.loaded).toBe(false)
})
