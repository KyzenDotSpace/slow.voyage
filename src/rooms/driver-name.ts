import { storage } from '../game/settings'
import { roomLimits } from './protocol'

const key = 'slow-voyage-name'

export function cleanName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, roomLimits.name)
}

export function loadName() {
  return cleanName(storage()?.getItem(key) ?? '')
}

const keyPlace = (code: string) => `slow-voyage-room-${code}`

export function wasInRoom(code: string) {
  try {
    return sessionStorage.getItem(keyPlace(code)) !== null
  } catch {
    return false
  }
}

export function driverKey(code: string) {
  const place = keyPlace(code)
  try {
    const kept = sessionStorage.getItem(place)
    if (kept) return kept
    const key = crypto.randomUUID()
    sessionStorage.setItem(place, key)
    return key
  } catch {
    return crypto.randomUUID()
  }
}

export function keepName(name: string) {
  try {
    storage()?.setItem(key, name)
  } catch {}
}
