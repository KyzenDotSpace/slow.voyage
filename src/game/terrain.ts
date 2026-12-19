import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { asphaltTexture } from './asphalt'
import { Birds } from './birds'
import { type Boulder, Boulders, boulderMaterial, planBoulders, planFlora } from './boulders'
import { CanopyIndex, canopyShade, shadeStops, shadeTone, tuftLight } from './canopy'
import { driftClouds, shadeClouds } from './cloud-shade'
import { clearance, type FenceSpan, type Trunk, trunkRadius } from './collision'
import { crossingGlow, crossingMaterial, crossingParts } from './crossing-build'
import { crossingsIn } from './crossings'
import { planCuttings } from './cuttings'
import { farmClearing } from './farmsteads'
import { type Clutter, roadsideClutter } from './fences'
import { evergreenRelief, evergreenTile, Foliage, plantPose, plantTint } from './foliage'
import { castsShadow, corridorTiles, lightReach, retireLine } from './frontier'
import { keptClear, prepareGarages } from './garages'
import {
  grassBloom,
  grassDead,
  grassFragmentColor,
  grassFragmentHead,
  grassFragmentNormal,
  grassGeometry,
  grassLighting,
  grassTexture,
  grassVertexBody,
  grassVertexHead,
  grassVertexNormal,
  slopeHeight,
  vergeHeight,
} from './grass'
import {
  edgeSkirt,
  groundGeometry,
  groundRows,
  groundTexture,
  MeadowMaterial,
  meadowNoise,
  vergeStart,
} from './ground'
import { groundLayout } from './ground-grid'
import { GroundSampler } from './ground-sample'
import { guardRailMaterial, guardRails } from './guard-rail'
import { instances } from './instances'
import { landmarkGeometry, landmarkSolid, landmarksBetween } from './landmarks'
import { fieldTone, groundTones, landscapeProfiles } from './landscapes'
import { buildLead } from './lod-field'
import { easyOpenLayout, fogHiding, lightOpenLayout, openLayout, openSurface } from './open-grid'
import { OpenGround } from './open-ground'
import { easySceneryLayout, lightSceneryLayout, OpenScenery, sceneryLayout } from './open-scenery'
import { originAlong, originSteps } from './origin'
import { fernGeometry, palmGeometry, palmLayout, palmMaterial } from './palms'
import { homesteads } from './parked'
import { carFrame, type Driver } from './reactions'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { roadStrip } from './road-mesh'
import { signAtlas, signBoards, signSilhouette } from './road-signs'
import { creepLook, RoadSurface } from './road-surface'
import {
  chevrons,
  chevronTexture,
  delineators,
  delineatorVertices,
  roadsideLayout,
} from './roadside'
import { RoamingMeadow } from './roaming-meadow'
import { loadRoadSurface } from './rock'
import { dryScrub, vergeRubble } from './scrub'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { shelteredMaterial } from './shelter'
import { villageClearing } from './shores'
import type { Specimen } from './specimens'
import { StaticGroup } from './static-group'
import { StreamPace } from './stream-pace'
import { screeApron } from './talus'
import { vergeThicket } from './thicket'
import { poleSolid, utilityLine, wireMaterial } from './utility'
import {
  cragFootprint,
  cragGeometry,
  prepareWaterfalls,
  waterfallClearing,
  waterfallGeometry,
  waterfallLayout,
  waterfallMaterial,
  waterfallsNear,
} from './waterfalls'
import { coniferBuild, roadsidePlantHeight, woodlandTrees } from './woodland'
import { clamp, random, type Settings, type World } from './world'

const grassViewDistance = { full: 45, end: 120 }
const grassSway = 1.5
const canopyReach = 64
const stoneReach = { behind: 1, ahead: 5, lowAhead: 3 }
const poolReach = { behind: 1, ahead: 3 }

const plantRootRecess = 0.1
const bushBody = 0.7

function placeGrassOnGround(matrix: THREE.Matrix4, ground: GroundSampler, anchor: number) {
  const values = matrix.elements
  values[13] = ground.sample(values[12], anchor - values[14]) - 0.025
  const xSlope = -ground.normal.x / ground.normal.y
  const zSlope = -ground.normal.z / ground.normal.y
  values[1] = xSlope * values[0] + zSlope * values[2]
  values[9] = xSlope * values[8] + zSlope * values[10]
}

export const palettes = {
  summer: { grass: '#7b9145', light: '#afbd70', tree: '#698344', shrub: '#72804d' },
  autumn: { grass: '#a69a64', light: '#c9b77a', tree: '#ad703b', shrub: '#b58d43' },
  winter: { grass: '#d7dfdc', light: '#edf0e7', tree: '#6f8176', shrub: '#9bada2' },
}
function terrainColors(settings: Settings) {
  const palette = palettes[settings.season]
  const ground = groundTones(settings)
  return {
    base: new THREE.Color(ground?.base ?? palette.grass),
    light: new THREE.Color(ground?.light ?? palette.light),
  }
}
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

