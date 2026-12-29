import {
  chooseShown,
  type GridLayout,
  GridMemory,
  nodeContains,
  nodeDistance,
  nodeKey,
  nodeSize,
  type OpenNode,
  parentNode,
  type Showing,
  selectNodes,
  splitKeys,
} from './open-grid'

interface Tile<T> {
  node: OpenNode
  item: T
  idle: number
  amount: number
  far: boolean
}

interface Build<T> {
  node: OpenNode
  steps: Generator<undefined, T, undefined>
}

export const lodBias = { behind: 2.5 }

export const lodFade = {
  seconds: 0.4,
  farSeconds: 2.4,
  lightSeconds: 4,
  farFrom: 300,
  farRoom: 160,
}

export const lodLead = { seconds: 6, least: 60, most: 420 }

export const lodView = { arrival: 1500, departure: 150 }

export const lodGuard = { reach: 96, under: 32, budget: 2 }

export function buildLead(speed: number) {
  if (speed <= 0) return 0
  return Math.min(lodLead.most, Math.max(lodLead.least, speed * lodLead.seconds))
}

export function farFade(light: boolean, speed: number) {
  const { farSeconds, lightSeconds, farRoom } = lodFade
  if (!light) return farSeconds
  return Math.max(farSeconds, Math.min(lightSeconds, farRoom / Math.max(1, Math.abs(speed))))
}

export function fadeToward(amount: number, shown: boolean, step: number) {
  if (shown) return amount < 0 ? Math.min(1, -amount + step) : Math.min(1, amount + step)
  if (amount === 0) return 0
  const left = Math.abs(amount) - step
  return left <= 0 ? 0 : -left
}

export function swapOuter(node: OpenNode, others: ReadonlySet<string>, levels: number) {
  for (let outer = parentNode(node); outer.level < levels; outer = parentNode(outer))
    if (others.has(nodeKey(outer))) return outer
  return node
}

export function swapsFar(level: number, { leaf, detail }: GridLayout) {
  return nodeSize(level, leaf) * detail >= lodFade.farFrom
}

function nodesMeet(a: OpenNode, b: OpenNode) {
  return nodeContains(a, b) || nodeContains(b, a)
}

export function buildUrgency(node: OpenNode, x: number, s: number, leaf: number) {
  const size = nodeSize(node.level, leaf)
  const passed = (node.row + 1) * size <= s ? lodBias.behind : 1
  return (nodeDistance(node, x, s, leaf) / size) * passed + node.level * 0.01
}

function sameNodes(a: readonly OpenNode[], b: readonly OpenNode[]) {
  if (a.length !== b.length) return false
  for (let at = 0; at < a.length; at++) if (a[at] !== b[at]) return false
  return true
}

function sameKeys(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  if (a.size !== b.size) return false
  const others = b.values()
  for (const key of a) if (others.next().value !== key) return false
  return true
}

const none: OpenNode[] = []

export class LodField<T> {
  private tiles = new Map<string, Tile<T>>()
  private nodes = new Map<string, OpenNode>()
  private shown = new Set<string>()
  private builds = new Map<string, Build<T>>()
  private queue: OpenNode[] = []
  private urgent = 0
  private covers: string[] = []
  private split = new Set<string>()
  private memory = new GridMemory()
  private wanted: OpenNode[] = []
  private wantedKeys = new Set<string>()
  private fresh: OpenNode[] = []
  private leading: OpenNode[] = []
  private early: OpenNode[] = []
  private earlyKeys = new Set<string>()
  private freshEarly: OpenNode[] = []
  private settled: Showing | null = null
  private arranged: GridLayout | null = null
  private coverKeys = new Set<string>()
  private securing = new Set<string>()
  private lastFrame = Number.NaN
  private whole = false
  linger = 90
  rear = 1
  guard = 0
  under: number = lodGuard.under
  fade: number = lodFade.seconds
  far: number = lodFade.farSeconds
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

