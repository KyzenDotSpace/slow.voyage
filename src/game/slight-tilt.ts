import { ShaderChunk } from 'three'
import { steadyPerturb } from './steady-bump'

export const leastTilt = 0.001

export const tiltShader = steadyPerturb
  .replace(
    'vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection )',
    'vec3 slightTilt( vec3 surf_norm, vec2 dHdxy, float faceDirection )',
  )
  .replace('dFdx( surf_pos.xyz )', 'dFdx( -vViewPosition )')
  .replace(
    'dFdy( surf_pos.xyz );',
    `dFdy( -vViewPosition );
		if ( abs( dHdxy.x ) + abs( dHdxy.y ) <= ${leastTilt.toFixed(4)} ) return surf_norm;`,
  )

export function slightTilts() {
  Object.assign(ShaderChunk, { slight_tilt: tiltShader })
  return '#include <slight_tilt>'
}
