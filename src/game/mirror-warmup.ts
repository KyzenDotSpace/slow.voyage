import * as THREE from 'three'
import { idle } from './garage-prefetch'

export const warmthPace = {
  frames: 3,
  slice: 4,
  bytes: 540_000,
  step: 0.05,
  dim: 0.3,
  rise: 1.2,
  grace: 8,
}

export type WarmthStage =
  | 'waiting'
  | 'asked'
  | 'filling'
  | 'compiling'
  | 'linking'
  | 'dimming'
  | 'rising'
  | 'live'

export interface LinkingProgram {
  isReady: () => boolean
  getUniforms: () => unknown
}

export interface MirrorWork {
  prepare: () => void
  parts: () => (() => Iterable<LinkingProgram>)[]
}

export interface Pacing {
  idle: () => Promise<void>
  now: () => number
  slice?: () => number
}

export const browserPacing: Pacing = { idle, now: () => performance.now() }

export async function inSlices(
  jobs: readonly (() => void)[],
  going: () => boolean,
  pacing: Pacing = browserPacing,
) {
  let next = 0
  while (next < jobs.length) {
    await pacing.idle()
    if (!going()) return false
    const deadline = pacing.now() + (pacing.slice?.() ?? warmthPace.slice)
    do jobs[next++]?.()
    while (next < jobs.length && pacing.now() < deadline)
  }
  return going()
}

export function textureBytes({ image }: { image: unknown }) {
  const { width = 0, height = 0 } = (image ?? {}) as { width?: number; height?: number }
  return width * height * 4
}

export async function sendInSlices<Picture extends { image: unknown }>(
  pictures: Iterable<Picture>,
  send: (picture: Picture) => void,
  going: () => boolean,
  pacing: Pacing = browserPacing,
) {
  const waiting = [...pictures]
  let next = 0
  while (next < waiting.length) {
    await pacing.idle()
    if (!going()) return false
    const deadline = pacing.now() + warmthPace.slice
    let left = warmthPace.bytes
    do {
      const picture = waiting[next++] as Picture
      left -= textureBytes(picture)
      send(picture)
    } while (
      next < waiting.length &&
      pacing.now() < deadline &&
      textureBytes(waiting[next] as Picture) <= left
    )
  }
  return going()
}

function eased(share: number) {
  return share * share * (3 - 2 * share)
}

export class MirrorWarmup {
  stage: WarmthStage = 'waiting'
  readonly settled: Promise<void>
  private settle = () => {}
  private frames = 0
  private age = 0
  private phase = 0
  private round = 0
  private last = Number.NaN
  private dropped = false
  private readonly linking = new Set<LinkingProgram>()

  constructor(
    private readonly work: MirrorWork,
    private readonly pacing: Pacing = browserPacing,
  ) {
    this.settled = new Promise((resolve) => {
      this.settle = resolve
    })
  }

  get drawing() {
    return this.stage !== 'waiting' && this.stage !== 'asked'
  }

  get showing() {
    return this.stage === 'rising' || this.stage === 'live'
  }

  get turning() {
    return this.stage === 'dimming' || this.stage === 'rising'
  }

  get busy() {
    return !this.dropped && this.stage !== 'live' && this.age < warmthPace.grace
  }

  get share() {
    if (this.stage === 'live') return 1
    return this.stage === 'rising' ? eased(this.phase) : 0
  }

  get fallback() {
    if (this.showing) return 0
    return this.stage === 'dimming' ? 1 - eased(this.phase) : 1
  }

  frame(seconds: number, filled: boolean) {
    if (this.dropped || this.stage === 'live') return
    const passed = Number.isNaN(this.last)
      ? 0
      : Math.min(warmthPace.step, Math.max(0, seconds - this.last))
    this.last = seconds
    this.age += passed
    if (this.stage === 'waiting') {
      if (++this.frames >= warmthPace.frames) this.open()
    } else if (this.stage === 'filling') {
      if (filled) this.compile()
    } else if (this.stage === 'dimming') {
      this.phase += passed / warmthPace.dim
      if (this.phase >= 1) this.enter('rising')
    } else if (this.stage === 'rising') {
      this.phase += passed / warmthPace.rise
      if (this.phase >= 1) {
        this.enter('live')
        this.settle()
      }
    }
  }

  carChanged() {
    if (this.stage !== 'compiling' && this.stage !== 'linking' && this.stage !== 'dimming') return
    this.enter('filling')
  }

  drop() {
    this.dropped = true
    this.round++
    this.linking.clear()
    this.settle()
  }

  private enter(stage: WarmthStage) {
    this.stage = stage
    this.phase = 0
    this.round++
  }

  private open() {
    this.enter('asked')
    const round = this.round
    void this.pacing.idle().then(() => {
      if (round !== this.round) return
      this.work.prepare()
      this.enter('filling')
    })
  }

  private compile() {
    this.enter('compiling')
    const round = this.round
    const going = () => round === this.round
    this.linking.clear()
    const jobs = this.work.parts().map((part) => () => {
      for (const program of part()) this.linking.add(program)
    })
    void inSlices(jobs, going, this.pacing).then((done) => {
      if (done) return this.link()
    })
  }

  private async link() {
    this.enter('linking')
    const round = this.round
    while (this.linking.size) {
      await this.pacing.idle()
      if (round !== this.round) return
      const deadline = this.pacing.now() + warmthPace.slice
      for (const program of this.linking) {
        if (!program.isReady()) continue
        program.getUniforms()
        this.linking.delete(program)
        if (this.pacing.now() >= deadline) break
      }
    }
    this.enter('dimming')
  }
}

export function mirrorsLive(material: THREE.Material): material is THREE.MeshStandardMaterial {
  return (
    material instanceof THREE.MeshStandardMaterial &&
    (material.userData.sky === true ||
      material instanceof THREE.MeshPhysicalMaterial ||
      material.metalness >= 0.5 ||
      material.transparent ||
      /^lens/.test(material.name))
  )
}

export function standIn(part: THREE.Mesh, material: THREE.Material) {
  const twin = Object.create(part, {
    children: { value: [] },
    parent: { value: null, writable: true },
    material: { value: material },
  })
  return twin as THREE.Mesh
}

export function reflectiveParts(root: THREE.Object3D) {
  const parts = new Map<THREE.MeshStandardMaterial, THREE.Group>()
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    for (const material of [part.material].flat() as THREE.Material[]) {
      if (!mirrorsLive(material)) continue
      let group = parts.get(material)
      if (!group) {
        group = new THREE.Group()
        parts.set(material, group)
      }
      group.children.push(standIn(part, material))
    }
  })
  return parts
}
