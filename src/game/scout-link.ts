import { GroundScout, type ScoutLink, scoutPace } from './ground-scout'

declare global {
  interface Window {
    groundScout?: Worker
  }
}

let summoned: ScoutLink | Promise<ScoutLink> | null = null

export function summonScout(cores = globalThis.navigator?.hardwareConcurrency ?? 0) {
  if (typeof Worker === 'undefined' || cores < scoutPace.cores) return
  summoned =
    window.groundScout ??
    import('./ground-scout-worker').then(
      ({ scoutAddress }) => new Worker(scoutAddress, { type: 'module' }),
    )
  window.groundScout = undefined
}

export function dispatchScout() {
  const scout = summoned && new GroundScout(summoned)
  summoned = null
  return scout
}
