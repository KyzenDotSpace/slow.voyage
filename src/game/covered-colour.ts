import { ShaderChunk } from 'three'

const plain = 'varying vec4 vColor;'
const covered = `centroid ${plain}`

export function coveredColour(chunk: string) {
  if (chunk.includes(covered)) return chunk
  if (!chunk.includes(plain)) throw new Error('The vertex colour varying has moved')
  return chunk.replace(plain, covered)
}

const written = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
export const brightestLight = 4096
const lit = 'defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )'
const settled = `#if ${lit}
outgoingLight = all( lessThan( abs( outgoingLight ), vec3( ${brightestLight.toFixed(1)} ) ) ) ? max( outgoingLight, vec3( 0.0 ) ) : vec3( 0.0 );
#endif`

export function settledLight(chunk: string) {
  if (chunk.includes(settled)) return chunk
  if (!chunk.includes(written)) throw new Error('The written light has moved')
  return chunk.replace(written, `${settled}\n${written}`)
}

export function applyCoveredColours() {
  ShaderChunk.opaque_fragment = settledLight(ShaderChunk.opaque_fragment)
  ShaderChunk.color_pars_vertex = coveredColour(ShaderChunk.color_pars_vertex)
  ShaderChunk.color_pars_fragment = coveredColour(ShaderChunk.color_pars_fragment)
}
