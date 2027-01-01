import { expect, test } from 'bun:test'
import { decodeSpot } from '../game/share'
import {
  edition,
  editions,
  newRoomCode,
  reaches,
  readInvite,
  readRoomHash,
  roomCodePattern,
  roomHash,
} from './protocol'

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

test('a friend can paste the whole link or type the code', () => {
  const code = 'k7m2qx9a'
  for (const text of [code, ` ${code} `, 'K7M2QX9A', `https://slow.voyage/#room-${code}`])
    expect(readInvite(text)).toBe(code)
  for (const text of ['', 'k7m2', 'https://slow.voyage/', 'k7m2qx9a0'])
    expect(readInvite(text)).toBeNull()
})

test('a page the room says nothing about counts as an old one', () => {
  expect(reaches(undefined, editions.guesses)).toBe(false)
  expect(reaches(3, editions.guesses)).toBe(false)
  expect(reaches(edition, editions.guesses)).toBe(true)
})
