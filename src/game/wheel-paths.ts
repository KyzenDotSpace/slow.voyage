import * as THREE from 'three'

const columns = 128
const rows = 128
const density = 2
export const pathSpan = rows / density

export class WheelPaths {
  private pixels = new Uint8Array(columns * rows)
  texture = new THREE.DataTexture(this.pixels, columns, rows, THREE.RedFormat)
  private last = Array.from({ length: 4 }, () => ({ across: 0, along: Number.NaN }))
  private center = Number.NaN
  private fade = 0

  constructor() {
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter
    this.texture.wrapT = THREE.RepeatWrapping
    this.texture.needsUpdate = true
  }

  clear() {
    for (const track of this.last) track.along = Number.NaN
    this.center = Number.NaN
    this.fade = 0
    this.pixels.fill(0)
    this.texture.needsUpdate = true
  }

  advance(s: number, dt: number, snow: boolean) {
    const center = Math.floor(s * density)
    if (!Number.isFinite(this.center) || Math.abs(center - this.center) >= rows) this.clear()
    else {
      const direction = Math.sign(center - this.center)
      for (let row = this.center; row !== center; row += direction) {
        const edge = row + (direction > 0 ? rows / 2 : rows / 2 - 1)
        const start = (edge & (rows - 1)) * columns
        this.pixels.fill(0, start, start + columns)
      }
    }
    this.center = center
    this.fade += dt * (snow ? 4 : 210)
    const loss = Math.floor(this.fade)
    if (loss) {
      this.fade -= loss
      for (let i = 0; i < this.pixels.length; i++)
        this.pixels[i] = Math.max(0, (this.pixels[i] ?? 0) - loss)
    }
    this.texture.needsUpdate = true
  }

  trace(
    index: number,
    s: number,
    distance: number,
    width: number,
    halfWidth: number,
    pressure: number,
  ) {
    const last = this.last[index]
    if (!last) return
    if (pressure <= 0) {
      last.along = Number.NaN
      return
    }
    const scale = columns / (2 * halfWidth)
    const across = columns / 2 + distance * scale - 0.5
    const along = s * density - 0.5
    const half = width * scale * 0.5
    const delta = along - last.along
    const steps =
      Math.abs(delta) < rows / 4
        ? Math.max(1, Math.ceil(Math.max(Math.abs(delta), Math.abs(across - last.across))))
        : 1
    for (let step = 1; step <= steps; step++) {
      const t = step / steps
      const column = step === steps ? across : last.across + (across - last.across) * t
      const row = Math.round(step === steps ? along : last.along + delta * t)
      const base = (row & (rows - 1)) * columns
      const end = Math.min(columns - 1, Math.ceil(column + half))
      for (let x = Math.max(0, Math.floor(column - half)); x <= end; x++) {
        const cover = THREE.MathUtils.clamp(half + 0.5 - Math.abs(column - x), 0, 1)
        const strength = Math.round(255 * cover * Math.min(1, pressure))
        this.pixels[base + x] = Math.max(this.pixels[base + x] ?? 0, strength)
      }
    }
    last.across = across
    last.along = along
  }
}
