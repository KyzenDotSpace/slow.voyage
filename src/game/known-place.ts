import * as THREE from 'three'
import { terrainLightShader } from './terrain-light'

const asked = 'vec2 terrainLightAt(vec3 viewPosition) {'
const worked = '  vec3 lightPlace = (viewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);\n'

export const placedLight = terrainLightShader
  .slice(terrainLightShader.indexOf(asked))
  .replace(asked, 'vec2 terrainLightOver(vec2 place) {')
  .replace(worked, '')
  .replaceAll('lightPlace.xz', 'place')
  .replaceAll('lightPlace.x', 'place.x')
  .replaceAll('lightPlace.z', 'place.y')

const carried = `varying vec2 cornerLight;
`
const uniforms = terrainLightShader.slice(0, terrainLightShader.indexOf(asked))

export function lightFromCorners(
  shader: Pick<THREE.WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>,
  place: string,
) {
  if (!THREE.ShaderChunk.lights_pars_begin.includes(asked)) return
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${uniforms}${carried}${placedLight}\nvoid main() {`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>\ncornerLight = terrainLightOver(${place});`,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    'void main() {',
    `${carried}#define terrainLightAt(away) cornerLight\nvoid main() {`,
  )
}

export function lightFromPlace(fragmentShader: string, place: string) {
  if (!THREE.ShaderChunk.lights_pars_begin.includes(asked)) return fragmentShader
  return fragmentShader.replace(
    'void main() {',
    `${placedLight}#define terrainLightAt(away) terrainLightOver(${place})
void main() {`,
  )
}

export const skyTurns = [
  ['vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );', ''],
  [
    'textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD )',
    'textureLod( envMap, ( envMapRotation * transpose( mat3( viewMatrix ) ) ) * normal, ENVMAP_MAX_LOD )',
  ],
  [
    'reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );',
    'reflectVec = mix( reflectVec, normal, pow4( roughness ) );',
  ],
  ['reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', ''],
  [
    'textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) )',
    'textureLod( envMap, ( envMapRotation * transpose( mat3( viewMatrix ) ) ) * reflectVec, roughnessToMip( roughness ) )',
  ],
] as const

export function turnSkyOnce(chunk: string) {
  if (skyTurns.some(([from]) => chunk.split(from).length !== 2)) return chunk
  return skyTurns.reduce((text, [from, to]) => text.replace(from, to), chunk)
}
