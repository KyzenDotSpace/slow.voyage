import type { Slope } from './ground-grid'
import { reachOf } from './reach'

export interface GridLayout {
  leaf: number
  levels: number
  detail: number
  reach: number
}

export const openLayout = {
  cells: 32,
  leaf: 64,
  levels: 5,
  detail: 1.2,
  reach: 3200,
  overlap: 0.5,
  skirt: 100,
} as const

export const lightOpenLayout: GridLayout = { ...openLayout, detail: 1, reach: 1700 }

export const easyOpenLayout: GridLayout = { ...openLayout, detail: 1, reach: 1300 }

export function fogHiding(reach: number) {
  return 2 / reach
}

export interface OpenNode {
  level: number
  column: number
  row: number
}

export function nodeSize(level: number, leaf: number = openLayout.leaf) {
  return leaf * (1 << level)
}

export class GridNode implements OpenNode {
  readonly key: string
  private below: GridNode[] | null = null
  private over: GridNode | null

  constructor(
    readonly level: number,
    readonly column: number,
    readonly row: number,
    parent: GridNode | null = null,
  ) {
    this.key = `${level}/${column}/${row}`
    this.over = parent
  }

  get parent() {
    this.over ??= new GridNode(
      this.level + 1,
      Math.floor(this.column / 2),
      Math.floor(this.row / 2),
    )
    return this.over
  }

  get children() {
    if (!this.below) {
      const { column, row } = this
      const level = this.level - 1
      this.below = [
        new GridNode(level, column * 2, row * 2, this),
        new GridNode(level, column * 2 + 1, row * 2, this),
        new GridNode(level, column * 2, row * 2 + 1, this),
        new GridNode(level, column * 2 + 1, row * 2 + 1, this),
      ]
    }
    return this.below
  }
}

export class GridMemory {
  static readonly most = 64
  private tops: GridNode[] = []
  private oldest = 0

  top(level: number, column: number, row: number) {
    for (const node of this.tops)
      if (node.column === column && node.row === row && node.level === level) return node
    const node = new GridNode(level, column, row)
    this.tops[this.oldest] = node
    this.oldest = (this.oldest + 1) % GridMemory.most
    return node
  }

  get held() {
    return this.tops.length
  }

  clear() {
    this.tops.length = 0
    this.oldest = 0
  }
}

export function nodeKey(node: OpenNode) {
  if (node instanceof GridNode) return node.key
  return `${node.level}/${node.column}/${node.row}`
}

export function cellKey(column: number, row: number) {
  return (Math.imul(column, 65536) + row) | 0
}

export function nodeDistance(node: OpenNode, x: number, s: number, leaf: number = openLayout.leaf) {
  const size = nodeSize(node.level, leaf)
  const left = node.column * size
  const near = node.row * size
  const dx = Math.max(left - x, 0, x - left - size)
  const ds = Math.max(near - s, 0, s - near - size)
  return reachOf(dx, ds)
}

export function parentNode(node: OpenNode): OpenNode {
  if (node instanceof GridNode) return node.parent
  return {
    level: node.level + 1,
    column: Math.floor(node.column / 2),
    row: Math.floor(node.row / 2),
  }
}

export function nodeContains(outer: OpenNode, inner: OpenNode) {
  if (inner.level >= outer.level) return false
  const shift = 1 << (outer.level - inner.level)
  return (
    Math.floor(inner.column / shift) === outer.column && Math.floor(inner.row / shift) === outer.row
  )
}

export const splitHold = 1.25

export function splitKeys(nodes: readonly OpenNode[], levels: number) {
  const keys = new Set<string>()
  for (const node of nodes) {
    let ancestor = node
    while (ancestor.level < levels - 1) {
      ancestor = parentNode(ancestor)
      const key = nodeKey(ancestor)
      if (keys.has(key)) break
      keys.add(key)
    }
  }
  return keys
}

const nowhere: ReadonlySet<string> = new Set()

class NodeChoice {
  x = 0
  s = 0
  floor = 0
  rear = 1
  layout: GridLayout = openLayout
  split = nowhere
  chosen: OpenNode[] = []

