import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { originAlong } from './origin'
import { type Roadway, roadLayout, roadways } from './road'
import type { World } from './world'

export const closureLayout = {
  verge: 9,
  board: { width: 2.5, gap: 0.45, rail: 0.22, rails: [0.5, 0.86, 1.22], depth: 0.05 },
  shown: 236,
  blink: 1.1,
  line: {
    pitch: 10,
    half: 200,
    post: 1.15,
    radius: 0.06,
    tape: 0.14,
    hang: 0.12,
    sag: 0.17,
    segments: 8,
    water: 0.35,
    back: 0.35,
  },
  mist: {
    half: 3200,
    below: 220,
    above: 300,
    back: [62, 78, 96, 118, 145],
    level: 0.56,
    near: 14,
    far: 74,
    crest: 80,
    fade: 190,
  },
  veil: { ahead: 45, behind: 60, near: 12, far: 60 },
} as const

export function closureReach({ halfWidth }: Roadway) {
  return halfWidth + roadLayout.shoulder + closureLayout.verge
}

function boardCount(reach: number) {
  const { board } = closureLayout
  return Math.max(1, Math.round((reach * 2) / (board.width + board.gap)))
}

export const closureVeil = { value: new Float32Array(4) }

export function veilShare(ahead: number, depth: number) {
  const { ahead: from, behind, near, far } = closureLayout.veil
  const ease = (value: number) => {
    const clamped = Math.max(0, Math.min(1, value))
    return clamped * clamped * (3 - 2 * clamped)
  }
  return (1 - ease((ahead + behind) / (from + behind))) * ease((depth - near) / (far - near))
}

export function veiledFog(chunks: {
  fog_pars_vertex: string
  fog_vertex: string
  fog_pars_fragment: string
  fog_fragment: string
}) {
  const { near, far } = closureLayout.veil
  const shared =
    'varying float vFogDepth;\n\tvarying float vClosureAhead;\n\tuniform vec4 closureVeil;'
  const end = chunks.fog_fragment.lastIndexOf('#endif')
  return {
    fog_pars_vertex: chunks.fog_pars_vertex.replace('varying float vFogDepth;', shared),
    fog_vertex: chunks.fog_vertex.replace(
      'vFogDepth = - mvPosition.z;',
      'vFogDepth = - mvPosition.z;\n\tvClosureAhead = - dot( viewMatrix[ 2 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz ) - closureVeil.x;',
    ),
    fog_pars_fragment: chunks.fog_pars_fragment.replace('varying float vFogDepth;', shared),
    fog_fragment: `${chunks.fog_fragment.slice(0, end)}\t#ifndef CLOSURE_MARK
\tfloat closureShare = ( 1.0 - smoothstep( - closureVeil.z, closureVeil.y, vClosureAhead ) ) * closureVeil.w * smoothstep( ${near.toFixed(1)}, ${far.toFixed(1)}, vFogDepth );
\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, closureShare );
\t#endif
${chunks.fog_fragment.slice(end)}`,
  }
}

export function veilClosure() {
  if (THREE.ShaderChunk.fog_vertex.includes('closureVeil')) return
  Object.assign(THREE.ShaderChunk, veiledFog(THREE.ShaderChunk))
  Object.assign(THREE.UniformsLib.fog, { closureVeil })
  for (const shader of Object.values(THREE.ShaderLib))
    if ('fogColor' in shader.uniforms) Object.assign(shader.uniforms, { closureVeil })
}

export interface MistSheet {
  offset: number
  level: number
}

export function mistSheets(light = false): MistSheet[] {
  const { back, level } = closureLayout.mist
  const sheets: MistSheet[] = back.map((offset) => ({ offset, level }))
  if (!light) return sheets
  const merged: MistSheet[] = []
  for (let index = 0; index < sheets.length; index += 2) {
    const near = sheets[index]
    const far = sheets[index + 1]
    if (near && far)
      merged.push({ offset: far.offset, level: 1 - (1 - near.level) * (1 - far.level) })
    else if (near) merged.push(near)
  }
  return merged
}

export function closureLine(world: World, wall: number, x: number) {
  const { pitch, half, water } = closureLayout.line
  const centre = world.road(wall).x
  const clear = closureReach(world.roadway) + pitch / 2
  const posts: { slot: number; x: number; y: number }[] = []
  for (let slot = Math.ceil((x - half) / pitch); slot <= Math.floor((x + half) / pitch); slot++) {
    const at = slot * pitch
    if (Math.abs(at - centre) < clear) continue
    const y = world.surface(at, wall).height
    if (y > water) posts.push({ slot, x: at, y })
  }
  const tapes: { from: number; to: number }[] = []
  for (let index = 1; index < posts.length; index++)
    if ((posts[index]?.slot ?? 0) - (posts[index - 1]?.slot ?? 0) === 1)
      tapes.push({ from: index - 1, to: index })
  return { posts, tapes }
}

