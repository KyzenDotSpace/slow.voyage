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
  bareGround: 0.7,
  rowFade: [0.45, 0.97],
  ramp: 0.3,
  packed: 0.28,
  rejoin: 0.5,
  rock: [0.12, 0.34],
  stone: 0.02,
  shore: [0.05, 0.3],
  depth: { grass: 0, dirt: 0.24, sand: 0.24, mud: 0.27, snow: 0.27 },
} as const

const deposits = {
  asphalt: new THREE.Color('#161718'),
  snow: new THREE.Color('#54606b'),
  sand: new THREE.Color('#4d3a28'),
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
  bare?: boolean
}): TrackSurface {
  if (ground.onRoad) return 'asphalt'
  if (ground.snow) return 'snow'
  if (ground.sand) return 'sand'
  if (ground.damp) return 'mud'
  return ground.verge || ground.bare ? 'dirt' : 'grass'
}

export function printHold(
  wheel: Pick<WheelState, 'onRoad' | 'ground' | 'lift' | 'slopeX' | 'slopeS'>,
  beneath = wheel.ground,
) {
  if (wheel.onRoad) return 1
  if (Math.max(wheel.lift, Math.abs(wheel.ground - beneath)) > trailLayout.stone) return 0
  const { rock, shore } = trailLayout
  const lean = 2 - 2 / Math.sqrt(1 + wheel.slopeX ** 2 + wheel.slopeS ** 2)
  return (
    (1 - THREE.MathUtils.smoothstep(lean, rock[0], rock[1])) *
    THREE.MathUtils.smoothstep(wheel.ground, shore[0], shore[1])
  )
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
  const depth = trailLayout.depth[surface]
  return pressure * (depth + scrub * 0.16)
}

interface MarkTrack {
  x: number
  y: number
  z: number
  live: boolean
  surface: TrackSurface
  alpha: number
  quad: number
  serial: number
}

export class SkidMarks {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private cursor = 0
  private position: THREE.BufferAttribute
  private color: THREE.BufferAttribute
  private born: THREE.BufferAttribute
  private tracks: MarkTrack[] = []
  clock = { value: 0 }
  head = { value: 0 }
  written = 0
  soil = deposits.dirt.clone()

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
      shader.uniforms.skidHead = this.head
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float born;\nuniform float skidClock;\nuniform float skidHead;\nvarying float skidFade;',
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
float skidRow = mod(skidHead + ${(trailLayout.marks - 1).toFixed(1)} - float(gl_VertexID / 4), ${trailLayout.marks.toFixed(1)});
skidFade = (1.0 - smoothstep(${trailLayout.fadeFrom.toFixed(1)}, ${trailLayout.fadeTo.toFixed(1)}, skidClock - born)) * (1.0 - smoothstep(${(trailLayout.marks * trailLayout.rowFade[0]).toFixed(1)}, ${(trailLayout.marks * trailLayout.rowFade[1]).toFixed(1)}, skidRow));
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

  setGround(mud: string, light: number) {
    this.soil.set(mud).multiplyScalar(trailLayout.packed)
    this.mesh.material.color.setScalar(Math.max(0.02, Math.min(1, light)))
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

  private tint(surface: TrackSurface) {
    return surface === 'dirt' ? this.soil : deposits[surface]
  }

  private end(track: MarkTrack, alpha: number) {
    if (track.surface === 'asphalt' || this.written - track.serial >= trailLayout.marks)
      return false
    const base = track.quad * 4
    this.color.setW(base + 2, alpha)
    this.color.setW(base + 3, alpha)
    this.color.addUpdateRange(base * 4, 16)
    this.color.needsUpdate = true
    return true
  }

  private join(track: MarkTrack, base: number, sideX: number, sideZ: number) {
    if (this.written - track.serial >= trailLayout.marks) return false
    const at = this.position.array
    const near = (track.quad * 4 + 2) * 3
    const acrossX = (at[near + 3] ?? 0) - (at[near] ?? 0)
    const acrossZ = (at[near + 5] ?? 0) - (at[near + 2] ?? 0)
    if (
      acrossX * sideX + acrossZ * sideZ <=
      Math.hypot(acrossX, acrossZ) * Math.hypot(sideX, sideZ) * 0.7
    )
      return false
    for (let part = 0; part < 6; part++) at[base * 3 + part] = at[near + part] ?? 0
    return true
  }

  private finish(track: MarkTrack) {
    if (track.live) this.end(track, 0)
    track.live = false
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
      track = { x, y, z, live: false, surface, alpha, quad: 0, serial: Number.NEGATIVE_INFINITY }
      this.tracks[wheel] = track
    }
    if (!marking) {
      this.finish(track)
      return false
    }
    const dx = x - track.x
    const dz = z - track.z
    const span = Math.hypot(dx, dz)
    const soft = surface !== 'asphalt'
    if (!track.live && soft && span < trailLayout.rejoin) track.live = this.end(track, track.alpha)
    const turned = track.surface !== surface && !(soft && track.surface !== 'asphalt')
    if (!track.live || span > trailLayout.markBreak || turned) {
      this.finish(track)
      track.x = x
      track.y = y
      track.z = z
      track.live = true
      track.surface = surface
      track.alpha = soft ? 0 : alpha
      track.serial = Number.NEGATIVE_INFINITY
      return false
    }
    if (span < trailLayout.markStep) return false
    const pressed = soft ? Math.min(alpha, track.alpha + span * trailLayout.ramp) : alpha
    const half = width / 2
    const sideX = (-dz / span) * half
    const sideZ = (dx / span) * half
    const base = this.cursor * 4
    const geometry = this.mesh.geometry
    geometry.setDrawRange(0, Math.max(geometry.drawRange.count, (this.cursor + 1) * 6))
    const bank = sideX * slopeX - sideZ * slopeS
    if (!soft || !this.join(track, base, sideX, sideZ)) {
      this.position.setXYZ(base, track.x - sideX, track.y - bank, track.z - sideZ)
      this.position.setXYZ(base + 1, track.x + sideX, track.y + bank, track.z + sideZ)
    }
    this.position.setXYZ(base + 2, x - sideX, y - bank, z - sideZ)
    this.position.setXYZ(base + 3, x + sideX, y + bank, z + sideZ)
    const from = this.tint(track.surface)
    const to = this.tint(surface)
    for (let i = 0; i < 2; i++) {
      this.color.setXYZW(base + i, from.r, from.g, from.b, track.alpha)
      this.color.setXYZW(base + 2 + i, to.r, to.g, to.b, pressed)
    }
    this.color.addUpdateRange(base * 4, 16)
    this.color.needsUpdate = true
    for (let i = 0; i < 4; i++) this.born.setX(base + i, this.clock.value)
    this.born.addUpdateRange(base, 4)
    this.born.needsUpdate = true
    this.position.addUpdateRange(base * 3, 12)
    this.position.needsUpdate = true
    track.quad = this.cursor
    track.serial = this.written++
    this.cursor = (this.cursor + 1) % trailLayout.marks
    this.head.value = this.cursor
    track.x = x
    track.y = y
    track.z = z
    track.surface = surface
    track.alpha = pressed
    return true
  }

  clear() {
    this.position.array.fill(0)
    this.position.clearUpdateRanges()
    this.mesh.geometry.setDrawRange(0, 0)
    this.position.needsUpdate = true
    this.tracks = []
    this.cursor = this.head.value = 0
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
