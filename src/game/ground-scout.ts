import * as THREE from 'three'
import { groundRows } from './ground'
import { groundLayout } from './ground-grid'
import { nodeKey, type OpenNode } from './open-grid'
import { openGeometry } from './open-ground'
import { type Settings, World } from './world'

export const scoutPace = { patience: 700, batch: 8, cores: 4 } as const

export interface ScoutPlan {
  tiles: readonly number[]
  nodes: readonly OpenNode[]
}

export interface ScoutRequest extends ScoutPlan {
  settings: Settings
  base: number[]
  light: number[]
}

export interface ScoutedShape {
  key: string
  attributes: Record<string, { array: Float32Array<ArrayBuffer>; size: number }>
  index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>
}

export const tileKey = (id: number) => `tile/${id}`

export function packShape(key: string, geometry: THREE.BufferGeometry): ScoutedShape {
  const attributes: ScoutedShape['attributes'] = {}
  for (const [name, attribute] of Object.entries(geometry.attributes))
    attributes[name] = {
      array: attribute.array as Float32Array<ArrayBuffer>,
      size: attribute.itemSize,
    }
  return { key, attributes, index: geometry.index?.array.slice() as ScoutedShape['index'] }
}

export function unpackShape(shape: ScoutedShape) {
  const geometry = new THREE.BufferGeometry()
  for (const [name, { array, size }] of Object.entries(shape.attributes))
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size))
  geometry.setIndex(new THREE.BufferAttribute(shape.index, 1))
  return geometry
}

export function buffersOf(shape: ScoutedShape) {
  return [shape.index.buffer, ...Object.values(shape.attributes).map(({ array }) => array.buffer)]
}

function finished(steps: Generator<undefined, THREE.BufferGeometry, undefined>) {
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

export function* scoutShapes(request: ScoutRequest): Generator<ScoutedShape, void, undefined> {
  const world = new World(request.settings)
  const base = new THREE.Color().fromArray(request.base)
  const light = new THREE.Color().fromArray(request.light)
  const { tileLength, fullRows } = groundLayout
  for (const id of request.tiles)
    yield packShape(
      tileKey(id),
      finished(groundRows(world, id * tileLength, base, light, fullRows, scoutPace.batch)),
    )
  for (const node of request.nodes)
    yield packShape(
      nodeKey(node),
      finished(openGeometry(world, node, base, light, scoutPace.batch)),
    )
}

export type ScoutLink = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

const looks = ['landscape', 'roadMode', 'roadWidth', 'seed', 'season'] as const

export class GroundScout {
  private awaited = new Set<string>()
  private arrived = new Map<string, ScoutedShape>()
  private from: Settings | null = null
  private link: ScoutLink | null = null
  private request: ScoutRequest | null = null
  private heard = 0
  private active = true

  constructor(
    link: ScoutLink | Promise<ScoutLink>,
    private clock = () => performance.now(),
  ) {
    if (link instanceof Promise)
      link.then(
        (ready) => this.attach(ready),
        () => this.dismiss(),
      )
    else this.attach(link)
  }

  private attach(link: ScoutLink) {
    if (!this.active) return link.terminate()
    this.link = link
    link.onmessage = ({ data }: MessageEvent<ScoutedShape>) => {
      if (!this.awaited.delete(data.key)) return
      this.arrived.set(data.key, data)
      this.heard = this.clock()
    }
    link.onerror = () => this.dismiss()
    if (this.request) link.postMessage(this.request)
  }

  send(settings: Settings, plan: ScoutPlan, base: THREE.Color, light: THREE.Color) {
    this.from = { ...settings }
    for (const id of plan.tiles) this.awaited.add(tileKey(id))
    for (const node of plan.nodes) this.awaited.add(nodeKey(node))
    this.request = {
      settings: this.from,
      tiles: plan.tiles,
      nodes: plan.nodes,
      base: base.toArray(),
      light: light.toArray(),
    }
    this.link?.postMessage(this.request)
  }

  expects(key: string, settings: Settings) {
    if (!this.active || !this.awaited.has(key) || !this.fits(settings)) return false
    const now = this.clock()
    this.heard ||= now
    if (now - this.heard < scoutPace.patience) return true
    this.dismiss()
    return false
  }

  take(key: string, settings: Settings) {
    const shape = this.arrived.get(key)
    if (!shape || !this.fits(settings)) return null
    this.arrived.delete(key)
    return unpackShape(shape)
  }

  dismiss() {
    if (!this.active) return
    this.active = false
    this.awaited.clear()
    this.link?.terminate()
  }

  dispose() {
    this.dismiss()
    this.arrived.clear()
  }

  private fits(settings: Settings) {
    const from = this.from
    return from !== null && looks.every((key) => from[key] === settings[key])
  }
}
