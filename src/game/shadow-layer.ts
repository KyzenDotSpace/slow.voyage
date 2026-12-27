import * as THREE from 'three'

export const shadowLayer = 1

export const shadowReach = { slack: 0.5, roam: 6, round: 260 } as const

export function leanShadowMap(size: number) {
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
  depth.name = 'sun-shadow'
  depth.compareFunction = THREE.LessEqualCompare
  depth.minFilter = depth.magFilter = THREE.LinearFilter
  return new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat,
    depthTexture: depth,
  })
}

export function holdShadowMap(shadow: THREE.LightShadow) {
  if (shadow.autoUpdate && !shadow.map) shadow.map = leanShadowMap(shadow.mapSize.x)
}

export class ShadowReach {
  private at = new Float64Array(48)
  private run = new Float64Array(12)
  private away = new THREE.Vector3()
  follow(view: THREE.Frustum, map: THREE.Frustum, away: THREE.Vector3, centre: THREE.Vector3) {
    if (this.holds(view, map, away, centre)) return false
    this.aim(view, map, away)
    return true
  }
  private holds(
    view: THREE.Frustum,
    map: THREE.Frustum,
    away: THREE.Vector3,
    { x, y, z }: THREE.Vector3,
  ) {
    const { at } = this
    const { round, roam } = shadowReach
    let spare = roam - this.away.distanceTo(away) * round * 2
    for (let index = 0; index < 12; index++) {
      const { normal, constant } = (index < 6 ? map : view).planes[index % 6] as THREE.Plane
      const across = normal.x - (at[index * 4] as number)
      const upward = normal.y - (at[index * 4 + 1] as number)
      const along = normal.z - (at[index * 4 + 2] as number)
      const lift = constant + roam + shadowReach.slack - (at[index * 4 + 3] as number)
      const moved = Math.abs(across * x + upward * y + along * z + lift)
      const turned = Math.sqrt(across * across + upward * upward + along * along) * round
      if (!(moved + turned <= spare)) spare = -1
    }
    return spare >= 0
  }
  aim(view: THREE.Frustum, map: THREE.Frustum, away: THREE.Vector3) {
    this.away.copy(away)
    for (let index = 0; index < 12; index++) {
      const swept = index >= 6
      const { normal, constant } = (swept ? view : map).planes[index % 6] as THREE.Plane
      this.at[index * 4] = normal.x
      this.at[index * 4 + 1] = normal.y
      this.at[index * 4 + 2] = normal.z
      this.at[index * 4 + 3] = constant + shadowReach.roam + shadowReach.slack
      this.run[index] = swept ? normal.dot(away) : 0
    }
  }
  box({ min, max }: THREE.Box3) {
    const { at, run } = this
    const x = (min.x + max.x) / 2
    const y = (min.y + max.y) / 2
    const z = (min.z + max.z) / 2
    const wide = max.x - x
    const high = max.y - y
    const deep = max.z - z
    let from = 0
    let to = Number.POSITIVE_INFINITY
    for (let index = 0; index < 12; index++) {
      const across = at[index * 4] as number
      const upward = at[index * 4 + 1] as number
      const along = at[index * 4 + 2] as number
      const inside =
        across * x +
        upward * y +
        along * z +
        (at[index * 4 + 3] as number) +
        Math.abs(across) * wide +
        Math.abs(upward) * high +
        Math.abs(along) * deep
      const step = run[index] as number
      if (step > 0) from = Math.max(from, -inside / step)
      else if (step < 0) to = Math.min(to, -inside / step)
      else if (inside < 0) return false
      if (from > to) return false
    }
    return true
  }
}

const pieces = 24

