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

export function skipDarkLamps() {
  ShaderChunk.lights_fragment_begin = lampKinds.reduce(whereLit, ShaderChunk.lights_fragment_begin)
}
