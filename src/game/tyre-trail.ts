import * as THREE from 'three'
import { liveSpans } from './live-spans'
import { pinToWorld } from './origin'
import type { WheelState } from './suspension'

export const trailLayout = {
  marks: 2400,
  markWidth: 0.2,
  markStep: 0.24,
  markBreak: 3,
  markSlip: 0.45,
  workFrom: 0.85,
  workFull: 1.25,
  workScrub: 0.45,
  antilockScrub: 0.22,
  fadeFrom: 12,
  fadeTo: 50,
  sheltered: 0.5,
} as const

const deposits = {
  asphalt: new THREE.Color('#161718'),
  snow: new THREE.Color('#54606b'),
  sand: new THREE.Color('#816243'),
  mud: new THREE.Color('#31261d'),
  dirt: new THREE.Color('#574437'),
  grass: new THREE.Color('#373c1c'),
}

export type TrackSurface = keyof typeof deposits

export function trackSurface(ground: {
  onRoad: boolean
  snow: boolean
  sand: boolean
  damp: boolean
  verge: boolean
}): TrackSurface {
  if (ground.onRoad) return 'asphalt'
  if (ground.snow) return 'snow'
  if (ground.sand) return 'sand'
  if (ground.damp) return 'mud'
  return ground.verge ? 'dirt' : 'grass'
}

export function impression(
  wheel: Pick<
    WheelState,
    'contact' | 'load' | 'slip' | 'locked' | 'spinning' | 'puddle' | 'shelter'
  >,
  surface: TrackSurface,
  speed: number,
  wet: boolean,
  work = 0,
  antilock = false,
) {
  if (!wheel.contact || speed < 0.2 || wheel.load <= 0) return 0
  if (wheel.shelter > trailLayout.sheltered) return 0
  const scrub =
    wheel.locked || wheel.spinning
      ? 1
      : Math.max(
          THREE.MathUtils.smoothstep(wheel.slip, 0.12, trailLayout.markSlip),
          THREE.MathUtils.smoothstep(work, trailLayout.workFrom, trailLayout.workFull) *
            trailLayout.workScrub,
          antilock ? trailLayout.antilockScrub : 0,
        )
  const pressure = Math.min(1.35, Math.sqrt(wheel.load / 3800))
  if (surface === 'asphalt') {
    const heat = wheel.spinning ? 1 : THREE.MathUtils.smoothstep(speed, 2, 12)
    return 0.46 * pressure * scrub * heat * (wet ? 0.24 : 1) * Math.max(0, 1 - wheel.puddle * 2)
  }
  const depth =
    surface === 'grass' ? 0 : surface === 'dirt' ? 0.14 : surface === 'sand' ? 0.18 : 0.27
  return pressure * (depth + scrub * 0.16)
}

interface MarkTrack {
  x: number
  y: number
  z: number
  live: boolean
  surface: TrackSurface
  alpha: number
}

export class SkidMarks {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private cursor = 0
  private position: THREE.BufferAttribute
  private color: THREE.BufferAttribute
  private born: THREE.BufferAttribute
  private tracks: MarkTrack[] = []
  clock = { value: 0 }
  written = 0

