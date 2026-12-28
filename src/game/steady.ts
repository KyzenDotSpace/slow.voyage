import type * as THREE from 'three'

export const steadyReach = 1e7

interface Packed {
  toArray(array: number[], offset?: number): unknown
  fromArray(array: ArrayLike<number>, offset?: number): unknown
}

interface Kept {
  owner: Record<string, unknown>
  key: string
  low: number
  high: number
  held: Packed | null
  last: number[]
  read: number[]
}

function packed(value: unknown): value is Packed {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Packed).toArray === 'function' &&
    typeof (value as Packed).fromArray === 'function'
  )
}

export class SteadyValues {
  private kept: Kept[] = []
  keep<T extends object>(owner: T, key: keyof T & string, low = -steadyReach, high = steadyReach) {
    const value: unknown = owner[key]
    const held = packed(value) ? value : null
    const last = held ? (held.toArray([]) as number[]) : [typeof value === 'number' ? value : 0]
    const start = last.map((part) =>
      Number.isFinite(part) ? Math.min(high, Math.max(low, part)) : 0,
    )
    this.kept.push({
      owner: owner as Record<string, unknown>,
      key,
      low,
      high,
      held,
      last: start,
      read: [...start],
    })
    return this
  }
  steady() {
    let mended = 0
    for (const kept of this.kept) if (this.mend(kept)) mended++
    return mended
  }
  private mend(kept: Kept) {
    const { owner, key, low, high, last, read } = kept
    const value = owner[key]
    if (!kept.held) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        const bounded = Math.min(high, Math.max(low, value))
        last[0] = bounded
        if (bounded === value) return false
      }
      owner[key] = last[0]
      return true
    }
    let mended = false
    if (value !== kept.held) {
      if (packed(value) && value.constructor === kept.held.constructor) kept.held = value
      else {
        owner[key] = kept.held
        kept.held.fromArray(last)
        return true
      }
    }
    kept.held.toArray(read)
    for (let at = 0; at < read.length; at++) {
      const part = read[at] as number
      if (!Number.isFinite(part)) {
        kept.held.fromArray(last)
        return true
      }
      const bounded = Math.min(high, Math.max(low, part))
      if (bounded !== part) {
        read[at] = bounded
        mended = true
      }
    }
    if (mended) kept.held.fromArray(read)
    for (let at = 0; at < read.length; at++) last[at] = read[at] as number
    return mended
  }
}

const surface = [
  ['color', 0, 64],
  ['emissive', 0, 64],
  ['emissiveIntensity', 0, 64],
  ['roughness', 0, 1],
  ['metalness', 0, 1],
  ['opacity', 0, 1],
  ['envMapIntensity', 0, 64],
  ['clearcoat', 0, 1],
  ['clearcoatRoughness', 0, 1],
  ['ior', 1, 2.333],
  ['sheen', 0, 1],
  ['sheenRoughness', 0, 1],
  ['sheenColor', 0, 64],
  ['transmission', 0, 1],
  ['thickness', 0, steadyReach],
  ['specularIntensity', 0, 1],
  ['specularColor', 0, 64],
  ['iridescence', 0, 1],
  ['normalScale', -64, 64],
  ['bumpScale', -64, 64],
  ['aoMapIntensity', 0, 64],
  ['lightMapIntensity', 0, 64],
] as const

export function steadySurface(material: THREE.Material) {
  const values = new SteadyValues()
  for (const [key, low, high] of surface)
    if (key in material) values.keep(material as unknown as Record<string, unknown>, key, low, high)
  return values
}

export function steadyBeforeRender(material: THREE.Material, ...values: SteadyValues[]) {
  const before = material.onBeforeRender
  let steadied = Number.NaN
  material.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    const { frame } = renderer.info.render
    if (frame !== steadied) for (const value of values) value.steady()
    steadied = frame
    before.call(this, renderer, scene, camera, geometry, object, group)
  }
}
