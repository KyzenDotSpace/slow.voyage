import { BufferAttribute, BufferGeometry, type PlaneGeometry } from 'three'
import codes from './leaf-outlines.json'

export const outlineBins = 48
const steps = 255

export interface Outline {
  left: Float32Array
  right: Float32Array
}

const hex = (value: number) => value.toString(16).padStart(2, '0')

export function outlineCode(spans: readonly (readonly [number, number])[]) {
  return spans
    .map(([left, right]) =>
      left > right
        ? 'ff00'
        : hex(Math.floor(left * steps)) + hex(Math.min(steps, Math.ceil(right * steps))),
    )
    .join('')
}

export function outlineFrom(code: string): Outline {
  const left = new Float32Array(outlineBins)
  const right = new Float32Array(outlineBins)
  for (let bin = 0; bin < outlineBins; bin++) {
    left[bin] = Number.parseInt(code.slice(bin * 4, bin * 4 + 2), 16) / steps
    right[bin] = Number.parseInt(code.slice(bin * 4 + 2, bin * 4 + 4), 16) / steps
  }
  return { left, right }
}

let named: Map<string, string> | null = null

function pictureNames() {
  if (named) return named
  let urls: Record<string, string> = {}
  try {
    urls = import.meta.glob<string>(['../assets/trees/*.avif', '../assets/scenes/*/*.avif'], {
      query: '?url',
      import: 'default',
      eager: true,
    })
  } catch {}
  named = new Map(Object.entries(urls).map(([path, url]) => [url, path]))
  return named
}

export function pictureOutline(url: string | null | undefined) {
  if (!url) return null
  const path = pictureNames().get(url) ?? url
  const name = /assets\/((?:trees|scenes\/[^/]+)\/[^/.]+)\.avif/.exec(path)?.[1]
  const code = name && (codes as Record<string, string>)[name]
  return code ? outlineFrom(code) : null
}

type Order = readonly number[]

function orders(count: number): Order[] {
  const forward = Array.from({ length: count }, (_, row) => row)
  const odd = forward.filter((row) => row % 2)
  const even = forward.filter((row) => row % 2 === 0)
  return [forward, [...forward].reverse(), [...odd, ...even], [...even, ...odd]]
}

export function hugSide(limit: ArrayLike<number>, rows: readonly number[]) {
  const bins = limit.length
  const touching = rows.map((_, row) => {
    const reach: { below: boolean; share: number; most: number }[] = []
    for (const below of [true, false]) {
      const other = rows[below ? row - 1 : row + 1]
      const here = rows[row] ?? 0
      if (other === undefined || other === here) continue
      const from = Math.min(other, here)
      const to = Math.max(other, here)
      for (let bin = Math.floor(from * bins); bin < Math.min(bins, Math.ceil(to * bins)); bin++)
        for (const edge of [bin / bins, (bin + 1) / bins]) {
          const at = Math.min(to, Math.max(from, edge))
          reach.push({
            below,
            share: Math.abs((at - other) / (here - other)),
            most: limit[bin] ?? 0,
          })
        }
    }
    return reach
  })
  const safe = touching.map((reach) => reach.reduce((least, { most }) => Math.min(least, most), 1))
  let best = safe
  let top = Number.NEGATIVE_INFINITY
  for (const order of orders(rows.length)) {
    const sides = [...safe]
    for (let sweep = 0; sweep < 3; sweep++)
      for (const row of order) {
        let most = 1
        for (const { below, share, most: bound } of touching[row] ?? [])
          if (share > 1e-6)
            most = Math.min(
              most,
              (bound - (sides[below ? row - 1 : row + 1] ?? 0) * (1 - share)) / share,
            )
        sides[row] = Math.max(sides[row] ?? 0, most)
      }
    let area = 0
    for (let row = 1; row < rows.length; row++)
      area +=
        ((sides[row] ?? 0) + (sides[row - 1] ?? 0)) * ((rows[row] ?? 0) - (rows[row - 1] ?? 0))
    if (area > top) {
      top = area
      best = sides
    }
  }
  return best
}

export function hugRows(outline: Outline, rows: readonly number[]) {
  const left = hugSide(outline.left, rows)
  const right = hugSide(
    outline.right.map((value) => 1 - value),
    rows,
  )
  return rows.map((_, row) => {
    const from = left[row] ?? 0
    const to = 1 - (right[row] ?? 0)
    return from <= to ? ([from, to] as const) : ([(from + to) / 2, (from + to) / 2] as const)
  })
}