  constructor() {
    const quads = trailLayout.marks
    const geometry = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(quads * 12), 3)
    this.position.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', this.position)
    this.color = new THREE.BufferAttribute(new Uint8Array(quads * 16), 4, true)
    this.color.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('color', this.color)
    this.born = new THREE.BufferAttribute(new Float32Array(quads * 4).fill(-trailLayout.fadeTo), 1)
    this.born.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('born', this.born)
    const uv = new Float32Array(quads * 8)
    const indices = new Uint16Array(quads * 6)
    for (let quad = 0; quad < quads; quad++) {
      const vertex = quad * 4
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], quad * 8)
      indices.set([vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2], quad * 6)
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    )
    this.mesh.material.onBeforeCompile = (shader) => {
      shader.defines = { ...shader.defines, USE_UV: true }
      shader.uniforms.skidClock = this.clock
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float born;\nuniform float skidClock;\nvarying float skidFade;',
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
skidFade = 1.0 - smoothstep(${trailLayout.fadeFrom.toFixed(1)}, ${trailLayout.fadeTo.toFixed(1)}, skidClock - born);
if (skidFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
        )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying float skidFade;',
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float shoulder = min(vUv.x, 1.0 - vUv.x);
float grooves = smoothstep(0.05,0.15,abs(fract(vUv.x * 4.0) - 0.5));
float detail = 1.0 - smoothstep(0.02,0.09,fwidth(vUv.x));
diffuseColor.a *= smoothstep(0.0,0.14,shoulder) * mix(0.9,0.45+grooves*0.55,detail) * skidFade;`,
      )
    }
    this.mesh.material.customProgramCacheKey = () => 'skid-marks-fading'
    this.mesh.frustumCulled = false
    geometry.setDrawRange(0, 0)
    this.mesh.renderOrder = 1
    pinToWorld(this.mesh)
  }

  age(dt: number) {
    this.clock.value += dt
  }

  rebase(shift: number) {
    const values = this.position.array
    for (let at = 2; at < values.length; at += 3) values[at] = (values[at] ?? 0) + shift
    this.position.clearUpdateRanges()
    const drawn = Math.ceil(this.mesh.geometry.drawRange.count / 6)
    const born = this.born.array
    const oldest = this.clock.value - trailLayout.fadeTo
    const spans = liveSpans(drawn, (quad) => (born[quad * 4] as number) >= oldest)
    for (const [quad, count] of spans) this.position.addUpdateRange(quad * 12, count * 12)
    if (spans.length) this.position.needsUpdate = true
    for (const track of this.tracks) if (track) track.z += shift
  }

  trace(
    wheel: number,
    marking: boolean,
    x: number,
    y: number,
    z: number,
    width: number = trailLayout.markWidth,
    surface: TrackSurface = 'asphalt',
    alpha = 0.42,
    slopeX = 0,
    slopeS = 0,
  ) {
    let track = this.tracks[wheel]
    if (!track) {
      track = { x, y, z, live: false, surface, alpha }
      this.tracks[wheel] = track
    }
    if (!marking) {
      track.live = false
      return false
    }
    const dx = x - track.x
    const dz = z - track.z
    const span = Math.hypot(dx, dz)
    if (!track.live || span > trailLayout.markBreak || track.surface !== surface) {
      Object.assign(track, { x, y, z, live: true, surface, alpha })
      return false
    }
    if (span < trailLayout.markStep) return false
    const half = width / 2
    const sideX = (-dz / span) * half
    const sideZ = (dx / span) * half
    const base = this.cursor * 4
    const geometry = this.mesh.geometry
    geometry.setDrawRange(0, Math.max(geometry.drawRange.count, (this.cursor + 1) * 6))
    const bank = sideX * slopeX - sideZ * slopeS
    this.position.setXYZ(base, track.x - sideX, track.y - bank, track.z - sideZ)
    this.position.setXYZ(base + 1, track.x + sideX, track.y + bank, track.z + sideZ)
    this.position.setXYZ(base + 2, x - sideX, y - bank, z - sideZ)
    this.position.setXYZ(base + 3, x + sideX, y + bank, z + sideZ)
    const tint = deposits[surface]
    for (let i = 0; i < 4; i++)
      this.color.setXYZW(base + i, tint.r, tint.g, tint.b, i < 2 ? track.alpha : alpha)
    this.color.addUpdateRange(base * 4, 16)
    this.color.needsUpdate = true
    for (let i = 0; i < 4; i++) this.born.setX(base + i, this.clock.value)
    this.born.addUpdateRange(base, 4)
    this.born.needsUpdate = true
    this.position.addUpdateRange(base * 3, 12)
    this.position.needsUpdate = true
    this.cursor = (this.cursor + 1) % trailLayout.marks
    this.written++
    Object.assign(track, { x, y, z, alpha })
    return true
  }

  clear() {
    this.position.array.fill(0)
    this.position.clearUpdateRanges()
    this.mesh.geometry.setDrawRange(0, 0)
    this.position.needsUpdate = true
    this.tracks = []
    this.cursor = 0
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
