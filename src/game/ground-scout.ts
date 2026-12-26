import * as THREE from 'three'
import { groundRows } from './ground'
import { groundLayout } from './ground-grid'
import { type SownGrove, sowSteps } from './grove-sowing'
import { type MapCorner, type MapSurvey, surveyMap } from './minimap-survey'
import { nodeKey, type OpenNode } from './open-grid'
import { openGeometry } from './open-ground'
import { type BakedCondition, ConditionWindow } from './road-condition'
import { type BakedShore, ShoreDepth } from './shore-depth'
import { finished } from './steps'
import { type BakedLight, shadesItself, TerrainLight, worldLand } from './terrain-light'
import { type Settings, World } from './world'

export const scoutPace = { patience: 700, batch: 8, cores: 4 } as const

export interface ScoutPlan {
  tiles: readonly number[]
  nodes: readonly OpenNode[]
  groves?: readonly OpenNode[]
  light?: boolean
  lit?: { x: number; s: number }
  map?: MapCorner
}

export interface ScoutRequest extends ScoutPlan {
  settings: Settings
  base: number[]
  glow: number[]
}

export interface ScoutedShape {
  key: string
  attributes: Record<string, { array: Float32Array<ArrayBuffer>; size: number }>
  index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>
}

export interface ScoutedLight {
  key: string
  baked: BakedLight
}

export interface ScoutedGrove {
  key: string
  sown: SownGrove
}

export interface ScoutedShore {
  key: string
  shore: BakedShore
}

export interface ScoutedRoad {
  key: string
  road: BakedCondition
}

export interface ScoutedMap {
  key: string
  map: MapSurvey
}

export type ScoutNews =
  | ScoutedShape
  | ScoutedLight
  | ScoutedGrove
  | ScoutedShore
  | ScoutedRoad
  | ScoutedMap

export const lightKey = 'light'
export const shoreKey = 'shore'
export const roadKey = 'road'
export const mapKey = 'map'
export const groveKey = (node: OpenNode) => `grove/${nodeKey(node)}`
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

export function buffersOf(news: ScoutNews): ArrayBuffer[] {
  if ('sown' in news) return []
  if ('shore' in news)
    return [news.shore.data, news.shore.levels, news.shore.strip].map(({ buffer }) => buffer)
  if ('map' in news) return [news.map.heights.buffer, news.map.woods.buffer]
  if ('road' in news) return [news.road.data.buffer]
  if ('baked' in news)
    return Object.values(news.baked).flatMap((value) =>
      ArrayBuffer.isView(value) ? [value.buffer as ArrayBuffer] : [],
    )
  return [news.index.buffer, ...Object.values(news.attributes).map(({ array }) => array.buffer)]
}

export function scoutLight(world: World, { x, s }: { x: number; s: number }) {
  const light = new TerrainLight(worldLand(world))
  light.follow(x, s, world.course, true)
  while (!light.covered) light.work(performance.now())
  return light.baked()
}

export function scoutShore(world: World, { x, s }: { x: number; s: number }) {
  const shore = new ShoreDepth((across, along) => world.height(across, along))
  shore.update(x, s)
  return shore.baked()
}

export function* scoutShapes(request: ScoutRequest): Generator<ScoutNews, void, undefined> {
  const world = new World(request.settings)
  const base = new THREE.Color().fromArray(request.base)
  const light = new THREE.Color().fromArray(request.glow)
  const { tileLength, fullRows } = groundLayout
  for (const id of request.tiles)
    yield packShape(
      tileKey(id),
      finished(groundRows(world, id * tileLength, base, light, fullRows, scoutPace.batch)),
    )
  for (const node of request.groves ?? [])
    yield { key: groveKey(node), sown: finished(sowSteps(world, node, request.light === true)) }
  for (const node of request.nodes)
    yield packShape(
      nodeKey(node),
      finished(openGeometry(world, node, base, light, scoutPace.batch)),
    )
  if (request.lit && shadesItself(request.settings.landscape))
    yield { key: lightKey, baked: scoutLight(world, request.lit) }
  if (request.lit) {
    yield { key: shoreKey, shore: scoutShore(world, request.lit) }
    yield { key: roadKey, road: new ConditionWindow().bake(world.bed, request.lit.s) }
  }
  if (request.map) yield { key: mapKey, map: surveyMap(world, request.map) }
}

export type ScoutLink = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

const looks = ['landscape', 'roadMode', 'roadWidth', 'seed', 'season'] as const

export class GroundScout {
  private awaited = new Set<string>()
  private arrived = new Map<string, ScoutedShape>()
  private baked: BakedLight | null = null
  private groves = new Map<string, SownGrove>()
  private shore: BakedShore | null = null
  private road: BakedCondition | null = null
  private map: MapSurvey | null = null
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
    link.onmessage = ({ data }: MessageEvent<ScoutNews>) => {
      if (!this.awaited.delete(data.key)) return
      if ('baked' in data) this.baked = data.baked
      else if ('sown' in data) this.groves.set(data.key, data.sown)
      else if ('shore' in data) this.shore = data.shore
      else if ('road' in data) this.road = data.road
      else if ('map' in data) this.map = data.map
      else this.arrived.set(data.key, data)
      this.heard = this.clock()
    }
    link.onerror = () => this.dismiss()
    if (this.request) link.postMessage(this.request)
  }

  send(settings: Settings, plan: ScoutPlan, base: THREE.Color, light: THREE.Color) {
    this.from = { ...settings }
    for (const id of plan.tiles) this.awaited.add(tileKey(id))
    for (const node of plan.nodes) this.awaited.add(nodeKey(node))
    for (const node of plan.groves ?? []) this.awaited.add(groveKey(node))
    if (plan.map) this.awaited.add(mapKey)
    if (plan.lit) for (const key of [shoreKey, roadKey]) this.awaited.add(key)
    if (plan.lit && shadesItself(settings.landscape)) this.awaited.add(lightKey)
    this.request = {
      settings: this.from,
      ...plan,
      base: base.toArray(),
      glow: light.toArray(),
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

  takeLight(settings: Settings) {
    const { baked } = this
    if (!baked || !this.fits(settings)) return null
    this.baked = null
    return baked
  }

  takeGrove(node: OpenNode, settings: Settings, light: boolean) {
    const key = groveKey(node)
    const sown = this.groves.get(key)
    if (!sown || !this.fits(settings) || (this.request?.light ?? false) !== light) return null
    this.groves.delete(key)
    return sown
  }

  takeShore(settings: Settings) {
    const { shore } = this
    if (!shore || !this.fits(settings)) return null
    this.shore = null
    return shore
  }

  takeRoad(settings: Settings) {
    const { road } = this
    if (!road || !this.fits(settings)) return null
    this.road = null
    return road
  }

  takeMap(settings: Settings) {
    const { map } = this
    if (!map || !this.fits(settings)) return null
    this.map = null
    return map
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
    this.groves.clear()
    this.shore = null
    this.road = null
    this.map = null
    this.baked = null
  }

  private fits(settings: Settings) {
    const from = this.from
    return from !== null && looks.every((key) => from[key] === settings[key])
  }
}
