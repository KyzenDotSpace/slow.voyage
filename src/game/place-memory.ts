const slots = 1 << 16
const bits = new Float64Array(2)
const words = new Uint32Array(bits.buffer)

function slotOf(x: number, s: number) {
  bits[0] = x
  bits[1] = s
  let mixed = Math.imul(
    (words[0] as number) ^ Math.imul(words[1] as number, 0x9e3779b1),
    0x85ebca6b,
  )
  mixed = Math.imul(
    mixed ^ (mixed >>> 15) ^ (words[2] as number) ^ Math.imul(words[3] as number, 0xc2b2ae35),
    0x27d4eb2f,
  )
  return (mixed ^ (mixed >>> 16)) & (slots - 1)
}

export class PlaceMemory {
  private course = ''
  private places = new Float64Array(0)
  private values = new Float64Array(0)

  find(x: number, s: number, course: string) {
    if (course !== this.course) {
      this.course = course
      this.places = new Float64Array(slots * 2).fill(Number.NaN)
      this.values = new Float64Array(slots)
    }
    const slot = slotOf(x, s)
    return this.places[slot * 2] === x && this.places[slot * 2 + 1] === s
      ? (this.values[slot] as number)
      : Number.NaN
  }

  keep(x: number, s: number, value: number) {
    const slot = slotOf(x, s)
    this.places[slot * 2] = x
    this.places[slot * 2 + 1] = s
    this.values[slot] = value
  }
}
