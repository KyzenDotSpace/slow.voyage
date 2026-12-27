import * as THREE from 'three'
import { random } from './world'

export const palmLayout = { nearest: 7, farthest: 85, trunk: 0.22, ferns: 3.4 } as const
export const fernLight = { skyward: 0.6, under: 0.45 } as const
export const frondLight = { through: 0.5, glow: [1.15, 1, 0.45] } as const
export const palmTrunk = { rings: 22, sides: 10, flare: 0.9, scar: 0.8 }

export function palmDepth(size: number, slope: number) {
  return 0.05 + slope * palmLayout.trunk * (1 + palmTrunk.flare) * 1.07 * size
}

function leaf(
  positions: number[],
  colors: number[],
  root: THREE.Vector3,
  yaw: number,
  length: number,
  rise: number,
  droop: number,
  width: number,
  tone: THREE.Color,
) {
  const segments = 7
  const outX = Math.sin(yaw)
  const outZ = Math.cos(yaw)
  const rows: [THREE.Vector3, THREE.Vector3, number][] = []
  for (let index = 0; index <= segments; index++) {
    const along = index / segments
    const reach = length * along
    const lift = rise * along - droop * along * along
    const spread = width * Math.sin(Math.PI * Math.min(1, along * 1.08)) ** 0.7 * (1 - along * 0.35)
    const centreX = root.x + outX * reach
    const centreZ = root.z + outZ * reach
    const y = root.y + lift
    const sag = spread * 0.28
    rows.push([
      new THREE.Vector3(centreX - outZ * spread, y - sag, centreZ + outX * spread),
      new THREE.Vector3(centreX + outZ * spread, y - sag, centreZ - outX * spread),
      along,
    ])
    rows.push([
      new THREE.Vector3(centreX, y, centreZ),
      new THREE.Vector3(centreX, y, centreZ),
      along,
    ])
  }
  const push = (point: THREE.Vector3, along: number) => {
    positions.push(point.x, point.y, point.z)
    const shade = 0.5 + along * 0.62
    colors.push(tone.r * shade, tone.g * shade, tone.b * shade)
  }
  for (let index = 0; index < segments; index++) {
    const edge = rows[index * 2]
    const spine = rows[index * 2 + 1]
    const nextEdge = rows[index * 2 + 2]
    const nextSpine = rows[index * 2 + 3]
    if (!edge || !spine || !nextEdge || !nextSpine) continue
    for (const side of [0, 1] as const) {
      const a = edge[side]
      const b = nextEdge[side]
      push(a, edge[2])
      push(spine[0], spine[2])
      push(b, nextEdge[2])
      push(spine[0], spine[2])
      push(nextSpine[0], nextSpine[2])
      push(b, nextEdge[2])
    }
  }
}