export function closureSpots(world: World, wall: number) {
  const { board } = closureLayout
  const pitch = board.width + board.gap
  const count = boardCount(closureReach(world.roadway))
  const centre = world.road(wall).x
  return Array.from({ length: count }, (_, index) => {
    const x = centre + (index - (count - 1) / 2) * pitch
    return { x, y: world.surface(x, wall).height }
  })
}

function stripeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 32
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#f1efe6'
    context.fillRect(0, 0, 256, 32)
    context.fillStyle = '#c7281d'
    for (let stripe = -1; stripe < 9; stripe++) {
      context.beginPath()
      context.moveTo(stripe * 32, 32)
      context.lineTo(stripe * 32 + 32, 0)
      context.lineTo(stripe * 32 + 48, 0)
      context.lineTo(stripe * 32 + 16, 32)
      context.closePath()
      context.fill()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function box(width: number, height: number, depth: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(width, height, depth).translate(x, y, z)
}

function boardParts() {
  const { width, rail, rails, depth } = closureLayout.board
  const top = (rails[rails.length - 1] ?? 1) + rail / 2
  const boards = rails.map((height) => box(width, rail, depth, 0, height, 0))
  const frame: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const post = side * (width / 2 - 0.22)
    frame.push(box(0.06, top + 0.06, 0.06, post, (top + 0.06) / 2, -depth))
    for (const lean of [-1, 1]) {
      const foot = box(0.05, 0.05, 0.9, post, 0.03, -depth)
      const stay = box(0.04, 0.62, 0.04, 0, 0, 0)
      stay.rotateX(lean * 0.62)
      stay.translate(post, 0.27, -depth + lean * 0.2)
      frame.push(foot, stay)
    }
  }
  const lamps = [-1, 1].map((side) =>
    new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12)
      .rotateX(Math.PI / 2)
      .translate(side * (width / 2 - 0.22), top + 0.16, 0),
  )
  const merged = [boards, frame, lamps].map((parts) => {
    const geometry = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    if (!geometry) throw new Error('Closure geometry could not be merged')
    return geometry
  })
  return { boards: merged[0], frame: merged[1], lamps: merged[2] } as {
    boards: THREE.BufferGeometry
    frame: THREE.BufferGeometry
    lamps: THREE.BufferGeometry
  }
}

function lineParts() {
  const { post, radius, tape, hang, sag, segments } = closureLayout.line
  const stake = new THREE.CylinderGeometry(radius, radius, post, 8).translate(0, post / 2, 0)
  const studs = [-1, 1].map((side) =>
    new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10)
      .rotateX(Math.PI / 2)
      .translate(0, post - 0.3, side * (radius + 0.01)),
  )
  const stud = mergeGeometries(studs)
  for (const part of studs) part.dispose()
  if (!stud) throw new Error('Closure geometry could not be merged')
  const positions: number[] = []
  const normals: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  for (let index = 0; index <= segments; index++) {
    const along = index / segments
    const drop = post - hang - 4 * sag * along * (1 - along)
    positions.push(along, drop - tape / 2, 0, along, drop + tape / 2, 0)
    normals.push(0, 0, 1, 0, 0, 1)
    uv.push(along * 2.5, 0, along * 2.5, 1)
    if (index < segments) {
      const first = index * 2
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3)
    }
  }
  const ribbon = new THREE.BufferGeometry()
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  ribbon.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  ribbon.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  ribbon.setIndex(indices)
  return { stake, stud, ribbon }
}

