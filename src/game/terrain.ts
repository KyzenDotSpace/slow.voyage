import * as THREE from 'three'
import { asphaltTexture } from './asphalt'
import { Birds } from './birds'
import {
  type Boulder,
  Boulders,
  boulderSteps,
  floraSteps,
  leaningSolids,
  type PreparedStones,
  patchiness,
  plantSolids,
  plantTrunks,
  type StoneSeat,
  stoneSeat,
} from './boulders'
import { CanopyIndex, canopyShade, contactSteps, shadeStops, shadeTone, tuftLight } from './canopy'
import { driftClouds, shadeClouds } from './cloud-shade'
import { coarseGround } from './coarse-ground'
import { clearance, type FenceSpan, type Trunk, trunkRadius } from './collision'
import { cragFootprintSteps, cragged } from './crag'
import { cragMaterial, cragTones } from './crag-surface'
import { crossingGlow, crossingMaterial, crossingSteps } from './crossing-build'
import { crossingsIn, prepareCrossings } from './crossings'
import { CrownCores } from './crown-core'
import { cuttingSteps } from './cuttings'
import { groundLightLeft, lightPlants } from './dry-leaves'
import { setFarGround } from './far-ground'
import {
  type Caster,
  FarShadows,
  farShadowLook,
  groundCaster,
  groundShade,
  packCasters,
  spacedCasters,
} from './far-shadows'
import { FarShores } from './far-shores'
import { farmClearing, farmsAskUntil, prepareFarmsteads } from './farmsteads'
import { type Clutter, clutterSteps, noFence, noWires, roadsideClutter } from './fences'
import { evergreenRelief, Foliage, followSlope, plantPose, sownTint } from './foliage'
import { castsShadow, corridorTiles, lightReach, retireLine } from './frontier'
import { keptClear, prepareGarages } from './garages'
import {
  gradeTurf,
  grassBloom,
  grassDead,
  grassFragmentColor,
  grassFragmentHead,
  grassFragmentNormal,
  grassGeometry,
  grassLighting,
  grassTexelsPerMetre,
  grassTexture,
  grassVertexBody,
  grassVertexHead,
  grassVertexNormal,
  lightGrass,
  slopeHeight,
  turfUniforms,
  vergeBand,
  vergeHeight,
} from './grass'
import {
  edgeSkirt,
  farReliefBump,
  groundGeometry,
  groundRows,
  groundTexture,
  MeadowMaterial,
  meadowNoise,
  vergeStart,
} from './ground'
import { groundLayout, groundOffsets } from './ground-grid'
import { GroundSampler } from './ground-sample'
import { type GroundScout, groveKey, lightKey, tileKey } from './ground-scout'
import { palettes, terrainColors } from './ground-tones'
import { sceneryLayout } from './grove-sowing'
import { guardRailMaterial, guardRailSteps } from './guard-rail'
import { instances } from './instances'
import { kerbSteps } from './kerbs'
import { backscatterLit } from './lamps'
import { landmarkSolids, landmarkSteps, landmarksBetween } from './landmarks'
import { landscapeProfiles, leafSeason, seasonLook } from './landscapes'
import { crowdSteps, leafageOf, unevenSteps } from './leafage'
import { buildLead, farFade, lodGuard } from './lod-field'
import { MeadowOrder, MeadowRows, meadowRowSteps } from './meadow-rows'
import { type ShapeStep, SteppedMeshes } from './mesh-steps'
import { tintTuft } from './moor'
import {
  easyOpenLayout,
  fogHiding,
  lightOpenLayout,
  nodeKey,
  type OpenNode,
  openLayout,
  openSurface,
  selectNodes,
} from './open-grid'
import { OpenGround } from './open-ground'
import { easySceneryLayout, lightSceneryLayout, OpenScenery } from './open-scenery'
import { originAlong, originSteps } from './origin'
import {
  fernDetails,
  fernGeometry,
  palmDepth,
  palmDetails,
  palmGeometry,
  palmLayout,
  palmMaterial,
} from './palms'
import { homesteadSteps } from './parked'
import { carFrame, type Driver } from './reactions'
import { RoadPose, roadDistance, roadLayout, roadPoint } from './road'
import { roadStrip, roadStripSteps } from './road-mesh'
import { fieldDiscs, signAtlas, signBack, signBoards, signSilhouette } from './road-signs'
import { creepLook, holdBoards, RoadSurface, retroreflective } from './road-surface'
import {
  chevronSteps,
  chevronTexture,
  delineatorSteps,
  delineatorVertices,
  roadsideLayout,
} from './roadside'
import { fernKind, plantingSteps, thinned, treeVariants } from './roadside-planting'
import { RoamingMeadow, roamingLayout } from './roaming-meadow'
import { loadRoadSurface } from './rock'
import { rootLayout, rootLevel } from './rooting'
import { rubbleSteps, scrubSteps } from './scrub'
import { prepareBatching, SectionBatch } from './section-batch'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { shelteredMaterial } from './shelter'
import { readyVillages, shoreMaterial, villageClearing } from './shores'
import { furnitureMaterial, pixelSpan } from './slender'
import { type Specimen, withFades } from './specimens'
import { watchSquares } from './square-sight'
import { StaticGroup } from './static-group'
import { boundSteps, finished, mergeSteps, type Steps, sift } from './steps'
import { leapt, StreamPace, StreamPurse, tilesUnder } from './stream-pace'
import { screeSteps } from './talus'
import { shadesItself, TerrainLight, worldLand } from './terrain-light'
import { thicketSteps } from './thicket'
import { readSteps, TreePool } from './tree-pool'
import type { TrunkIndex } from './trunk-index'
import { poleSolid, utilitySteps, wireMaterial } from './utility'
import {
  cragSteps,
  fallsBarPlants,
  prepareWaterfalls,
  readyWaterfalls,
  waterfallClearing,
  waterfallLayout,
  waterfallMaterial,
  waterfallSteps,
  waterfallStretch,
  waterfallsNear,
} from './waterfalls'
import { woodlandTreeSteps } from './woodland'
import { clamp, random, type Settings, type World } from './world'

const grassViewDistance = { full: 45, end: 120 }
const grassSway = 1.5
const canopyReach = 64
export const stoneReach = { ahead: 5, lowAhead: 3 }
export const poolReach = { ahead: 3 }
export const looseTrail = 24

export function stoneShowing(gap: number, low: boolean): 'near' | 'ahead' | 'behind' | null {
  const ahead = low ? stoneReach.lowAhead : stoneReach.ahead
  if (gap > ahead) return null
  if (Math.abs(gap) <= 1) return 'near'
  return gap > 0 ? 'ahead' : 'behind'
}

export function looseShowing(gap: number, low: boolean, into: number = looseTrail) {
  if (stoneShowing(gap, low) !== 'near') return false
  return gap >= 0 || into < looseTrail
}

export function stonesFor(list: Boulder[], gap: number, low: boolean, into: number = looseTrail) {
  return {
    fixed: stoneShowing(gap, low) === null ? [] : list.filter((stone) => !stone.detail),
    loose: looseShowing(gap, low, into) ? list.filter((stone) => stone.detail) : [],
  }
}

export function castsAfar(gap: number) {
  return gap >= -1 && gap * groundLayout.tileLength < farShadowLook.farthest[1]
}

export function shadeShowing(gap: number) {
  return gap <= poolReach.ahead
}

const bushBody = 0.7

function placeGrassOnGround(matrix: THREE.Matrix4, ground: GroundSampler, anchor: number) {
  const values = matrix.elements
  values[13] = ground.sample(values[12], anchor - values[14]) - 0.025
  const xSlope = -ground.normal.x / ground.normal.y
  const zSlope = -ground.normal.z / ground.normal.y
  values[1] = xSlope * values[0] + zSlope * values[2]
  values[9] = xSlope * values[8] + zSlope * values[10]
}

export { terrainColors }
export const foliageWarmth = 1.2
function shadeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Shade texture canvas is unavailable')
  context.fillStyle = shadeTone(0)
  context.fillRect(0, 0, 64, 64)
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 31)
  for (const [away, depth] of shadeStops) fade.addColorStop(away, shadeTone(depth))
  context.fillStyle = fade
  context.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}
function viewLayouts(quality: Settings['quality'], software: boolean) {
  if (software) return { open: lightOpenLayout, scenery: lightSceneryLayout, fog: 0 }
  if (quality === 'low')
    return {
      open: easyOpenLayout,
      scenery: easySceneryLayout,
      fog: fogHiding(easyOpenLayout.reach),
    }
  return { open: openLayout, scenery: sceneryLayout, fog: 0 }
}

function rearDetail(quality: Settings['quality']) {
  return quality === 'low' ? lightReach.rearDetail : tileStreaming.rearDetail
}

export function primedTiles(s: number) {
  const current = Math.floor(s / groundLayout.tileLength)
  return Array.from({ length: 3 + tileStreaming.lead }, (_, index) => current - 1 + index)
}

export function primedGround(quality: Settings['quality'], x: number, s: number, wall: number) {
  const { open, scenery } = viewLayouts(quality, false)
  const floor = retireLine(wall)
  const rear = rearDetail(quality)
  return {
    tiles: primedTiles(s),
    groves: selectNodes(x, s, scenery, floor, rear),
    light: quality === 'low',
    nodes: selectNodes(x, s, open, floor, rear),
    lit: { x, s },
  }
}

export const foresight = { reach: 6000, budget: 1.5, least: 0.4 }

export const tileStreaming = {
  lead: 2,
  budget: 3,
  refreshBudget: 9,
  jump: 2,
  softwareRefresh: 110,
  unhurriedRefresh: 320,
  rebuildBehind: 15,
  rebuildAhead: 130,
  groundBatch: 1,
  columnBatch: 32,
  grassBatch: 30,
  shadeBatch: 200,
  treeBatch: 30,
  clearBatch: 8,
  planted: 400,
  stoneBatch: 12,
  settleBatch: 40,
  settleBudget: 1.5,
  retiredHeld: 3,
  rearDetail: 2,
  woodlandShare: 0.35,
  woodlandPatience: 45,
  light: { driving: 1, waiting: 3 },
}