function finish(positions: number[], colors: number[], trunk: number, ground: 0 | 1) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const blades = new Float32Array(positions.length)
  for (let vertex = trunk; vertex < positions.length / 3; vertex++) {
    const n = vertex - trunk
    const corner = n % 6
    const tip = corner === 2 || corner === 4 || corner === 5
    blades[vertex * 3] = ((Math.floor(n / 12) % 7) + Number(tip)) / 7
    blades[vertex * 3 + 1] =
      corner === 0 || corner === 2 || corner === 5 ? (n % 12 < 6 ? -1 : 1) : 0
    blades[vertex * 3 + 2] = ground
  }
  geometry.setAttribute('frond', new THREE.BufferAttribute(blades, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function palmGeometry(seed: number) {
  const rng = random(seed * 613 + 41)
  const positions: number[] = []
  const colors: number[] = []
  const height = 7 + rng() * 4
  const lean = 0.6 + rng() * 1.4
  const heading = rng() * Math.PI * 2
  const bark = new THREE.Color('#6f6253')
  const { rings, sides, flare, scar } = palmTrunk
  const core = (along: number) => {
    const bend = lean * along * along
    return new THREE.Vector3(Math.sin(heading) * bend, height * along, Math.cos(heading) * bend)
  }
  const girth = (index: number) => {
    const along = index / rings
    const root = Math.max(0, 1 - along * 9)
    return (
      palmLayout.trunk * (1 - along * 0.45) * (1 + flare * root * root) * (index % 2 ? 1 : 1.07)
    )
  }
  const outward: THREE.Vector3[] = []
  for (let index = 0; index < rings; index++) {
    const shade = (index % 2 ? 1 : scar) * (0.8 + 0.2 * (index / rings))
    const ends = [index, index + 1].map((level) => ({
      centre: core(level / rings),
      radius: girth(level),
    }))
    const corner = (level: 0 | 1, step: number) => {
      const angle = (step / sides) * Math.PI * 2
      const end = ends[level] as (typeof ends)[number]
      const facing = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
      return { point: facing.clone().multiplyScalar(end.radius).add(end.centre), facing }
    }
    for (let step = 0; step < sides; step++) {
      const a = corner(0, step)
      const b = corner(0, step + 1)
      const c = corner(1, step)
      const d = corner(1, step + 1)
      for (const { point, facing } of [a, c, b, b, c, d]) {
        positions.push(point.x, point.y, point.z)
        colors.push(bark.r * shade, bark.g * shade, bark.b * shade)
        outward.push(facing)
      }
    }
  }
  const crown = new THREE.Vector3(Math.sin(heading) * lean, height, Math.cos(heading) * lean)
  const fronds = 13
  for (let index = 0; index < fronds; index++) {
    const upright = index % 3 === 0
    const tone = new THREE.Color().setHSL(0.24 + rng() * 0.06, 0.4, 0.15 + rng() * 0.08)
    leaf(
      positions,
      colors,
      crown,
      (index / fronds) * Math.PI * 2 + rng() * 0.4,
      3.6 + rng() * 1.5,
      upright ? 2.2 + rng() : 0.7 + rng() * 0.8,
      upright ? 2.6 + rng() : 2.8 + rng() * 1.8,
      0.55 + rng() * 0.2,
      tone,
    )
  }
  const geometry = finish(positions, colors, outward.length, 0)
  const normals = geometry.getAttribute('normal')
  for (const [index, facing] of outward.entries())
    normals.setXYZ(index, facing.x, facing.y, facing.z)
  geometry.userData.trunk = outward.length
  return geometry
}

export function fernGeometry(seed: number) {
  const rng = random(seed * 271 + 7)
  const positions: number[] = []
  const colors: number[] = []
  const fronds = 9
  for (let index = 0; index < fronds; index++)
    leaf(
      positions,
      colors,
      new THREE.Vector3(0, 0.05, 0),
      (index / fronds) * Math.PI * 2 + rng() * 0.5,
      0.9 + rng() * 0.6,
      0.6 + rng() * 0.4,
      0.55 + rng() * 0.4,
      0.2 + rng() * 0.08,
      new THREE.Color().setHSL(0.26 + rng() * 0.06, 0.45, 0.1 + rng() * 0.07),
    )
  return finish(positions, colors, 0, 1)
}

export function palmMaterial(wind: THREE.IUniform) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.82,
  })
  const through = { value: frondLight.through }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.palmWind = wind
    shader.uniforms.frondThrough = through
    shader.vertexShader = `attribute vec3 frond;
varying vec3 palmLeaf;
uniform vec2 palmWind;
${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
palmLeaf=frond;
#ifdef USE_INSTANCING
float gust=sin(1.5*palmWind.x+dot(instanceMatrix[3].xz,vec2(0.19,0.13))+position.x*0.65);
transformed.y += frond.x*gust*palmWind.y*0.043;
#endif`,
    )
    shader.fragmentShader =
      `varying vec3 palmLeaf;\nuniform float frondThrough;\n${shader.fragmentShader}`
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
if (palmLeaf.z > 0.5) {
vec3 fernSky = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float fernUnder = max(-dot(normal, fernSky), 0.0);
normal = normalize(normal + fernSky * (2.0 * fernUnder + ${fernLight.skyward.toFixed(2)}));
diffuseColor.rgb *= 1.0 - ${fernLight.under.toFixed(2)} * smoothstep(0.0, 0.5, fernUnder);
}`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#if NUM_DIR_LIGHTS > 0
float frondBehind = palmLeaf.x > 0.0 ? max(-dot(normal, directionalLights[0].direction), 0.0) : 0.0;
if (frondBehind > 0.0) outgoingLight += diffuseColor.rgb * directionalLights[0].color * cloudLight(-vViewPosition) * terrainLit.y * RECIPROCAL_PI * vec3(${frondLight.glow.map((value) => value.toFixed(2)).join(', ')}) * (frondBehind * frondThrough);
#endif
#include <opaque_fragment>`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float spread=abs(palmLeaf.y);
float rib=palmLeaf.x*28.0-spread*1.32+palmLeaf.y*0.37;
float focus=1.0-smoothstep(0.2,0.85,fwidth(rib));
float split=abs(fract(rib)-0.5);
if (spread>0.065 && split<focus*spread*0.29) discard;
diffuseColor.rgb*=1.0+focus*spread*(0.19*sin(rib*6.2832)-0.12);`,
        )
  }
  return material
}
