import { ShaderChunk } from 'three'

const plain = 'varying vec4 vColor;'
const covered = `centroid ${plain}`

export function coveredColour(chunk: string) {
  if (chunk.includes(covered)) return chunk
  if (!chunk.includes(plain)) throw new Error('The vertex colour varying has moved')
  return chunk.replace(plain, covered)
}

export function applyCoveredColours() {
  ShaderChunk.color_pars_vertex = coveredColour(ShaderChunk.color_pars_vertex)
  ShaderChunk.color_pars_fragment = coveredColour(ShaderChunk.color_pars_fragment)
}
