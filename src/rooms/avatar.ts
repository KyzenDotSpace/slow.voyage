import { Avatar, Style } from '@dicebear/core/lite'
import look from '@dicebear/styles/critters.json'
import { cleanName } from './driver-name'

const { colors } = look
const pale = '#e2e8f0'
const readable = '#94a3b8'
const values = colors.body.values.map((color) => (color === pale ? readable : color))
const style = new Style({ ...look, colors: { ...colors, body: { ...colors.body, values } } })
const drawn = new Map<string, string>()

export function avatarSeed(name: string, twin: number) {
  return twin ? `${cleanName(name)}\n${twin}` : cleanName(name)
}

export function avatarFor(name: string, twin: number, color: string, shape?: 'round') {
  const seed = avatarSeed(name, twin)
  const key = `${shape} ${color} ${seed}`
  const known = drawn.get(key)
  if (known) return known
  const picture = new Avatar(style, {
    seed,
    size: 64,
    borderRadius: shape ? 50 : 0,
    backgroundColor: [color.slice(1)],
    backgroundColorFill: 'solid',
  }).toDataUri()
  drawn.set(key, picture)
  return picture
}
