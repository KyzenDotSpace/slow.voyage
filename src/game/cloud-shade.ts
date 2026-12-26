import * as THREE from 'three'
import { type AtmosphereProfile, sunDirection } from './atmosphere'
import { originLayout } from './origin'
import type { Weather } from './world'

export const cloudLayout = {
  cells: [512, 256, 128],
  weights: [0.55, 0.3, 0.15],
  wind: [5.5, 2.2],
  tilt: 4,
  edge: 0.09,
  period: 289,
  cover: { sparse: 0.8, thick: 0.48 },
} as const

export const cloudStrength: Record<Weather, number> = {
  clear: 0.62,
  overcast: 0,
  rain: 0,
  storm: 0,
  fog: 0,
}

export const cloudShade = { value: new Float32Array(4) }
export const cloudSlant = { value: new Float32Array(4) }

export function cloudCover(clouds: number) {
  return cloudLayout.cover.sparse - Math.min(1, Math.max(0, clouds)) * cloudLayout.cover.thick
}

export function cloudShadeLevel(
  weather: Weather,
  profile: Pick<AtmosphereProfile, 'night' | 'clouds'>,
) {
  return cloudStrength[weather] * (1 - Math.min(1, Math.max(0, profile.night)))
}

export function setCloudSky(weather: Weather, profile: AtmosphereProfile) {
  const shade = cloudShade.value
  shade[0] = cloudShadeLevel(weather, profile)
  shade[1] = cloudCover(profile.clouds)
  const sun = sunDirection(profile.sunHeight)
  const rise = Math.max(sun.y, 0.05)
  const reach = Math.hypot(sun.x, sun.z) / rise
  const kept = reach > cloudLayout.tilt ? cloudLayout.tilt / reach : 1
  cloudSlant.value[0] = (sun.x / rise) * kept
  cloudSlant.value[1] = (sun.z / rise) * kept
}

export function driftClouds(time: number, steps: number) {
  const span = (cloudLayout.cells[0] ?? 512) * cloudLayout.period
  const [east, north] = cloudLayout.wind
  cloudShade.value[2] = (((time * east) % span) + span) % span
  cloudShade.value[3] = (((time * north) % span) + span) % span
  cloudSlant.value[2] = steps
}

function cloudOctaves() {
  const { cells, weights, edge } = cloudLayout
  return cells
    .map((cell, index) => {
      const lift = (originLayout.step / cell).toFixed(1)
      const offset = (index * 17).toFixed(1)
      const left = weights.slice(index + 1).reduce((sum, weight) => sum + weight, 0)
      return `cloudMass += cloudNoise(cloudAt / ${cell.toFixed(1)} + ${offset}, cloudSlant.z * ${lift}) * ${(weights[index] ?? 0).toFixed(2)};${
        left > 0
          ? `
  if (cloudMass >= cloudShade.y + ${edge.toFixed(2)}) return 1.0 - cloudShade.x;
  if (cloudMass + ${left.toFixed(2)} <= cloudShade.y) return 1.0;`
          : ''
      }`
    })
    .join('\n  ')
}

export const cloudShader = `uniform vec4 cloudShade;
uniform vec4 cloudSlant;
float cloudHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
float cloudNoise(vec2 p, float lift) {
  vec2 cell = floor(p);
  vec2 inside = p - cell;
  cell.y -= lift;
  vec2 next = mod(cell + 1.0, ${cloudLayout.period.toFixed(1)});
  cell = mod(cell, ${cloudLayout.period.toFixed(1)});
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(cloudHash(cell), cloudHash(vec2(next.x, cell.y)), inside.x), mix(cloudHash(vec2(cell.x, next.y)), cloudHash(next), inside.x), inside.y);
}
float cloudLight(vec3 viewPosition) {
  if (cloudShade.x <= 0.0) return 1.0;
  vec3 cloudWorld = (viewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
  vec2 cloudAt = cloudWorld.xz - cloudSlant.xy * cloudWorld.y + cloudShade.zw;
  float cloudMass = 0.0;
  ${cloudOctaves()}
  return 1.0 - cloudShade.x * smoothstep(cloudShade.y, cloudShade.y + ${cloudLayout.edge.toFixed(2)}, cloudMass);
}
`

const sunShadow = 'directionalLightShadow = directionalLightShadows[ i ];'
const sunBounce =
  /#endif\s*(RE_Direct\( directLight, [^;]*;)(?=\s*}\s*#pragma unroll_loop_end\s*#endif\s*#if \( NUM_RECT_AREA_LIGHTS)/
const sunLeft =
  'if ( max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) > 0.0 )'

export function cloudedSun(chunk: string) {
  if (!chunk.includes(sunShadow) || !sunBounce.test(chunk) || chunk.includes('cloudLight'))
    return chunk
  return chunk.replace(
    sunBounce,
    `#endif
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		${sunLeft} directLight.color *= cloudLight( geometryPosition );
		#endif
		${sunLeft} $1`,
  )
}

export function shadeClouds() {
  if (THREE.ShaderChunk.lights_pars_begin.includes('cloudLight')) return
  THREE.ShaderChunk.lights_pars_begin = `${THREE.ShaderChunk.lights_pars_begin}\n${cloudShader}`
  THREE.ShaderChunk.lights_fragment_begin = cloudedSun(THREE.ShaderChunk.lights_fragment_begin)
  Object.assign(THREE.UniformsLib.lights, { cloudShade, cloudSlant })
  for (const shader of Object.values(THREE.ShaderLib))
    if ('directionalLights' in shader.uniforms)
      Object.assign(shader.uniforms, { cloudShade, cloudSlant })
}
