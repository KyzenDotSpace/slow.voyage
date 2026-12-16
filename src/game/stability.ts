import { clamp, type SteeringAssist } from './world'

export interface StabilityState {
  speed: number
  lateralSpeed: number
  yawRate: number
  steering: number
}

export const stabilityLimits = {
  yawMargin: 0.95,
  yawDeadband: 0.04,
  yawDeadbandShare: 0.15,
  slipAngle: 0.08,
  yawResponse: 20,
  brakingYawResponse: 60,
  slipResponse: 8,
  minimumSpeed: 4,
}
export const sportLimits = {
  yawDeadband: 0.1,
  yawDeadbandShare: 0.3,
  slipAngle: 0.2,
  yawResponse: 16,
  slipResponse: 8,
}
export const stabilityTuning: Record<SteeringAssist, Partial<typeof stabilityLimits>> = {
  strong: {},
  light: { yawDeadband: 0.06, yawDeadbandShare: 0.2, slipAngle: 0.11, yawResponse: 12 },
  off: { yawDeadband: 0.06, yawDeadbandShare: 0.2, slipAngle: 0.11, yawResponse: 12 },
}
export const stabilityEase = { from: 20, to: 35 }

function tunedLimits(assist: SteeringAssist, speed: number): typeof stabilityLimits {
  const tuning = stabilityTuning[assist]
  const firm = clamp((speed - stabilityEase.from) / (stabilityEase.to - stabilityEase.from), 0, 1)
  const limits = { ...stabilityLimits }
  for (const key of Object.keys(tuning) as (keyof typeof stabilityLimits)[]) {
    const loose = tuning[key]
    if (loose !== undefined) limits[key] = loose + (stabilityLimits[key] - loose) * firm
  }
  return limits
}

export interface StabilityMode {
  braking?: boolean
  sport?: boolean
  assist?: SteeringAssist
}

function loosest(
  base: typeof stabilityLimits,
  looser: Partial<typeof stabilityLimits>,
): typeof stabilityLimits {
  return {
    ...base,
    yawDeadband: Math.max(base.yawDeadband, looser.yawDeadband ?? 0),
    yawDeadbandShare: Math.max(base.yawDeadbandShare, looser.yawDeadbandShare ?? 0),
    slipAngle: Math.max(base.slipAngle, looser.slipAngle ?? 0),
    yawResponse: Math.min(base.yawResponse, looser.yawResponse ?? base.yawResponse),
    slipResponse: Math.min(base.slipResponse, looser.slipResponse ?? base.slipResponse),
  }
}

export function stabilize(
  state: StabilityState,
  traction: number,
  wheelbase: number,
  dt: number,
  mode: StabilityMode = {},
) {
  const speed = Math.abs(state.speed)
  const tuned = tunedLimits(mode.assist ?? 'strong', speed)
  const limits = mode.sport ? loosest(tuned, sportLimits) : tuned
  if (speed < limits.minimumSpeed || traction <= 0) return 0
  const blend = clamp((speed - limits.minimumSpeed) / 4, 0, 1)
  const yawLimit = (traction * limits.yawMargin) / speed
  const requested = clamp((state.speed * Math.tan(state.steering)) / wheelbase, -yawLimit, yawLimit)
  const deadband = limits.yawDeadband + Math.abs(requested) * limits.yawDeadbandShare
  const error = state.yawRate - requested
  const excessYaw = error - clamp(error, -deadband, deadband)
  const yawResponse = mode.braking ? limits.brakingYawResponse : limits.yawResponse
  const yawCorrection = excessYaw * (1 - Math.exp(-yawResponse * dt)) * blend
  state.yawRate -= yawCorrection
  const slipLimit = Math.tan(limits.slipAngle) * speed
  const excessSlip = state.lateralSpeed - clamp(state.lateralSpeed, -slipLimit, slipLimit)
  const slipCorrection = excessSlip * (1 - Math.exp(-limits.slipResponse * dt)) * blend
  state.lateralSpeed -= slipCorrection
  return Math.abs(yawCorrection) + Math.abs(slipCorrection)
}
