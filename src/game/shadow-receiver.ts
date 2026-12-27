import { type Material, ShaderChunk } from 'three'
import { programKey } from './shader-choice'
import { turnShadowReadsOnce } from './shadow-turn'

export function receiveUnbiasedShadows(material: Material) {
  const compile = material.onBeforeCompile
  const key = programKey(material)
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.vertexShader = shader.vertexShader.replace(
      '#include <shadowmap_vertex>',
      ShaderChunk.shadowmap_vertex.replaceAll('.shadowNormalBias', '.shadowNormalBias * 0.0'),
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      ShaderChunk.lights_fragment_begin
        .replaceAll('.shadowBias', '.shadowBias * 0.0')
        .replaceAll('.shadowNormalBias', '.shadowNormalBias * 0.0'),
    )
  }
  material.customProgramCacheKey = () => `${key()}-unbiased-receiver`
}

const softSum = /shadow = \(\s*(planeShadow\([\s\S]*?planeLift \))\s*\) \* 0\.2;/

export function leanShadowReads(chunk: string) {
  const found = softSum.exec(chunk)?.[1]
  if (!found) return chunk
  const reads = found.split(/\s*\+\s*(?=planeShadow\()/)
  if (reads.length !== 5) return chunk
  const [first, second, ...rim] = reads
  return chunk.replace(
    softSum,
    () => `float shadowRim = ${rim.join(' + ')};
				if ( shadowRim < 0.001 || shadowRim > 2.999 ) shadow = shadowRim / 3.0;
				else shadow = ( shadowRim + ${first} + ${second} ) * 0.2;`,
  )
}

export function readShadowsLean() {
  ShaderChunk.shadowmap_pars_fragment = turnShadowReadsOnce(
    leanShadowReads(ShaderChunk.shadowmap_pars_fragment),
  )
}
