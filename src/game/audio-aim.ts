export const aimLayout = { every: 0.05, share: 0.002, least: 0.0001 }

const aimed = new WeakMap<AudioParam, number>()

export function strayed(last: number, target: number) {
  if (last === target) return false
  if (target === 0 || Number.isNaN(last)) return true
  return Math.abs(target - last) > Math.max(aimLayout.least, Math.abs(last) * aimLayout.share)
}

export function aim(param: AudioParam, target: number, at: number, ease: number) {
  if (!Number.isFinite(target)) return
  if (!strayed(aimed.get(param) ?? Number.NaN, target)) return
  aimed.set(param, target)
  param.setTargetAtTime(target, at, ease)
}