const keptReach = 60

interface KeptSolids {
  trunks: Map<number, Trunk[]>
  fences: Map<number, FenceSpan[]>
  loose: Trunk[]
}

interface PlacedStones {
  list: Boulder[]
  seats: Map<Boulder, StoneSeat>
  shown?: 'none' | 'fixed' | 'all'
  ready?: { fixed: PreparedStones; loose: PreparedStones }
  held: { fixed?: () => void; loose?: () => void }
}

interface TileBuild {
  group: THREE.Group
  steps: Steps<void>
  spent: number
}

export interface Soft {
  kind: 'post' | 'bush'
  x: number
  s: number
  top: number
  radius: number
  down: boolean
  flatten(dirX: number, dirS: number): void
}

export const undergrowth = { post: 4, bush: 40 }

export function brushKept(soft: Pick<Soft, 'kind' | 'radius'>, carMass: number) {
  const mass = soft.kind === 'post' ? undergrowth.post : undergrowth.bush * soft.radius ** 2
  return carMass / (carMass + mass)
}

const pressed = new THREE.Vector3(1.2, 0.16, 1.2)
const grassRoad = new RoadPose()

function bush(
  mesh: THREE.InstancedMesh,
  index: number,
  x: number,
  s: number,
  width: number,
  top: number,
): Soft {
  return {
    kind: 'bush',
    x,
    s,
    top,
    radius: Math.max(0.35, width * 0.32),
    down: false,
    flatten: () => {
      const matrix = new THREE.Matrix4()
      mesh.getMatrixAt(index, matrix)
      mesh.setMatrixAt(index, matrix.scale(pressed))
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

export function creepSpot(world: World, along: number, side: number, share: number) {
  const { halfWidth } = world.roadway
  return roadPoint(
    world.road(along),
    along,
    side * (halfWidth - creepLook.tuftInset + share * (creepLook.tuftInset + roadLayout.shoulder)),
  )
}

export const soakLook = {
  steps: 16,
  shade: { leaf: 0.24, grass: 0.2, ground: 0.28 },
  gloss: { leaf: 0.38, ground: 0.3 },
} as const

export function soaked(level: number, kind: keyof typeof soakLook.shade) {
  return 1 - soakLook.shade[kind] * level
}

export class Terrain {
  tiles = new Map<number, THREE.Group>()
  trunks = new Map<number, Trunk[]>()
  fences = new Map<number, FenceSpan[]>()
  private kept: KeptSolids | null = null
  private clutters = new Map<
    number,
    { mesh: THREE.Mesh; wires: THREE.Mesh; rebuild: () => Clutter }
  >()
  pools = new Map<number, CanopyIndex>()
  trees: TreePool
  unhurried = false
  private softs = new Map<number, Soft[]>()
  builds = new Map<number, TileBuild>()
  retired: THREE.Group[] = []
  materials: THREE.Material[] = []
  sharedGeometries: THREE.BufferGeometry[] = []
  grassMaterial: MeadowMaterial
  openMaterial: MeadowMaterial
  open: OpenGround
  sections: SectionBatch
  scenery: OpenScenery
  farShores: FarShores | null
  farShadows: FarShadows | null
  roadMaterial: THREE.MeshStandardMaterial
  edgeMaterial: THREE.MeshStandardMaterial
  railMaterial: THREE.MeshStandardMaterial
  furnitureMaterial = furnitureMaterial()
  wireMaterial = wireMaterial()
  reflectorMaterial = new THREE.MeshStandardMaterial({
    color: '#ffd27a',
    emissive: '#ffb84d',
    emissiveIntensity: 0.25,
    roughness: 0.4,
  })
  cragMaterial: THREE.MeshStandardMaterial
  landmarkMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
  })
  glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true })
  crossingMaterial = crossingMaterial()
  crossingGlow = crossingGlow()
  fallShade = { value: 1 }
  fallMaterial: THREE.MeshStandardMaterial
  fallWarmUp: THREE.Mesh
  palmMaterial: THREE.MeshStandardMaterial
  palms = [palmGeometry(1), palmGeometry(2), palmGeometry(3)]
  fern = fernGeometry(1)
  private frondSteps: ShapeStep[][] = []
  private stepped = new SteppedMeshes()
  private shoreNodes: OpenNode[] = []
  shadeMaterial: THREE.MeshBasicMaterial | null = null
  shadeDisc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  chevronMaterial: THREE.MeshStandardMaterial
  signMaterial: THREE.MeshStandardMaterial
  signBackMaterial: THREE.MeshStandardMaterial
  foliage: Foliage
  bladeMaterial: THREE.MeshStandardMaterial
  roamingMaterial: THREE.MeshStandardMaterial
  private fullBlade = grassGeometry()
  private lightBlade = grassGeometry(1)
  get blade() {
    return this.quality === 'low' ? this.lightBlade : this.fullBlade
  }
  bladeTexture: THREE.DataTexture
  bladeFootprint: number
  asphalt: THREE.CanvasTexture
  roadPhoto: ReturnType<typeof loadRoadSurface> | null = null
  boulders: Boulders | null = null
  groundTexture: THREE.CanvasTexture
  meadow: RoamingMeadow | null = null
  private meadowOrder = new MeadowOrder()
  private meadowTiles: unknown[] = []
  light: TerrainLight
  rebuilding = false
  scout: GroundScout | null = null
  fogFloor: number
  private current = 0
  private along = Number.NaN
  private woodlandWait = 0
  private pace = new StreamPace()
  readonly purse = new StreamPurse()
  private streamed = 0
  wallAt: () => number = () => Number.NEGATIVE_INFINITY
  windTime = { value: 0 }
  grassDead = { value: new THREE.Color() }
  grassBloom = { value: 1 }
  turf = turfUniforms()
  straw = { value: new THREE.Color() }
  birds: Birds | null = null
  roadWetness: { value: number }
  private soaking = 0
  roadSurface: RoadSurface
  constructor(
    public scene: THREE.Scene,
    public world: World,
    public quality: Settings['quality'],
    public software: boolean,
    limited = false,
  ) {
    shadeClouds()
    this.light = new TerrainLight(worldLand(world))
    this.groundTexture = groundTexture()
    const view = viewLayouts(quality, software)
    this.fogFloor = view.fog
    if (!software) {
      this.shadeMaterial = new THREE.MeshBasicMaterial({
        color: '#0b130c',
        alphaMap: shadeTexture(),
        transparent: true,
        opacity: canopyShade.opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      groundShade(this.shadeMaterial)
    }
    this.chevronMaterial = new THREE.MeshStandardMaterial({
      map: chevronTexture(),
      side: THREE.DoubleSide,
      roughness: 0.6,
    })
    this.signMaterial = new THREE.MeshStandardMaterial({
      map: signAtlas(),
      vertexColors: true,
      alphaTest: 0.5,
      roughness: 0.7,
    })
    this.signBackMaterial = new THREE.MeshStandardMaterial({
      color: signBack.color,
      alphaMap: signSilhouette(),
      alphaTest: 0.5,
      roughness: signBack.roughness,
    })
    this.grassMaterial = new MeadowMaterial(this.groundTexture, world.settings, software)
    this.railMaterial = shelteredMaterial(
      guardRailMaterial(this.grassMaterial.fieldUniforms.fieldNoiseMap),
    )
    this.openMaterial = new MeadowMaterial(
      this.groundTexture,
      world.settings,
      software,
      this.grassMaterial,
    )
    this.cragMaterial = cragMaterial(
      this.grassMaterial,
      this.groundTexture,
      world.settings,
      software,
    )
    this.open = new OpenGround(
      world,
      this.openMaterial,
      () => terrainColors(this.world.settings),
      tileStreaming.groundBatch,
      view.open,
      tileStreaming.columnBatch,
      (node) => this.scout?.take(nodeKey(node), this.world.settings) ?? null,
    )
    this.open.field.rear = rearDetail(quality)
    this.grassMaterial.fieldUniforms.fieldFarBump.value = farReliefBump(quality)
    this.open.group.userData.label = 'open-ground'
    this.trees = new TreePool(scene)
    scene.add(this.open.group)
    this.foliage = new Foliage(leafSeason(world.settings), software || limited)
    if (!software) this.trees.fillCores(new CrownCores(this.foliage))
    this.palmMaterial = palmMaterial(this.foliage.wind)
    this.foliage.use(
      landscapeProfiles[world.settings.landscape].trees,
      landscapeProfiles[world.settings.landscape].boles,
    )
    this.tintFoliage(world.settings)
    this.boulders = software ? null : new Boulders(world.settings.landscape, world.settings.season)
    this.farShadows = software ? null : new FarShadows(this.shadeDisc)
    if (this.farShadows) scene.add(this.farShadows.group)
    this.scenery = new OpenScenery(
      world,
      this.foliage,
      this.shadeMaterial ? { material: this.shadeMaterial, disc: this.shadeDisc } : null,
      quality,
      view.scenery,
      this.boulders,
      this.farShadows,
      this.trees,
      (node, light) => this.scout?.takeGrove(node, this.world.settings, light) ?? null,
    )
    if (limited) {
      this.open.field.linger = 20
      this.scenery.field.linger = 20
    }
    this.scenery.group.userData.label = 'open-scenery'
    this.scenery.roadside = () => this.roadsideCasters()
    scene.add(this.scenery.group)
    watchSquares(scene, [this.open.group, this.scenery.group])
    this.farShores =
      landscapeProfiles[world.settings.landscape].harbours && !software
        ? new FarShores(world)
        : null
    if (this.farShores) scene.add(this.farShores.group)
    this.bladeTexture = grassTexture()
    this.dressGrass(world.settings)
    this.bladeMaterial = this.blades(grassViewDistance)
    this.roamingMaterial = this.blades(roamingLayout.fade)
    this.asphalt = asphaltTexture()
    this.fallMaterial = waterfallMaterial(
      this.grassMaterial.fieldUniforms.fieldNoiseMap,
      this.windTime,
      this.fallShade,
    )
    const warmUp = new THREE.BufferGeometry()
    warmUp.setAttribute('position', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3))
    warmUp.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3))
    warmUp.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(6).fill(0), 2))
    warmUp.setAttribute('fallFlow', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3))
    this.fallWarmUp = new THREE.Mesh(warmUp, this.fallMaterial)
    this.fallWarmUp.frustumCulled = false
    scene.add(this.fallWarmUp)
    this.roadPhoto = software ? null : loadRoadSurface()
    this.grassMaterial.fieldUniforms.fieldStoneMap.value = this.roadPhoto?.albedo ?? null
    if (this.boulders) scene.add(this.boulders.group)
    this.roadSurface = new RoadSurface(
      this.asphalt,
      this.roadPhoto,
      this.grassMaterial.fieldUniforms.fieldNoiseMap,
      this.windTime,
      software,
      world.roadway,
      world.settings.landscape,
      world.settings.season,
    )
    this.sections = new SectionBatch(scene)
    this.roadMaterial = this.roadSurface.material
    this.edgeMaterial = this.roadSurface.marking.material
    retroreflective(this.chevronMaterial, this.roadSurface.marking.lamp, 'chevron')
    retroreflective(this.signMaterial, this.roadSurface.marking.lamp, 'sign')
    retroreflective(this.reflectorMaterial, this.roadSurface.marking.lamp, 'stud')
    this.roadWetness = this.roadSurface.uniforms.roadWetness
    const bounds = this.blade.boundingBox
    if (!bounds) throw new Error('Grass bounds are unavailable')
    this.bladeFootprint =
      Math.hypot(
        Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)),
        Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)),
      ) +
      bounds.max.y ** 2 * 0.18 * Math.hypot(1, 0.6)
    this.materials = [
      this.grassMaterial,
      this.openMaterial,
      this.roadMaterial,
      this.edgeMaterial,
      this.railMaterial,
      this.furnitureMaterial,
      this.wireMaterial,
      this.reflectorMaterial,
      this.landmarkMaterial,
      this.cragMaterial,
      this.fallMaterial,
      this.palmMaterial,
      this.chevronMaterial,
      this.signMaterial,
      this.signBackMaterial,
      this.bladeMaterial,
      this.roamingMaterial,
    ]
    for (const material of this.materials) receiveUnbiasedShadows(material)
    for (const material of [this.chevronMaterial, this.signMaterial, this.reflectorMaterial])
      holdBoards(material)
    for (const material of [
      this.grassMaterial,
      this.openMaterial,
      this.cragMaterial,
      this.roadMaterial,
      this.edgeMaterial,
    ])
      backscatterLit(material)
    this.sharedGeometries = [
      ...this.foliage.treeGeometries,
      ...this.foliage.winterShrubGeometries,
      this.fullBlade,
      this.lightBlade,
      this.shadeDisc,
      ...this.palms,
      this.fern,
    ]
    if (!software) {
      this.meadow = new RoamingMeadow(
        this.blade,
        this.roamingMaterial,
        quality === 'low' ? 3600 : 12000,
        world,
        (s) => this.samplerAt(s),
        terrainColors(world.settings),
      )
      scene.add(this.meadow.mesh)
      this.birds = new Birds(world, quality === 'low')
      scene.add(this.birds.mesh)
    }
  }
  private frondsOf(kind: number, full: THREE.BufferGeometry) {
    let steps = this.frondSteps[kind]
    if (!steps) {
      steps = (kind === fernKind ? fernDetails : palmDetails).map((detail) => ({
        error: detail.error,
        geometry: !detail.error
          ? full
          : kind === fernKind
            ? fernGeometry(1, detail)
            : palmGeometry(kind + 1, detail),
      }))
      this.frondSteps[kind] = steps
      for (const { geometry } of steps) if (geometry !== full) this.sharedGeometries.push(geometry)
    }
    return steps
  }
  thin(camera: THREE.PerspectiveCamera) {
    this.meadow?.cull(camera)
    this.stepped.choose(camera)
  }
  private blades(reach: { full: number; end: number }) {
    const material = new THREE.MeshStandardMaterial({
      map: this.bladeTexture,
      alphaTest: 0.4,
      color: '#ffffff',
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
    })
    const pixel = pixelSpan(material, 2 * grassTexelsPerMetre)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = this.windTime
      shader.uniforms.grassPixel = pixel
      shader.uniforms.grassReach = { value: new THREE.Vector2(reach.full, reach.end) }
      shader.uniforms.groveWind = this.foliage.wind
      shader.uniforms.fieldFrost = this.grassMaterial.fieldUniforms.fieldFrost
      shader.uniforms.grassDead = this.grassDead
      shader.uniforms.grassBloom = this.grassBloom
      Object.assign(shader.uniforms, this.turf)
      shader.uniforms.fieldDryGrass = this.straw
      shader.uniforms.fieldDryness = this.grassMaterial.fieldUniforms.fieldDryness
      shader.uniforms.fieldMeadowShade = this.grassMaterial.fieldUniforms.fieldMeadowShade
      shader.uniforms.fieldNoiseMap = this.grassMaterial.fieldUniforms.fieldNoiseMap
      shader.uniforms.originSteps = originSteps
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${meadowNoise}\n${grassVertexHead}`)
        .replace(
          '#include <defaultnormal_vertex>',
          `#include <defaultnormal_vertex>\n${grassVertexNormal}`,
        )
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${grassVertexBody}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${grassFragmentHead}`)
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>\n${grassFragmentNormal}`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `diffuseColor.a *= grassKeep;\n#include <alphatest_fragment>\n${grassFragmentColor}`,
        )
        .replace('#include <opaque_fragment>', grassLighting)
      lightGrass(shader)
    }
    material.customProgramCacheKey = () => 'grounded-distance-faded-varied-meadow-blades'
    material.userData.fadeEnd = reach.end
    return material
  }
  openAt = (x: number, s: number) => openSurface(this.world, x, s)
  samplerAt(s: number) {
    const id = Math.floor(s / groundLayout.tileLength)
    const group = this.tiles.get(id)
    const ground = group?.getObjectByName('ground')
    if (!group || !(ground instanceof THREE.Mesh)) return null
    if (!(group.userData.sampler instanceof GroundSampler))
      group.userData.sampler = new GroundSampler(
        ground.geometry,
        id * groundLayout.tileLength,
        group.userData.groundRows,
        this.openAt,
      )
    return group.userData.sampler as GroundSampler
  }
  groundSpecimens() {
    const ground: THREE.Material[] = [
      this.grassMaterial,
      this.openMaterial,
      this.roadMaterial,
      this.edgeMaterial,
    ]
    return this.specimens().filter(({ material }) => ground.includes(material))
  }
  specimens(): Specimen[] {
    const plain = [
      this.grassMaterial,
      this.roadMaterial,
      this.edgeMaterial,
      this.railMaterial,
      this.furnitureMaterial,
      this.wireMaterial,
      this.reflectorMaterial,
      this.chevronMaterial,
      this.signMaterial,
      this.signBackMaterial,
      this.glowMaterial,
    ]
    const shadowed = [this.furnitureMaterial, this.landmarkMaterial]
    for (const material of [...plain, ...shadowed]) prepareBatching(material)
    return [
      ...plain.map((material) => ({ material, batched: true })),
      ...shadowed.map((material) => ({ material, shadowed: true, batched: true })),
      ...(cragged(this.world) ? [{ material: this.cragMaterial, shadowed: true }] : []),
      { material: this.palmMaterial, instanced: true, shadowed: true },
      { material: this.palmMaterial, instanced: true },
      { material: this.bladeMaterial, instanced: true, tinted: true },
      { material: this.roamingMaterial, instanced: true, tinted: true },
      ...withFades([
        { material: this.openMaterial },
        { material: shoreMaterial(), shadowed: true },
        { material: shoreMaterial() },
        {
          material: this.foliage.treeMaterial,
          instanced: true,
          tinted: true,
          shadowed: true,
          depth: this.foliage.shadowMaterial,
        },
        ...(this.shadeMaterial ? [{ material: this.shadeMaterial, instanced: true }] : []),
      ]),
      ...this.open.far.specimens(),
      ...(this.birds ? [{ material: this.birds.material, instanced: true, tinted: true }] : []),
    ]
  }
  addMesh(group: THREE.Group, g: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(g, material)
    mesh.receiveShadow = true
    group.add(mesh)
    this.sections.adopt(mesh)
    return mesh
  }
  *batchSteps(
    group: THREE.Group,
    parts: THREE.BufferGeometry[],
    material: THREE.Material,
  ): Steps<THREE.Mesh | undefined> {
    if (!parts.length) return
    const merged = yield* mergeSteps(parts)
    if (!merged) throw new Error('Road geometry could not be batched')
    for (const part of parts) part.dispose()
    yield
    return this.addMesh(group, merged, material)
  }
  brush(car: Driver) {
    const struck: Soft[] = []
    if (Math.abs(car.speed) < 1) return struck
    const tile = Math.floor(car.s / groundLayout.tileLength)
    const facing = Math.sign(car.speed) || 1
    const dirX = -Math.sin(car.yaw) * facing
    const dirS = Math.cos(car.yaw) * facing
    for (let id = tile - 1; id <= tile + 1; id++)
      for (const soft of this.softs.get(id) ?? []) {
        if (soft.down || Math.abs(soft.s - car.s) > 8) continue
        if (car.y + clearance.underbody > soft.top) continue
        const { ahead, aside } = carFrame(car, soft.x, soft.s)
        if (
          ahead > car.front + soft.radius ||
          ahead < -car.rear - soft.radius ||
          Math.abs(aside) > car.halfWidth + soft.radius
        )
          continue
        soft.down = true
        soft.flatten(dirX, dirS)
        struck.push(soft)
      }
    return struck
  }
  *buildTile(id: number, rows: number, group: StaticGroup): Steps<void> {
    const start = id * groundLayout.tileLength,
      settings = this.world.settings
    group.anchorAlong(start)
    const rng = random(Math.imul(id, 967) + settings.seed * 137)
    const { base, light } = terrainColors(settings)
    this.roadSurface.verge(base)
    const color = new THREE.Color()
    const ground = this.addMesh(
      group,
      (rows === groundLayout.fullRows ? this.scout?.take(tileKey(id), settings) : null) ??
        (yield* groundRows(
          this.world,
          start,
          base,
          light,
          rows,
          tileStreaming.groundBatch,
          tileStreaming.columnBatch,
        )),
      this.grassMaterial,
    )
    ground.name = 'ground'
    yield
    if (rows === groundLayout.fullRows)
      ground.geometry.userData.coarse = yield* coarseGround(
        ground.geometry,
        rows,
        groundOffsets(this.world.roadway),
        this.world.roadway.halfWidth + roadLayout.verge + 0.01,
      )
    yield
    this.addMesh(group, edgeSkirt(ground.geometry, rows), this.grassMaterial).name = 'ground-skirt'
    group.userData.groundRows = rows
    yield
    const groundSurface = new GroundSampler(ground.geometry, start, rows, this.openAt)
    const standing = (x: number, s: number) => groundSurface.sample(x, s)
    yield
    const { halfWidth, edgeInset, widening } = this.world.roadway
    const road = yield* roadStripSteps(
      this.world,
      start,
      start,
      groundLayout.tileLength,
      -halfWidth,
      halfWidth,
    )
    this.addMesh(group, road, this.roadMaterial)
    const markings: THREE.BufferGeometry[] = []
    for (const side of [-1, 1]) {
      const edge = side * (halfWidth - edgeInset)
      yield
      markings.push(
        yield* roadStripSteps(
          this.world,
          start,
          start,
          groundLayout.tileLength,
          edge - roadLayout.edgeWidth / 2,
          edge + roadLayout.edgeWidth / 2,
          0.012,
        ),
      )
    }
    for (let s = start; s < start + groundLayout.tileLength; s += roadLayout.dashPeriod) {
      yield
      markings.push(
        roadStrip(
          this.world,
          start,
          s,
          roadLayout.dashLength,
          -roadLayout.centerWidth / 2,
          roadLayout.centerWidth / 2,
          0.016,
        ),
      )
    }
    yield* this.batchSteps(group, markings, this.edgeMaterial)
    yield
    const rails = yield* guardRailSteps(this.world, start, groundLayout.tileLength)
    yield* this.batchSteps(group, rails, this.railMaterial)
    yield
    const crossingSolids: Trunk[] = []
    for (const site of crossingsIn(this.world, start, groundLayout.tileLength)) {
      yield
      const built = yield* crossingSteps(this.world, site, start, groundLayout.tileLength)
      if (built.body) {
        const body = this.addMesh(group, built.body, this.crossingMaterial)
        body.castShadow = true
        body.name = `crossing-${site.kind}`
      }
      if (built.glow) this.addMesh(group, built.glow, this.crossingGlow).name = 'crossing-lamps'
      crossingSolids.push(...built.solids)
    }
    yield
    const profile = landscapeProfiles[settings.landscape]
    const low = this.quality === 'low'
    yield* readyWaterfalls(this.world, start + groundLayout.tileLength / 2)
    const { planted: village } = tileStreaming
    yield* readyVillages(
      this.world,
      this.world.road(start + groundLayout.tileLength / 2).x - village,
      start,
      village * 2,
      groundLayout.tileLength,
    )
    const planting = yield* plantingSteps(this.world, id, rng)
    yield
    const matrix = new THREE.Object3D()
    const trunks: Trunk[] = [...crossingSolids]
    const posts = yield* delineatorSteps(this.world, start, groundLayout.tileLength)
    yield
    const signs = yield* chevronSteps(this.world, start, groundLayout.tileLength)
    yield
    const boards = signBoards(this.world, start, groundLayout.tileLength)
    yield
    const kerbing = yield* kerbSteps(this.world, start, groundLayout.tileLength)
    yield
    const frame = [...posts.posts, ...signs.posts, ...boards.posts]
    trunks.push(...signs.feet, ...boards.feet, ...kerbing.solids)
    const line = yield* utilitySteps(this.world, start, groundLayout.tileLength)
    for (const pole of line.poles) trunks.push(poleSolid(pole))
    yield
    const falls = waterfallsNear(this.world, start + groundLayout.tileLength / 2)
    yield
    const spared = (x: number, s: number) => waterfallClearing(falls, x, s)
    const wet = (x: number, s: number) => fallsBarPlants(falls, x, s)
    const unbuilt = (x: number, s: number) =>
      !keptClear(this.world, x, s) &&
      !farmClearing(this.world, x, s) &&
      !villageClearing(this.world, x, s)
    const rebuild = () => roadsideClutter(this.world, start, groundLayout.tileLength, spared)
    const clutter = yield* clutterSteps(this.world, start, groundLayout.tileLength, spared)
    trunks.push(...clutter.feet)
    yield
    const steads = yield* homesteadSteps(this.world, start, groundLayout.tileLength)
    trunks.push(...steads.solids)
    yield
    const furniture = [...line.frames, ...kerbing.stones]
    if (steads.geometry) furniture.push(steads.geometry)
    const poles = yield* this.batchSteps(group, furniture, this.furnitureMaterial)
    if (poles) poles.castShadow = true
    const fencing = this.addMesh(group, clutter.geometry ?? noFence(), this.furnitureMaterial)
    fencing.castShadow = true
    fencing.visible = !!clutter.geometry
    const fenceWires = this.addMesh(group, clutter.wires ?? noWires(), this.wireMaterial)
    fenceWires.visible = !!clutter.wires
    this.clutters.set(id, { mesh: fencing, wires: fenceWires, rebuild })
    yield* this.batchSteps(group, line.wires, this.wireMaterial)
    yield
    const softs: Soft[] = []
    const discs = fieldDiscs(clutter.limits, start, this.world.settings.units)
    yield
    const stakes = yield* this.batchSteps(
      group,
      [...frame, ...boards.braces, ...discs.braces],
      this.furnitureMaterial,
    )
    const studs = yield* this.batchSteps(group, posts.reflectors, this.reflectorMaterial)
    if (stakes && studs)
      for (const [index, spot] of posts.spots.entries())
        softs.push({
          kind: 'post',
          x: spot.x,
          s: spot.s,
          top: spot.y + roadsideLayout.postHeight,
          radius: 0.08,
          down: false,
          flatten: (dirX, dirS) => {
            for (const [mesh, count] of [
              [stakes, delineatorVertices.post],
              [studs, delineatorVertices.reflector],
            ] as const) {
              const position = mesh.geometry.getAttribute('position')
              for (let vertex = index * count; vertex < index * count + count; vertex++) {
                const dx = position.getX(vertex) - spot.x
                const dy = position.getY(vertex) - spot.y
                const dz = position.getZ(vertex) - (start - spot.s)
                const along = dx * dirX - dz * dirS
                const laid = along * Math.cos(1.46) + dy * Math.sin(1.46)
                const height = dy * Math.cos(1.46) - along * Math.sin(1.46)
                position.setXYZ(
                  vertex,
                  spot.x + dx + (laid - along) * dirX,
                  spot.y + Math.max(0.03, height + 0.06),
                  start - spot.s + dz - (laid - along) * dirS,
                )
              }
              position.needsUpdate = true
            }
          },
        })
    this.softs.set(id, softs)
    yield
    yield* this.batchSteps(group, signs.panels, this.chevronMaterial)
    yield* this.batchSteps(group, [...boards.faces, ...discs.faces], this.signMaterial)
    yield* this.batchSteps(group, [...boards.backs, ...discs.backs], this.signBackMaterial)
    for (const fall of falls) {
      if (fall.s < start || fall.s >= start + groundLayout.tileLength) continue
      yield
      const water = this.addMesh(
        group,
        yield* waterfallSteps(this.world, fall, start),
        this.fallMaterial,
      )
      water.renderOrder = 2
      if (fall.cliff) continue
      yield
      this.addMesh(
        group,
        yield* cragSteps(
          this.world,
          fall,
          cragTones(this.world, fall, terrainColors(settings)),
          start,
        ),
        this.cragMaterial,
      ).castShadow = true
      trunks.push(...(yield* cragFootprintSteps(fall, this.world)))
    }
    yield
    for (const landmark of landmarksBetween(this.world, start, start + groundLayout.tileLength)) {
      yield
      const built = yield* landmarkSteps(landmark, start)
      if (built.body) this.addMesh(group, built.body, this.landmarkMaterial).castShadow = true
      if (built.glow) this.addMesh(group, built.glow, this.glowMaterial)
      trunks.push(...landmarkSolids(landmark))
    }
    yield* this.sections.placeSteps(group)
    yield
    const feet: number[] = []
    if (this.boulders && !this.boulders.failed) {
      const strewn = yield* boulderSteps(
        this.world,
        start,
        groundLayout.tileLength,
        random(Math.imul(id, 613) + settings.seed * 211 + 5),
      )
      yield
      const rubble = yield* rubbleSteps(
        this.world,
        start,
        groundLayout.tileLength,
        profile.roadside.rubble ?? 0,
      )
      yield
      const scree = yield* screeSteps(
        this.world,
        start,
        groundLayout.tileLength,
        profile.roadside.scree ?? 0,
      )
      yield
      const cut = yield* cuttingSteps(
        this.world,
        start,
        groundLayout.tileLength,
        random(Math.imul(id, 743) + settings.seed * 307 + 13),
      )
      yield
      const { clearBatch } = tileStreaming
      const scattered = yield* sift(
        [
          ...[...strewn, ...rubble, ...scree].filter((boulder) => !spared(boulder.x, boulder.s)),
          ...cut.filter(
            (boulder) =>
              !waterfallClearing(falls, boulder.x, boulder.s, waterfallLayout.cuttingView),
          ),
        ],
        (boulder) => unbuilt(boulder.x, boulder.s),
        clearBatch,
      )
      yield
      const { landscape } = settings
      const level = (x: number, s: number) => groundSurface.sample(x, s)
      for (const boulder of scattered)
        if (boulder.radius > 0)
          trunks.push(
            ...plantTrunks(
              landscape,
              boulder,
              plantSolids(landscape, boulder),
              level(boulder.x, boulder.s),
            ),
          )
      yield
      const flora = yield* floraSteps(this.world, start, groundLayout.tileLength, id)
      const planted = yield* sift(
        flora,
        (plant) =>
          !wet(plant.x, plant.s) &&
          unbuilt(plant.x, plant.s) &&
          !scattered.some(
            (rock) => Math.hypot(rock.x - plant.x, rock.s - plant.s) < rock.radius + 0.8,
          ),
        clearBatch,
      )
      yield
      for (const plant of planted)
        if (plant.radius > 0)
          trunks.push(
            ...plantTrunks(
              landscape,
              plant,
              leaningSolids(landscape, plant, level),
              level(plant.x, plant.s),
            ),
          )
      yield
      for (const plant of planted) {
        const kind = profile.kinds[plant.kind]
        if (kind?.leafy || kind?.drooping) feet.push(plant.x, plant.s, plant.size)
      }
      const list = [...scattered, ...planted]
      const seats = new Map<Boulder, StoneSeat>()
      for (const [index, stone] of list.entries()) {
        if (index && index % tileStreaming.stoneBatch === 0) yield
        seats.set(stone, stoneSeat(stone, landscape, level))
      }
      group.userData.stones = { list, seats, held: {} } satisfies PlacedStones
    }
    yield
    const beside = this.world.road(start + groundLayout.tileLength / 2).x
    const overhead = yield* sift(
      yield* woodlandTreeSteps(
        this.world,
        beside - canopyReach,
        start,
        canopyReach * 2,
        groundLayout.tileLength,
      ),
      (tree) => !wet(tree.x, tree.s) && unbuilt(tree.x, tree.s),
      tileStreaming.clearBatch,
    )
    yield
    const palms = low ? thinned(planting.palms) : planting.palms
    if (palms.length) {
      const pose = new THREE.Object3D()
      for (const [kind, geometry] of [...this.palms, this.fern].entries()) {
        const palm = kind !== fernKind
        const chosen = palms.filter((spot) => spot.kind === kind)
        if (!chosen.length) continue
        const mesh = instances(geometry, this.palmMaterial, chosen.length)
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const reachUp = geometry.boundingBox?.max.y ?? 0
        for (const [index, spot] of chosen.entries()) {
          const ground = groundSurface.sample(spot.x, spot.s)
          const depth = palmDepth(palm ? spot.size : 0, groundSurface.slope())
          pose.position.set(spot.x, ground - depth, start - spot.s)
          pose.rotation.set(0, spot.yaw, 0)
          pose.scale.setScalar(spot.size)
          pose.updateMatrix()
          mesh.setMatrixAt(index, pose.matrix)
          if (palm)
            trunks.push({
              x: spot.x,
              s: spot.s,
              radius: palmLayout.trunk * spot.size * 1.4,
              top: spot.ground + reachUp * spot.size,
              material: 'tree',
            })
        }
        mesh.count = chosen.length
        mesh.castShadow = palm
        mesh.receiveShadow = true
        mesh.instanceMatrix.needsUpdate = true
        this.stepped.add(mesh, this.frondsOf(kind, geometry))
        group.add(mesh)
        yield
      }
    }
    yield
    const { thicket: hedging = 0, scrub: scrubbing = 0 } = profile.roadside
    const hedges = yield* thicketSteps(this.world, start, groundLayout.tileLength, hedging)
    yield
    const scrubs = yield* scrubSteps(this.world, start, groundLayout.tileLength, scrubbing)
    yield
    const thicket = yield* sift(
      [...hedges, ...scrubs],
      (shrub) => !wet(shrub.x, shrub.s) && !farmClearing(this.world, shrub.x, shrub.s),
      tileStreaming.treeBatch,
    )
    yield
    const shades: number[] = []
    const casters: Caster[] = []
    const relief = evergreenRelief(profile.foliage)
    const leafage = leafageOf(profile)
    const leaves = leafSeason(settings)
    const crowds = new Map<object, number>()
    if (leafage)
      for (const plants of [planting.plants, thicket]) {
        const crowd = yield* crowdSteps(plants)
        yield* unevenSteps(plants, crowd)
        yield
        for (let index = 0; index < plants.length; index++)
          crowds.set(plants[index] as object, crowd[index] ?? 0)
        yield
      }
    for (let variant = 0; variant < treeVariants; variant++) {
      const winter = leafSeason(settings) === 'winter'
      const geometry =
        winter && variant >= 2 && variant < 4
          ? this.foliage.winterShrubGeometries[variant - 2]
          : this.foliage.treeGeometries[variant]
      if (!geometry) continue
      const shrub = variant >= 2 && variant < 4
      const sown = planting.plants.filter((plant) => plant.variant === variant)
      const count = sown.length
      const hedge = shrub ? thicket.filter((plant) => plant.variant === variant && !plant.dust) : []
      const dusty = shrub ? thicket.filter((plant) => plant.variant === variant && plant.dust) : []
      const sow = (mesh: THREE.InstancedMesh, index: number, plant: (typeof thicket)[number]) => {
        const ground = groundSurface.sample(plant.x, plant.s) - rootLayout.recess
        const { normal } = groundSurface
        matrix.position.set(plant.x, ground, start - plant.s)
        softs.push(
          bush(mesh, index, plant.x, plant.s, plant.width, ground + plant.height * bushBody),
        )
        shades.push(plant.x, plant.s, plant.width)
        feet.push(plant.x, plant.s, plant.width)
        mesh.setMatrixAt(
          index,
          followSlope(
            plantPose(matrix, plant.x, plant.s, plant.yaw, plant.width, plant.height),
            -normal.x / normal.y,
            normal.z / normal.y,
          ),
        )
        mesh.setColorAt(
          index,
          sownTint(color, plant, plant.shade, crowds.get(plant) ?? 0, leafage, relief, leaves),
        )
      }
      if (dusty.length) {
        const scrub = instances(geometry, this.foliage.dustMaterial, dusty.length)
        scrub.userData.shrub = true
        for (const [index, plant] of dusty.entries()) {
          if (index && index % tileStreaming.treeBatch === 0) yield
          sow(scrub, index, plant)
        }
        scrub.count = dusty.length
        scrub.castShadow = true
        scrub.customDepthMaterial = this.foliage.shadowMaterial
        group.add(scrub)
        yield
        const cells = yield* readSteps(scrub, tileStreaming.treeBatch)
        this.trees.adopt(scrub, this.foliage.farPlant(variant, winter), cells)
        yield
      }
      if (!count && !hedge.length) continue
      const trees = instances(geometry, this.foliage.treeMaterial, count + hedge.length)
      trees.userData.shrub = shrub
      let placed = 0
      for (const [i, plant] of sown.entries()) {
        if (i && i % tileStreaming.treeBatch === 0) yield
        const { x, s, width, height } = plant
        const surface = groundSurface.sample(x, s)
        const slope = groundSurface.slope()
        if (!shrub && this.farShadows)
          casters.push(groundCaster(plant, surface, groundSurface.normal))
        const { normal } = groundSurface
        const [slopeX, slopeS] = [-normal.x / normal.y, normal.z / normal.y]
        const root = shrub
          ? surface - rootLayout.recess
          : rootLevel(standing, x, s, width, surface, slope)
        matrix.position.set(x, root, start - s)
        if (!shrub)
          trunks.push({
            x,
            s,
            radius: trunkRadius(width),
            top: matrix.position.y + height,
            material: 'tree',
          })
        else softs.push(bush(trees, placed, x, s, width, matrix.position.y + height * bushBody))
        shades.push(x, s, width)
        if (shrub) feet.push(x, s, width)
        const pose = plantPose(matrix, x, s, plant.yaw, width, height)
        if (shrub) followSlope(pose, slopeX, slopeS)
        trees.setMatrixAt(placed, pose)
        trees.setColorAt(
          placed++,
          sownTint(color, plant, plant.tone, crowds.get(plant) ?? 0, leafage, relief, leaves),
        )
      }
      for (const [index, plant] of hedge.entries()) {
        if (index % tileStreaming.treeBatch === 0) yield
        sow(trees, placed++, plant)
      }
      trees.count = placed
      trees.castShadow = true
      trees.customDepthMaterial = this.foliage.shadowMaterial
      group.add(trees)
      yield
      const cells = yield* readSteps(trees, tileStreaming.treeBatch)
      this.trees.adopt(trees, this.foliage.farPlant(variant, winter), cells)
      yield
    }
    if (casters.length) group.userData.casters = packCasters(spacedCasters(casters))
    if (this.shadeMaterial && shades.length) {
      const cover = yield* CanopyIndex.steps(shades)
      this.pools.set(id, cover)
      yield
      const spots = [...shades, ...(yield* contactSteps(cover, feet))]
      const pools = instances(this.shadeDisc, this.shadeMaterial, spots.length / 3)
      pools.name = 'shade'
      pools.renderOrder = 1
      const pool = new THREE.Matrix4()
      for (let index = 0; index < spots.length; index += 3) {
        if (index && index % (tileStreaming.shadeBatch * 3) === 0) yield
        const x = spots[index] ?? 0
        const s = spots[index + 1] ?? 0
        const reach = (spots[index + 2] ?? 1) * canopyShade.spread
        const height = groundSurface.sample(x, s)
        const normal = groundSurface.normal
        pool.makeScale(reach, 1, reach)
        pool.elements[1] = (-normal.x / normal.y) * reach
        pool.elements[9] = (-normal.z / normal.y) * reach
        pool.setPosition(x, height + canopyShade.lift, start - s)
        pools.setMatrixAt(index / 3, pool)
      }
      group.add(pools)
      yield
    }
    const count = this.software
      ? 600
      : this.quality === 'low'
        ? Math.min(2800, profile.grass)
        : profile.grass
    const creep =
      this.software || this.quality === 'low'
        ? 0
        : Math.round(count * creepLook.share[settings.roadWear])
    yield
    const grass = instances(this.blade, this.bladeMaterial, count + creep)
    yield
    const canopy = this.shadeMaterial
      ? yield* CanopyIndex.steps([
          ...shades,
          ...overhead.flatMap((tree) => [tree.x, tree.s, tree.width]),
        ])
      : null
    yield
    grass.name = 'meadow'
    group.userData.grass = grass
    grass.receiveShadow = true
    let placedGrass = 0
    const patches = profile.tuftPatches
    const tries = patches ? count * 2.2 : count
    for (let i = 0; i < tries && placedGrass < count; i++) {
      if (i && i % tileStreaming.grassBatch === 0) yield
      const s = start + rng() * groundLayout.tileLength,
        d =
          (rng() > 0.5 ? 1 : -1) *
          (halfWidth + roadLayout.shoulder + 0.15 + vergeStart(s) + rng() ** 2.2 * (23 - widening))
      const road = this.world.road(s, grassRoad)
      const x = road.x + d
      if (keptClear(this.world, x, s)) continue
      if (patches && rng() > patchiness(this.world, x, s, patches)) continue
      const roadsideDistance = Math.abs(roadDistance(this.world, x, s))
      if (roadsideDistance < halfWidth + roadLayout.shoulder) continue
      const elevation = groundSurface.sample(x, s)
      if (elevation < 0.3 || groundSurface.normal.y < 0.65) continue
      if (elevation - road.y > 0.15 && Math.abs(d) < 18.5) {
        const slope = Math.abs(groundSurface.normal.x / groundSurface.normal.y)
        if (rng() < clamp((slope - 0.55) / 0.4, 0, 1)) continue
      }
      matrix.position.set(x, elevation, start - s)
      matrix.rotation.set(0, rng() * 6.28, 0)
      const roadsideScale = (roadsideDistance - halfWidth - 0.05) / this.bladeFootprint
      matrix.scale.set(
        Math.min(0.8 + rng() * 0.8, roadsideScale),
        (0.55 + rng() * 0.65) *
          vergeHeight(roadsideDistance - halfWidth - roadLayout.shoulder) *
          vergeBand(roadsideDistance - halfWidth - roadLayout.shoulder, s) *
          slopeHeight(groundSurface.normal.y),
        Math.min(0.8 + rng() * 0.8, roadsideScale),
      )
      matrix.updateMatrix()
      placeGrassOnGround(matrix.matrix, groundSurface, start)
      grass.setMatrixAt(placedGrass, matrix.matrix)
      color
        .copy(base)
        .lerp(light, 0.12 + rng() * 0.7)
        .multiplyScalar(0.88 + rng() * 0.2)
      tintTuft(color, this.world, x, s, elevation, groundSurface.normal.y)
      if (canopy) color.multiplyScalar(tuftLight(canopy.cover(x, s)))
      grass.setColorAt(placedGrass++, color)
    }
    yield
    for (let i = 0; i < creep; i++) {
      if (i && i % tileStreaming.grassBatch === 0) yield
      const along = start + rng() * groundLayout.tileLength
      const side = rng() > 0.5 ? 1 : -1
      const { x, s } = creepSpot(this.world, along, side, rng())
      if (keptClear(this.world, x, s)) continue
      const [least, most] = creepLook.scale
      const [low, high] = creepLook.height
      const spread = least + rng() * (most - least)
      matrix.position.set(x, this.world.surface(x, s).height, start - s)
      matrix.rotation.set(0, rng() * 6.28, 0)
      matrix.scale.set(spread, (low + rng() * (high - low)) * vergeHeight(0), spread)
      matrix.updateMatrix()
      grass.setMatrixAt(placedGrass, matrix.matrix)
      color
        .copy(base)
        .lerp(light, rng() * 0.5)
        .multiplyScalar(0.8 + rng() * 0.15)
      grass.setColorAt(placedGrass++, color)
    }
    yield
    grass.count = placedGrass
    grass.geometry = this.blade
    if (this.software) {
      yield* boundSteps(grass)
      yield
      if (grass.boundingSphere) grass.boundingSphere.radius += grassSway
      if (!placedGrass) grass.layers.disableAll()
      group.add(grass)
    } else {
      const { tileLength } = groundLayout
      const { end } = grassViewDistance
      const rows = yield* meadowRowSteps(grass, start, tileLength, end, grassSway)
      group.userData.grass = rows
      group.add(rows)
    }
    yield* this.stoneSteps(id, group)
    yield* this.sections.placeSteps(group)
    this.trunks.set(id, trunks)
    this.fences.set(id, clutter.spans)
    this.tiles.set(id, group)
    this.scene.add(group)
  }
  update(s: number, time: number, cameraS: number, x = this.world.road(s).x) {
    this.windTime.value = time
    driftClouds(time, originSteps.value)
    this.birds?.update(time, cameraS)
    const breeze = this.foliage.wind.value
    const weather = this.world.settings.weather
    const strength =
      weather === 'storm'
        ? 4.5
        : weather === 'rain'
          ? 2.2
          : weather === 'overcast'
            ? 1.4
            : weather === 'fog'
              ? 0.2
              : 0.82
    breeze.y = THREE.MathUtils.damp(breeze.y, strength, 0.9, Math.max(0, time - breeze.x))
    breeze.x = time
    this.roadSurface.update(this.world.bed, s)
    const light = this.quality === 'low'
    const ahead = this.software ? lightReach.softwareAhead : light ? lightReach.ahead : 14
    const floor = retireLine(this.wallAt())
    const { current, first } = corridorTiles(s, ahead, this.wallAt())
    const cameraTile = Math.floor(cameraS / groundLayout.tileLength)
    const near = Math.min(current, cameraTile) - 1
    const far = Math.max(current, cameraTile) + 1
    const rowsFor = (id: number) =>
      this.software && (id < near || id > far) ? groundLayout.distantRows : groundLayout.fullRows
    const outside = (id: number) => id < first || id > current + ahead
    this.tiles.forEach((group, id) => {
      if (outside(id)) this.removeTile(id, group)
    })
    this.builds.forEach((build, id) => {
      if (!outside(id)) return
      this.disposeGroup(build.group)
      this.builds.delete(id)
    })
    let missing = 0
    for (let id = first; id <= current + ahead; id++)
      if (!this.tiles.has(id) && !this.builds.has(id)) missing++
    const jump = this.software && missing > tileStreaming.jump && !this.rebuilding
    const moved = leapt(this.along, s)
    const under = tilesUnder(s, cameraS, groundLayout.tileLength)
    const urgent = (id: number) => {
      if (this.software) return jump || id <= far + tileStreaming.lead
      if (moved) return id >= near && id <= far + tileStreaming.lead
      return id >= under.from && id <= under.to
    }
    this.current = current
    this.along = s
    this.pace.observe(s, time)
    for (let id = first; id <= current + ahead; id++) {
      if (this.tiles.has(id)) continue
      let build = this.builds.get(id)
      if (!build) {
        const group = new StaticGroup()
        build = { group, steps: this.buildTile(id, rowsFor(id), group), spent: 0 }
        this.builds.set(id, build)
      }
      const immediate = this.rebuilding
        ? !this.software &&
          id >= Math.floor((s - tileStreaming.rebuildBehind) / groundLayout.tileLength) &&
          id <= Math.floor((s + tileStreaming.rebuildAhead) / groundLayout.tileLength)
        : urgent(id)
      if (immediate) {
        const began = performance.now()
        while (!build.steps.next().done);
        if (!this.rebuilding) this.pace.built(build.spent + performance.now() - began)
        this.builds.delete(id)
      }
    }
    const opened = performance.now()
    const lead = buildLead(this.pace.speed)
    const prefetch = lead > 0 ? { x: this.world.road(s + lead).x, s: s + lead, reach: lead } : null
    this.open.field.under =
      !moved && this.carpeted(x, s) ? Number.NEGATIVE_INFINITY : lodGuard.under
    this.open.far.aim(x, s)
    this.open.field.update(x, s, floor, prefetch)
    setFarGround(this.open.field.layout.reach, this.world.road(s).y)
    this.scenery.field.far = farFade(this.quality === 'low', this.pace.speed)
    this.scenery.update(x, s, floor, prefetch)
    if (this.farShores) {
      const nodes = this.shoreNodes
      nodes.length = 0
      for (const tile of this.scenery.field.visible()) if (tile.amount >= 1) nodes.push(tile.node)
      this.farShores.update(x, s, nodes, this.scenery.field.layout.leaf)
    }
    this.stream(performance.now() - opened)
    if (this.kept && !this.rebuilding && !this.scenery.field.waiting) this.dropSolids()
    this.relight(x, s, time)
    this.foresee(s)
    const settling =
      moved || this.rebuilding ? Number.POSITIVE_INFINITY : tileStreaming.settleBudget
    const settleBy = performance.now() + settling
    this.tiles.forEach((group, id) => {
      if (performance.now() <= settleBy)
        this.settleStones(id, group, s - current * groundLayout.tileLength)
      const gap = id - current
      const close = castsShadow(gap, light)
      if (group.userData.close !== close) {
        group.userData.close = close
        for (const child of group.children)
          if (child instanceof THREE.InstancedMesh && child.customDepthMaterial)
            child.castShadow = close
      }
      const shade = group.getObjectByName('shade')
      if (shade) shade.visible = shadeShowing(gap)
      const rows = rowsFor(id)
      if (group.userData.groundRows !== rows) {
        const ground = group.getObjectByName('ground')
        if (ground instanceof THREE.Mesh) {
          const { base, light } = terrainColors(this.world.settings)
          ground.geometry.dispose()
          ground.geometry = groundGeometry(
            this.world,
            id * groundLayout.tileLength,
            base,
            light,
            rows,
          )
          const skirt = group.getObjectByName('ground-skirt')
          if (skirt instanceof THREE.Mesh) {
            skirt.geometry.dispose()
            skirt.geometry = edgeSkirt(ground.geometry, rows)
          }
          group.userData.groundRows = rows
          group.userData.sampler = undefined
          const sampler = new GroundSampler(
            ground.geometry,
            id * groundLayout.tileLength,
            rows,
            this.openAt,
          )
          const level = (x: number, s: number) => sampler.sample(x, s)
          const matrix = new THREE.Matrix4()
          const { grass } = group.userData
          if (grass instanceof MeadowRows)
            grass.reseat((tuft) => placeGrassOnGround(tuft, sampler, id * groundLayout.tileLength))
          else if (grass instanceof THREE.InstancedMesh) {
            for (let index = 0; index < grass.count; index++) {
              grass.getMatrixAt(index, matrix)
              placeGrassOnGround(matrix, sampler, id * groundLayout.tileLength)
              grass.setMatrixAt(index, matrix)
            }
            grass.instanceMatrix.needsUpdate = true
          }
          for (const plant of group.children) {
            if (
              !(plant instanceof THREE.InstancedMesh) ||
              (plant.material !== this.foliage.treeMaterial &&
                plant.material !== this.foliage.dustMaterial)
            )
              continue
            for (let index = 0; index < plant.count; index++) {
              plant.getMatrixAt(index, matrix)
              const [across = 0, rise = 0, along = 0] = matrix.elements
              const x = matrix.elements[12]
              const s = id * groundLayout.tileLength - matrix.elements[14]
              const surface = sampler.sample(x, s)
              const width = Math.hypot(across, rise, along)
              matrix.elements[13] = plant.userData.shrub
                ? surface - rootLayout.recess
                : rootLevel(level, x, s, width, surface, sampler.slope())
              plant.setMatrixAt(index, matrix)
            }
            plant.instanceMatrix.needsUpdate = true
            plant.computeBoundingSphere()
          }
        }
      }
      const grass = group.getObjectByName('meadow')
      if (grass)
        grass.visible =
          id * groundLayout.tileLength < cameraS + grassViewDistance.end &&
          (id + 1) * groundLayout.tileLength > cameraS - grassViewDistance.end
    })
    this.meadow?.update(x, s)
    this.boulders?.follow(s)
    let from = current
    let to = current
    while (this.tiles.has(from - 1)) from--
    while (this.tiles.has(to + 1)) to++
    if (this.tiles.has(current))
      this.openMaterial.corridorSpan.value.set(
        from * groundLayout.tileLength - originAlong(),
        (to + 1) * groundLayout.tileLength - originAlong(),
      )
    else this.openMaterial.corridorSpan.value.set(1, 0)
    this.sections.update(this.pace.speed > 0)
  }
  orderMeadow(camera: THREE.Camera) {
    this.meadowTiles.length = 0
    for (const group of this.tiles.values()) this.meadowTiles.push(group.userData.grass)
    this.meadowOrder.arrange(this.meadowTiles, camera)
  }
  dressGrass(settings: Settings) {
    const leafage = seasonLook(settings)?.snow
      ? null
      : leafageOf(landscapeProfiles[settings.landscape])
    this.grassDead.value.set(grassDead(settings.season))
    this.grassBloom.value = grassBloom[settings.season]
    gradeTurf(this.turf, leafage)
    this.straw.value.copy(this.grassMaterial.fieldUniforms.fieldDryGrass.value)
    const straws = leafage?.turf.straw
    const straw = straws?.[settings.season] ?? straws?.autumn
    if (straw) this.straw.value.set(straw)
  }
  tintFoliage(settings: Settings) {
    const tint = landscapeProfiles[settings.landscape].foliage
    this.foliage.grade(leafageOf(landscapeProfiles[settings.landscape]))
    for (const material of [this.foliage.treeMaterial, this.foliage.dustMaterial]) {
      material.color
        .set(tint ?? '#ffffff')
        .multiplyScalar((tint ? foliageWarmth : 1) * soaked(this.soaking, 'leaf'))
      material.emissive.set(palettes[leafSeason(settings)].tree).multiplyScalar(0.012)
    }
  }
  soak(level: number) {
    this.roadWetness.value = level
    const step = Math.round(level * soakLook.steps) / soakLook.steps
    if (step === this.soaking) return
    this.soaking = step
    this.tintFoliage(this.world.settings)
    const { gloss } = soakLook
    for (const material of [this.foliage.treeMaterial, this.foliage.dustMaterial])
      material.roughness = 1 - gloss.leaf * step
    this.palmMaterial.color.setScalar(soaked(step, 'leaf'))
    this.bladeMaterial.color.setScalar(soaked(step, 'grass'))
    this.roamingMaterial.color.copy(this.bladeMaterial.color)
    for (const material of [this.grassMaterial, this.openMaterial, this.cragMaterial]) {
      material.color.setScalar(soaked(step, 'ground'))
      material.roughness = 1 - gloss.ground * step
    }
    this.boulders?.soak(step)
  }
  lightGround(dim: number) {
    const share = groundLightLeft(dim)
    this.foliage.lightGround(share)
    lightPlants(share)
  }
  setNight(dark: boolean) {
    this.foliage.treeMaterial.emissiveIntensity = dark ? 0.1 : 1
    this.foliage.dustMaterial.emissiveIntensity = dark ? 0.1 : 1
    this.glowMaterial.color.setScalar(dark ? 3.2 : 1.1)
    this.reflectorMaterial.emissiveIntensity = dark ? 1.8 : 0.25
    this.fallShade.value = dark ? waterfallLayout.nightShade : 1
    this.birds?.setDaylight(!dark)
  }
  prime(s: number, budget: number, x = this.world.road(s).x, plants = true) {
    const settings = this.world.settings
    const deadline = performance.now() + budget
    let ready = 0
    const ids = primedTiles(s)
    for (const id of ids) {
      if (this.tiles.has(id)) {
        ready++
        continue
      }
      let build = this.builds.get(id)
      if (!build) {
        if (this.scout?.expects(tileKey(id), settings)) break
        const group = new StaticGroup()
        build = { group, steps: this.buildTile(id, groundLayout.fullRows, group), spent: 0 }
        this.builds.set(id, build)
      }
      while (performance.now() < deadline) {
        if (!build.steps.next().done) continue
        this.builds.delete(id)
        ready++
        break
      }
      if (performance.now() >= deadline) break
    }
    const strips = ids.length
    const laid = ready / (strips + 1)
    if (!plants) return ready < strips ? laid : 1
    if (performance.now() >= deadline) return laid
    const floor = retireLine(this.wallAt())
    const { scout } = this
    this.aimLight(x, s)
    const lit = () => {
      if (scout?.expects(lightKey, settings)) return false
      const baked = scout?.takeLight(settings)
      if (baked) this.light.adopt(baked)
      return this.light.prime(deadline)
    }
    const planted =
      this.scenery.field.prime(
        x,
        s,
        floor,
        deadline,
        (node) => scout?.expects(groveKey(node), settings) ?? false,
      ) &&
      this.open.field.prime(
        x,
        s,
        floor,
        deadline,
        (node) => scout?.expects(nodeKey(node), settings) ?? false,
      ) &&
      lit()
    return planted && ready === strips ? 1 : laid
  }
  grassCover(cover: THREE.Object3D[]) {
    if (this.meadow) cover.push(this.meadow.mesh)
    for (const group of this.tiles.values())
      if (group.userData.grass instanceof THREE.Object3D) cover.push(group.userData.grass)
    return cover
  }
  shadeAt(x: number, s: number) {
    const tile = Math.floor(s / groundLayout.tileLength)
    let open = 1
    for (let id = tile - 1; id <= tile + 1; id++) {
      const pools = this.pools.get(id)
      if (pools) open *= 1 - pools.cover(x, s)
    }
    return 1 - open * (1 - this.scenery.shadeAt(x, s))
  }
  fencesNear(s: number, out: FenceSpan[], reach = 12) {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) {
      const spans = this.fences.get(id) ?? this.kept?.fences.get(id)
      if (!spans) continue
      for (const span of spans)
        if (Math.min(span.as, span.bs) - reach < s && Math.max(span.as, span.bs) + reach > s)
          out.push(span)
    }
  }
  refreshFences(places: readonly number[]) {
    const tiles = new Set<number>()
    for (const s of places) {
      const tile = Math.floor(s / groundLayout.tileLength)
      for (let id = tile - 1; id <= tile + 1; id++) tiles.add(id)
    }
    for (const id of tiles) {
      const clutter = this.clutters.get(id)
      if (!clutter) continue
      const fresh = clutter.rebuild()
      for (const [mesh, geometry, none] of [
        [clutter.mesh, fresh.geometry, noFence],
        [clutter.wires, fresh.wires, noWires],
      ] as const) {
        mesh.geometry.dispose()
        mesh.geometry = geometry ?? none()
        mesh.visible = !!geometry
      }
    }
  }
  keepSolids(s: number, x: number) {
    const { kept } = this
    this.kept = {
      trunks: new Map([...(kept?.trunks ?? []), ...this.trunks]),
      fences: new Map([...(kept?.fences ?? []), ...this.fences]),
      loose: [...(kept?.loose ?? []), ...this.scenery.trunksNear(x, s, keptReach)],
    }
  }
  dropSolids() {
    this.kept = null
  }
  solidsOf(id: number) {
    return this.trunks.get(id) ?? this.kept?.trunks.get(id)
  }
  *groveTrunks(s: number, x: number) {
    yield* this.scenery.trunksNear(x, s)
    if (this.kept) yield* this.kept.loose
  }
  *trunksNear(s: number, x: number) {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) yield* this.solidsOf(id) ?? []
    yield* this.groveTrunks(s, x)
  }
  trunksAround(s: number, x: number, index: TrunkIndex, out: Trunk[]) {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) {
      const trunks = this.solidsOf(id)
      if (trunks) index.collect(trunks, x, s, out)
    }
    if (this.kept) index.collect(this.kept.loose, x, s, out)
    this.scenery.trunksAround(x, s, index.margin, out)
  }
  foresee(s: number) {
    const now = performance.now()
    const deadline = Math.min(
      now + foresight.budget,
      Math.max(this.streamed, now + foresight.least),
    )
    const until = s + foresight.reach
    const asked = farmsAskUntil(until)
    const falls = (Math.floor(asked / waterfallStretch) + 1) * waterfallStretch
    if (
      prepareCrossings(this.world, s, falls, deadline) &&
      prepareGarages(this.world, s, asked, deadline) &&
      prepareWaterfalls(this.world, s, asked, deadline)
    )
      prepareFarmsteads(this.world, s, until, deadline)
  }
  private carpeted(x: number, s: number) {
    const { from, to } = tilesUnder(s, s, groundLayout.tileLength)
    for (let id = from; id <= to; id++) if (!this.tiles.has(id)) return false
    return Math.abs(roadDistance(this.world, x, s)) < groundLayout.reach / 2
  }
  urgentAt() {
    const at: number[] = []
    for (const id of this.builds.keys())
      if (id >= this.current) at.push((id - 1 - tileStreaming.lead) * groundLayout.tileLength)
    return at.sort((a, b) => a - b)
  }
  private aimLight(x: number, s: number) {
    const { landscape } = this.world.settings
    this.light.follow(x, s, this.world.course, !this.software && shadesItself(landscape))
  }
  private *roadsideCasters() {
    for (const [id, group] of this.tiles) {
      const casters = group.userData.casters as Float64Array | undefined
      if (casters && castsAfar(id - this.current)) yield casters
    }
  }
  relight(x: number, s: number, time: number) {
    this.aimLight(x, s)
    const { driving, waiting } = tileStreaming.light
    const share = this.light.covered ? driving : waiting
    this.light.work(Math.min(this.streamed, performance.now() + share))
    this.light.advance(time)
  }
  stream(spent = 0) {
    if (!this.builds.size) this.rebuilding = false
    if (this.retired.length > tileStreaming.retiredHeld) {
      const overdue = this.retired.shift()
      if (overdue) this.disposeGroup(overdue)
    }
    const least = this.rebuilding
      ? this.software
        ? this.unhurried
          ? tileStreaming.unhurriedRefresh
          : tileStreaming.softwareRefresh
        : tileStreaming.refreshBudget
      : this.builds.size > tileStreaming.jump
        ? tileStreaming.refreshBudget
        : tileStreaming.budget
    const urgent = this.urgentAt()
    const budget = this.rebuilding
      ? least
      : this.purse.open(
          this.pace.budget(tileStreaming.budget, this.along, urgent),
          this.pace.budget(least, this.along, urgent),
          spent,
        )
    const began = performance.now()
    this.streamed = began + budget
    const waiting = this.open.field.pending + this.scenery.field.pending
    const behind = [...this.builds.keys()].some(
      (id) => id >= this.current && id <= this.current + 1 + tileStreaming.lead,
    )
    const deadline = began + (waiting && !behind ? budget / 2 : budget)
    const priority = (id: number) =>
      id >= this.current ? id - this.current : (this.current - id) * 3
    for (const [id, build] of [...this.builds].sort((a, b) => priority(a[0]) - priority(b[0]))) {
      const started = performance.now()
      let done = false
      while (performance.now() < deadline) {
        if (build.steps.next().done) {
          done = true
          break
        }
      }
      build.spent += performance.now() - started
      if (done) {
        this.builds.delete(id)
        if (!this.rebuilding) this.pace.built(build.spent)
      }
      if (performance.now() >= deadline) break
    }
    const starved = this.woodlandWait > tileStreaming.woodlandPatience
    const grounded = this.open.field.work(
      began + budget * (starved ? 1 - tileStreaming.woodlandShare : 1),
    )
    if (this.open.field.covering) return
    this.woodlandWait = !grounded && this.scenery.field.waiting ? this.woodlandWait + 1 : 0
    if (!grounded && !starved) return
    if (!this.scenery.field.work(began + budget)) return
    if (!grounded || this.builds.size) return
    const group = this.retired.pop()
    if (group) this.disposeGroup(group)
  }
  settleStones(id: number, group: THREE.Group, into: number = looseTrail) {
    if (this.stonesShown(id, group, into) !== null) finished(this.stoneSteps(id, group, into))
  }
  private stonesShown(id: number, group: THREE.Group, into: number) {
    const stones = group.userData.stones as PlacedStones | undefined
    if (!stones || !this.boulders) return null
    const gap = id - this.current
    const low = this.quality === 'low'
    const shown =
      stoneShowing(gap, low) === null ? 'none' : looseShowing(gap, low, into) ? 'all' : 'fixed'
    return stones.shown === shown && group.userData.loaded === this.boulders.revision ? null : shown
  }
  *stoneSteps(id: number, group: THREE.Group, into: number = looseTrail): Steps<void> {
    const stones = group.userData.stones as PlacedStones | undefined
    if (!stones || !this.boulders) return
    if (stones.ready?.fixed.revision !== this.boulders.revision) {
      const seatOf = (stone: Boulder) => stones.seats.get(stone) as StoneSeat
      const { settleBatch } = tileStreaming
      const split = stonesFor(stones.list, 0, false)
      const fixed = yield* this.boulders.prepareSteps(split.fixed, seatOf, settleBatch)
      const loose = yield* this.boulders.prepareSteps(split.loose, seatOf, settleBatch)
      if (fixed.revision === loose.revision) stones.ready = { fixed, loose }
      yield
    }
    this.showStones(id, group, into)
  }
  private showStones(id: number, group: THREE.Group, into: number) {
    const shown = this.stonesShown(id, group, into)
    const stones = group.userData.stones as PlacedStones | undefined
    if (shown === null || !stones?.ready || !this.boulders) return
    const { held, ready } = stones
    const gap = id - this.current
    const low = this.quality === 'low'
    const release = () => {
      held.fixed?.()
      held.loose?.()
      held.fixed = held.loose = undefined
    }
    if (group.userData.loaded !== ready.fixed.revision) release()
    stones.shown = shown
    group.userData.loaded = ready.fixed.revision
    group.userData.release = release
    const bands = {
      fixed: stoneShowing(gap, low),
      loose: looseShowing(gap, low, into) ? ('loose' as const) : null,
    }
    for (const part of ['fixed', 'loose'] as const) {
      const band = bands[part]
      if (band) held[part] ??= this.boulders.show(ready[part], band)
      else {
        held[part]?.()
        held[part] = undefined
      }
    }
  }
  disposeGroup(group: THREE.Group) {
    group.userData.release?.()
    group.userData.release = undefined
    group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      if (o instanceof THREE.Mesh && !this.sharedGeometries.includes(o.geometry))
        o.geometry.dispose()
    })
  }
  removeTile(id: number, group: THREE.Group) {
    this.scene.remove(group)
    group.userData.release?.()
    group.userData.release = undefined
    this.retired.push(group)
    this.tiles.delete(id)
    this.trunks.delete(id)
    this.fences.delete(id)
    this.clutters.delete(id)
    this.pools.delete(id)
    this.softs.delete(id)
  }
  clear() {
    for (const [id, group] of this.tiles) this.removeTile(id, group)
    this.open.field.clear()
    this.open.pool.clear()
    this.scenery.field.clear()
    this.farShores?.clear()
    this.along = Number.NaN
    this.purse.reset()
    for (const build of this.builds.values()) this.disposeGroup(build.group)
    this.builds.clear()
    for (const group of this.retired.splice(0)) this.disposeGroup(group)
  }
  setDetail(quality: Settings['quality']) {
    const previous = this.blade
    this.quality = quality
    if (previous !== this.blade) {
      if (this.meadow) this.meadow.mesh.geometry = this.blade
      for (const tile of this.tiles.values()) {
        const grass = tile.userData.grass
        if (grass instanceof MeadowRows) grass.dress(this.blade)
        else if (grass instanceof THREE.InstancedMesh) grass.geometry = this.blade
      }
    }
    this.scenery.quality = quality
    this.birds?.setDetail(quality === 'low')
    this.open.field.rear = rearDetail(quality)
    this.grassMaterial.fieldUniforms.fieldFarBump.value = farReliefBump(quality)
    const view = viewLayouts(quality, this.software)
    this.open.field.layout = view.open
    this.scenery.field.layout = view.scenery
    this.fogFloor = view.fog
    if (quality === 'low') {
      for (const tile of this.tiles.values()) {
        const grass = tile.userData.grass
        if (grass instanceof MeadowRows) grass.thin(2800)
        else if (grass instanceof THREE.InstancedMesh) grass.count = Math.min(grass.count, 2800)
      }
    }
  }
  refresh(settings: Settings, quality: Settings['quality']) {
    const texts = () => this.grassMaterial.version + this.roadMaterial.version
    const before = texts()
    this.clear()
    this.setDetail(quality)
    this.rebuilding = true
    this.boulders?.use(settings.landscape, settings.season)
    this.foliage.use(
      landscapeProfiles[settings.landscape].trees,
      landscapeProfiles[settings.landscape].boles,
    )
    this.foliage.repaint(leafSeason(settings))
    this.tintFoliage(settings)
    this.grassMaterial.setAppearance(settings)
    this.roadSurface.dress(settings.landscape, settings.season)
    this.dressGrass(settings)
    this.birds?.reset()
    if (this.meadow) {
      this.meadow.palette = terrainColors(settings)
      this.meadow.reset()
    }
    return texts() !== before
  }
  coverEdges(sampled: boolean) {
    this.boulders?.coverEdges(sampled)
    for (const material of [
      this.foliage.treeMaterial,
      this.foliage.dustMaterial,
      this.bladeMaterial,
      this.roamingMaterial,
    ]) {
      if (material.alphaToCoverage === sampled) continue
      material.alphaToCoverage = sampled
      material.needsUpdate = true
    }
    this.trees.coverEdges()
  }
  dispose() {
    this.scout?.dispose()
    this.clear()
    if (this.meadow) {
      this.scene.remove(this.meadow.mesh)
      this.meadow.dispose()
    }
    this.birds?.dispose()
    this.sections.dispose()
    for (const material of this.materials) material.dispose()
    this.glowMaterial.dispose()
    this.shadeMaterial?.alphaMap?.dispose()
    this.shadeMaterial?.dispose()
    this.shadeDisc.dispose()
    this.chevronMaterial.map?.dispose()
    this.fullBlade.dispose()
    this.lightBlade.dispose()
    this.bladeTexture.dispose()
    this.trees.dispose()
    this.foliage.dispose()
    this.asphalt.dispose()
    if (this.boulders) this.scene.remove(this.boulders.group)
    this.boulders?.dispose()
    this.roadPhoto?.albedo.dispose()
    this.roadPhoto?.normal.dispose()
    this.roadSurface.dispose()
    this.fallWarmUp.removeFromParent()
    this.fallWarmUp.geometry.dispose()
    this.groundTexture.dispose()
    this.scene.remove(this.open.group, this.scenery.group)
    this.farShores?.dispose()
    this.farShadows?.dispose()
  }
}
