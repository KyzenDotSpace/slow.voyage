export const hazardBlink = { period: 0.8, on: 0.42 }

export function hazardLevel(on: boolean, seconds: number) {
  return on && seconds % hazardBlink.period < hazardBlink.on ? 1 : 0
}