export const foresight = { reach: 6000, budget: 1.5 }

export const tileStreaming = {
  lead: 2,
  budget: 3,
  refreshBudget: 9,
  jump: 2,
  softwareRefresh: 110,
  unhurriedRefresh: 320,
  rebuildBehind: 15,
  rebuildAhead: 130,
  groundBatch: 2,
  grassBatch: 400,
  treeBatch: 30,
  retiredHeld: 3,
  rearDetail: 2,
  woodlandShare: 0.35,
  woodlandPatience: 45,
}

interface TileBuild {
  group: THREE.Group
  steps: Generator<undefined, void, undefined>
  spent: number
}

interface Soft {
  kind: 'post' | 'bush'
  x: number
  s: number
  top: number
  radius: number
  down: boolean
  flatten(dirX: number, dirS: number): void
}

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
      const position = new THREE.Vector3()
      const turn = new THREE.Quaternion()
      const scale = new THREE.Vector3()
      mesh.getMatrixAt(index, matrix)
      matrix.decompose(position, turn, scale)
      scale.set(scale.x * 1.2, scale.y * 0.16, scale.z * 1.2)
      mesh.setMatrixAt(index, matrix.compose(position, turn, scale))
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

export class Terrain {
  tiles = new Map<number, THREE.Group>()
  trunks = new Map<number, Trunk[]>()
  fences = new Map<number, FenceSpan[]>()
  private clutters = new Map<number, { mesh: THREE.Mesh; rebuild: () => Clutter }>()
  pools = new Map<number, CanopyIndex>()
  unhurried = false
  private softs = new Map<number, Soft[]>()
  builds = new Map<number, TileBuild>()
  retired: THREE.Group[] = []
  materials: THREE.Material[] = []
  sharedGeometries: THREE.BufferGeometry[] = []
  grassMaterial: MeadowMaterial
  openMaterial: MeadowMaterial
  open: OpenGround
  scenery: OpenScenery
  roadMaterial: THREE.MeshStandardMaterial
  edgeMaterial: THREE.MeshStandardMaterial
  railMaterial: THREE.MeshStandardMaterial
  furnitureMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  wireMaterial = wireMaterial()
  reflectorMaterial = new THREE.MeshStandardMaterial({
    color: '#ffd27a',
    emissive: '#ffb84d',
    emissiveIntensity: 0.25,
    roughness: 0.4,
  })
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
  shadeMaterial: THREE.MeshBasicMaterial | null = null
  shadeDisc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  chevronMaterial: THREE.MeshStandardMaterial
  signMaterial: THREE.MeshStandardMaterial
  signBackMaterial: THREE.MeshStandardMaterial
  foliage: Foliage
  bladeMaterial: THREE.MeshStandardMaterial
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
  rebuilding = false
  fogFloor: number
  private current = 0
  private along = 0
  private woodlandWait = 0
  private pace = new StreamPace()
  wallAt: () => number = () => Number.NEGATIVE_INFINITY
  windTime = { value: 0 }
  grassDead = { value: new THREE.Color() }
  grassBloom = { value: 1 }
  birds: Birds | null = null
  roadWetness: { value: number }
  roadSurface: RoadSurface
  constructor(
    public scene: THREE.Scene,
    public world: World,
    public quality: Settings['quality'],
    public software: boolean,
    limited = false,
  ) {
    shadeClouds()
    this.groundTexture = groundTexture()
    const view = viewLayouts(quality, software)
    this.fogFloor = view.fog
    if (!software)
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
    this.chevronMaterial = new THREE.MeshStandardMaterial({
      map: chevronTexture(),
      side: THREE.DoubleSide,
      roughness: 0.6,
    })
    this.signMaterial = new THREE.MeshStandardMaterial({
      map: signAtlas(),
      alphaTest: 0.5,
      roughness: 0.7,
    })
    this.signBackMaterial = new THREE.MeshStandardMaterial({
      color: '#8b8f92',
      alphaMap: signSilhouette(),
      alphaTest: 0.5,
      metalness: 0.4,
      roughness: 0.55,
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
    this.open = new OpenGround(
      world,
      this.openMaterial,
      () => terrainColors(this.world.settings),
      tileStreaming.groundBatch,
      view.open,
    )
    this.open.field.rear = quality === 'low' ? lightReach.rearDetail : tileStreaming.rearDetail
    this.open.group.userData.label = 'open-ground'
    scene.add(this.open.group)
    this.foliage = new Foliage(world.settings.season, software || limited)
    this.palmMaterial = palmMaterial(this.foliage.wind)
    this.foliage.use(landscapeProfiles[world.settings.landscape].trees)
    this.tintFoliage(world.settings)
    this.boulders = software ? null : new Boulders(world.settings.landscape)
    this.scenery = new OpenScenery(
      world,
      this.foliage,
      this.shadeMaterial ? { material: this.shadeMaterial, disc: this.shadeDisc } : null,
      quality,
      view.scenery,
      this.boulders,
    )
    if (limited) {
      this.open.field.linger = 20
      this.scenery.field.linger = 20
    }
    this.scenery.group.userData.label = 'open-scenery'
    scene.add(this.scenery.group)
    this.bladeTexture = grassTexture()
    this.grassDead.value.set(grassDead(world.settings.season))
    this.grassBloom.value = grassBloom[world.settings.season]
    this.bladeMaterial = new THREE.MeshStandardMaterial({
      map: this.bladeTexture,
      alphaTest: 0.4,
      color: '#ffffff',
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
    })
    this.bladeMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = this.windTime
      shader.uniforms.groveWind = this.foliage.wind
      shader.uniforms.fieldFrost = this.grassMaterial.fieldUniforms.fieldFrost
      shader.uniforms.grassDead = this.grassDead
      shader.uniforms.grassBloom = this.grassBloom
      shader.uniforms.fieldDryGrass = this.grassMaterial.fieldUniforms.fieldDryGrass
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
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${grassVertexBody(grassViewDistance.full, grassViewDistance.end)}`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${grassFragmentHead}`)
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>\n${grassFragmentNormal}`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `#include <alphatest_fragment>\n${grassFragmentColor}`,
        )
        .replace('#include <opaque_fragment>', grassLighting)
    }
    this.bladeMaterial.customProgramCacheKey = () => 'grounded-distance-faded-varied-meadow-blades'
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
    )
    this.roadMaterial = this.roadSurface.material
    this.edgeMaterial = this.roadSurface.marking.material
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
      this.fallMaterial,
      this.palmMaterial,
      this.chevronMaterial,
      this.signMaterial,
      this.signBackMaterial,
      this.bladeMaterial,
    ]
    for (const material of this.materials) receiveUnbiasedShadows(material)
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
        this.bladeMaterial,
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
    ].map((material) => ({ material }))
    return [
      ...plain,
      { material: this.furnitureMaterial, shadowed: true },
      { material: this.landmarkMaterial, shadowed: true },
      { material: this.palmMaterial, instanced: true, shadowed: true },
      { material: this.palmMaterial, instanced: true },
      { material: this.bladeMaterial, instanced: true, tinted: true },
      ...[true, false].map((tinted) => ({
        material: this.foliage.treeMaterial,
        instanced: true,
        tinted,
        shadowed: true,
        depth: this.foliage.shadowMaterial,
      })),
      ...(this.shadeMaterial ? [{ material: this.shadeMaterial, instanced: true }] : []),
      ...(this.birds ? [{ material: this.birds.material, instanced: true, tinted: true }] : []),
    ]
  }
  addMesh(group: THREE.Group, g: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(g, material)
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  addBatch(group: THREE.Group, parts: THREE.BufferGeometry[], material: THREE.Material) {
    if (!parts.length) return
    const merged = mergeGeometries(parts)
    if (!merged) throw new Error('Road geometry could not be batched')
    for (const part of parts) part.dispose()
    return this.addMesh(group, merged, material)
  }
  brush(car: Driver) {
    const struck: Soft['kind'][] = []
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
        struck.push(soft.kind)
      }
    return struck
  }
  *buildTile(id: number, rows: number, group: StaticGroup): Generator<undefined, void, undefined> {
    const start = id * groundLayout.tileLength,
      settings = this.world.settings
    group.anchorAlong(start)
    const rng = random(Math.imul(id, 967) + settings.seed * 137)
    const { base, light } = terrainColors(settings)
    this.roadSurface.uniforms.roadVerge.value.copy(base)
    const color = new THREE.Color()
    const ground = this.addMesh(
      group,
      yield* groundRows(this.world, start, base, light, rows, tileStreaming.groundBatch),
      this.grassMaterial,
    )
    ground.name = 'ground'
    this.addMesh(group, edgeSkirt(ground.geometry, rows), this.grassMaterial).name = 'ground-skirt'
    group.userData.groundRows = rows
    const groundSurface = new GroundSampler(ground.geometry, start, rows, this.openAt)
    yield
    const { halfWidth, edgeInset, widening } = this.world.roadway
    const road = roadStrip(this.world, start, start, groundLayout.tileLength, -halfWidth, halfWidth)
    this.addMesh(group, road, this.roadMaterial)
    const markings: THREE.BufferGeometry[] = []
    for (const side of [-1, 1]) {
      const edge = side * (halfWidth - edgeInset)
      markings.push(
        roadStrip(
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
    for (let s = start; s < start + groundLayout.tileLength; s += roadLayout.dashPeriod)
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
    this.addBatch(group, markings, this.edgeMaterial)
    yield
    const rails = guardRails(this.world, start, groundLayout.tileLength)
    this.addBatch(group, rails, this.railMaterial)
    yield
    const crossingSolids: Trunk[] = []
    for (const site of crossingsIn(this.world, start, groundLayout.tileLength)) {
      const built = crossingParts(this.world, site, start, groundLayout.tileLength)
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
    const treeCount =
      low && profile.roadside.trees > 8
        ? Math.round((profile.roadside.trees * 4) / 7)
        : profile.roadside.trees
    const shrubCount =
      low && profile.roadside.shrubs > 20
        ? Math.round((profile.roadside.shrubs * 7) / 18)
        : profile.roadside.shrubs
    const clusters = Array.from({ length: 6 }, () => ({
      s: start + rng() * groundLayout.tileLength,
      d: (rng() > 0.5 ? 1 : -1) * (12 + rng() ** 1.5 * 250),
    }))
    const matrix = new THREE.Object3D()
    const trunks: Trunk[] = [...crossingSolids]
    const posts = delineators(this.world, start, groundLayout.tileLength)
    const signs = chevrons(this.world, start, groundLayout.tileLength)
    const boards = signBoards(this.world, start, groundLayout.tileLength)
    const frame = [...posts.posts, ...signs.posts, ...boards.posts]
    trunks.push(...signs.feet, ...boards.feet)
    const line = utilityLine(this.world, start, groundLayout.tileLength)
    for (const pole of line.poles) trunks.push(poleSolid(pole))
    const falls = waterfallsNear(this.world, start + groundLayout.tileLength / 2)
    const rebuild = () =>
      roadsideClutter(this.world, start, groundLayout.tileLength, (x, s) =>
        waterfallClearing(falls, x, s),
      )
    const clutter = rebuild()
    trunks.push(...clutter.feet)
    const steads = homesteads(this.world, start, groundLayout.tileLength)
    trunks.push(...steads.solids)
    const furniture = [...line.frames]
    if (steads.geometry) furniture.push(steads.geometry)
    const poles = this.addBatch(group, furniture, this.furnitureMaterial)
    if (poles) poles.castShadow = true
    const fencing = this.addMesh(
      group,
      clutter.geometry ?? new THREE.BufferGeometry(),
      this.furnitureMaterial,
    )
    fencing.castShadow = true
    fencing.visible = !!clutter.geometry
    this.clutters.set(id, { mesh: fencing, rebuild })
    this.addBatch(group, line.wires, this.wireMaterial)
    const softs: Soft[] = []
    const stakes = this.addBatch(group, frame, this.furnitureMaterial)
    const studs = this.addBatch(group, posts.reflectors, this.reflectorMaterial)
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
    this.addBatch(group, signs.panels, this.chevronMaterial)
    this.addBatch(group, boards.faces, this.signMaterial)
    this.addBatch(group, boards.backs, this.signBackMaterial)
    for (const fall of falls) {
      if (fall.s < start || fall.s >= start + groundLayout.tileLength) continue
      const water = this.addMesh(
        group,
        waterfallGeometry(this.world, fall, start),
        this.fallMaterial,
      )
      water.renderOrder = 2
      if (fall.cliff) continue
      this.addMesh(
        group,
        cragGeometry(this.world, fall, fieldTone(settings, 'rock', '#807d74'), start),
        this.landmarkMaterial,
      ).castShadow = true
      trunks.push(...cragFootprint(fall))
    }
    for (const landmark of landmarksBetween(this.world, start, start + groundLayout.tileLength)) {
      const built = landmarkGeometry(landmark, start)
      if (built.body) this.addMesh(group, built.body, this.landmarkMaterial).castShadow = true
      if (built.glow) this.addMesh(group, built.glow, this.glowMaterial)
      trunks.push(landmarkSolid(landmark))
    }
    if (this.boulders && !this.boulders.failed) {
      const scattered = [
        ...planBoulders(
          this.world,
          start,
          groundLayout.tileLength,
          random(Math.imul(id, 613) + settings.seed * 211 + 5),
        ),
        ...vergeRubble(this.world, start, groundLayout.tileLength, profile.roadside.rubble ?? 0),
        ...planCuttings(
          this.world,
          start,
          groundLayout.tileLength,
          random(Math.imul(id, 743) + settings.seed * 307 + 13),
        ),
        ...screeApron(this.world, start, groundLayout.tileLength, profile.roadside.scree ?? 0),
      ].filter(
        (boulder) =>
          !waterfallClearing(falls, boulder.x, boulder.s) &&
          !keptClear(this.world, boulder.x, boulder.s) &&
          !farmClearing(this.world, boulder.x, boulder.s) &&
          !villageClearing(this.world, boulder.x, boulder.s),
      )
      const standing = (solid: Boulder) => ({
        rise: solid.rise,
        top: groundSurface.sample(solid.x, solid.s) + solid.rise,
      })
      group.userData.stones = {
        list: [...scattered],
        ground: (x: number, s: number) => groundSurface.sample(x, s),
      }
      for (const boulder of scattered)
        trunks.push({
          x: boulder.x,
          s: boulder.s,
          radius: boulder.radius,
          material: boulderMaterial(settings.landscape, boulder.kind),
          ...standing(boulder),
        })
      const planted = planFlora(this.world, start, groundLayout.tileLength, id).filter(
        (plant) =>
          !waterfallClearing(falls, plant.x, plant.s) &&
          !keptClear(this.world, plant.x, plant.s) &&
          !farmClearing(this.world, plant.x, plant.s) &&
          !villageClearing(this.world, plant.x, plant.s) &&
          !scattered.some(
            (rock) => Math.hypot(rock.x - plant.x, rock.s - plant.s) < rock.radius + 0.8,
          ),
      )
      group.userData.stones.list.push(...planted)
      for (const plant of planted)
        if (plant.radius > 0)
          trunks.push({
            x: plant.x,
            s: plant.s,
            radius: plant.radius,
            material: boulderMaterial(settings.landscape, plant.kind),
            ...standing(plant),
          })
    }
    yield
    const beside = this.world.road(start + groundLayout.tileLength / 2).x
    const overhead = woodlandTrees(
      this.world,
      beside - canopyReach,
      start,
      canopyReach * 2,
      groundLayout.tileLength,
    ).filter(
      (tree) =>
        !waterfallClearing(falls, tree.x, tree.s) &&
        !keptClear(this.world, tree.x, tree.s) &&
        !farmClearing(this.world, tree.x, tree.s) &&
        !villageClearing(this.world, tree.x, tree.s),
    )
    if (profile.palms && (settings.season !== 'winter' || settings.landscape === 'jungle')) {
      const palmCount = low ? Math.round(profile.palms / 2) : profile.palms
      const fernCount = Math.round(palmCount * palmLayout.ferns)
      const pose = new THREE.Object3D()
      const plant = (geometry: THREE.BufferGeometry, count: number, palm: boolean) => {
        const mesh = instances(geometry, this.palmMaterial, count)
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const reachUp = geometry.boundingBox?.max.y ?? 0
        let placed = 0
        for (let index = 0; index < count; index++) {
          const s = start + rng() * groundLayout.tileLength
          const side = rng() > 0.5 ? 1 : -1
          const reach =
            widening +
            palmLayout.nearest +
            rng() ** 1.4 * (palmLayout.farthest - palmLayout.nearest)
          const size = palm ? 0.8 + rng() * 0.5 : 0.7 + rng() * 0.7
          const yaw = rng() * Math.PI * 2
          const point = roadPoint(this.world.road(s), s, side * (palm ? reach : reach * 0.6))
          const ground = roadsidePlantHeight(this.world, point.x, point.s)
          if (
            ground === null ||
            waterfallClearing(falls, point.x, point.s) ||
            keptClear(this.world, point.x, point.s)
          )
            continue
          pose.position.set(point.x, ground - 0.05, start - point.s)
          pose.rotation.set(0, yaw, 0)
          pose.scale.setScalar(size)
          pose.updateMatrix()
          mesh.setMatrixAt(placed++, pose.matrix)
          if (palm)
            trunks.push({
              x: point.x,
              s: point.s,
              radius: palmLayout.trunk * size * 1.4,
              top: ground + reachUp * size,
              material: 'tree',
            })
        }
        mesh.count = placed
        mesh.castShadow = palm
        mesh.receiveShadow = true
        mesh.instanceMatrix.needsUpdate = true
        if (placed) group.add(mesh)
        else mesh.dispose()
      }
      for (const [index, geometry] of this.palms.entries())
        plant(geometry, Math.ceil(palmCount / this.palms.length) + (index ? 0 : 1), true)
      plant(this.fern, fernCount, false)
    }
    yield
    const conifers = Math.round(treeCount * profile.roadside.conifers)
    const stature = profile.roadside.stature ?? 1
    const narrow = Math.round(treeCount * profile.roadside.narrow)
    const broadleaf = treeCount - conifers - narrow
    const thicket = [
      ...vergeThicket(
        this.world,
        start,
        groundLayout.tileLength,
        profile.roadside.thicket ?? 0,
        low ? 0.5 : 1,
      ),
      ...dryScrub(
        this.world,
        start,
        groundLayout.tileLength,
        profile.roadside.scrub ?? 0,
        low ? 0.5 : 1,
      ),
    ].filter(
      (shrub) =>
        !waterfallClearing(falls, shrub.x, shrub.s) && !farmClearing(this.world, shrub.x, shrub.s),
    )
    const vegetationCounts = [
      Math.ceil(broadleaf / 2),
      Math.floor(broadleaf / 2),
      Math.ceil(shrubCount / 2),
      Math.floor(shrubCount / 2),
      conifers,
      narrow,
    ]
    const shades: number[] = []
    const relief = evergreenRelief(profile.foliage)
    for (let variant = 0; variant < vegetationCounts.length; variant++) {
      const geometry =
        settings.season === 'winter' && variant >= 2 && variant < 4
          ? this.foliage.winterShrubGeometries[variant - 2]
          : this.foliage.treeGeometries[variant]
      if (!geometry) continue
      const shrub = variant >= 2 && variant < 4
      const count = vegetationCounts[variant] ?? 0
      const hedge = shrub ? thicket.filter((plant) => plant.variant === variant && !plant.dust) : []
      const dusty = shrub ? thicket.filter((plant) => plant.variant === variant && plant.dust) : []
      const sow = (mesh: THREE.InstancedMesh, index: number, plant: (typeof thicket)[number]) => {
        const ground = groundSurface.sample(plant.x, plant.s) - plantRootRecess
        matrix.position.set(plant.x, ground, start - plant.s)
        softs.push(
          bush(mesh, index, plant.x, plant.s, plant.width, ground + plant.height * bushBody),
        )
        shades.push(plant.x, plant.s, plant.width)
        mesh.setMatrixAt(
          index,
          plantPose(matrix, plant.x, plant.s, plant.yaw, plant.width, plant.height),
        )
        plantTint(color, plant.shade, plant.x, plant.s)
        mesh.setColorAt(index, color)
      }
      if (dusty.length) {
        const scrub = instances(geometry, this.foliage.dustMaterial, dusty.length)
        for (const [index, plant] of dusty.entries()) sow(scrub, index, plant)
        scrub.count = dusty.length
        scrub.castShadow = true
        scrub.customDepthMaterial = this.foliage.shadowMaterial
        group.add(scrub)
      }
      if (!count && !hedge.length) continue
      const trees = instances(geometry, this.foliage.treeMaterial, count + hedge.length)
      let placed = 0
      for (let i = 0; i < count; i++) {
        const cluster = clusters[Math.floor(rng() * clusters.length)]
        if (!cluster) continue
        if (i && i % tileStreaming.treeBatch === 0) yield
        const clustered = rng() < 0.8
        const s = clustered
          ? clamp(cluster.s + (rng() - 0.5) * 38, start, start + groundLayout.tileLength)
          : start + rng() * groundLayout.tileLength
        const d = clustered
          ? cluster.d + (rng() - 0.5) * 35
          : (rng() > 0.5 ? 1 : -1) * (8 + rng() ** 1.6 * 350)
        if (Math.abs(d) < (shrub ? 7 : (profile.roadside.reach ?? 12)) + widening) continue
        const x = this.world.road(s).x + d
        if (
          keptClear(this.world, x, s) ||
          farmClearing(this.world, x, s) ||
          villageClearing(this.world, x, s)
        )
          continue
        const elevation = roadsidePlantHeight(this.world, x, s)
        if (elevation === null) continue
        const h =
          (shrub ? 2 + rng() * 4 : variant >= 4 ? 6 + rng() * 6 : 5 + rng() * 4) *
          (shrub ? 1 : stature)
        matrix.position.set(x, groundSurface.sample(x, s) - plantRootRecess, start - s)
        const yaw = rng() * Math.PI
        const width =
          h *
          (shrub
            ? 0.85 + rng() * 0.35
            : variant === 4
              ? coniferBuild.slim + rng() * coniferBuild.spread
              : variant === 5
                ? 0.42 + rng() * 0.13
                : 0.9 + rng() * 0.2)
        if (!shrub)
          trunks.push({
            x,
            s,
            radius: trunkRadius(width),
            top: matrix.position.y + h,
            material: 'tree',
          })
        else softs.push(bush(trees, placed, x, s, width, matrix.position.y + h * bushBody))
        shades.push(x, s, width)
        trees.setMatrixAt(placed, plantPose(matrix, x, s, yaw, width, h))
        const tone = 0.88 + rng() * 0.24
        rng()
        rng()
        plantTint(color, tone, x, s)
        if (variant === evergreenTile) color.multiply(relief)
        trees.setColorAt(placed++, color)
      }
      for (const plant of hedge) sow(trees, placed++, plant)
      trees.count = placed
      trees.castShadow = true
      trees.customDepthMaterial = this.foliage.shadowMaterial
      group.add(trees)
      yield
    }
    if (this.shadeMaterial && shades.length) {
      this.pools.set(id, new CanopyIndex(shades))
      const pools = instances(this.shadeDisc, this.shadeMaterial, shades.length / 3)
      pools.name = 'shade'
      pools.renderOrder = 1
      const pool = new THREE.Matrix4()
      for (let index = 0; index < shades.length; index += 3) {
        const x = shades[index] ?? 0
        const s = shades[index + 1] ?? 0
        const reach = (shades[index + 2] ?? 1) * canopyShade.spread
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
    const grass = instances(this.blade, this.bladeMaterial, count + creep)
    const canopy = this.shadeMaterial
      ? new CanopyIndex([...shades, ...overhead.flatMap((tree) => [tree.x, tree.s, tree.width])])
      : null
    grass.name = 'meadow'
    group.userData.grass = grass
    grass.receiveShadow = true
    let placedGrass = 0
    for (let i = 0; i < count; i++) {
      if (i && i % tileStreaming.grassBatch === 0) yield
      const s = start + rng() * groundLayout.tileLength,
        d =
          (rng() > 0.5 ? 1 : -1) *
          (halfWidth + roadLayout.shoulder + 0.15 + vergeStart(s) + rng() ** 2.2 * (23 - widening))
      const road = this.world.road(s)
      const x = road.x + d
      if (keptClear(this.world, x, s)) continue
      const roadsideDistance = Math.abs(roadCoordinates(this.world, x, s).distance)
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
      if (canopy) color.multiplyScalar(tuftLight(canopy.cover(x, s)))
      grass.setColorAt(placedGrass++, color)
    }
    for (let i = 0; i < creep; i++) {
      const s = start + rng() * groundLayout.tileLength
      const side = rng() > 0.5 ? 1 : -1
      const x =
        this.world.road(s).x +
        side *
          (halfWidth - creepLook.tuftInset + rng() * (creepLook.tuftInset + roadLayout.shoulder))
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
    grass.count = placedGrass
    grass.geometry = this.blade
    grass.computeBoundingSphere()
    if (grass.boundingSphere) grass.boundingSphere.radius += grassSway
    group.add(grass)
    this.tiles.set(id, group)
    this.trunks.set(id, trunks)
    this.fences.set(id, clutter.spans)
    this.settleStones(id, group)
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
    for (const [id, group] of this.tiles) if (outside(id)) this.removeTile(id, group)
    for (const [id, build] of this.builds)
      if (outside(id)) {
        this.disposeGroup(build.group)
        this.builds.delete(id)
      }
    let missing = 0
    for (let id = first; id <= current + ahead; id++)
      if (!this.tiles.has(id) && !this.builds.has(id)) missing++
    const jump = this.software && missing > tileStreaming.jump && !this.rebuilding
    const urgent = (id: number) =>
      this.software
        ? jump || id <= far + tileStreaming.lead
        : id >= near - 1 && id <= far + tileStreaming.lead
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
    const lead = buildLead(this.pace.speed)
    const prefetch = lead > 0 ? { x: this.world.road(s + lead).x, s: s + lead, reach: lead } : null
    this.open.field.update(x, s, floor, prefetch)
    this.scenery.update(x, s, floor, prefetch)
    this.stream()
    this.foresee(s)
    for (const [id, group] of this.tiles) {
      this.settleStones(id, group)
      const gap = id - current
      const close = castsShadow(gap, light)
      if (group.userData.close !== close) {
        group.userData.close = close
        for (const child of group.children)
          if (child instanceof THREE.InstancedMesh && child.customDepthMaterial)
            child.castShadow = close
      }
      const shade = group.getObjectByName('shade')
      if (shade)
        shade.visible =
          gap >= -(light ? lightReach.behind : poolReach.behind) && gap <= poolReach.ahead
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
          const matrix = new THREE.Matrix4()
          const grass = group.getObjectByName('meadow')
          if (grass instanceof THREE.InstancedMesh) {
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
              matrix.elements[13] =
                sampler.sample(
                  matrix.elements[12],
                  id * groundLayout.tileLength - matrix.elements[14],
                ) - plantRootRecess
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
    }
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
  }
  tintFoliage(settings: Settings) {
    const tint = landscapeProfiles[settings.landscape].foliage
    for (const material of [this.foliage.treeMaterial, this.foliage.dustMaterial]) {
      material.color.set(tint ?? '#ffffff').multiplyScalar(tint ? foliageWarmth : 1)
      material.emissive.set(palettes[settings.season].tree).multiplyScalar(0.012)
    }
  }
  setNight(dark: boolean) {
    this.foliage.treeMaterial.emissiveIntensity = dark ? 0.1 : 1
    this.foliage.dustMaterial.emissiveIntensity = dark ? 0.1 : 1
    this.glowMaterial.color.setScalar(dark ? 3.2 : 1.1)
    this.reflectorMaterial.emissiveIntensity = dark ? 1.8 : 0.25
    this.fallShade.value = dark ? waterfallLayout.nightShade : 1
    this.birds?.setDaylight(!dark)
  }
  prime(s: number, budget: number, x = this.world.road(s).x) {
    const current = Math.floor(s / groundLayout.tileLength)
    const deadline = performance.now() + budget
    let ready = 0
    const first = current - 2
    const last = current + 1 + tileStreaming.lead
    for (let id = first; id <= last; id++) {
      if (this.tiles.has(id)) {
        ready++
        continue
      }
      let build = this.builds.get(id)
      if (!build) {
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
    const strips = last - first + 1
    if (ready < strips) return ready / (strips + 1)
    const floor = retireLine(this.wallAt())
    return this.open.field.prime(x, s, floor, deadline) &&
      this.scenery.field.prime(x, s, floor, deadline)
      ? 1
      : strips / (strips + 1)
  }
  grassCover() {
    const cover: THREE.Object3D[] = []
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
      const spans = this.fences.get(id)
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
      const fresh = clutter.rebuild().geometry
      clutter.mesh.geometry.dispose()
      clutter.mesh.geometry = fresh ?? new THREE.BufferGeometry()
      clutter.mesh.visible = !!fresh
    }
  }
  *trunksNear(s: number, x: number) {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) yield* this.trunks.get(id) ?? []
    yield* this.scenery.trunksNear(x, s)
  }
  foresee(s: number) {
    const deadline = performance.now() + foresight.budget
    const until = s + foresight.reach
    if (prepareGarages(this.world, s, until, deadline))
      prepareWaterfalls(this.world, s, until, deadline)
  }
  urgentAt() {
    const at: number[] = []
    for (const id of this.builds.keys())
      if (id > this.current + 1 + tileStreaming.lead)
        at.push((id - 1 - tileStreaming.lead) * groundLayout.tileLength)
    return at.sort((a, b) => a - b)
  }
  stream() {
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
    const budget = this.rebuilding ? least : this.pace.budget(least, this.along, this.urgentAt())
    const began = performance.now()
    const waiting = this.open.field.pending + this.scenery.field.pending
    const deadline = began + (waiting ? budget / 2 : budget)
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
  settleStones(id: number, group: THREE.Group) {
    const stones = group.userData.stones as
      | {
          list: Boulder[]
          ground: (x: number, s: number) => number
          near?: boolean | null
          sparse?: boolean
        }
      | undefined
    const gap = id - this.current
    const low = this.quality === 'low'
    const behind = low ? lightReach.behind : stoneReach.behind
    const ahead = low ? stoneReach.lowAhead : stoneReach.ahead
    const near = gap < -behind || gap > ahead ? null : Math.abs(gap) <= 1
    const sparse = low && near === false
    const settled =
      stones?.near === near &&
      stones.sparse === sparse &&
      group.userData.loaded === this.boulders?.revision
    if (!stones || !this.boulders || settled) return
    group.userData.release?.()
    stones.near = near
    stones.sparse = sparse
    group.userData.loaded = this.boulders.revision
    const visible = sparse
      ? stones.list.filter((plant) => plant.radius > 0 || plant.size >= 2)
      : stones.list
    group.userData.release =
      near === null ? undefined : this.boulders.add(visible, stones.ground, near)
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
    this.scenery.field.clear()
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
        if (grass instanceof THREE.InstancedMesh) grass.geometry = this.blade
      }
    }
    this.scenery.quality = quality
    this.birds?.setDetail(quality === 'low')
    this.open.field.rear = quality === 'low' ? lightReach.rearDetail : tileStreaming.rearDetail
    const view = viewLayouts(quality, this.software)
    this.open.field.layout = view.open
    this.scenery.field.layout = view.scenery
    this.fogFloor = view.fog
    if (quality === 'low') {
      for (const tile of this.tiles.values()) {
        const grass = tile.userData.grass
        if (grass instanceof THREE.InstancedMesh) grass.count = Math.min(grass.count, 2800)
      }
    }
  }
  refresh(settings: Settings, quality: Settings['quality']) {
    this.clear()
    this.setDetail(quality)
    this.rebuilding = true
    this.boulders?.use(settings.landscape)
    this.foliage.use(landscapeProfiles[settings.landscape].trees)
    this.foliage.update(settings.season)
    this.tintFoliage(settings)
    this.grassMaterial.setAppearance(settings)
    this.grassDead.value.set(grassDead(settings.season))
    this.grassBloom.value = grassBloom[settings.season]
    this.birds?.reset()
    if (this.meadow) {
      this.meadow.palette = terrainColors(settings)
      this.meadow.reset()
    }
  }
  coverEdges(sampled: boolean) {
    for (const material of [
      this.foliage.treeMaterial,
      this.foliage.dustMaterial,
      this.bladeMaterial,
    ]) {
      if (material.alphaToCoverage === sampled) continue
      material.alphaToCoverage = sampled
      material.needsUpdate = true
    }
  }
  dispose() {
    this.clear()
    if (this.meadow) {
      this.scene.remove(this.meadow.mesh)
      this.meadow.dispose()
    }
    this.birds?.dispose()
    for (const material of this.materials) material.dispose()
    this.glowMaterial.dispose()
    this.shadeMaterial?.alphaMap?.dispose()
    this.shadeMaterial?.dispose()
    this.shadeDisc.dispose()
    this.chevronMaterial.map?.dispose()
    this.fullBlade.dispose()
    this.lightBlade.dispose()
    this.bladeTexture.dispose()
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
  }
}
