import { ShaderChunk } from 'three'

const shading =
  'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
const lampKinds = [
  { lamp: 'pointLight', reader: 'getPointLightInfo(' },
  { lamp: 'spotLight', reader: 'getSpotLightInfo(' },
] as const

export const lampIsLit = (lamp: string) => `if ( ${lamp}.color != vec3( 0.0 ) ) {`

function whereLit(chunk: string, { lamp, reader }: (typeof lampKinds)[number]) {
  const read = chunk.indexOf(reader)
  if (read < 0 || chunk.includes(lampIsLit(lamp))) return chunk
  const shade = chunk.indexOf(shading, read)
  const end = chunk.lastIndexOf('}', chunk.indexOf('#pragma unroll_loop_end', shade))
  return `${chunk.slice(0, read)}${lampIsLit(lamp)}

		${chunk.slice(read, shade)}${lampIsLit('directLight')}
		${chunk.slice(shade, end)}}
		}
	${chunk.slice(end)}`
}

const beamCarried = 'spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;'
const beamWorked = `vec4 beamPlace = spotLightMatrix[ i ] * vec4( cameraPosition + geometryPosition * mat3( viewMatrix ), 1.0 );
			spotLightCoord = beamPlace.xyz / beamPlace.w;`
const beamMatrix = `#if NUM_SPOT_LIGHT_COORDS > 0 && NUM_SPOT_LIGHT_SHADOWS == 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
#endif
`

const whereShadowed = (chunk: string) =>
  chunk.replaceAll(/NUM_SPOT_LIGHT_COORDS > 0/g, 'NUM_SPOT_LIGHT_SHADOWS > 0')

export function placeBeamsWhereLit() {
  if (ShaderChunk.lights_fragment_begin.includes(beamWorked)) return
  for (const name of ['shadowmap_pars_vertex', 'shadowmap_vertex'] as const)
    ShaderChunk[name] = whereShadowed(ShaderChunk[name])
  ShaderChunk.shadowmap_pars_fragment = `${beamMatrix}${whereShadowed(ShaderChunk.shadowmap_pars_fragment)}`
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(
    beamCarried,
    `#if NUM_SPOT_LIGHT_SHADOWS > 0
			${beamCarried}
			#else
			${beamWorked}
			#endif`,
  )
}

export function skipDarkLamps() {
  ShaderChunk.lights_fragment_begin = lampKinds.reduce(whereLit, ShaderChunk.lights_fragment_begin)
  placeBeamsWhereLit()
}