  visit(node: GridNode) {
    const { leaf, detail, reach } = this.layout
    const span = nodeSize(node.level, leaf)
    if ((node.row + 1) * span <= this.floor) return
    const distance = nodeDistance(node, this.x, this.s, leaf)
    if (distance > reach) return
    const passed = (node.row + 1) * span <= this.s - leaf
    const hold = this.split.has(node.key) ? splitHold : 1
    if (node.level === 0 || distance * (passed ? this.rear : 1) >= span * detail * hold) {
      this.chosen.push(node)
      return
    }
    const children = node.children
    for (let child = 0; child < 4; child++) this.visit(children[child] as GridNode)
  }
}

const choice = new NodeChoice()

export function selectNodes(
  x: number,
  s: number,
  layout: GridLayout = openLayout,
  floor = Number.NEGATIVE_INFINITY,
  rear = 1,
  split: ReadonlySet<string> = nowhere,
  memory = new GridMemory(),
  chosen: OpenNode[] = [],
) {
  const { leaf, levels, reach } = layout
  const top = levels - 1
  const size = nodeSize(top, leaf)
  chosen.length = 0
  choice.x = x
  choice.s = s
  choice.floor = floor
  choice.rear = rear
  choice.layout = layout
  choice.split = split
  choice.chosen = chosen
  const nearest = Math.floor(Math.max(s - reach, floor) / size)
  const last = Math.floor((s + reach) / size)
  const lastColumn = Math.floor((x + reach) / size)
  for (let row = nearest; row <= last; row++)
    for (let column = Math.floor((x - reach) / size); column <= lastColumn; column++)
      choice.visit(memory.top(top, column, row))
  return chosen
}

interface HeightField {
  height(x: number, s: number): number
}

export function openSurface(field: HeightField, x: number, s: number): Slope
export function openSurface<T extends Slope>(field: HeightField, x: number, s: number, into: T): T
export function openSurface(
  field: HeightField,
  x: number,
  s: number,
  into: Slope = { height: 0, slopeX: 0, slopeS: 0 },
) {
  const step = openLayout.leaf / openLayout.cells
  const column = Math.floor(x / step)
  const row = Math.floor(s / step)
  const x0 = column * step
  const s0 = row * step
  const u = (x - x0) / step
  const v = (s - s0) / step
  const hB = Math.fround(field.height(x0 + step, s0))
  const hC = Math.fround(field.height(x0, s0 + step))
  if (u + v <= 1) {
    const hA = Math.fround(field.height(x0, s0))
    into.height = hA + (hB - hA) * u + (hC - hA) * v
    into.slopeX = (hB - hA) / step
    into.slopeS = (hC - hA) / step
    return into
  }
  const hD = Math.fround(field.height(x0 + step, s0 + step))
  into.height = hD + (hC - hD) * (1 - u) + (hB - hD) * (1 - v)
  into.slopeX = (hD - hC) / step
  into.slopeS = (hD - hB) / step
  return into
}

export interface Showing {
  show: Set<string>
  build: OpenNode[]
  cover: OpenNode[]
}

function topAncestor(node: OpenNode, levels: number) {
  let top = node
  while (top.level < levels - 1) top = parentNode(top)
  return top
}

export function chooseShown(
  wanted: OpenNode[],
  built: Map<string, OpenNode>,
  shown: Set<string>,
  levels: number = openLayout.levels,
): Showing {
  const show = new Set<string>()
  const build: OpenNode[] = []
  const cover = new Map<string, OpenNode>()
  const holding: OpenNode[] = []
  for (const node of wanted) {
    const key = nodeKey(node)
    if (built.has(key)) {
      show.add(key)
      continue
    }
    build.push(node)
    const inside: string[] = []
    let area = 0
    for (const candidate of shown) {
      const inner = built.get(candidate)
      if (inner && nodeContains(node, inner)) {
        inside.push(candidate)
        area += 4 ** (inner.level - node.level)
      }
    }
    if (area >= 1) {
      for (const candidate of inside) show.add(candidate)
      continue
    }
    let ancestor = parentNode(node)
    let held = false
    while (ancestor.level < levels) {
      if (built.has(nodeKey(ancestor))) {
        show.add(nodeKey(ancestor))
        holding.push(ancestor)
        held = true
        break
      }
      ancestor = parentNode(ancestor)
    }
    if (held) continue
    for (const candidate of inside) show.add(candidate)
    const top = topAncestor(node, levels)
    cover.set(nodeKey(top), top)
  }
  if (holding.length)
    for (const key of [...show]) {
      const node = built.get(key)
      if (node && holding.some((outer) => nodeContains(outer, node))) show.delete(key)
    }
  return { show, build, cover: [...cover.values()] }
}
