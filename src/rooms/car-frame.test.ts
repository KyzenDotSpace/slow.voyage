import { expect, test } from 'bun:test'
import {
  type CarState,
  carFrameBytes,
  passedFrameBytes,
  passFrame,
  readPassedFrame,
  samePose,
  writeCarFrame,
} from './car-frame'

const state: CarState = {
  time: 4321.987,
  x: -812.345,
  s: 1_234_567.891,
  y: 1890.12,
  yaw: 0.7431,
  pitch: -0.0912,
  roll: 0.0333,
  speed: 83.21,
  accel: -9.4,
  lateralSpeed: -2.35,
  steering: -0.41,
  yawRate: 1.207,
  rpm: 6350,
  slip: 0.6,
  flags: 325,
}

test('a car fits in 36 bytes and arrives as it was sent', () => {
  const frame = writeCarFrame(state)
  expect(carFrameBytes).toBe(36)
  expect(frame).toHaveLength(carFrameBytes)
  const passed = passFrame(7, frame)
  expect(passed).toHaveLength(passedFrameBytes)
  const read = readPassedFrame(passed.buffer)
  expect(read?.seat).toBe(7)
  for (const [field, value] of Object.entries(state))
    expect(read?.state[field as keyof CarState]).toBeCloseTo(value, 2)
})

test('a car that has turned many times keeps its heading', () => {
  const read = readPassedFrame(
    passFrame(1, writeCarFrame({ ...state, yaw: 0.5 + Math.PI * 8 })).buffer,
  )
  expect(read?.state.yaw).toBeCloseTo(0.5, 3)
})

test('values beyond the frame are held at its edge instead of wrapping round', () => {
  const read = readPassedFrame(passFrame(1, writeCarFrame({ ...state, speed: 9000 })).buffer)
  expect(read?.state.speed).toBeCloseTo(327.67, 2)
})

test('a parked car counts as the same pose as time goes by', () => {
  const frame = writeCarFrame(state)
  expect(samePose(frame, writeCarFrame({ ...state, time: 9999 }))).toBe(true)
  expect(samePose(frame, writeCarFrame({ ...state, x: state.x + 0.01 }))).toBe(false)
  expect(samePose(frame, writeCarFrame({ ...state, flags: 4 }))).toBe(false)
})

test('a frame of the wrong length is refused', () => {
  expect(readPassedFrame(new ArrayBuffer(carFrameBytes))).toBeNull()
})