export const hugLayout = {
  rows: 7,
  tiles: 8,
  far: 8,
  shrub: 16,
  lines: 600,
  blur: 2.6,
  slack: 0.022,
  climb: 0.65 / 0.68,
  wood: 0.41,
  woodFrom: 160,
  grain: { fine: 1 / 3500, coarse: 1 / 192, near: 1 / 900, wide: 90 },
} as const

export const hugTable = () => new Float32Array(hugLayout.tiles * hugLayout.rows * 4)

const whole = [0, 1] as const

export function hugTree(
  table: Float32Array,
  tile: number,
  outline: Outline | null,
  heights: readonly number[],
  kept: readonly number[],
) {
  const last = heights.length - 1
  const full = outline ? hugRows(outline, heights) : null
  const chosen = kept.map((row) => heights[row] ?? 0)
  const far = outline ? hugRows(outline, chosen) : null
  for (let row = 0; row <= last; row++) {
    const near = full?.[row] ?? whole
    const seat = Math.max(0, kept.indexOf(row))
    const wide = far?.[seat] ?? whole
    table.set([...near, ...wide], (tile * hugLayout.rows + row) * 4)
  }
}

export function hugShrub(table: Float32Array, tile: number, outline: Outline | null, from: number) {
  let low = from
  let high = 1
  if (outline) {
    const filled = [...outline.left.keys()].filter(
      (bin) =>
        (bin + 1) / outlineBins > from && (outline.left[bin] ?? 1) <= (outline.right[bin] ?? 0),
    )
    low = Math.max(from, (filled[0] ?? 0) / outlineBins)
    high = Math.max(low + 1 / outlineBins, ((filled.at(-1) ?? outlineBins - 1) + 1) / outlineBins)
  }
  const rows = outline ? hugRows(outline, [low, high]) : [whole, whole]
  for (const [row, height] of [low, high].entries())
    table.set([...(rows[row] ?? whole), height, 0], ((tile + 4) * hugLayout.rows + row) * 4)
}

export const leafHem = {
  span: 0.5,
  deep: 0.075,
  high: 0.075,
  strand: [0.012, 0.034],
  clump: [2, 5],
} as const

export function hangsLow(outline: Outline | null, cut: number) {
  if (!outline) return false
  const bin = Math.floor(cut * outlineBins)
  return (outline.right[bin] ?? 0) - (outline.left[bin] ?? 0) >= leafHem.span
}

export function hemLine(rng: () => number, cut: number) {
  const { deep, high, strand, clump } = leafHem
  const line: { side: number; notch: number; middle: number; tip: number }[] = []
  let side = 0
  let left = 0
  let sway = 0
  while (side < 1) {
    if (left-- <= 0) {
      left = clump[0] + Math.floor(rng() * (clump[1] - clump[0] + 1))
      sway = rng()
    }
    const from = side
    side = Math.min(1, side + strand[0] + rng() ** 2 * (strand[1] - strand[0]))
    const tip = cut + high * 0.6 - (deep + high * 0.6) * (sway * 0.65 + rng() * 0.35)
    line.push({
      side,
      notch: tip + (cut + high - tip) * (0.25 + rng() * 0.6),
      middle: from + (side - from) * (0.2 + rng() * 0.6),
      tip,
    })
  }
  return line
}

export function hangLeaves(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  size: number,
  line: ReturnType<typeof hemLine>,
) {
  const at = (height: number) => top + size * (1 - height)
  context.save()
  context.globalCompositeOperation = 'destination-out'
  context.beginPath()
  context.moveTo(left, top + size)
  let from = 0
  let notch = line.at(-1)?.notch ?? 0
  context.lineTo(left, at(notch))
  for (const strand of line) {
    context.quadraticCurveTo(
      left + from * size,
      at((notch + strand.tip) / 2),
      left + strand.middle * size,
      at(strand.tip),
    )
    context.quadraticCurveTo(
      left + strand.side * size,
      at((strand.notch + strand.tip) / 2),
      left + strand.side * size,
      at(strand.notch),
    )
    from = strand.side
    notch = strand.notch
  }
  context.lineTo(left + size, top + size)
  context.closePath()
  context.fill()
  context.restore()
}

const real = (value: number) => value.toFixed(5)

