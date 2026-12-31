import * as THREE from 'three'
import type { AtmosphereProfile } from './atmosphere'
import { undevelop } from './film'
import { originAlong, pinToWorld, worldZ } from './origin'
import { type RoadSample, type Roadway, roadPoint } from './road'
import { shareShelter, shelterShader } from './shelter'
import { random, type Settings } from './world'

export const precipitationLayout = {
  particles: 3600,
  drops: 20000,
  calm: 0.85,
  longest: 0.62,
  fall: [1.5, -18, 0.5],
  exposure: 1 / 40,
  chase: 0.5,
  box: [44, 26, 44],
  clear: [15, 21],
  scatter: 0.05,
  tint: 0.97,
  opacity: 0.72,
  lens: [1.4, 5],
  soft: 0.009,
} as const

export const rainBeam = {
  inner: 0.97,
  outer: 0.86,
  near: 1.5,
  reach: 14,
  gain: 1.1,
  thicken: 1.6,
  day: 0.06,
} as const

export const splashLayout = {
  counts: { ultra: 900, high: 600, low: 0 },
  drizzle: 0.55,
  reach: 12,
  clear: 4,
  fade: 10,
  behind: 2,
  margin: 0.3,
  life: [0.1, 0.18],
  gap: 0.25,
  width: [0.012, 0.022],
  height: 0.035,
  opacity: 0.24,
  shade: 0.8,
} as const

export interface SplashGround {
  roadway: Roadway
  road(s: number): RoadSample
  surface(x: number, s: number): { height: number }
}

const splashVertex = `
#include <fog_pars_vertex>
${shelterShader}
attribute vec4 splashPlace;
attribute vec2 splashLook;
uniform float splashTime;
uniform float splashPixel;
varying vec4 splashShape;
void main() {
  float t = (splashTime - splashPlace.w) / splashLook.x;
  if (t < 0.0 || t >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 toward = cameraPosition - splashPlace.xyz;
  float reach = length(toward);
  vec2 level = normalize(toward.xz + vec2(0.00001));
  vec3 across = vec3(-level.y, 0.0, level.x);
  float size = 0.75 + splashLook.y * 0.4;
  float width = (${splashLayout.width[0].toFixed(3)} + ${splashLayout.width[1].toFixed(3)} * sqrt(t)) * size;
  float tall = ${splashLayout.height.toFixed(3)} * sin(min(t * 1.7, 1.0) * 1.5708) * size;
  float least = reach * splashPixel * 1.2;
  float thin = min(1.0, width / max(least, 0.0001)) * min(1.0, tall / max(least, 0.0001));
  width = max(width, least);
  tall = max(tall, least);
  vec3 place = splashPlace.xyz + across * position.x * width + vec3(0.0, 0.004 + position.y * tall, 0.0);
  vec4 mvPosition = modelViewMatrix * vec4(place, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float open = 1.0 - shelterAt(splashPlace.xyz);
  splashShape = vec4(position.xy, t, open * pow(1.0 - t, 1.5) * thin * smoothstep(0.8, 2.0, reach) * (1.0 - smoothstep(${splashLayout.clear.toFixed(1)}, ${splashLayout.fade.toFixed(1)}, reach)));
  #include <fog_vertex>
}`

