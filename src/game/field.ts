export function latticeValue(x: number, s: number, seed: number) {
  let value = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(s, 0x85ebca77)
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad)
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
  return ((value ^ (value >>> 15)) >>> 0) / 2147483648 - 1
}

export const fieldGrain = { along: 12000, across: 3000 } as const

export function alongSpan(spacing: number) {
  return fieldGrain.along / Math.max(1, Math.round(fieldGrain.along / spacing))
}

export function acrossSpan(spacing: number) {
  return fieldGrain.across / Math.max(1, Math.round(fieldGrain.across / spacing))
}

export function smoothStep(value: number) {
  return value * value * value * (value * (value * 6 - 15) + 10)
}

const spot = new Float64Array(3)

function faultAtSpot(seed: number) {
  const x = spot[0] as number
  const s = spot[1] as number
  const i = Math.floor(x)
  const j = Math.floor(s)
  const u = smoothStep(x - i)
  const v = smoothStep(s - j)
  const a = latticeValue(i, j, seed) * (1 - u) + latticeValue(i + 1, j, seed) * u
  const b = latticeValue(i, j + 1, seed) * (1 - u) + latticeValue(i + 1, j + 1, seed) * u
  spot[2] = a + (b - a) * v
}

export function fault(x: number, s: number, seed: number) {
  spot[0] = x
  spot[1] = s
  faultAtSpot(seed)
  return spot[2] as number
}

export function drainage(x: number, s: number, seed: number) {
  spot[0] = x / 265
  spot[1] = s / 207
  faultAtSpot(seed + 811)
  const warp = spot[2] as number
  const u = (x * 0.83 - s * 0.56) / 312 + warp * 0.31
  const v = (s * 0.83 + x * 0.56) / 143 + warp * 0.52
  spot[0] = u
  spot[1] = v
  faultAtSpot(seed + 3121)
  const spur = spot[2] as number
  spot[0] = u * 2.15 + spur * 0.44
  spot[1] = v * 2.73
  faultAtSpot(seed + 736)
  const tributary = spot[2] as number
  spot[0] = u * 4.91
  spot[1] = v * 5.37 + tributary * 0.21
  faultAtSpot(seed + 165)
  const runnel = spot[2] as number
  const channel = Math.sqrt((spur + tributary * 0.23 + runnel * 0.04) ** 2 + 0.0064)
  const fork = Math.sqrt((tributary + runnel * 0.14) ** 2 + 0.0144)
  const split = 0.19 + fork * 0.64
  const cut = (channel + split - Math.sqrt((channel - split) ** 2 + 0.008)) * 0.5
  const shoulders = cut / Math.sqrt(0.32 + cut * cut)
  spot[0] = (x - s * 0.41) / 64 + warp * 0.24
  spot[1] = (s + x * 0.41) / 51 + spur * 0.22
  faultAtSpot(seed + 9157)
  const branch = spot[2] as number
  spot[0] = x / 38 + branch * 0.19
  spot[1] = (s + x * 0.17) / 32 + warp * 0.31
  faultAtSpot(seed + 571)
  const fan = spot[2] as number
  const ravine = 1 / (1 + 8 * (branch + fan * 0.19) ** 2)
  const rib = (0.4 + 0.6 * shoulders) * (0.046 * fan + 0.11 * (0.4 - ravine))
  return shoulders * 0.67 + fork * 0.2 + runnel * 0.072 + 0.04 + rib
}

export function terrainField(x: number, s: number, seed: number) {
  let height = 0
  for (let layer = 0; layer < terrainScales.length; layer++) {
    const scale = terrainScales[layer] ?? 1000
    const u = x / scale - 0.5,
      v = s / scale - 0.5
    const column = Math.floor(u),
      row = Math.floor(v)
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const dx = u - column - i,
          ds = v - row - j
        const radiusSquared = dx * dx + ds * ds
        if (radiusSquared >= 1) continue
        const control = latticeValue(column + i, row + j, seed + layer * 977)
        const shaped = control * Math.abs(control) * (1 - Math.abs(control)) * 4
        height += shaped * (1 - smoothStep(radiusSquared)) * 160 * (scale / 1000)
      }
    }
  }
  return height
}