export const hugHead = `uniform vec4 leafHug[${hugLayout.tiles * hugLayout.rows}];
uniform float leafGrain;
attribute vec4 leafSpan;
vec3 leafAt;
vec2 hugLeaf(float stand) {
  leafAt = position;
  if (leafSpan.w < 0.5) return vec2(0.0);
  int tile = int(kind + atlasShift.x * 2.0 + atlasShift.y * 6.0 + 0.5);
  int row = int(leafSpan.w - 0.5);
  bool low = row >= ${hugLayout.shrub};
  bool thin = !low && row >= ${hugLayout.far};
  row -= low ? ${hugLayout.shrub} : thin ? ${hugLayout.far} : 0;
  vec4 hug = leafHug[(low ? tile + 4 : tile) * ${hugLayout.rows} + row];
  vec2 corner = vec2(uv.x * 2.0 - mod(kind, 2.0), uv.y * 3.0 - floor(kind * 0.5 + 0.01));
  vec2 sides = thin ? hug.zw : hug.xy;
  float rise = low ? hug.z - corner.y : 0.0;
#ifdef USE_INSTANCING
  float away = length((modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz);
  float across = 2.0 / projectionMatrix[0][0];
  float texel = projectionMatrix[2][3] < -0.5 ? away * 2.0 / (projectionMatrix[1][1] * ${hugLayout.lines.toFixed(1)}) : across * (across > ${hugLayout.grain.wide.toFixed(1)} ? leafGrain : ${real(hugLayout.grain.near)});
  float loose = max(0.0, texel * ${hugLayout.blur.toFixed(1)} / (min(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) * length(leafSpan.xyz)) - ${real(hugLayout.slack)});
  if (stand > 0.5 && away > ${hugLayout.woodFrom.toFixed(1)} && (tile < 2 || tile == 5) && row < 4) sides = vec2(min(sides.x, ${real(0.5 - hugLayout.wood)}), max(sides.y, ${real(0.5 + hugLayout.wood)}));
  sides = clamp(sides + vec2(-loose, loose), 0.0, 1.0);
  if (low) rise = clamp(hug.z + (corner.y > 0.5 ? loose : -loose), 0.0, 1.0) - corner.y;
#endif
  float slide = (corner.x > 0.5 ? sides.y : sides.x) - corner.x;
  leafAt += leafSpan.xyz * slide + cross(normal, leafSpan.xyz) * (rise * ${real(hugLayout.climb)});
  return vec2(slide * 0.5, rise / 3.0);
}`

export function spanLeaf(plane: PlaneGeometry, shrub: boolean) {
  const position = plane.getAttribute('position')
  const uv = plane.getAttribute('uv')
  const turned = Math.sign(uv.getX(1) - uv.getX(0))
  const along = [position.getX(1), position.getY(1), position.getZ(1)].map(
    (value, axis) => (value - position.getComponent(0, axis)) * turned,
  )
  const rows = position.count / 2 - 1
  const spans = new Float32Array(position.count * 4)
  for (let vertex = 0; vertex < position.count; vertex++) {
    const row = rows - Math.floor(vertex / 2)
    spans.set([...along, row + 1 + (shrub ? hugLayout.shrub : 0)], vertex * 4)
  }
  plane.setAttribute('leafSpan', new BufferAttribute(spans, 4))
}

export function noSpan(plane: BufferGeometry) {
  if (!plane.getAttribute('leafSpan'))
    plane.setAttribute(
      'leafSpan',
      new BufferAttribute(new Float32Array(plane.getAttribute('position').count * 4), 4),
    )
}

export function thinSpans(geometry: BufferGeometry) {
  const spans = geometry.getAttribute('leafSpan').clone()
  for (let vertex = 0; vertex < spans.count; vertex++)
    if (spans.getW(vertex) > 0) spans.setW(vertex, spans.getW(vertex) + hugLayout.far)
  geometry.setAttribute('leafSpan', spans)
}

export function rimCard(size: number, rim: number) {
  const reach = rim / Math.cos(Math.PI / 6)
  const corners = Array.from({ length: 6 }, (_, corner) => {
    const turn = (corner * Math.PI) / 3
    return [Math.cos(turn) * reach, Math.sin(turn) * reach] as const
  })
  const card = new BufferGeometry()
  const fill = (width: number, values: number[]) =>
    new BufferAttribute(new Float32Array(values), width)
  card.setAttribute(
    'position',
    fill(
      3,
      corners.flatMap(([x, y]) => [(x * size) / 2, (y * size) / 2, 0]),
    ),
  )
  card.setAttribute(
    'normal',
    fill(
      3,
      corners.flatMap(() => [0, 0, 1]),
    ),
  )
  card.setAttribute(
    'uv',
    fill(
      2,
      corners.flatMap(([x, y]) => [0.5 + x / 2, 0.5 + y / 2]),
    ),
  )
  card.setAttribute('cluster', fill(2, corners.flat()))
  card.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5])
  return card
}
