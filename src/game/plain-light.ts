import * as THREE from 'three'
import { lightFromPlace, turnSkyOnce } from './known-place'

const scatterSum = 'computeMultiscattering( material.dfg, material.'
const skyRead = 'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )'
const glossRead =
  'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );'
const fresnelRead = `vec3 halfDir = normalize( directLight.direction + geometryViewDir );
	float dotVH = saturate( dot( geometryViewDir, halfDir ) );
	vec3 F = F_Schlick( material.specularColor, material.specularF90, dotVH );`

const scatterOnce = `
float plainSingle = 0.0;
float plainMulti = 0.0;
void plainScattering( const in PhysicalMaterial material ) {
	float plainBase = material.specularColor.r;
	float plainLost = 1.0 - material.dfg.x - material.dfg.y;
	float plainMean = plainBase + ( 1.0 - plainBase ) * 0.047619;
	plainSingle = plainBase * material.dfg.x + material.specularF90 * material.dfg.y;
	plainMulti = plainSingle * plainMean / ( 1.0 - plainLost * plainMean ) * plainLost;
}
void RE_Direct_Physical(`

const glossOnce = `vec3 halfDir = normalize( directLight.direction + geometryViewDir );
	float dotVH = saturate( dot( geometryViewDir, halfDir ) );
	float F = F_Schlick( material.specularColor.r, material.specularF90, dotVH );
	float plainAlpha = pow2( max( material.roughness, 0.045 ) );
	float specularBRDF = F * V_GGX_SmithCorrelated( plainAlpha, dotNL, saturate( dot( geometryNormal, geometryViewDir ) ) ) * D_GGX( plainAlpha, saturate( dot( geometryNormal, halfDir ) ) );`

export const plainSwaps = [
  ['void RE_Direct_Physical(', scatterOnce],
  [glossRead, glossOnce],
  [fresnelRead, ''],
  [
    `${scatterSum}specularColor, material.specularF90, singleScattering, multiScattering );`,
    'plainScattering( material );',
  ],
  [
    'BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - singleScattering - multiScattering )',
    'BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - plainSingle - plainMulti )',
  ],
  [
    `${scatterSum}specularColor, material.specularF90, singleScatteringDielectric, multiScatteringDielectric );`,
    '',
  ],
  [
    `${scatterSum}diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );`,
    '',
  ],
  [
    'vec3 singleScattering = mix( singleScatteringDielectric, singleScatteringMetallic, material.metalness );',
    'float singleScattering = plainSingle;',
  ],
  [
    'vec3 multiScattering = mix( multiScatteringDielectric, multiScatteringMetallic, material.metalness );',
    'float multiScattering = plainMulti;',
  ],
  [
    'vec3 totalScatteringDielectric = singleScatteringDielectric + multiScatteringDielectric;',
    'float totalScatteringDielectric = plainSingle + plainMulti;',
  ],
] as const

export const plainUnused = [
  'BRDF_GGX',
  'Schlick_to_F0',
  'LTC_Uv',
  'LTC_ClippedSphereFormFactor',
  'LTC_EdgeVectorFormFactor',
  'LTC_Evaluate',
  'IBLSheenBRDF',
  'EnvironmentBRDF',
] as const

function without(chunk: string, name: string) {
  const start = chunk.search(new RegExp(`^(?:float|vec[23]) ${name}\\(`, 'm'))
  const end = start < 0 ? -1 : chunk.indexOf('\n}', start)
  return end < 0 ? chunk : chunk.slice(0, start) + chunk.slice(end + 2)
}

export function plainScatter(chunk: string) {
  if (plainSwaps.some(([from]) => chunk.split(from).length !== 2)) return chunk
  return plainUnused.reduce(
    without,
    plainSwaps.reduce((text, [from, to]) => text.replace(from, to), chunk),
  )
}

export function plainSky(chunk: string) {
  return chunk.replace(
    skyRead,
    `( material.roughness < 1.0 ? ${skyRead} : iblIrradiance * RECIPROCAL_PI )`,
  )
}

export function plainLight(fragmentShader: string, place?: string) {
  const chunks = THREE.ShaderChunk
  Object.assign(chunks, {
    plain_physical_pars: plainScatter(chunks.lights_physical_pars_fragment),
    plain_light_maps: plainSky(chunks.lights_fragment_maps),
    plain_sky_pars: turnSkyOnce(chunks.envmap_physical_pars_fragment),
  })
  return (place ? lightFromPlace(fragmentShader, place) : fragmentShader)
    .replace('#include <metalnessmap_fragment>', 'const float metalnessFactor = 0.0;')
    .replace('#include <lights_physical_pars_fragment>', '#include <plain_physical_pars>')
    .replace('#include <lights_fragment_maps>', '#include <plain_light_maps>')
    .replace('#include <envmap_physical_pars_fragment>', '#include <plain_sky_pars>')
}
