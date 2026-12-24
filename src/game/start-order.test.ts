import { expect, test } from 'bun:test'
import { MirrorWarmup, warmthPace } from './mirror-warmup'
import { openDrive } from './start-order'

function deferred() {
  let release = () => {}
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  return { wait, release }
}

function recorded(log: string[], gone = () => false) {
  const step = (name: string) => async () => {
    log.push(`${name} begins`)
    await Promise.resolve()
    log.push(`${name} ends`)
  }
  return {
    compile: step('compile'),
    plant: step('plant'),
    settle: step('settle'),
    gone,
    draw: () => log.push('draw'),
    open: () => log.push('open'),
  }
}

test('the drive opens after its own shaders, planting and uploads, each finished before the next', async () => {
  const log: string[] = []
  expect(await openDrive(recorded(log))).toBe(true)
  expect(log).toEqual([
    'compile begins',
    'compile ends',
    'plant begins',
    'plant ends',
    'settle begins',
    'settle ends',
    'draw',
    'open',
  ])
})

test('the mirror starts only after the drive is open and its first frames are drawn', async () => {
  const log: string[] = []
  const quiet = deferred()
  const warmth = new MirrorWarmup(
    {
      prepare: () => log.push('mirror filter'),
      parts: () => [
        () => {
          log.push('mirror compile')
          return []
        },
      ],
    },
    { idle: () => quiet.wait, now: () => 0 },
  )
  expect(await openDrive(recorded(log))).toBe(true)
  expect(log.at(-1)).toBe('open')
  expect(warmth.stage).toBe('waiting')
  for (let frame = 1; frame <= warmthPace.frames; frame++) {
    expect(warmth.drawing).toBe(false)
    log.push(`frame ${frame}`)
    warmth.frame(frame / 60, false)
  }
  await Promise.resolve()
  expect(warmth.stage).toBe('asked')
  expect(log.some((entry) => entry.startsWith('mirror'))).toBe(false)
  quiet.release()
  await Bun.sleep(0)
  expect(warmth.stage).toBe('filling')
  warmth.frame(1, true)
  await Bun.sleep(0)
  expect(log.slice(log.indexOf('open'))).toEqual([
    'open',
    ...Array.from({ length: warmthPace.frames }, (_, index) => `frame ${index + 1}`),
    'mirror filter',
    'mirror compile',
  ])
})

test('a drive closed while loading neither draws nor opens', async () => {
  const log: string[] = []
  expect(await openDrive(recorded(log, () => true))).toBe(false)
  expect(log).not.toContain('draw')
  expect(log).not.toContain('open')
})