const splashFragment = `
#include <fog_pars_fragment>
uniform vec3 splashColor;
uniform float splashOpacity;
varying vec4 splashShape;
void main() {
  vec2 spot = vec2(splashShape.x, (splashShape.y - 0.3) / 0.7);
  float glow = exp(-dot(spot, spot) * 3.5) * (1.0 - smoothstep(0.85, 1.0, length(spot)));
  float alpha = glow * splashShape.w * splashOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(splashColor * (1.0 + (1.0 - splashShape.z) * 0.25), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

export class Splashes {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  count = 0
  private place: THREE.InstancedBufferAttribute
  private look: THREE.InstancedBufferAttribute
  private along: Float32Array
  private rng = random(4409)
  private direction = new THREE.Vector3()
  private uniforms: {
    splashTime: { value: number }
    splashPixel: { value: number }
    splashColor: { value: THREE.Color }
    splashOpacity: { value: number }
  }

  constructor() {
    const most = splashLayout.counts.ultra
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3),
    )
    geometry.setIndex([0, 1, 2, 1, 3, 2])
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2)
    this.place.setUsage(THREE.DynamicDrawUsage)
    this.look.setUsage(THREE.DynamicDrawUsage)
    for (let index = 0; index < most; index++) this.place.setW(index, -1e5)
    geometry.setAttribute('splashPlace', this.place)
    geometry.setAttribute('splashLook', this.look)
    geometry.instanceCount = 0
    this.along = new Float32Array(most)
    this.uniforms = {
      splashTime: { value: 0 },
      splashPixel: { value: 0.001 },
      splashColor: { value: new THREE.Color('#9babb3') },
      splashOpacity: { value: splashLayout.opacity },
    }
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog ?? {}, {}]),
      vertexShader: splashVertex,
      fragmentShader: splashFragment,
    })
    Object.assign(material.uniforms, this.uniforms)
    shareShelter(material.uniforms)
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 2
    pinToWorld(this.mesh)
  }

  private covered = false
  cover(covered: boolean) {
    if (covered === this.covered) return
    this.covered = covered
    this.mesh.visible = this.count > 0 && !covered
  }
  setAppearance(count: number, color: THREE.Color, opacity: number) {
    const shown = Math.max(0, Math.min(splashLayout.counts.ultra, Math.round(count)))
    if (shown > this.count)
      for (let index = this.count; index < shown; index++) this.place.setW(index, -1e5)
    this.count = shown
    this.mesh.geometry.instanceCount = shown
    this.mesh.visible = shown > 0
    this.covered = false
    this.uniforms.splashColor.value.copy(color).multiplyScalar(splashLayout.shade)
    this.uniforms.splashOpacity.value = opacity
  }

  update(ground: SplashGround, camera: THREE.PerspectiveCamera, time: number, pixel: number) {
    if (!this.count) return
    this.uniforms.splashTime.value = time
    this.uniforms.splashPixel.value = pixel
    camera.getWorldDirection(this.direction)
    const facing = this.direction.z > 0 ? -1 : 1
    const eye = -camera.position.z
    const { reach, behind, margin, life, gap } = splashLayout
    const across = ground.roadway.halfWidth + margin
    const place = this.place
    const look = this.look
    const rng = this.rng
    for (let index = 0; index < this.count; index++) {
      const start = place.getW(index)
      const span = look.getX(index)
      if (start > -1e4 && time < start + span) {
        place.setZ(index, worldZ(this.along[index] ?? 0))
        continue
      }
      const s = eye + facing * (-behind + (reach + behind) * rng() ** 1.3)
      const point = roadPoint(ground.road(s), s, (rng() * 2 - 1) * across)
      const fresh = start > -1e4 ? time + rng() * gap : time + rng() * (gap + life[1])
      this.along[index] = point.s
      place.setXYZW(index, point.x, ground.surface(point.x, point.s).height, worldZ(point.s), fresh)
      look.setXY(index, life[0] + rng() * (life[1] - life[0]), rng())
    }
    place.clearUpdateRanges()
    place.addUpdateRange(0, this.count * 4)
    place.needsUpdate = true
    look.clearUpdateRanges()
    look.addUpdateRange(0, this.count * 2)
    look.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export class Precipitation {
  origin = { value: new THREE.Vector3() }
  time = { value: 0 }
  streak = { value: new THREE.Vector3(0, -0.6, 0) }
  pixel = { value: 0.001 }
  lampAt = { value: new THREE.Vector3() }
  lampAim = { value: new THREE.Vector3(0, 0, -1) }
  lampLevel = { value: 0 }
  private lampShare = 1
  rain: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  snow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  splashes: Splashes | null
  constructor(scene: THREE.Scene, plain = false) {
    this.splashes = plain ? null : new Splashes()
    if (this.splashes) scene.add(this.splashes.mesh)
    const rng = random(7021)
    const snowPositions: number[] = []
    for (let i = 0; i < precipitationLayout.particles; i++)
      snowPositions.push(rng() * 64, rng() * 32, rng() * 64)
    const drops = precipitationLayout.drops
    const rainPositions = new Float32Array(drops * 12)
    const corners = new Float32Array(drops * 12)
    const indices = new Uint32Array(drops * 6)
    for (let i = 0; i < drops; i++) {
      const [wide, tall, deep] = precipitationLayout.box
      const position = [rng() * wide, rng() * tall, rng() * deep]
      const seed = rng()
      for (const [corner, [across, along]] of [
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
      ].entries()) {
        rainPositions.set(position, (i * 4 + corner) * 3)
        corners.set([across ?? 0, along ?? 0, seed], (i * 4 + corner) * 3)
      }
      indices.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6)
    }
    const rainGeometry = new THREE.BufferGeometry()
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3))
    rainGeometry.setAttribute('fallCorner', new THREE.BufferAttribute(corners, 3))
    rainGeometry.setIndex(new THREE.BufferAttribute(indices, 1))
    const snowGeometry = new THREE.BufferGeometry()
    snowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(snowPositions, 3))
    const rainMaterial = new THREE.MeshBasicMaterial({
      color: '#c2d5df',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: true,
    })
    const snowMaterial = new THREE.PointsMaterial({
      color: '#eff5f5',
      size: 0.075,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: true,
    })
    const [fallX, fallY, fallZ] = precipitationLayout.fall
    const fall = `vec3(${fallX.toFixed(1)}, ${fallY.toFixed(1)}, ${fallZ.toFixed(1)})`
    const { box, clear, scatter, lens, soft } = precipitationLayout
    const span = `vec3(${box.map((side) => side.toFixed(1)).join(', ')})`
    const half = `vec3(${box.map((side) => (side / 2).toFixed(1)).join(', ')})`
    for (const [material, snow] of [
      [rainMaterial, false],
      [snowMaterial, true],
    ] as const) {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.weatherOrigin = this.origin
        shader.uniforms.weatherTime = this.time
        shader.uniforms.rainStreak = this.streak
        shader.uniforms.rainPixel = this.pixel
        shader.uniforms.rainLampAt = this.lampAt
        shader.uniforms.rainLampAim = this.lampAim
        shader.uniforms.rainLampLevel = this.lampLevel
        shareShelter(shader.uniforms)
        shader.vertexShader = shader.vertexShader.replace(
          '#include <common>',
          `#include <common>
