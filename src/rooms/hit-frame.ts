export interface Shock {
  x: number
  s: number
  spin: number
}

export const hitFrameBytes = 7
const scale = { speed: 100, spin: 1000 } as const
const held = (value: number) => Math.min(32767, Math.max(-32768, Math.round(value)))

export function writeHitFrame(seat: number, { x, s, spin }: Shock) {
  const frame = new Uint8Array(hitFrameBytes)
  const view = new DataView(frame.buffer)
  view.setUint8(0, seat)
  view.setInt16(1, held(x * scale.speed), true)
  view.setInt16(3, held(s * scale.speed), true)
  view.setInt16(5, held(spin * scale.spin), true)
  return frame
}

export function readHitFrame(buffer: ArrayBuffer) {
  if (buffer.byteLength !== hitFrameBytes) return null
  const view = new DataView(buffer)
  return {
    seat: view.getUint8(0),
    shock: {
      x: view.getInt16(1, true) / scale.speed,
      s: view.getInt16(3, true) / scale.speed,
      spin: view.getInt16(5, true) / scale.spin,
    },
  }
}
