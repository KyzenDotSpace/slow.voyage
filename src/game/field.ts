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

export function fault(x: number, s: number, seed: number) {
  const i = Math.floor(x)
  const j = Math.floor(s)
  const u = smoothStep(x - i)
  const v = smoothStep(s - j)
  const a = latticeValue(i, j, seed) * (1 - u) + latticeValue(i + 1, j, seed) * u
  const b = latticeValue(i, j + 1, seed) * (1 - u) + latticeValue(i + 1, j + 1, seed) * u
  return a + (b - a) * v
}

export function drainage(x: number, s: number, seed: number) {
  const warp = fault(x / 265, s / 207, seed + 811)
  const u = (x * 0.83 - s * 0.56) / 312 + warp * 0.31
  const v = (s * 0.83 + x * 0.56) / 143 + warp * 0.52
  const spur = fault(u, v, seed + 3121)
  const tributary = fault(u * 2.15 + spur * 0.44, v * 2.73, seed + 736)
  const runnel = fault(u * 4.91, v * 5.37 + tributary * 0.21, seed + 165)
  const channel = Math.sqrt((spur + tributary * 0.23 + runnel * 0.04) ** 2 + 0.0064)
  const fork = Math.sqrt((tributary + runnel * 0.14) ** 2 + 0.0144)
  const split = 0.19 + fork * 0.64
  const cut = (channel + split - Math.sqrt((channel - split) ** 2 + 0.008)) * 0.5
  const shoulders = cut / Math.sqrt(0.32 + cut * cut)
  const branch = fault(
    (x - s * 0.41) / 64 + warp * 0.24,
    (s + x * 0.41) / 51 + spur * 0.22,
    seed + 9157,
  )
  const fan = fault(x / 38 + branch * 0.19, (s + x * 0.17) / 32 + warp * 0.31, seed + 571)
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

export type Wave = { value: number; derivative: number }

export function roadCurve(
  s: number,
  length: number,
  seed: number,
  into: Wave = { value: 0, derivative: 0 },
) {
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

export function roadHills(s: number, seed: number, into: Wave = { value: 0, derivative: 0 }) {
  let index = Math.floor(s / hillLayout.span - 0.5)
  let fromAt = hillAt(index, seed)
  let toAt: number
  if (s < fromAt) {
    toAt = fromAt
    index--
    fromAt = hillAt(index, seed)
  } else {
    toAt = hillAt(index + 1, seed)
    if (s >= toAt) {
      index++
      fromAt = toAt
      toAt = hillAt(index + 1, seed)
    }
  }
  const fromHeight = hillHeight(index, seed)
  const toHeight = hillHeight(index + 1, seed)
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
  if (leaving) {
    const beforeAt = hillAt(index - 1, seed)
    arriving = (fromHeight - hillHeight(index - 1, seed)) / (fromAt - beforeAt)
  } else {
    const afterAt = hillAt(index + 2, seed)
    departing = (hillHeight(index + 2, seed) - toHeight) / (afterAt - toAt)
  }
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