${shelterShader}
varying float weatherOpen;
uniform vec3 weatherOrigin;
uniform float weatherTime;
uniform vec3 rainLampAt;
uniform vec3 rainLampAim;
uniform float rainLampLevel;
varying float rainLit;
float rainBeamAt(vec3 place) {
  vec3 away = place - rainLampAt;
  float reach = max(length(away), 0.001);
  float cone = smoothstep(${rainBeam.outer.toFixed(3)}, ${rainBeam.inner.toFixed(3)}, dot(away / reach, rainLampAim));
  float fall = 1.0 / (1.0 + (reach / ${rainBeam.reach.toFixed(1)}) * (reach / ${rainBeam.reach.toFixed(1)}));
  return rainLampLevel * cone * fall * smoothstep(${rainBeam.near.toFixed(1)}, ${(rainBeam.near * 2).toFixed(1)}, reach);
}
${snow ? '' : 'uniform vec3 rainStreak;\nuniform float rainPixel;\nattribute vec3 fallCorner;\ncentroid varying vec3 rainShape;'} `,
        )
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          snow
            ? `#include <begin_vertex>
transformed = mod(position + vec3(1.0, -1.6, 0.3) * weatherTime - weatherOrigin, vec3(64.0, 32.0, 64.0)) + weatherOrigin - vec3(32.0, 16.0, 32.0);
transformed.x += sin(position.x + weatherTime * 0.8) * 0.5;
weatherOpen = 1.0 - shelterAt(transformed);
rainLit = rainBeamAt(transformed);`
            : `vec3 rainCentre = mod(position + ${fall} * weatherTime - weatherOrigin, ${span}) + weatherOrigin - ${half};
vec3 rainTail = rainStreak * (0.55 + fallCorner.z * 0.9);
rainTail.xz += vec2(sin(fallCorner.z * 91.7), cos(fallCorner.z * 57.3)) * length(rainStreak) * ${scatter.toFixed(3)};
vec3 rainToward = cameraPosition - rainCentre;
float rainReach = length(rainToward);
vec3 rainAcross = normalize(cross(rainTail, rainToward));
float rainSoft = 1.0 - smoothstep(${lens[0].toFixed(1)}, ${lens[1].toFixed(1)}, rainReach);
float rainWidth = max(0.0022, rainReach * rainPixel * 0.7) + rainSoft * ${soft.toFixed(4)};
vec3 transformed = rainCentre - rainTail * fallCorner.y + rainAcross * fallCorner.x * rainWidth;
weatherOpen = 1.0 - shelterAt(rainCentre);
rainLit = rainBeamAt(rainCentre);
rainShape = vec3(fallCorner.xy, (0.3 + fallCorner.z * fallCorner.z * 0.7) * min(1.0, 0.0045 / (rainReach * rainPixel) + 0.35) * (1.0 - rainSoft * 0.62) * smoothstep(0.9, 2.2, rainReach) * (1.0 - smoothstep(${clear[0].toFixed(1)}, ${clear[1].toFixed(1)}, rainReach)));`,
        )
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nvarying float weatherOpen;\nvarying float rainLit;',
        )
        if (snow)
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_particle_fragment>',
            `#include <map_particle_fragment>