export class ShadowCover {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>
  private solid = new THREE.MeshBasicMaterial()
  private places = new Float32Array(pieces * 18)
  private filled = 0
  private left: number[] = []
  private kept: number[] = []
  private cut: number[] = []
  private offset = new Float64Array(8)
  private across = new Float64Array(8)
  private upward = new Float64Array(8)
  private run = new Float64Array(8)
  constructor() {
    const geometry = new THREE.BufferGeometry()
    const places = new THREE.BufferAttribute(this.places, 3).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', places)
    geometry.setDrawRange(0, 0)
    geometry.setAttribute('normal', places)
    this.mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(
      geometry,
      [],
    )
    this.mesh.onAfterShadow = () => {
      this.mesh.material = []
    }
    this.mesh.name = 'shadow-cover'
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.layers.set(shadowLayer)
  }
  aim(view: THREE.Frustum, light: THREE.OrthographicCamera, home: THREE.Vector3) {
    const { elements } = light.matrixWorld
    const at = (index: number) => elements[index] as number
    let index = 0
    for (const plane of view.planes) {
      const { x, y, z } = plane.normal
      this.offset[index] =
        x * (at(12) - home.x) + y * (at(13) - home.y) + z * (at(14) - home.z) + plane.constant
      this.across[index] = x * at(0) + y * at(1) + z * at(2)
      this.upward[index] = x * at(4) + y * at(5) + z * at(6)
      this.run[index++] = -(x * at(8) + y * at(9) + z * at(10))
    }
    this.offset[6] = -light.near
    this.run[6] = 1
    this.offset[7] = light.far
    this.run[7] = -1
    this.left = [
      light.left,
      light.bottom,
      light.right,
      light.bottom,
      light.right,
      light.top,
      light.left,
      light.top,
    ]
    this.filled = 0
    for (let from = 0; from < 8; from++) {
      const enter = this.run[from] as number
      if (Math.abs(enter) < 1e-6) this.halve(from, 1, from, 0)
      else if (enter > 0)
        for (let to = 0; to < 8; to++) {
          const leave = this.run[to] as number
          if (leave < -1e-6) this.halve(from, 1 / enter, to, -1 / leave)
        }
    }
    const { geometry, matrixWorld, matrix } = this.mesh
    matrix.copy(light.matrixWorld).setPosition(at(12) - home.x, at(13) - home.y, at(14) - home.z)
    matrixWorld.copy(light.matrixWorld)
    const depth = -light.near * 1.001
    for (let corner = 0; corner < this.filled; corner++) this.places[corner * 3 + 2] = depth
    geometry.setDrawRange(0, this.filled)
    this.mesh.visible = this.filled > 0
    this.mesh.material = this.solid
    const places = geometry.getAttribute('position') as THREE.BufferAttribute
    places.clearUpdateRanges()
    places.addUpdateRange(0, this.filled * 3)
    places.needsUpdate = this.filled > 0
  }
  covers(x: number, y: number) {
    const { places } = this
    for (let corner = 0; corner < this.filled; corner += 3) {
      let inside = true
      for (let edge = 0; edge < 3 && inside; edge++) {
        const a = (corner + edge) * 3
        const b = (corner + ((edge + 1) % 3)) * 3
        const ax = places[a] as number
        const ay = places[a + 1] as number
        const bx = places[b] as number
        const by = places[b + 1] as number
        inside = (bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0
      }
      if (inside) return true
    }
    return false
  }
  private halve(a: number, aShare: number, b: number, bShare: number) {
    const sum = (values: Float64Array) =>
      (values[a] as number) * aShare + (values[b] as number) * bShare
    const x = sum(this.across)
    const y = sum(this.upward)
    const steep = Math.hypot(x, y)
    if (steep < 1e-9) return
    const offset = sum(this.offset) / steep + shadowReach.slack
    this.split(x / steep, y / steep, offset)
  }
  private split(x: number, y: number, offset: number) {
    const { left, kept, cut } = this
    kept.length = 0
    cut.length = 0
    for (let corner = 0; corner < left.length; corner += 2) {
      const next = (corner + 2) % left.length
      const ax = left[corner] as number
      const ay = left[corner + 1] as number
      const bx = left[next] as number
      const by = left[next + 1] as number
      const here = ax * x + ay * y + offset
      const there = bx * x + by * y + offset
      if (here >= 0) kept.push(ax, ay)
      if (here <= 0) cut.push(ax, ay)
      if (here * there >= 0) continue
      const share = here / (here - there)
      const cx = ax + (bx - ax) * share
      const cy = ay + (by - ay) * share
      kept.push(cx, cy)
      cut.push(cx, cy)
    }
    this.left = kept
    this.kept = left
    this.fan(cut)
  }
  private fan(polygon: number[]) {
    for (let corner = 2; corner + 3 < polygon.length; corner += 2) {
      if (this.filled + 3 > pieces * 6) return
      for (const from of [0, corner + 2, corner]) {
        this.places[this.filled * 3] = polygon[from] as number
        this.places[this.filled * 3 + 1] = polygon[from + 1] as number
        this.filled++
      }
    }
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.solid.dispose()
  }
}

const crowns = new WeakMap<THREE.BufferGeometry, number>()

export function crownRun(shape: THREE.BufferGeometry) {
  const known = crowns.get(shape)
  if (known !== undefined) return known
  const cluster = shape.getAttribute('cluster')
  const { index } = shape
  let run = Number.POSITIVE_INFINITY
  if (cluster && index) {
    run = index.count
    const leaf = (at: number) => {
      const vertex = index.getX(at)
      return cluster.getX(vertex) ** 2 + cluster.getY(vertex) ** 2 > 0.5
    }
    while (run >= 3 && leaf(run - 1) && leaf(run - 2) && leaf(run - 3)) run -= 3
  }
  crowns.set(shape, run)
  return run
}