function mistGeometry() {
  const { half, below, above } = closureLayout.mist
  const positions: number[] = []
  const phases: number[] = []
  const levels: number[] = []
  const indices: number[] = []
  const full = mistSheets()
  const sheets = [...full, ...mistSheets(true)]
  for (const [index, sheet] of sheets.entries()) {
    const first = index * 4
    const z = sheet.offset
    positions.push(-half, -below, z, half, -below, z, -half, above, z, half, above, z)
    for (let corner = 0; corner < 4; corner++) {
      phases.push(index * 1.7)
      levels.push(sheet.level)
    }
    indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('mistPhase', new THREE.Float32BufferAttribute(phases, 1))
  geometry.setAttribute('mistLevel', new THREE.Float32BufferAttribute(levels, 1))
  geometry.setIndex(indices)
  geometry.setDrawRange(0, full.length * 6)
  return geometry
}

function mistMaterial() {
  const { near, far, crest, fade } = closureLayout.mist
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: {
      mistColor: { value: new THREE.Color('#d3ddd2') },
      mistTime: { value: 0 },
    },
    vertexShader: `
attribute float mistPhase;
attribute float mistLevel;
varying vec3 mistLocal;
varying float mistReach;
varying float mistSeed;
varying float mistShare;
void main() {
  mistLocal = position;
  mistSeed = mistPhase;
  mistShare = mistLevel;
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  mistReach = length(seen.xyz);
  gl_Position = projectionMatrix * seen;
}`,
    fragmentShader: `
uniform vec3 mistColor;
uniform float mistTime;
varying vec3 mistLocal;
varying float mistReach;
varying float mistSeed;
varying float mistShare;
void main() {
  float billow = sin(mistLocal.x * 0.019 + mistTime * 0.13 + mistSeed) * 0.55
    + sin(mistLocal.x * 0.0061 - mistTime * 0.07 + mistSeed * 2.3 + mistLocal.y * 0.011) * 0.45;
  float wisp = sin(mistLocal.x * 0.083 + mistLocal.y * 0.057 + mistSeed * 3.1 - mistTime * 0.21)
    * sin(mistLocal.x * 0.031 - mistLocal.y * 0.043 + mistSeed * 5.3 + mistTime * 0.09);
  float top = 1.0 - smoothstep(${crest.toFixed(1)} + billow * 26.0, ${(crest + fade).toFixed(1)} + billow * 44.0, mistLocal.y);
  float close = smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, mistReach);
  gl_FragColor = vec4(mistColor, mistShare * top * close * (0.8 + billow * 0.08 + wisp * 0.12));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}

export class RoadClosure {
  group = new THREE.Group()
  private row = new THREE.Group()
  private mist: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private parts = boardParts()
  private stripes = stripeTexture()
  private boardMaterial: THREE.MeshStandardMaterial
  private frameMaterial = new THREE.MeshStandardMaterial({
    color: '#d9861f',
    roughness: 0.55,
    metalness: 0.3,
  })
  private lampMaterial = new THREE.MeshStandardMaterial({
    color: '#ffb23a',
    emissive: '#ff9a1c',
    emissiveIntensity: 0.4,
    roughness: 0.35,
  })
  private meshes: THREE.InstancedMesh[] = []
  private line = lineParts()
  private tapeMaterial: THREE.MeshStandardMaterial
  private stakes: THREE.InstancedMesh
  private studs: THREE.InstancedMesh
  private tapes: THREE.InstancedMesh
  private span = new THREE.Matrix4()
  private laid = ''
  private placed = Number.NaN
  private dark = false
  private pose = new THREE.Object3D()

  constructor(private world: World) {
    veilClosure()
    this.boardMaterial = new THREE.MeshStandardMaterial({
      map: this.stripes,
      emissiveMap: this.stripes,
      emissive: '#ffffff',
      emissiveIntensity: 0.04,
      roughness: 0.5,
    })
    const count = Math.max(
      ...Object.values(roadways).map((roadway) => boardCount(closureReach(roadway))),
    )
    for (const [geometry, material] of [
      [this.parts.boards, this.boardMaterial],
      [this.parts.frame, this.frameMaterial],
      [this.parts.lamps, this.lampMaterial],
    ] as const) {
      const mesh = new THREE.InstancedMesh(geometry, material, count)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      this.meshes.push(mesh)
      this.row.add(mesh)
    }
    this.tapeMaterial = new THREE.MeshStandardMaterial({
      map: this.stripes,
      emissiveMap: this.stripes,
      emissive: '#ffffff',
      emissiveIntensity: 0.04,
      roughness: 0.6,
      side: THREE.DoubleSide,
    })
    for (const material of [
      this.boardMaterial,
      this.frameMaterial,
      this.lampMaterial,
      this.tapeMaterial,
    ])
      material.defines = { ...material.defines, CLOSURE_MARK: '' }
    const posts = Math.ceil((closureLayout.line.half * 2) / closureLayout.line.pitch) + 2
    this.stakes = new THREE.InstancedMesh(this.line.stake, this.boardMaterial, posts)
    this.studs = new THREE.InstancedMesh(this.line.stud, this.lampMaterial, posts)
    this.tapes = new THREE.InstancedMesh(this.line.ribbon, this.tapeMaterial, posts)
    for (const mesh of [this.stakes, this.studs, this.tapes]) {
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.count = 0
      this.row.add(mesh)
    }
    this.stakes.castShadow = true
    this.mist = new THREE.Mesh(mistGeometry(), mistMaterial())
    this.mist.frustumCulled = false
    this.group.add(this.row, this.mist)
    this.group.userData.label = 'road-closure'
  }

  setLight(haze: THREE.Color, dark: boolean, light = false) {
    this.mist.material.uniforms.mistColor?.value.copy(haze)
    this.dark = dark
    this.boardMaterial.emissiveIntensity = dark ? 0.32 : 0.04
    this.tapeMaterial.emissiveIntensity = dark ? 0.32 : 0.04
    const full = mistSheets().length
    if (light) this.mist.geometry.setDrawRange(full * 6, mistSheets(true).length * 6)
    else this.mist.geometry.setDrawRange(0, full * 6)
  }

  veil(shown: boolean) {
    this.mist.visible = shown
    closureVeil.value[3] = shown && this.group.visible ? 1 : 0
  }

  mistPlane(target: THREE.Vector4) {
    if (!this.group.visible || !this.mist.visible) return target.set(0, 0, 0, 0)
    this.mist.updateWorldMatrix(true, false)
    const z = this.mist.matrixWorld.elements[14] ?? 0
    const y = this.mist.matrixWorld.elements[13] ?? 0
    return target.set(z - closureLayout.veil.ahead, y, 1, 0)
  }

  invalidate() {
    this.placed = Number.NaN
    this.laid = ''
  }

  private stretch(wall: number, x: number) {
    const { pitch, back } = closureLayout.line
    const key = `${wall}/${Math.floor(x / pitch)}`
    if (key === this.laid) return
    this.laid = key
    const { posts, tapes } = closureLine(this.world, wall, x)
    const pose = this.pose
    for (const [index, post] of posts.entries()) {
      pose.position.set(post.x, post.y - 0.04, back)
      pose.rotation.set(0, 0, 0)
      pose.updateMatrix()
      this.stakes.setMatrixAt(index, pose.matrix)
      this.studs.setMatrixAt(index, pose.matrix)
    }
    for (const [index, tape] of tapes.entries()) {
      const from = posts[tape.from]
      const to = posts[tape.to]
      if (!from || !to) continue
      this.span.set(
        to.x - from.x,
        0,
        0,
        from.x,
        to.y - from.y,
        1,
        0,
        from.y - 0.04,
        0,
        0,
        1,
        back,
        0,
        0,
        0,
        1,
      )
      this.tapes.setMatrixAt(index, this.span)
    }
    this.stakes.count = this.studs.count = posts.length
    this.tapes.count = tapes.length
    for (const mesh of [this.stakes, this.studs, this.tapes]) mesh.instanceMatrix.needsUpdate = true
  }

  update(wall: number, car: { x: number; s: number }, time: number) {
    this.group.visible = Number.isFinite(wall)
    if (!this.group.visible) {
      closureVeil.value.fill(0)
      return
    }
    const base = this.world.road(wall).y
    closureVeil.value.set([
      wall - originAlong(),
      closureLayout.veil.ahead,
      closureLayout.veil.behind,
      1,
    ])
    this.row.position.z = -wall
    this.mist.position.set(car.x, base, -wall)
    const uniforms = this.mist.material.uniforms
    if (uniforms.mistTime) uniforms.mistTime.value = time
    const shown = car.s - wall < closureLayout.shown
    this.row.visible = shown
    if (!shown) return
    const lit = this.dark
      ? time % closureLayout.blink < closureLayout.blink * 0.5
        ? 3.4
        : 0.5
      : 0.4
    this.lampMaterial.emissiveIntensity = lit
    this.stretch(wall, car.x)
    if (this.placed === wall) return
    this.placed = wall
    const spots = closureSpots(this.world, wall)
    const pose = this.pose
    for (const [index, spot] of spots.entries()) {
      const sway = Math.sin(index * 12.9898 + 4.1) * 43758.5453
      const turn = (sway - Math.floor(sway) - 0.5) * 0.16
      const slope =
        (this.world.surface(spot.x + 1, wall).height -
          this.world.surface(spot.x - 1, wall).height) /
        2
      pose.position.set(spot.x, spot.y - 0.02, 0.35)
      pose.rotation.set(0, turn, Math.atan(slope), 'YXZ')
      pose.updateMatrix()
      for (const mesh of this.meshes) mesh.setMatrixAt(index, pose.matrix)
    }
    for (const mesh of this.meshes) {
      mesh.count = spots.length
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const mesh of [...this.meshes, this.stakes, this.studs, this.tapes]) mesh.dispose()
    for (const geometry of [...Object.values(this.parts), ...Object.values(this.line)])
      geometry.dispose()
    this.tapeMaterial.dispose()
    this.mist.geometry.dispose()
    this.mist.material.dispose()
    this.stripes.dispose()
    this.boardMaterial.dispose()
    this.frameMaterial.dispose()
    this.lampMaterial.dispose()
  }
}
