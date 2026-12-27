import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { inSlices, MirrorWarmup, warmthPace } from './mirror-warmup'
import { SectionBatch } from './section-batch'
import { drawnParts, openDrive, SpareTime, sparePlan } from './start-order'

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

function visited(parts: THREE.Object3D) {
  const seen: THREE.Object3D[] = []
  parts.traverse((part) => seen.push(part))
  return seen
}

test('a road section asks for the program of its batch and never for one of its own', () => {
  const scene = new THREE.Scene()
  const material = new THREE.MeshStandardMaterial()
  const section = new THREE.Group()
  const shape = new THREE.BoxGeometry()
  shape.clearGroups()
  const mesh = new THREE.Mesh(shape, material)
  section.add(mesh)
  scene.add(section)
  const sections = new SectionBatch(scene)
  sections.adopt(mesh)
  sections.update()
  const asked = visited(drawnParts(scene))
  expect(asked).not.toContain(mesh)
  for (const batch of sections.drawn) expect(asked).toContain(batch)
  expect(sections.drawn).toHaveLength(1)
  sections.dispose()
  expect(visited(drawnParts(scene))).toContain(mesh)
})

test('hidden parts are asked for ahead, the lamps are counted once', () => {
  const scene = new THREE.Scene()
  const signal = new THREE.Mesh()
  signal.visible = false
  scene.add(signal, new THREE.PointLight())
  expect(visited(drawnParts(scene))).toContain(signal)
  const lamps: THREE.Object3D[] = []
  drawnParts(scene).traverseVisible((part) => lamps.push(part))
  expect(lamps).toHaveLength(0)
})

test('the cabin nobody sees yet is left for later with all its parts', () => {
  const scene = new THREE.Scene()
  const cabin = new THREE.Group()
  const seat = new THREE.Mesh()
  const body = new THREE.Mesh()
  cabin.add(seat)
  scene.add(cabin, body)
  expect(visited(drawnParts(scene, cabin))).toEqual([scene, body])
  expect(visited(drawnParts(scene))).toContain(seat)
  expect(visited(drawnParts(cabin))).toEqual([cabin, seat])
})

function parked() {
  let clock = 0
  let turn = () => {}
  const spare = new SpareTime(
    () => Promise.resolve(),
    (time) => {
      clock += time
      turn()
      return Promise.resolve()
    },
  )
  return {
    spare,
    time: () => clock,
    each: (next: () => void) => {
      turn = next
    },
  }
}

const jobsOf = (count: number, done: number[], after = (_job: number) => {}) =>
  Array.from({ length: count }, (_, job) => () => {
    done.push(job)
    after(job)
  })

test('nothing is built while the car moves, however long the drive', async () => {
  const { spare, time, each } = parked()
  const done: number[] = []
  let going = true
  each(() => {
    spare.frame(sparePlan.pause / 1000, true)
    if (time() >= 3600_000) {
      going = false
      spare.close()
    }
  })
  expect(await inSlices(jobsOf(3, done), () => going, spare.pacing())).toBe(false)
  expect(done).toEqual([])
})

test('a car that stands for a moment lets the work go on', async () => {
  const { spare, time, each } = parked()
  const done: number[] = []
  each(() => spare.frame(sparePlan.pause / 1000, time() < 5000))
  expect(await inSlices(jobsOf(3, done), () => true, spare.pacing())).toBe(true)
  expect(done).toEqual([0, 1, 2])
  expect(time()).toBeGreaterThanOrEqual(4750 + sparePlan.still * 1000)
})

test('driving off stops the work after the job at hand and the next stop goes on from there', async () => {
  const { spare, time, each } = parked()
  const done: number[] = []
  let left = Number.POSITIVE_INFINITY
  spare.frame(sparePlan.still, false)
  const jobs = jobsOf(3, done, (job) => {
    if (job !== 0) return
    spare.frame(1 / 60, true)
    left = time()
  })
  each(() => {
    const away = time() - left < 10_000
    if (away) expect(done).toEqual([0])
    spare.frame(sparePlan.pause / 1000, away)
  })
  const pacing = { ...spare.pacing(), slice: () => 0 }
  expect(await inSlices(jobs, () => true, pacing)).toBe(true)
  expect(done).toEqual([0, 1, 2])
  expect(time() - left).toBeGreaterThanOrEqual(10_000)
})

test('a moving car that is slow gets one job at a time with a pause before each', async () => {
  const { spare, time, each } = parked()
  const done: number[] = []
  const times: number[] = []
  let slow = false
  each(() => {
    spare.frame(sparePlan.pause / 1000, true)
    slow = time() > 2000
  })
  const jobs = jobsOf(4, done, () => times.push(time()))
  expect(
    await inSlices(
      jobs,
      () => true,
      spare.pacing(() => slow),
    ),
  ).toBe(true)
  expect(times).toEqual([2250, 2500, 2750, 3000])
})
