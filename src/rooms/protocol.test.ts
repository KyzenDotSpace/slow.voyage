import { expect, test } from 'bun:test'
import { decodeSpot } from '../game/share'
import { newRoomCode, readRoomHash, roomCodePattern, roomHash } from './protocol'

test('an invite link leads back to its room and is not taken for a shared spot', () => {
  for (let index = 0; index < 200; index++) {
    const code = newRoomCode()
    expect(code).toMatch(roomCodePattern)
    expect(readRoomHash(roomHash(code))).toBe(code)
    expect(decodeSpot(roomHash(code))).toBeNull()
  }
})

test('other links open no room', () => {
  for (const hash of ['', '#', '#alpine-123@4.5', '#room-', '#room-short', '#room-k7m2qx9a!'])
    expect(readRoomHash(hash)).toBeNull()
})