float flakeRadius = length(gl_PointCoord - vec2(0.5));
diffuseColor.a *= (1.0 - smoothstep(0.2, 0.5, flakeRadius)) * weatherOpen;
diffuseColor.rgb += vec3(1.0, 0.95, 0.86) * rainLit * ${(rainBeam.gain * 0.4).toFixed(2)};`,
          )
        else
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\ncentroid varying vec3 rainShape;')
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
diffuseColor.a *= max(0.0, 1.0 - rainShape.x * rainShape.x) * smoothstep(0.0, 0.22, rainShape.y) * (1.0 - smoothstep(0.55, 1.0, rainShape.y)) * rainShape.z * weatherOpen;
diffuseColor.rgb += vec3(1.0, 0.95, 0.86) * rainLit * ${rainBeam.gain.toFixed(2)};
diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + rainLit * ${rainBeam.thicken.toFixed(2)}));`,
            )
      }
      material.customProgramCacheKey = () => (snow ? 'world-snowfall' : 'world-rain-streaks')
    }
    this.rain = new THREE.Mesh(rainGeometry, rainMaterial)
    this.snow = new THREE.Points(snowGeometry, snowMaterial)
    this.rain.frustumCulled = this.snow.frustumCulled = false
    this.rain.visible = this.snow.visible = false
    pinToWorld(this.rain)
    pinToWorld(this.snow)
    scene.add(this.rain, this.snow)
  }
  private falling = { rain: false, snow: false }
  cover(covered: boolean) {
    this.rain.visible = this.falling.rain && !covered
    this.snow.visible = this.falling.snow && !covered
    this.splashes?.cover(covered)
  }
  setAppearance(settings: Settings, profile: AtmosphereProfile) {
    this.falling.rain = profile.wet
    this.falling.snow = profile.snow
    this.rain.visible = profile.wet
    this.snow.visible = profile.snow
    this.rain.material.opacity = precipitationLayout.opacity * (1 - profile.night * 0.35)
    undevelop(this.rain.material.color.set(profile.horizon), profile.exposure).multiplyScalar(
      precipitationLayout.tint,
    )
    this.lampShare = rainBeam.day + (1 - rainBeam.day) * profile.dim ** 2
    const share =
      (profile.downpour > 0.5 ? 1 : precipitationLayout.calm) / (settings.quality === 'low' ? 3 : 1)
    this.rain.geometry.setDrawRange(0, Math.round(precipitationLayout.drops * share) * 6)
    this.snow.geometry.setDrawRange(0, Math.round(precipitationLayout.particles * share))
    const counts = splashLayout.counts
    const tier = counts[settings.quality] ?? counts.high
    this.splashes?.setAppearance(
      profile.wet && !profile.snow ? tier * (profile.downpour > 0.5 ? 1 : splashLayout.drizzle) : 0,
      this.rain.material.color,
      splashLayout.opacity * (1 - profile.night * 0.4),
    )
  }
  update(
    camera: THREE.PerspectiveCamera,
    height: number,
    time: number,
    drift: THREE.Vector3,
    ground?: SplashGround,
  ) {
    const { chase, fall } = precipitationLayout
    const [fallX, fallY, fallZ] = fall
    this.origin.value.copy(camera.position)
    this.origin.value.y += 5
    this.origin.value.z += originAlong()
    this.time.value = time
    this.streak.value
      .set(fallX - drift.x * chase, fallY - drift.y * chase, fallZ - drift.z * chase)
      .multiplyScalar(precipitationLayout.exposure)
      .clampLength(0, precipitationLayout.longest)
    this.pixel.value = (Math.tan((camera.fov * Math.PI) / 360) * 2 * 0.8) / Math.max(1, height)
    if (ground) this.splashes?.update(ground, camera, time, this.pixel.value)
  }
  light(at: THREE.Vector3, aim: THREE.Vector3, level: number) {
    this.lampAt.value.copy(at)
    this.lampAim.value.copy(aim).normalize()
    this.lampLevel.value = level * (this.falling.rain ? this.lampShare : 1)
  }
  dispose() {
    this.splashes?.dispose()
    for (const mesh of [this.rain, this.snow]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
