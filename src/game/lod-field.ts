import {
  chooseShown,
  type GridLayout,
  nodeDistance,
  nodeKey,
  nodeSize,
  type OpenNode,
  parentNode,
  selectNodes,
  splitKeys,
} from './open-grid'

interface Tile<T> {
  node: OpenNode
  item: T
  idle: number
  amount: number
}

interface Build<T> {
  node: OpenNode
  steps: Generator<undefined, T, undefined>
}

export const lodBias = { behind: 2.5 }

export const lodFade = { seconds: 0.4 }

export const lodLead = { seconds: 6, least: 60, most: 420 }

export const lodView = { arrival: 1500, departure: 150 }

export const lodGuard = { reach: 96, under: 32, budget: 2 }

export function buildLead(speed: number) {
  if (speed <= 0) return 0
  return Math.min(lodLead.most, Math.max(lodLead.least, speed * lodLead.seconds))
}

export function fadeToward(amount: number, shown: boolean, step: number) {
  if (shown) return amount < 0 ? Math.min(1, -amount + step) : Math.min(1, amount + step)
  if (amount === 0) return 0
  const left = Math.abs(amount) - step
  return left <= 0 ? 0 : -left
}

export function buildUrgency(node: OpenNode, x: number, s: number, leaf: number) {
  const size = nodeSize(node.level, leaf)
  const passed = (node.row + 1) * size <= s ? lodBias.behind : 1
  return (nodeDistance(node, x, s, leaf) / size) * passed + node.level * 0.01
}

export class LodField<T> {
  private tiles = new Map<string, Tile<T>>()
  private nodes = new Map<string, OpenNode>()
  private shown = new Set<string>()
  private builds = new Map<string, Build<T>>()
  private queue: OpenNode[] = []
  private urgent = 0
  private covers: string[] = []
  private split = new Set<string>()
  private securing = new Set<string>()
  private lastFrame = Number.NaN
  linger = 90
  rear = 1
  guard = 0
  fade: number = lodFade.seconds
  clock = () => performance.now() / 1000

  constructor(
    public layout: GridLayout,
    private make: (node: OpenNode) => Generator<undefined, T, undefined>,
    private show: (item: T, amount: number) => void,
    private drop: (item: T) => void,
  ) {}

  get pending() {
    return this.urgent
  }

  get covering() {
    return this.covers.some((key) => !this.tiles.has(key))
  }

  get waiting() {
    return this.queue.slice(0, this.urgent).some((node) => !this.tiles.has(nodeKey(node)))
  }

  get held() {
    return this.tiles.size
  }

  prime(x: number, s: number, floor: number, deadline: number) {
    if (!this.queue.length) {
      this.queue = selectNodes(x, s, this.layout, floor, this.rear)
      this.urgent = this.queue.length
    }
    return this.work(deadline)
  }

  get fading() {
    for (const tile of this.tiles.values()) if (tile.amount !== 0 && tile.amount !== 1) return true
    return false
  }

  update(
    x: number,
    s: number,
    floor = Number.NEGATIVE_INFINITY,
    ahead: { x: number; s: number; reach: number } | null = null,
  ) {
    const now = this.clock()
    const elapsed = Number.isFinite(this.lastFrame) ? Math.max(0, now - this.lastFrame) : 0
    this.lastFrame = now
    const step = this.fade > 0 ? elapsed / this.fade : 1
    const wanted = selectNodes(x, s, this.layout, floor, this.rear, this.split)
    this.split = splitKeys(wanted, this.layout.levels)
    if (this.guard > 0) this.secure(wanted, x, s, performance.now() + lodGuard.budget)
    const { show, build, cover } = chooseShown(wanted, this.nodes, this.shown, this.layout.levels)
    const wantedKeys = new Set(wanted.map(nodeKey))
    const early = ahead
      ? selectNodes(ahead.x, ahead.s, this.layout, floor, this.rear).filter(
          (node) =>
            !wantedKeys.has(nodeKey(node)) &&
            nodeDistance(node, ahead.x, ahead.s, this.layout.leaf) < ahead.reach,
        )
      : []
    const earlyKeys = new Set(early.map(nodeKey))
    this.covers = cover.map(nodeKey)
    const coverKeys = new Set(this.covers)
    for (const [key, tile] of this.tiles) {
      const shown = show.has(key)
      const close = this.guard > 0 && nodeDistance(tile.node, x, s, this.layout.leaf) <= this.guard
      const amount = close ? (shown ? 1 : 0) : fadeToward(tile.amount, shown, step)
      if (amount !== tile.amount || amount !== 0) this.show(tile.item, amount)
      tile.amount = amount
      if (shown || amount !== 0 || wantedKeys.has(key) || earlyKeys.has(key)) tile.idle = 0
      else if (++tile.idle > this.linger) this.remove(key, tile)
    }
    for (const [key, build] of this.builds) {
      if (wantedKeys.has(key) || coverKeys.has(key) || earlyKeys.has(key)) continue
      if (
        this.securing.has(key) &&
        nodeDistance(build.node, x, s, this.layout.leaf) <= this.guard * 2
      )
        continue
      this.builds.delete(key)
      this.securing.delete(key)
    }
    this.shown = show
    const leaf = this.layout.leaf
    const nearest = (a: OpenNode, b: OpenNode) =>
      nodeDistance(a, x, s, leaf) - nodeDistance(b, x, s, leaf)
    const needed = [
      ...cover.sort(nearest),
      ...build
        .filter((node) => !coverKeys.has(nodeKey(node)))
        .sort((a, b) => buildUrgency(a, x, s, leaf) - buildUrgency(b, x, s, leaf)),
    ]
    this.urgent = needed.length
    this.queue = [
      ...needed,
      ...early
        .filter((node) => !this.tiles.has(nodeKey(node)))
        .sort((a, b) => buildUrgency(a, x, s, leaf) - buildUrgency(b, x, s, leaf)),
    ]
  }

