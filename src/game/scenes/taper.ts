import { reachOf } from '../reach'

export function taper(value: number, soft: number) {
  return reachOf(value, soft) - soft
}
