export const carFlags = {
  braking: 1,
  lamps: 2,
  away: 4,
  high: 8,
  left: 16,
  right: 32,
  horn: 64,
  boost: 128,
  reverse: 256,
  held: 512,
} as const

const layout = [
  ['time', 'Uint32', 1000],
  ['x', 'Int32', 1000],
  ['s', 'Int32', 1000],
  ['y', 'Int32', 1000],
  ['yaw', 'Int16', 10000],
  ['pitch', 'Int16', 10000],
  ['roll', 'Int16', 10000],
  ['speed', 'Int16', 100],
  ['accel', 'Int16', 100],
  ['lateralSpeed', 'Int16', 100],
  ['steering', 'Int16', 10000],
  ['yawRate', 'Int16', 1000],
  ['rpm', 'Uint8', 0.02],
  ['slip', 'Uint8', 255],
  ['flags', 'Uint16', 1],
] as const

export type CarState = Record<(typeof layout)[number][0], number>

const widths = { Uint32: 4, Int32: 4, Int16: 2, Uint16: 2, Uint8: 1 } as const
const ranges = {
  Uint32: [0, 2 ** 32 - 1],
  Int32: [-(2 ** 31), 2 ** 31 - 1],
  Int16: [-(2 ** 15), 2 ** 15 - 1],
  Uint16: [0, 2 ** 16 - 1],
  Uint8: [0, 255],
} as const

export const carFrameBytes = layout.reduce((total, [, kind]) => total + widths[kind], 0)
export const passedFrameBytes = carFrameBytes + 1
const poseStart = widths.Uint32

const turned = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

const alongAt = widths.Uint32 + widths.Int32
const alongScale = 1000

export function frameAlong(frame: Uint8Array) {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
  return view.getInt32(alongAt, true) / alongScale
}

export function writeCarFrame(state: CarState) {
  const frame = new Uint8Array(carFrameBytes)
  const view = new DataView(frame.buffer)
  let at = 0
  for (const [field, kind, scale] of layout) {
    const [least, most] = ranges[kind]
    const value = field === 'yaw' ? turned(state.yaw) : state[field]
    view[`set${kind}`](at, Math.min(most, Math.max(least, Math.round(value * scale))), true)
    at += widths[kind]
  }
  return frame
}

export function samePose(one: Uint8Array, other: Uint8Array) {
  for (let at = poseStart; at < carFrameBytes; at++) if (one[at] !== other[at]) return false
  return true
}

export function passFrame(seat: number, frame: Uint8Array) {
  const passed = new Uint8Array(passedFrameBytes)
  passed[0] = seat
  passed.set(frame, 1)
  return passed
}

export function readPassedFrame(buffer: ArrayBuffer) {
  if (buffer.byteLength !== passedFrameBytes) return null
  const view = new DataView(buffer)
  let at = 1
  const state = Object.fromEntries(
    layout.map(([field, kind, scale]) => {
      const value = view[`get${kind}`](at, true) / scale
      at += widths[kind]
      return [field, value]
    }),
  ) as CarState
  return { seat: view.getUint8(0), state }
}