  work(deadline: number) {
    for (const node of this.queue) {
      const key = nodeKey(node)
      if (this.tiles.has(key)) continue
      let build = this.builds.get(key)
      if (!build) {
        build = { node, steps: this.make(node) }
        this.builds.set(key, build)
      }
      for (;;) {
        const step = build.steps.next()
        if (step.done) {
          this.settle(key, node, step.value)
          break
        }
        if (performance.now() >= deadline) return false
      }
      if (performance.now() >= deadline) return false
    }
    return true
  }

  private settle(key: string, node: OpenNode, item: T) {
    this.tiles.set(key, { node, item, idle: 0, amount: 0 })
    this.nodes.set(key, node)
    this.builds.delete(key)
    this.securing.delete(key)
    this.show(item, 0)
  }

  private finish(node: OpenNode, deadline: number) {
    const key = nodeKey(node)
    if (this.tiles.has(key)) return true
    let build = this.builds.get(key)
    if (!build) {
      build = { node, steps: this.make(node) }
      this.builds.set(key, build)
    }
    this.securing.add(key)
    for (;;) {
      const step = build.steps.next()
      if (step.done) {
        this.settle(key, node, step.value)
        return true
      }
      if (performance.now() >= deadline) return false
    }
  }

  private secure(wanted: readonly OpenNode[], x: number, s: number, deadline: number) {
    const { leaf, levels } = this.layout
    const near = (node: OpenNode) => nodeDistance(node, x, s, leaf) <= this.guard
    const under = Math.min(lodGuard.under, this.guard)
    let spent = false
    const settle = (node: OpenNode, standIn: OpenNode | null) => {
      if (nodeDistance(standIn ?? node, x, s, leaf) <= under)
        this.finish(node, Number.POSITIVE_INFINITY)
      else if (!spent && !this.finish(node, deadline)) spent = true
    }
    for (const node of wanted) {
      if (this.tiles.has(nodeKey(node))) continue
      if (near(node)) {
        let standIn: OpenNode | null = null
        for (
          let ancestor = parentNode(node);
          ancestor.level < levels && !standIn;
          ancestor = parentNode(ancestor)
        )
          if (this.tiles.has(nodeKey(ancestor))) standIn = ancestor
        settle(node, standIn)
        continue
      }
      let clear = node
      for (
        let ancestor = parentNode(node);
        ancestor.level < levels;
        ancestor = parentNode(ancestor)
      ) {
        if (this.tiles.has(nodeKey(ancestor))) {
          if (near(ancestor)) settle(clear, ancestor)
          break
        }
        if (!near(ancestor)) clear = ancestor
      }
    }
  }

  *visible(level?: number) {
    for (const key of this.shown) {
      const tile = this.tiles.get(key)
      if (tile && (level === undefined || tile.node.level === level)) yield tile
    }
  }

  at(x: number, s: number, level = 0) {
    const size = nodeSize(level, this.layout.leaf)
    const key = nodeKey({ level, column: Math.floor(x / size), row: Math.floor(s / size) })
    return this.shown.has(key) ? (this.tiles.get(key)?.item ?? null) : null
  }

  private remove(key: string, tile: Tile<T>) {
    this.drop(tile.item)
    this.tiles.delete(key)
    this.nodes.delete(key)
  }

  clear() {
    for (const [key, tile] of this.tiles) this.remove(key, tile)
    this.split.clear()
    this.lastFrame = Number.NaN
    this.builds.clear()
    this.securing.clear()
    this.shown.clear()
    this.queue = []
    this.urgent = 0
    this.covers = []
  }
}
