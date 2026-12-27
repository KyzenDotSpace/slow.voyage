import { storage } from '../game/settings'
import { roomLimits } from './protocol'

const key = 'slow-voyage-name'

export function cleanName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, roomLimits.name)
}

export function loadName(roll = Math.random) {
  const kept = cleanName(storage()?.getItem(key) ?? '')
  return kept || `Driver ${1 + Math.floor(roll() * 99)}`
}

export function driverKey(code: string) {
  const place = `slow-voyage-room-${code}`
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
