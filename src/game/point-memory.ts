const slots = 8192
const bits = new Float64Array(1)
const words = new Uint32Array(bits.buffer)

function slotOf(s: number) {
  bits[0] = s
  const mixed = Math.imul(
    (words[0] as number) ^ Math.imul(words[1] as number, 0x9e3779b1),
    0x85ebca6b,
  )
  return (mixed ^ (mixed >>> 15)) & (slots - 1)
}

export class PointMemory {
  numbers = new Float64Array(0)
  private course = ''
  private places = new Float64Array(0)

  constructor(private width: number) {}

  find(s: number, course: string) {
    if (course !== this.course) {
      this.course = course
      this.places = new Float64Array(slots).fill(Number.NaN)
      this.numbers = new Float64Array(slots * this.width)
    }
    const slot = slotOf(s)
    return this.places[slot] === s ? slot * this.width : -1
  }

  place(at: number) {
    return this.places[at / this.width] as number
  }

  claim(s: number) {
    const slot = slotOf(s)
    this.places[slot] = s
    return slot * this.width
  }
}