  prime(
    x: number,
    s: number,
    floor: number,
    deadline: number,
    expected: (node: OpenNode) => boolean = () => false,
  ) {
    if (!this.queue.length) {
      this.queue = selectNodes(x, s, this.layout, floor, this.rear)
      this.urgent = this.queue.length
    }
    return this.work(deadline, expected)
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
    const farStep = this.fade > 0 ? (step * lodFade.seconds) / this.far : 1
    const leaf = this.layout.leaf
    if (this.arranged !== this.layout) {
      this.arranged = this.layout
      this.wanted = none
      this.settled = null
    }
    this.want(selectNodes(x, s, this.layout, floor, this.rear, this.split, this.memory, this.fresh))
    const { wanted, wantedKeys } = this
    if (this.guard > 0) this.secure(wanted, x, s, performance.now() + lodGuard.budget)
    let showing = this.settled
    if (!showing) {
      showing = chooseShown(wanted, this.nodes, this.shown, this.layout.levels)
      this.covers = showing.cover.map(nodeKey)
      this.coverKeys = new Set(this.covers)
      if (sameKeys(showing.show, this.shown)) this.settled = showing
    }
    const { show, build, cover } = showing
    this.lead(floor, ahead)
    const { early, earlyKeys, coverKeys } = this
    if (show !== this.shown) this.part(show, x, s)
    const opening = !this.whole && !cover.length && !build.length
    const freed: OpenNode[] = []
    this.tiles.forEach((tile, key) => {
      const shown = show.has(key)
      const close = this.guard > 0 && nodeDistance(tile.node, x, s, leaf) <= this.guard
      const pace = tile.far && this.whole ? farStep : step
      const amount = close || opening ? (shown ? 1 : 0) : fadeToward(tile.amount, shown, pace)
      if (close && !shown && tile.amount !== 0) freed.push(tile.node)
      if (amount !== tile.amount || amount !== 0) this.show(tile.item, amount)
      tile.amount = amount
      if (shown || amount !== 0 || wantedKeys.has(key) || earlyKeys.has(key)) tile.idle = 0
      else if (++tile.idle > this.linger) this.remove(key, tile)
    })
    if (freed.length) this.fill(freed, show)
    if (opening) this.whole = true
    for (const [key, build] of this.builds) {
      if (wantedKeys.has(key) || coverKeys.has(key) || earlyKeys.has(key)) continue
      if (this.securing.has(key) && nodeDistance(build.node, x, s, leaf) <= this.guard * 2) continue
      this.builds.delete(key)
      this.securing.delete(key)
    }
    this.shown = show
    if (!cover.length && !build.length && !early.length) {
      this.urgent = 0
      this.queue = none
      return
    }
    const nearest = (a: OpenNode, b: OpenNode) =>
      nodeDistance(a, x, s, leaf) - nodeDistance(b, x, s, leaf)
    const needed = [
      ...[...cover].sort(nearest),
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

  private part(show: ReadonlySet<string>, x: number, s: number) {
    const { layout } = this
    const room = this.guard > 0 ? this.guard + lodFade.farRoom : lodFade.farFrom
    const arriving: OpenNode[] = []
    const leaving: Tile<T>[] = []
    for (const [key, tile] of this.tiles) {
      const shown = show.has(key)
      if (shown === this.shown.has(key)) continue
      const outer = swapOuter(tile.node, shown ? this.shown : show, layout.levels)
      tile.far = swapsFar(outer.level, layout) && nodeDistance(outer, x, s, layout.leaf) >= room
      if (!shown) leaving.push(tile)
      else if (tile.amount === 0) arriving.push(tile.node)
    }
    for (const tile of leaving)
      if (Math.abs(tile.amount) < 1 && arriving.some((node) => nodesMeet(node, tile.node)))
        tile.amount = 1
  }

  private fill(freed: readonly OpenNode[], show: ReadonlySet<string>) {
    for (const key of show) {
      const tile = this.tiles.get(key)
      if (!tile || tile.amount === 1 || !freed.some((node) => nodesMeet(node, tile.node))) continue
      tile.amount = 1
      this.show(tile.item, 1)
    }
  }

  private want(fresh: OpenNode[]) {
    if (sameNodes(fresh, this.wanted)) return
    this.fresh = this.wanted === none ? [] : this.wanted
    this.wanted = fresh
    this.wantedKeys = new Set(fresh.map(nodeKey))
    this.split = splitKeys(fresh, this.layout.levels)
    this.settled = null
  }

  private lead(floor: number, ahead: { x: number; s: number; reach: number } | null) {
    const fresh = this.freshEarly
    fresh.length = 0
    if (ahead) {
      const { memory, layout, rear, wantedKeys } = this
      selectNodes(ahead.x, ahead.s, layout, floor, rear, undefined, memory, this.leading)
      for (const node of this.leading)
        if (
          !wantedKeys.has(nodeKey(node)) &&
          nodeDistance(node, ahead.x, ahead.s, layout.leaf) < ahead.reach
        )
          fresh.push(node)
    }
    if (sameNodes(fresh, this.early)) return
    this.freshEarly = this.early
    this.early = fresh
    this.earlyKeys = new Set(fresh.map(nodeKey))
  }

  work(deadline: number, expected: (node: OpenNode) => boolean = () => false) {
    let done = true
    for (const node of this.queue) {
      const key = nodeKey(node)
      if (this.tiles.has(key)) continue
      let build = this.builds.get(key)
      if (!build) {
        if (expected(node)) {
          done = false
          continue
        }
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
    return done
  }

  private settle(key: string, node: OpenNode, item: T) {
    this.tiles.set(key, { node, item, idle: 0, amount: 0, far: false })
    this.nodes.set(key, node)
    this.settled = null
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
    const under = Math.min(this.under, this.guard)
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

  visible(level?: number) {
    const tiles: Tile<T>[] = []
    this.shown.forEach((key) => {
      const tile = this.tiles.get(key)
      if (tile && (level === undefined || tile.node.level === level)) tiles.push(tile)
    })
    return tiles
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
    this.settled = null
  }

  clear() {
    for (const [key, tile] of this.tiles) this.remove(key, tile)
    this.split.clear()
    this.memory.clear()
    this.wanted = []
    this.wantedKeys.clear()
    this.early = []
    this.earlyKeys.clear()
    this.settled = null
    this.lastFrame = Number.NaN
    this.whole = false
    this.builds.clear()
    this.securing.clear()
    this.shown.clear()
    this.queue = []
    this.urgent = 0
    this.covers = []
  }
}