export class Wave {
  value = 0
  derivative = 0
}

export function roadCurve(s: number, length: number, seed: number, into: Wave = new Wave()) {
  const span = alongSpan(length)
  const coordinate = s / span
  const cell = Math.floor(coordinate)
  const t = coordinate - cell
  const start = latticeValue(cell, 0, seed),
    end = latticeValue(cell + 1, 0, seed)
  into.value = start + (end - start) * smoothStep(t)
  into.derivative = ((end - start) * 30 * t * t * (t - 1) * (t - 1)) / span
  return into
}

export function roadWave(s: number, length: number, seed: number) {
  const coordinate = s / alongSpan(length)
  const cell = Math.floor(coordinate)
  const start = latticeValue(cell, 0, seed)
  return start + (latticeValue(cell + 1, 0, seed) - start) * smoothStep(coordinate - cell)
}
const terrainScales = [1000, 250, 125] as const

export const hillLayout = { span: 600, wander: 0.15, shallow: 0.25, round: 200 } as const
export const hillGrade = 2 / (hillLayout.span * (1 - 2 * hillLayout.wander))
export const swellLayout = { span: 4000 } as const
export const swellGrade = (2 * 1.875) / swellLayout.span

function hillAt(index: number, seed: number) {
  return (index + 0.5 + latticeValue(index, 1, seed) * hillLayout.wander) * hillLayout.span
}

function hillHeight(index: number, seed: number) {
  const lift = index % 2 === 0 ? -1 : 1
  return lift * (1 - hillLayout.shallow * (latticeValue(index, 2, seed) * 0.5 + 0.5))
}

const hillSlots = 64
const hillIndex = new Float64Array(hillSlots).fill(Number.NaN)
const hillSeed = new Float64Array(hillSlots)
const hillPlace = new Float64Array(hillSlots)
const hillLift = new Float64Array(hillSlots)

function hillSlot(index: number, seed: number) {
  const slot = (index + Math.imul(seed, 7)) & (hillSlots - 1)
  if (hillIndex[slot] !== index || hillSeed[slot] !== seed) {
    hillIndex[slot] = index
    hillSeed[slot] = seed
    hillPlace[slot] = hillAt(index, seed)
    hillLift[slot] = hillHeight(index, seed)
  }
  return slot
}

export function roadHills(s: number, seed: number, into: Wave = new Wave()) {
  let index = Math.floor(s / hillLayout.span - 0.5)
  if (s < (hillPlace[hillSlot(index, seed)] as number)) index--
  else if (s >= (hillPlace[hillSlot(index + 1, seed)] as number)) index++
  const from = hillSlot(index, seed)
  const fromAt = hillPlace[from] as number
  const fromHeight = hillLift[from] as number
  const to = hillSlot(index + 1, seed)
  const toAt = hillPlace[to] as number
  const toHeight = hillLift[to] as number
  const climb = (toHeight - fromHeight) / (toAt - fromAt)
  const half = hillLayout.round / 2
  const leaving = s - fromAt < half
  if (!leaving && toAt - s >= half) {
    into.value = fromHeight + climb * (s - fromAt)
    into.derivative = climb
    return into
  }
  let arriving = climb
  let departing = climb
  const beyond = hillSlot(leaving ? index - 1 : index + 2, seed)
  const beyondAt = hillPlace[beyond] as number
  const beyondHeight = hillLift[beyond] as number
  if (leaving) arriving = (fromHeight - beyondHeight) / (fromAt - beyondAt)
  else departing = (beyondHeight - toHeight) / (beyondAt - toAt)
  const nodeAt = leaving ? fromAt : toAt
  const nodeHeight = leaving ? fromHeight : toHeight
  const offset = s - nodeAt
  const bend = (departing - arriving) / hillLayout.round
  into.value =
    nodeHeight +
    ((arriving + departing) / 2) * offset +
    (bend / 2) * (offset * offset + half * half)
  into.derivative = (arriving + departing) / 2 + bend * offset
  return into
}
